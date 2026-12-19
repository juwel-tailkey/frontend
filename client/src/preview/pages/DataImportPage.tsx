import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { fetchProject } from "../../api/projects";
import type { ProjectRecord } from "../../types";
import type { ImportsResponse } from "../contracts";
import { SAMPLE_SOURCE } from "../sample/base";
import { sampleImports } from "../sample/samples";
import { useSampleEndpoint } from "../useSampleReport";
import { Pill, PreviewPage, ReportCard, ReportGate, ReportHeader, SampleBanner } from "../ui";

export function DataImportPage() {
  return <PreviewPage>{(project) => <DataImport projectId={project.id} />}</PreviewPage>;
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function DataImport({ projectId }: { projectId: number }) {
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const path = `/api/projects/${projectId}/imports`;
  const imports = useSampleEndpoint<ImportsResponse>(path, sampleImports);

  useEffect(() => {
    let isMounted = true;
    fetchProject(projectId)
      .then((p) => {
        if (isMounted) setProject(p);
      })
      .catch((e: unknown) => {
        if (isMounted) setError(e instanceof Error ? e.message : "Couldn’t load the connection.");
      });
    return () => {
      isMounted = false;
    };
  }, [projectId]);

  return (
    <>
      <ReportHeader
        crumbs={[{ label: "Data" }, { label: "Data import" }]}
        title="Data import"
        description="Where Tailkey reads your data from, and how fresh it is."
        actions={
          <button type="button" className="tkp-chip-button tkp-small-button" disabled title="File uploads aren’t built yet">
            Upload CSV or JSON
          </button>
        }
      />
      {imports.sample ? <SampleBanner needs={`GET ${path}`} /> : null}

      <div className="tkp-grid tkp-grid-21">
        <ReportCard
          title="Google BigQuery"
          description="Read-only connection to your GA4 export."
          actions={project ? <Pill tone={project.isConnected ? "good" : "bad"}>{project.isConnected ? "Connected" : "Disconnected"}</Pill> : null}
          source="Source: project connection settings"
        >
          {error ? (
            <p className="tkp-empty">{error}</p>
          ) : !project ? (
            <p className="tkp-empty">Loading connection…</p>
          ) : project.isConnected ? (
            <>
              <dl className="tkp-kv">
                <dt>GCP project</dt>
                <dd>{project.gcpProjectId || "—"}</dd>
                <dt>GA4 export dataset</dt>
                <dd>{project.datasetId || "—"}</dd>
                <dt>Location</dt>
                <dd>{project.location || "—"}</dd>
                <dt>Tables</dt>
                <dd>events_* (daily)</dd>
                <dt>Service account key</dt>
                <dd>{project.serviceAccountFilename || "—"}</dd>
                <dt>Connected</dt>
                <dd>{formatDate(project.connectedAt)}</dd>
              </dl>
              <div className="tkp-actions-row">
                <Link className="tkp-chip-button tkp-small-button" to={`/dashboard/projects/${projectId}/edit`}>
                  Reconnect or change key
                </Link>
              </div>
            </>
          ) : (
            <div className="tkp-empty-box">
              <strong>No data source connected</strong>
              <p>Connect BigQuery so Tailkey can read your GA4 export.</p>
              <Link className="primary-button" to={`/dashboard/projects/${projectId}/edit`}>
                Connect BigQuery
              </Link>
            </div>
          )}
        </ReportCard>

        <ReportGate state={imports} label="Data freshness">
          {(data) => (
            <ReportCard title="Data freshness" source={imports.sample ? `${SAMPLE_SOURCE} · needs ${path}` : undefined}>
              <dl className="tkp-kv">
                <dt>Data up to</dt>
                <dd>{formatDate(data.dataUpTo)}</dd>
                <dt>Next import</dt>
                <dd>{data.dailyImport ? data.nextImport ?? "—" : "Paused"}</dd>
                <dt>Last model run</dt>
                <dd>{formatDate(data.lastModelRun)}</dd>
              </dl>
            </ReportCard>
          )}
        </ReportGate>
      </div>

      <ReportGate state={imports} label="Import history">
        {(data) => (
          <ReportCard
            title="Import history"
            description="Each daily import and how much data it processed (counts toward your plan’s data allowance)."
            source={imports.sample ? SAMPLE_SOURCE : "Source: Tailkey import log"}
          >
            <div className="table-scroll">
              <table className="page-impact-table tkp-table tkp-table-wide">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="page-impact-metric">Events read</th>
                    <th className="page-impact-metric">Goal-bound sessions found</th>
                    <th className="page-impact-metric">Data processed</th>
                    <th className="page-impact-metric">Duration</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.imports.map((row) => (
                    <tr key={row.date}>
                      <td className="tkp-nowrap">{row.date}</td>
                      <td className="page-impact-sessions">{row.eventsRead?.toLocaleString("en-US") ?? "—"}</td>
                      <td className="page-impact-sessions">{row.goalBoundSessions?.toLocaleString("en-US") ?? "—"}</td>
                      <td className="page-impact-sessions">{row.processedGb == null ? "—" : `${row.processedGb.toFixed(2)} GB`}</td>
                      <td className="page-impact-sessions">{row.duration ?? "—"}</td>
                      <td>
                        <Pill tone={row.status === "Failed" ? "bad" : row.status === "Running" ? "navy" : "good"}>
                          {row.status === "Failed" && row.reason ? `Failed · ${row.reason}` : row.status}
                        </Pill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ReportCard>
        )}
      </ReportGate>
    </>
  );
}
