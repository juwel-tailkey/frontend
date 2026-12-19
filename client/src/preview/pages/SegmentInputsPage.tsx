import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { createSegment, deleteSegment, fetchSegments } from "../../api/segments";
import { useActiveProject } from "../../context/ActiveProjectContext";
import { SEGMENT_COLORS } from "../../constants/segmentAttributes";
import type { SegmentRecord, SegmentStatus } from "../../types";
import { SegmentBuilder, summarize } from "../segments/SegmentBuilder";
import { estimateAudience, estimateIsAvailable } from "../segments/estimate";
import { Pill, ReportCard, ReportHeader } from "../ui";
import { CardLoader } from "../../components/ui/CardLoader";

/**
 * Segment inputs in the prototype's design. Uses the same API calls as the
 * current page: list, create, update, delete, and duplicate (create a draft copy).
 */
export function PreviewSegmentInputsPage() {
  const { activeProject, loading } = useActiveProject();

  if (loading) {
    return (
      <section className="state-card dashboard-state">
        <CardLoader message="Loading segments" subtitle="Fetching data for the current project…" />
      </section>
    );
  }
  if (!activeProject) {
    return (
      <section className="state-card dashboard-state">
        <h1>No project selected</h1>
        <p>Create or select a project to define audience segments.</p>
        <Link className="primary-button" to="/dashboard/projects">
          Go to projects
        </Link>
      </section>
    );
  }
  return <SegmentInputs projectId={activeProject.id} />;
}

function SegmentInputs({ projectId }: { projectId: number }) {
  const [segments, setSegments] = useState<SegmentRecord[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [editing, setEditing] = useState<SegmentRecord | null>(null);
  const [builderKey, setBuilderKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<SegmentRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  async function reload() {
    const data = await fetchSegments();
    setSegments(data);
    return data;
  }

  useEffect(() => {
    let live = true;
    setListLoading(true);
    setListError(null);
    fetchSegments()
      .then((data) => {
        if (live) setSegments(data);
      })
      .catch((e: unknown) => {
        if (live) setListError(e instanceof Error ? e.message : "Unable to load segments.");
      })
      .finally(() => {
        if (live) setListLoading(false);
      });
    return () => {
      live = false;
    };
  }, [projectId]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function startNew() {
    setEditing(null);
    setBuilderKey((k) => k + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
    window.setTimeout(() => nameRef.current?.focus(), 50);
  }

  function edit(record: SegmentRecord) {
    setEditing(record);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saved(record: SegmentRecord, status: SegmentStatus) {
    await reload();
    setEditing(null);
    setBuilderKey((k) => k + 1);
    setToast(
      status === "active"
        ? `“${record.name}” is active and now in every report’s Segment filter.`
        : `“${record.name}” saved as a draft.`
    );
  }

  async function duplicate(record: SegmentRecord) {
    setBusy(true);
    setListError(null);
    try {
      await createSegment({ name: `${record.name} (copy)`, color: record.color || SEGMENT_COLORS[0], status: "draft", conditions: record.conditions });
      await reload();
      setToast(`“${record.name} (copy)” saved as a draft.`);
    } catch (e: unknown) {
      setListError(e instanceof Error ? e.message : "Unable to duplicate segment.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(record: SegmentRecord) {
    setBusy(true);
    setListError(null);
    try {
      await deleteSegment(record.id);
      setSegments((list) => list.filter((s) => s.id !== record.id));
      if (editing?.id === record.id) {
        setEditing(null);
        setBuilderKey((k) => k + 1);
      }
      setToast(`“${record.name}” deleted.`);
    } catch (e: unknown) {
      setListError(e instanceof Error ? e.message : "Unable to delete segment.");
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  }

  // The Users column appears once the estimate endpoint exists.
  const [showUsers, setShowUsers] = useState(estimateIsAvailable() === true);
  useEffect(() => {
    if (showUsers || estimateIsAvailable() === false || segments.length === 0) return;
    let live = true;
    estimateAudience(segments[0].conditions)
      .then(() => {
        if (live) setShowUsers(true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [segments, showUsers]);

  return (
    <main className="dashboard-page tkp-page">
      <ReportHeader
        crumbs={[{ label: "Data" }, { label: "Segment inputs" }]}
        title="Segment inputs"
        description="Define audiences to compare how journeys and attribution differ across user groups. Active segments apply across all reports."
        actions={
          <button type="button" className="primary-button" onClick={startNew}>
            + New segment
          </button>
        }
      />

      {toast ? (
        <p className="tkp-toast" role="status">
          {toast}
        </p>
      ) : null}

      <SegmentBuilder
        key={builderKey}
        ref={nameRef}
        editing={editing}
        segments={segments}
        onSaved={saved}
        onCancel={() => {
          setEditing(null);
          setBuilderKey((k) => k + 1);
        }}
        onDelete={(record) => setConfirming(record)}
      />

      <ReportCard
        title="Saved segments"
        description="Active segments are available as filters in every report. Drafts are kept here until you activate them."
        actions={<span className="tkp-muted small">{segments.length} segment{segments.length === 1 ? "" : "s"}</span>}
      >
        {listError ? (
          <p className="tkp-form-error" role="alert">
            {listError}
          </p>
        ) : null}
        {listLoading ? (
          <p className="tkp-empty">Loading segments…</p>
        ) : segments.length === 0 ? (
          <div className="tkp-empty-box">
            <strong>No segments yet</strong>
            <p>Create one above. Once it’s active, it appears in every report’s Segment filter.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="page-impact-table tkp-table tkp-table-wide">
              <thead>
                <tr>
                  <th>Segment</th>
                  <th>Conditions</th>
                  {showUsers ? <th className="page-impact-metric">Users</th> : null}
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {segments.map((s) => (
                  <tr key={s.id} className={editing?.id === s.id ? "is-selected" : undefined}>
                    <td>
                      <span className="tkp-seg-name">
                        <i style={{ background: s.color }} aria-hidden />
                        {s.name}
                      </span>
                    </td>
                    <td className="tkp-muted">{summarize(s.conditions)}</td>
                    {showUsers ? (
                      <td className="page-impact-sessions">
                        <SegmentUsers segment={s} />
                      </td>
                    ) : null}
                    <td>
                      <Pill tone={s.status === "active" ? "good" : "plain"}>{s.status === "active" ? "Active" : "Draft"}</Pill>
                    </td>
                    <td>
                      <span className="tkp-row-actions">
                        <button type="button" className="tkp-link-button" onClick={() => edit(s)}>
                          Edit
                        </button>
                        <button type="button" className="tkp-link-button tkp-plain" onClick={() => duplicate(s)} disabled={busy}>
                          Duplicate
                        </button>
                        <button type="button" className="tkp-link-button tkp-danger" onClick={() => setConfirming(s)} disabled={busy}>
                          Delete
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ReportCard>

      {confirming ? (
        <ConfirmDelete segment={confirming} busy={busy} onCancel={() => setConfirming(null)} onConfirm={() => remove(confirming)} />
      ) : null}
    </main>
  );
}

function SegmentUsers({ segment }: { segment: SegmentRecord }) {
  const [users, setUsers] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    estimateAudience(segment.conditions)
      .then((e) => {
        if (live) setUsers(e.users);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [segment.conditions]);
  return <>{users == null ? "—" : users.toLocaleString("en-US")}</>;
}

function ConfirmDelete({ segment, busy, onCancel, onConfirm }: { segment: SegmentRecord; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="tkp-modal-backdrop" onClick={onCancel}>
      <div className="tkp-modal" role="dialog" aria-modal="true" aria-labelledby="tkp-del-title" onClick={(e) => e.stopPropagation()}>
        <h3 id="tkp-del-title">Delete “{segment.name}”?</h3>
        <p>It will be removed from every report’s Segment filter. Reports using it go back to All users.</p>
        <div className="tkp-modal-actions">
          <button type="button" className="secondary-button" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="primary-button tkp-danger-button" ref={confirmRef} onClick={onConfirm} disabled={busy}>
            {busy ? "Deleting…" : "Delete segment"}
          </button>
        </div>
      </div>
    </div>
  );
}
