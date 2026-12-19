import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { DateRangePicker } from "../components/DateRangePicker";
import { CardLoader } from "../components/ui/CardLoader";
import { FilterDropdown } from "../components/ui/FilterDropdown";
import { useActiveProject } from "../context/ActiveProjectContext";
import { useDateRange } from "../context/DateRangeContext";
import type { ActiveProjectSummary, ConvertingPathNode, PageImpactLevel, SegmentRecord } from "../types";
import { formatDateRangeLabel, getDefaultDateRange, type DateRange } from "../utils/dateRange";
import type { ReportState } from "./useReport";
import "./preview.css";

export const SOURCE = "Source: GA4 via BigQuery";

/* ---------- Page frame ---------- */

type ReadyProject = ActiveProjectSummary & { goal: NonNullable<ActiveProjectSummary["goal"]> };

/**
 * Handles the same project states as the dashboard (loading, no project, not
 * connected, no goal) and renders the report only once a goal is set.
 */
export function PreviewPage({ children }: { children: (project: ReadyProject) => ReactNode }) {
  const { activeProject, loading } = useActiveProject();

  if (loading) {
    return (
      <section className="state-card dashboard-state">
        <CardLoader message="Loading report" subtitle="Fetching data for the current project…" />
      </section>
    );
  }

  if (!activeProject) {
    return (
      <section className="state-card dashboard-state">
        <h1>No project selected</h1>
        <p>Create or select a project to view analytics.</p>
        <Link className="primary-button" to="/dashboard/projects">
          Go to projects
        </Link>
      </section>
    );
  }

  if (!activeProject.isConnected) {
    return (
      <section className="state-card dashboard-state">
        <h1>BigQuery not connected</h1>
        <p>
          Connect <strong>{activeProject.name}</strong> to BigQuery before viewing reports.
        </p>
        <Link className="primary-button" to={`/dashboard/projects/${activeProject.id}/edit`}>
          Connect BigQuery
        </Link>
      </section>
    );
  }

  if (!activeProject.goal) {
    return (
      <section className="state-card dashboard-state">
        <h1>Conversion goal not set</h1>
        <p>
          Set a conversion goal for <strong>{activeProject.name}</strong> to view this report.
        </p>
        <Link className="primary-button" to="/dashboard/projects">
          Configure goal
        </Link>
      </section>
    );
  }

  return <main className="dashboard-page tkp-page">{children(activeProject as ReadyProject)}</main>;
}

export function ReportHeader({
  crumbs,
  title,
  description,
  actions
}: {
  crumbs: Array<{ label: string; to?: string }>;
  title: string;
  description: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="dashboard-page-header overview-header">
      <div>
        <p className="overview-crumb tkp-crumbs">
          {crumbs.map((crumb, index) => (
            <span key={crumb.label}>
              {index > 0 ? <span className="tkp-crumb-sep">/</span> : null}
              {crumb.to ? <Link to={crumb.to}>{crumb.label}</Link> : crumb.label}
            </span>
          ))}
        </p>
        <h1 className="tkp-title">
          <span className="tkp-title-text">{title}</span>
          <span className="tkp-preview-pill" title="Built from the prototype. Switched off in production by default.">
            Preview
          </span>
        </h1>
        <p className="overview-subtitle">{description}</p>
      </div>
      {actions ? <div className="journey-header-actions">{actions}</div> : null}
    </header>
  );
}

function formatChipRange(range: DateRange): string {
  const start = new Date(`${range.start}T00:00:00`);
  const end = new Date(`${range.end}T00:00:00`);
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();

  if (!sameMonth) {
    return formatDateRangeLabel(range);
  }

  const monthYear = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" }).format(end);
  return `${start.getDate()} – ${end.getDate()} ${monthYear}`;
}

export function segmentOptions(segments: SegmentRecord[], allLabel = "All users") {
  return [
    { value: "", label: allLabel },
    ...segments.map((segment) => ({ value: String(segment.id), label: segment.name }))
  ];
}

/** Filter bar in the dashboard's style. The goal and comparison are fixed, as on the dashboard. */
export function FilterBar({
  goalPath,
  segments,
  segmentId,
  onSegmentChange,
  extra,
  onReset,
  showCompare = true
}: {
  goalPath: string;
  showCompare?: boolean;
  segments?: SegmentRecord[];
  segmentId?: string;
  onSegmentChange?: (value: string) => void;
  extra?: ReactNode;
  onReset?: () => void;
}) {
  const { dateRange, setDateRange } = useDateRange();

  return (
    <div className="overview-filters">
      <div className="overview-chip">
        <span className="overview-chip-copy">
          <span className="overview-chip-label">Goal set</span>
          <span className="overview-chip-value">{goalPath}</span>
        </span>
      </div>
      <div className="overview-chip overview-chip-date">
        <span className="overview-chip-copy">
          <span className="overview-chip-label">Date range</span>
          <DateRangePicker value={dateRange} onChange={setDateRange} formatLabel={formatChipRange} />
        </span>
      </div>
      {showCompare ? (
        <div className="overview-chip">
          <span className="overview-chip-copy">
            <span className="overview-chip-label">Compare to</span>
            <span className="overview-chip-value">Previous period</span>
          </span>
        </div>
      ) : null}
      {segments && onSegmentChange ? (
        <FilterDropdown
          appearance="chip"
          label="Segment"
          value={segmentId ?? ""}
          onChange={onSegmentChange}
          options={segmentOptions(segments)}
        />
      ) : null}
      {extra}
      <button
        type="button"
        className="overview-reset"
        onClick={() => {
          setDateRange(getDefaultDateRange());
          onReset?.();
        }}
      >
        Reset filters
      </button>
    </div>
  );
}

/* ---------- Headline numbers ---------- */

export type KpiChange = { value: number | null; suffix?: string; digits?: number; lowerIsBetter?: boolean };

export function Kpi({ label, value, note, change, compact }: { label: string; value: ReactNode; note?: ReactNode; change?: KpiChange; compact?: boolean }) {
  return (
    <article className="overview-metric tkp-kpi">
      <span>{label}</span>
      <strong className={compact ? "tkp-kpi-compact" : undefined} title={typeof value === "string" ? value : undefined}>
        {value}
      </strong>
      {change || note ? (
        <span className="overview-metric-meta">
          {change ? <ChangeChip {...change} /> : null}
          {note ? <span className="overview-metric-change-label">{note}</span> : null}
        </span>
      ) : null}
    </article>
  );
}

export function ChangeChip({ value, suffix = "%", digits = 1, lowerIsBetter }: KpiChange) {
  if (value == null || !Number.isFinite(value)) {
    return <span className="overview-metric-change flat">—</span>;
  }
  const improved = lowerIsBetter ? value < 0 : value > 0;
  const direction = value === 0 ? "flat" : improved ? "up" : "down";
  return (
    <span className={`overview-metric-change ${direction}`}>
      {value > 0 ? "+" : ""}
      {value.toFixed(digits)}
      {suffix}
    </span>
  );
}

export function Insight({ children, action }: { children: ReactNode; action?: ReactNode }) {
  if (action) {
    return (
      <div className="journey-insight tkp-insight-row">
        <strong>Insight</strong>
        <p>{children}</p>
        <span className="tkp-insight-action">{action}</span>
      </div>
    );
  }
  return (
    <p className="journey-insight">
      <strong>Insight</strong>
      {children}
    </p>
  );
}

/* ---------- Cards ---------- */

export function ReportCard({
  title,
  description,
  actions,
  source,
  footer,
  children,
  className
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  source?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card page-impact-card tkp-card${className ? ` ${className}` : ""}`}>
      <div className="page-impact-header">
        <div>
          <h2>{title}</h2>
          {description ? <p className="attribution-report-description">{description}</p> : null}
        </div>
        {actions ? <div className="tkp-card-actions">{actions}</div> : null}
      </div>
      {children}
      {source || footer ? (
        <footer className="page-impact-footer">
          {source ? <p>{source}</p> : <span />}
          {footer}
        </footer>
      ) : null}
    </section>
  );
}

/** Loading and error states for a card that depends on one or more reports. */
export function ReportGate<T>({
  state,
  label,
  children
}: {
  state: ReportState<T>;
  label: string;
  children: (data: T) => ReactNode;
}) {
  if (state.data) {
    return <>{children(state.data)}</>;
  }
  if (state.error) {
    return (
      <section className="card page-impact-card tkp-card">
        <h2>{label} failed to load</h2>
        <p>{state.error}</p>
      </section>
    );
  }
  return (
    <section className="card page-impact-card tkp-card">
      <CardLoader
        message={state.progress ?? `Loading ${label.toLowerCase()}`}
        subtitle={state.progress ? "The custom model is generating your report…" : "Fetching data from BigQuery…"}
      />
    </section>
  );
}

/**
 * Stands in for a section of the prototype that the back end can't feed yet.
 * Names the data it needs so the developers can see the gap on the page.
 */
export function NotYetAvailable({ title, description, needs }: { title: string; description: string; needs: string }) {
  return (
    <section className="card page-impact-card tkp-card tkp-missing">
      <div className="page-impact-header">
        <div>
          <h2>{title}</h2>
          <p className="attribution-report-description">{description}</p>
        </div>
        <span className="tkp-missing-pill">Needs back-end data</span>
      </div>
      <p className="tkp-missing-needs">
        <strong>Waiting on:</strong> {needs}
      </p>
    </section>
  );
}

/**
 * Shown above a screen whose figures are examples because the back end
 * doesn't produce them yet. `needs` names the report slug or endpoint.
 */
export function SampleBanner({ needs }: { needs: string }) {
  return (
    <div className="tkp-sample-banner" role="note">
      <span className="tkp-missing-pill">Sample data</span>
      <p>
        These are example figures. The back end doesn’t produce this yet; once <code>{needs}</code> exists, real data replaces them
        with no front-end change.
      </p>
    </div>
  );
}

export function Pill({ children, tone = "plain" }: { children: ReactNode; tone?: string }) {
  return <span className={`tkp-pill tone-${tone}`}>{children}</span>;
}

/* ---------- Table bits ---------- */

export const IMPACT_LABELS: Record<PageImpactLevel, string> = { high: "High", medium: "Medium", low: "Low" };

export function ScoreBar({ value, max = 1 }: { value: number; max?: number }) {
  const width = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="page-impact-meter">
      <div className="page-impact-meter-track">
        <span className="page-impact-meter-bar" style={{ width: `${width}%` }} />
      </div>
      <span className="page-impact-meter-value">{value.toFixed(2)}</span>
    </div>
  );
}

export function ImpactBadge({ level }: { level: PageImpactLevel }) {
  return <span className={`page-impact-badge ${level}`}>{IMPACT_LABELS[level]}</span>;
}

export function SignedChange({ value, digits = 2, suffix = "" }: { value: number | null | undefined; digits?: number; suffix?: string }) {
  if (value == null || !Number.isFinite(value)) {
    return <span className="page-impact-change flat">—</span>;
  }
  const tone = value > 0 ? "up" : value < 0 ? "down" : "flat";
  return (
    <span className={`page-impact-change ${tone}`}>
      {value > 0 ? "+" : ""}
      {value.toFixed(digits)}
      {suffix}
    </span>
  );
}

export function usePaged<T>(items: T[], size: number) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(page, pages - 1);
  const visible = useMemo(() => items.slice(current * size, current * size + size), [items, current, size]);
  return {
    visible,
    offset: current * size,
    pager: (
      <div className="page-impact-pager">
        <span>
          {items.length === 0 ? 0 : current * size + 1}–{Math.min(items.length, current * size + size)} of {items.length}
        </span>
        <button type="button" onClick={() => setPage(current - 1)} disabled={current === 0} aria-label="Previous page">
          ‹
        </button>
        <button type="button" onClick={() => setPage(current + 1)} disabled={current >= pages - 1} aria-label="Next page">
          ›
        </button>
      </div>
    ),
    reset: () => setPage(0)
  };
}

export function PathChips({ nodes }: { nodes: ConvertingPathNode[] }) {
  return (
    <div className="converting-paths-flow">
      {nodes.map((node, index) => (
        <span key={`${index}-${node.label}`} className="converting-paths-step">
          <span className={`path-node ${node.type}`} title={node.label}>
            {node.label}
          </span>
          {index < nodes.length - 1 ? <span className="converting-paths-chevron">›</span> : null}
        </span>
      ))}
    </div>
  );
}

/** Horizontal share bar used in "came from / went next" style lists. */
export function ShareRow({ label, share, tone = "blue" }: { label: string; share: number; tone?: "blue" | "red" }) {
  return (
    <div className="tkp-share-row">
      <span className="tkp-share-label" title={label}>
        {label}
      </span>
      <span className="tkp-share-bar">
        <i className={tone === "red" ? "is-red" : undefined} style={{ width: `${Math.max(2, Math.min(100, share * 100))}%` }} />
      </span>
      <b>{Math.round(share * 100)}%</b>
    </div>
  );
}
