import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { generateAndAwaitReport } from "../api/reportGenerator";
import { fetchSegments } from "../api/segments";
import { SourceTrafficOverview } from "../components/attribution/SourceTrafficOverview";
import { TopEntryPointsTable } from "../components/attribution/TopEntryPointsTable";
import { TopExitPointsTable } from "../components/attribution/TopExitPointsTable";
import { OverviewMetrics } from "../components/dashboard/OverviewMetrics";
import { CardLoader } from "../components/ui/CardLoader";
import { FilterDropdown } from "../components/ui/FilterDropdown";
import { DateRangePicker } from "../components/DateRangePicker";
import { useActiveProject } from "../context/ActiveProjectContext";
import { useDateRange } from "../context/DateRangeContext";
import { useDashboardSummary } from "../hooks/useDashboardSummary";
import type {
  EntryPointsReportResponse,
  ExitPointsReportResponse,
  SegmentRecord,
  SourceTrafficReportResponse,
  SourceTrafficRow
} from "../types";
import { formatNumber } from "../utils/format";
import { formatDateRangeLabel, getDefaultDateRange, type DateRange } from "../utils/dateRange";
import { PREVIEW_SCREENS } from "../preview/flag";
import { channelHref } from "../preview/links";

function toSegmentId(value: string): number | null {
  return value ? Number(value) : null;
}

function formatUpdated(value: Date): string {
  const formatted = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "UTC"
  }).format(value);

  return `${formatted} UTC`;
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

function csvCell(value: unknown): string {
  const text = value == null ? "" : String(value);
  if (/[",\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

function downloadCsv(filename: string, sections: Array<{ title: string; rows: unknown[][] }>): void {
  const lines = sections.flatMap((section) => [section.title, ...section.rows.map((row) => row.map(csvCell).join(",")), ""]);
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function finiteNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function sumOptional(rows: SourceTrafficRow[], read: (row: SourceTrafficRow) => number | null | undefined): number | null {
  let total = 0;
  let found = false;
  for (const row of rows) {
    const value = finiteNumber(read(row));
    if (value == null) {
      continue;
    }
    total += value;
    found = true;
  }
  return found ? total : null;
}

function sourceKey(row: SourceTrafficRow): string {
  if (row.source && row.medium) {
    return `${row.source}_${row.medium}`.replace(/\s+/g, "_");
  }
  return row.label || row.source || "(direct)";
}

export function PerformanceDataPage() {
  const { activeProject, loading: activeProjectLoading } = useActiveProject();
  const { dateRange, setDateRange } = useDateRange();
  const navigate = useNavigate();
  const summary = useDashboardSummary(
    activeProject?.id ?? null,
    dateRange,
    !activeProjectLoading && Boolean(activeProject?.isConnected && activeProject?.goal)
  );

  const [activeSegments, setActiveSegments] = useState<SegmentRecord[]>([]);
  const [segmentId, setSegmentId] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const [sourceReport, setSourceReport] = useState<SourceTrafficReportResponse | null>(null);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [sourceProgressMessage, setSourceProgressMessage] = useState<string | null>(null);

  const [entryReport, setEntryReport] = useState<EntryPointsReportResponse | null>(null);
  const [entryLoading, setEntryLoading] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [entryProgressMessage, setEntryProgressMessage] = useState<string | null>(null);

  const [exitReport, setExitReport] = useState<ExitPointsReportResponse | null>(null);
  const [exitLoading, setExitLoading] = useState(false);
  const [exitError, setExitError] = useState<string | null>(null);
  const [exitProgressMessage, setExitProgressMessage] = useState<string | null>(null);

  const reportsEnabled = !activeProjectLoading && Boolean(activeProject?.isConnected && activeProject.goal);

  useEffect(() => {
    if (activeProjectLoading || !reportsEnabled) {
      setActiveSegments([]);
      return;
    }

    let isMounted = true;

    fetchSegments()
      .then((data) => {
        if (isMounted) {
          setActiveSegments(data.filter((segment) => segment.status === "active"));
        }
      })
      .catch(() => {
        if (isMounted) {
          setActiveSegments([]);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [reportsEnabled, activeProjectLoading, activeProject?.id]);

  useEffect(() => {
    if (activeProjectLoading) {
      return;
    }

    if (!reportsEnabled || !activeProject) {
      setSourceReport(null);
      setSourceError(null);
      setSourceLoading(false);
      setSourceProgressMessage(null);
      return;
    }

    let isMounted = true;
    const controller = new AbortController();
    setSourceLoading(true);
    setSourceError(null);
    setSourceReport(null);
    setSourceProgressMessage(null);

    generateAndAwaitReport<SourceTrafficReportResponse>(
      { slug: "source-traffic" },
      activeProject.id,
      {
        start: dateRange.start,
        end: dateRange.end,
        rankBy: "unique_views",
        segmentId: toSegmentId(segmentId)
      },
      {
        signal: controller.signal,
        onProgress: (status) => {
          if (isMounted) {
            setSourceProgressMessage(
              status.status === "completed" || status.status === "failed"
                ? null
                : `Generating report… ${status.progress_percentage}%`
            );
          }
        }
      }
    )
      .then((data) => {
        if (isMounted) {
          setSourceReport(data);
          setLastUpdated(new Date());
        }
      })
      .catch((requestError: unknown) => {
        const isAbort = requestError instanceof DOMException && requestError.name === "AbortError";
        if (isMounted && !isAbort) {
          setSourceError(requestError instanceof Error ? requestError.message : "Unable to load source traffic report.");
        }
      })
      .finally(() => {
        if (isMounted) {
          setSourceLoading(false);
          setSourceProgressMessage(null);
        }
      });

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [reportsEnabled, activeProjectLoading, activeProject?.id, dateRange, segmentId]);

  useEffect(() => {
    if (activeProjectLoading) {
      return;
    }

    if (!reportsEnabled || !activeProject) {
      setEntryReport(null);
      setEntryError(null);
      setEntryLoading(false);
      setEntryProgressMessage(null);
      return;
    }

    let isMounted = true;
    const controller = new AbortController();
    setEntryLoading(true);
    setEntryError(null);
    setEntryReport(null);
    setEntryProgressMessage(null);

    generateAndAwaitReport<EntryPointsReportResponse>(
      { slug: "top-entry-points-to-conversion" },
      activeProject.id,
      {
        start: dateRange.start,
        end: dateRange.end,
        rankBy: "sessions",
        segmentId: toSegmentId(segmentId)
      },
      {
        signal: controller.signal,
        onProgress: (status) => {
          if (isMounted) {
            setEntryProgressMessage(
              status.status === "completed" || status.status === "failed"
                ? null
                : `Generating report… ${status.progress_percentage}%`
            );
          }
        }
      }
    )
      .then((data) => {
        if (isMounted) {
          setEntryReport(data);
          setLastUpdated(new Date());
        }
      })
      .catch((requestError: unknown) => {
        const isAbort = requestError instanceof DOMException && requestError.name === "AbortError";
        if (isMounted && !isAbort) {
          setEntryError(requestError instanceof Error ? requestError.message : "Unable to load entry points report.");
        }
      })
      .finally(() => {
        if (isMounted) {
          setEntryLoading(false);
          setEntryProgressMessage(null);
        }
      });

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [reportsEnabled, activeProjectLoading, activeProject?.id, dateRange, segmentId]);

  useEffect(() => {
    if (activeProjectLoading) {
      return;
    }

    if (!reportsEnabled || !activeProject) {
      setExitReport(null);
      setExitError(null);
      setExitLoading(false);
      setExitProgressMessage(null);
      return;
    }

    let isMounted = true;
    const controller = new AbortController();
    setExitLoading(true);
    setExitError(null);
    setExitReport(null);
    setExitProgressMessage(null);

    generateAndAwaitReport<ExitPointsReportResponse>(
      { slug: "exit-report-from-conversion-path" },
      activeProject.id,
      {
        start: dateRange.start,
        end: dateRange.end,
        segmentId: toSegmentId(segmentId)
      },
      {
        signal: controller.signal,
        onProgress: (status) => {
          if (isMounted) {
            setExitProgressMessage(
              status.status === "completed" || status.status === "failed"
                ? null
                : `Generating report… ${status.progress_percentage}%`
            );
          }
        }
      }
    )
      .then((data) => {
        if (isMounted) {
          setExitReport(data);
          setLastUpdated(new Date());
        }
      })
      .catch((requestError: unknown) => {
        const isAbort = requestError instanceof DOMException && requestError.name === "AbortError";
        if (isMounted && !isAbort) {
          setExitError(requestError instanceof Error ? requestError.message : "Unable to load exit points report.");
        }
      })
      .finally(() => {
        if (isMounted) {
          setExitLoading(false);
          setExitProgressMessage(null);
        }
      });

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [reportsEnabled, activeProjectLoading, activeProject?.id, dateRange, segmentId]);

  if (activeProjectLoading) {
    return (
      <section className="state-card dashboard-state">
        <h1>Loading performance data</h1>
        <p>Fetching data for the current project…</p>
      </section>
    );
  }

  if (!activeProject) {
    return (
      <section className="state-card dashboard-state">
        <h1>No project selected</h1>
        <p>Create or select a project to view performance data.</p>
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
        <p>Set a conversion goal for <strong>{activeProject.name}</strong> to view performance data.</p>
        <Link className="primary-button" to="/dashboard/projects">
          Configure goal
        </Link>
      </section>
    );
  }

  const sessionTotal = sourceReport
    ? finiteNumber(sourceReport.totalGoalBoundSessions) ?? sumOptional(sourceReport.rows, (row) => row.goalBoundSessions)
    : null;
  const topSource = sourceReport?.rows.length
    ? sourceReport.rows.reduce((best, row) => (row.sessions > best.sessions ? row : best))
    : null;
  const topSourceCount = topSource ? (finiteNumber(topSource.goalBoundSessions) ?? topSource.sessions) : null;
  const topSourceShare =
    topSourceCount != null && sessionTotal != null && sessionTotal > 0 ? Math.round((topSourceCount / sessionTotal) * 100) : null;
  const canExport = Boolean(sourceReport || entryReport || exitReport);

  function resetFilters() {
    setDateRange(getDefaultDateRange());
    setSegmentId("");
  }

  function exportReports() {
    const sections: Array<{ title: string; rows: unknown[][] }> = [];

    if (sourceReport) {
      sections.push({
        title: "Source traffic overview",
        rows: [
          ["Source", "Sessions", "Goal-bound sessions", "Bounce rate", "Engagement rate", "Conversions", "vs prior"],
          ...sourceReport.rows.map((row) => [
            row.label,
            row.sessions,
            row.goalBoundSessions,
            row.bounceRate,
            row.engagementRate,
            row.conversions,
            row.conversionChangePercent
          ])
        ]
      });
    }

    if (entryReport) {
      sections.push({
        title: "Top entry points",
        rows: [
          ["Rank", "Landing page", "Sessions", "Goal-bound", "Top source", "Traffic vs prior", "CVR to goal"],
          ...entryReport.rows.map((row) => [
            row.rank,
            row.pageName,
            row.sessions,
            row.goalBoundSessions,
            row.topSources.map((source) => source.source || source.label).join(", "),
            row.trafficChangePercent,
            row.cvrToGoal
          ])
        ]
      });
    }

    if (exitReport) {
      sections.push({
        title: "Exit points",
        rows: [
          ["Rank", "Page", "Sessions", "Exits", "Exit rate", "Exit rate vs prior", "Top source"],
          ...exitReport.rows.map((row) => [
            row.rank,
            row.pageName,
            row.sessions,
            row.exits,
            row.exitRate,
            row.exitRateChangePoints,
            row.topSources[0] ? row.topSources[0].source || row.topSources[0].label : ""
          ])
        ]
      });
    }

    if (sections.length > 0) {
      downloadCsv("performance-data.csv", sections);
    }
  }

  function showSourceDetail() {
    if (PREVIEW_SCREENS && topSource) {
      navigate(channelHref(topSource.source, topSource.medium));
      return;
    }
    document.getElementById("source-traffic")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <main className="dashboard-page attribution-page">
      <header className="dashboard-page-header overview-header">
        <div>
          <p className="overview-crumb">Reports / Performance data</p>
          <h1>Performance data</h1>
          <p className="overview-subtitle">
            Where goal-bound sessions come from, where they start, and where they drop off before {activeProject.goal.path}.
          </p>
        </div>
        <div className="journey-header-actions">
          {lastUpdated ? <span>Last updated {formatUpdated(lastUpdated)}</span> : null}
          {canExport ? (
            <button type="button" className="overview-export" onClick={exportReports}>
              <span aria-hidden>↓</span>
              Export
            </button>
          ) : null}
        </div>
      </header>

      <div className="overview-filters">
        <div className="overview-chip">
          <span className="overview-chip-copy">
            <span className="overview-chip-label">Goal set</span>
            <span className="overview-chip-value">{activeProject.goal.path}</span>
          </span>
          <span className="overview-chip-chevron" aria-hidden>
            ▾
          </span>
        </div>
        <div className="overview-chip overview-chip-date">
          <span className="overview-chip-copy">
            <span className="overview-chip-label">Date range</span>
            <DateRangePicker value={dateRange} onChange={setDateRange} formatLabel={formatChipRange} />
          </span>
        </div>
        <div className="overview-chip">
          <span className="overview-chip-copy">
            <span className="overview-chip-label">Compare to</span>
            <span className="overview-chip-value">Previous period</span>
          </span>
          <span className="overview-chip-chevron" aria-hidden>
            ▾
          </span>
        </div>
        <FilterDropdown
          appearance="chip"
          label="Segment"
          value={segmentId}
          onChange={setSegmentId}
          options={[
            { value: "", label: "All users" },
            ...activeSegments.map((segment) => ({
              value: String(segment.id),
              label: segment.name
            }))
          ]}
        />
        <button type="button" className="overview-reset" onClick={resetFilters}>
          Reset filters
        </button>
      </div>

      <OverviewMetrics summary={summary} variant="performance" />

      {topSource && topSourceShare != null ? (
        <div className="performance-insight">
          <strong>Insight</strong>
          <p>
            {sourceKey(topSource)} sends the most goal-bound sessions ({formatNumber(topSourceCount ?? 0)}, {topSourceShare}% of
            this result).
          </p>
          <button type="button" onClick={showSourceDetail}>
            See channel detail →
          </button>
        </div>
      ) : null}

      <section className="performance-report-section">
        {sourceLoading && !sourceReport ? (
          <section className="card entry-points-card entry-points-loading">
            <CardLoader
              message={sourceProgressMessage ?? "Loading source traffic overview"}
              subtitle={sourceProgressMessage ? "The custom model is generating your report…" : "Fetching data from BigQuery…"}
            />
          </section>
        ) : sourceError && !sourceReport ? (
          <section className="card entry-points-card entry-points-error">
            <h2>Report failed to load</h2>
            <p>{sourceError}</p>
          </section>
        ) : sourceReport ? (
          <SourceTrafficOverview data={sourceReport} />
        ) : null}
      </section>

      <section className="performance-report-section">
        {entryLoading && !entryReport ? (
          <section className="card entry-points-card entry-points-loading">
            <CardLoader
              message={entryProgressMessage ?? "Loading top entry points"}
              subtitle={entryProgressMessage ? "The custom model is generating your report…" : "Fetching data from BigQuery…"}
            />
          </section>
        ) : entryError && !entryReport ? (
          <section className="card entry-points-card entry-points-error">
            <h2>Report failed to load</h2>
            <p>{entryError}</p>
          </section>
        ) : entryReport ? (
          <TopEntryPointsTable data={entryReport} />
        ) : null}
      </section>

      <section className="performance-report-section">
        {exitLoading && !exitReport ? (
          <section className="card entry-points-card entry-points-loading">
            <CardLoader
              message={exitProgressMessage ?? "Loading top exit points"}
              subtitle={exitProgressMessage ? "The custom model is generating your report…" : "Fetching data from BigQuery…"}
            />
          </section>
        ) : exitError && !exitReport ? (
          <section className="card entry-points-card entry-points-error">
            <h2>Report failed to load</h2>
            <p>{exitError}</p>
          </section>
        ) : exitReport ? (
          <TopExitPointsTable data={exitReport} />
        ) : null}
      </section>
    </main>
  );
}
