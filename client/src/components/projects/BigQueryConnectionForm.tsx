import { FormEvent, useEffect, useState } from "react";

import { fetchBigQueryDatasets, type BigQueryDatasetOption } from "../../api";

export type BigQueryFormValues = {
  gcpProjectId: string;
  datasetId: string;
  location: string;
};

type BigQueryConnectionFormProps = {
  values: BigQueryFormValues;
  existingFilename?: string;
  isConnected?: boolean;
  selectedReport?: string | null;
  projectId?: number;
  submitLabel: string;
  saving?: boolean;
  variant?: "default" | "setup";
  onSubmit: (formData: FormData) => Promise<void>;
};

const defaultLocations = ["US", "EU", "asia-southeast1"];

export function BigQueryConnectionForm({
  values,
  existingFilename,
  isConnected = false,
  selectedReport,
  projectId,
  submitLabel,
  saving = false,
  variant = "default",
  onSubmit
}: BigQueryConnectionFormProps) {
  const [gcpProjectId, setGcpProjectId] = useState(values.gcpProjectId);
  const [datasetId, setDatasetId] = useState(values.datasetId);
  const [location, setLocation] = useState(values.location || "US");
  const [serviceAccountFile, setServiceAccountFile] = useState<File | null>(null);
  const [datasets, setDatasets] = useState<BigQueryDatasetOption[]>([]);
  const [datasetsLoading, setDatasetsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [keyValidated, setKeyValidated] = useState(isConnected);

  useEffect(() => {
    if (!existingFilename || serviceAccountFile) {
      return;
    }

    void loadDatasets(null, values.gcpProjectId, values.datasetId);
    // Load the saved key's datasets once when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingFilename, projectId]);

  async function loadDatasets(
    file: File | null,
    projectIdFromKey: string,
    preferredDatasetId: string
  ): Promise<BigQueryDatasetOption | null> {
    setDatasetsLoading(true);
    setError(null);

    const formData = new FormData();
    if (file) {
      formData.append("service_account", file);
    }
    if (projectIdFromKey.trim()) {
      formData.append("gcp_project_id", projectIdFromKey.trim());
    }
    if (projectId) {
      formData.append("project_id", String(projectId));
    }

    try {
      const nextDatasets = await fetchBigQueryDatasets(formData);
      setDatasets(nextDatasets);
      const selected = nextDatasets.find((dataset) => dataset.id === preferredDatasetId) ?? nextDatasets[0] ?? null;
      if (selected) {
        setDatasetId(selected.id);
        if (selected.location) {
          setLocation(selected.location);
        }
      }
      return selected;
    } catch (loadError: unknown) {
      setDatasets([]);
      setKeyValidated(false);
      setError(loadError instanceof Error ? loadError.message : "Unable to load datasets.");
      return null;
    } finally {
      setDatasetsLoading(false);
    }
  }

  async function connectNow(
    file: File | null,
    nextGcpProjectId: string,
    nextDatasetId: string,
    nextLocation: string
  ) {
    if (!nextGcpProjectId.trim() || !nextDatasetId.trim()) {
      return;
    }

    if (!file && !existingFilename && !isConnected) {
      return;
    }

    const formData = new FormData();
    formData.append("gcp_project_id", nextGcpProjectId.trim());
    formData.append("dataset_id", nextDatasetId.trim());
    formData.append("location", nextLocation);
    if (file) {
      formData.append("service_account", file);
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(formData);
    } catch (submitError: unknown) {
      setError(submitError instanceof Error ? submitError.message : "Unable to save BigQuery connection.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleServiceAccountChange(file: File | null) {
    setServiceAccountFile(file);
    setError(null);
    setDatasets([]);
    setKeyValidated(false);

    if (!file) {
      return;
    }

    try {
      const parsed = JSON.parse(await file.text()) as { project_id?: unknown };
      const projectIdFromKey = typeof parsed.project_id === "string" ? parsed.project_id.trim() : "";

      if (!projectIdFromKey) {
        setGcpProjectId("");
        setDatasetId("");
        setError("The service account JSON does not include a project_id.");
        return;
      }

      setGcpProjectId(projectIdFromKey);
      const selected = await loadDatasets(file, projectIdFromKey, "");
      if (!selected) {
        return;
      }

      setKeyValidated(true);
      if (variant === "setup") {
        await connectNow(file, projectIdFromKey, selected.id, selected.location || "US");
      }
    } catch {
      setGcpProjectId("");
      setDatasetId("");
      setKeyValidated(false);
      setError("The service account file is not valid JSON.");
    }
  }

  function handleDatasetChange(nextDatasetId: string) {
    setDatasetId(nextDatasetId);
    const selected = datasets.find((dataset) => dataset.id === nextDatasetId);
    const nextLocation = selected?.location || location;
    if (selected?.location) {
      setLocation(selected.location);
    }

    if (variant === "setup" && (serviceAccountFile || existingFilename || isConnected)) {
      void connectNow(serviceAccountFile, gcpProjectId, nextDatasetId, nextLocation);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!isConnected && !existingFilename && !serviceAccountFile) {
      setError("Service account JSON file is required.");
      return;
    }

    if (!gcpProjectId.trim()) {
      setError("GCP Project ID is required.");
      return;
    }

    if (!datasetId.trim()) {
      setError("Select a dataset.");
      return;
    }

    await connectNow(serviceAccountFile, gcpProjectId, datasetId, location);
  }

  const locationOptions = location && !defaultLocations.includes(location)
    ? [location, ...defaultLocations]
    : defaultLocations;

  const keyLabel = serviceAccountFile?.name || existingFilename || "";

  if (variant === "setup") {
    return (
      <form className="setup-bq-form" onSubmit={handleSubmit}>
        <div className="setup-form-grid">
          <label className={keyValidated ? "is-valid" : undefined}>
            <span>Service account JSON key</span>
            <div className={keyValidated ? "setup-file-field is-valid" : "setup-file-field"}>
              <span className={keyLabel ? "setup-file-name" : "setup-file-name is-placeholder"}>
                {keyLabel || "Upload JSON key"}
              </span>
              <input
                className="setup-file-input"
                type="file"
                accept=".json,application/json"
                onChange={(event) => void handleServiceAccountChange(event.target.files?.[0] ?? null)}
              />
            </div>
            {keyValidated && gcpProjectId ? (
              <small className="setup-key-status">
                Key validated · read-only access to project {gcpProjectId}
              </small>
            ) : datasetsLoading ? (
              <small className="file-hint">Validating key and loading datasets…</small>
            ) : submitting ? (
              <small className="file-hint">Connecting…</small>
            ) : null}
          </label>

          <label>
            <span>GA4 export dataset</span>
            <select
              value={datasetId}
              onChange={(event) => handleDatasetChange(event.target.value)}
              disabled={datasetsLoading || (datasets.length === 0 && !datasetId)}
              required
            >
              {datasets.length === 0 && !datasetId && (
                <option value="">
                  {datasetsLoading ? "Loading datasets..." : "Upload a JSON key to load datasets"}
                </option>
              )}
              {datasets.map((dataset) => (
                <option key={dataset.id} value={dataset.id}>
                  {dataset.id} › events_*
                </option>
              ))}
              {datasetId && !datasets.some((dataset) => dataset.id === datasetId) && (
                <option value={datasetId}>
                  {datasetId} › events_*
                </option>
              )}
            </select>
          </label>
        </div>

        {error && <p className="auth-error">{error}</p>}
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      <h2>Direct Connect</h2>

      <div className="setup-form-grid">
        <label className="span-2">
          <span>Service Account JSON Key</span>
          <input
            type="file"
            accept=".json,application/json"
            onChange={(event) => void handleServiceAccountChange(event.target.files?.[0] ?? null)}
          />
          {existingFilename && <small className="file-hint">Current file: {existingFilename}</small>}
        </label>

        <label>
          <span>GCP Project ID</span>
          <input
            value={gcpProjectId}
            placeholder="Filled from the JSON key"
            onChange={(event) => setGcpProjectId(event.target.value)}
            required
          />
        </label>

        <label>
          <span>Dataset</span>
          <select
            value={datasetId}
            onChange={(event) => handleDatasetChange(event.target.value)}
            disabled={datasetsLoading || (datasets.length === 0 && !datasetId)}
            required
          >
            {datasets.length === 0 && !datasetId && (
              <option value="">
                {datasetsLoading ? "Loading datasets..." : "Upload a JSON key to load datasets"}
              </option>
            )}
            {datasets.map((dataset) => (
              <option key={dataset.id} value={dataset.id}>
                {dataset.id}
              </option>
            ))}
            {datasetId && !datasets.some((dataset) => dataset.id === datasetId) && (
              <option value={datasetId}>{datasetId}</option>
            )}
          </select>
        </label>

        <label>
          <span>Location</span>
          <select value={location} onChange={(event) => setLocation(event.target.value)}>
            {locationOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && <p className="auth-error">{error}</p>}

      <div className="connect-row">
        <button type="submit" className="primary-button" disabled={submitting || saving || datasetsLoading}>
          {submitting ? "Saving..." : submitLabel}
        </button>
        {isConnected && <span className="connected-check">Connected</span>}
      </div>

      {isConnected && selectedReport && <p className="connection-meta">Report: {selectedReport}</p>}
    </form>
  );
}
