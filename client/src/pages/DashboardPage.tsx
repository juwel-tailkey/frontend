import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { generateAndAwaitReport } from "../api/reportGenerator";
import { fetchSegments } from "../api/segments";
import { BlockView } from "../components/attribution/BlockView";
import { PageImpactTable } from "../components/attribution/PageImpactTable";
import { TopConvertingPaths } from "../components/attribution/TopConvertingPaths";
import { CardLoader } from "../components/ui/CardLoader";
import { FilterDropdown } from "../components/ui/FilterDropdown";
import { DateRangePicker } from "../components/DateRangePicker";
import { useActiveProject } from "../context/ActiveProjectContext";
import { useDateRange } from "../context/DateRangeContext";
import type {
  BlockFlowResponse,
  ConvertingPathsReportResponse,
  PageImpactReportResponse,
  PageImpactRow,
  SegmentRecord
} from "../types";
import { formatNumber } from "../utils/format";
import { formatDateRangeLabel, getDefaultDateRange, type DateRange } from "../utils/dateRange";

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
  const lines = sections.flatMap((section) => [
    section.title,
    ...section.rows.map((row) => row.map(csvCell).join(",")),
    ""
  ]);
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function topRemovalRow(rows: PageImpactRow[]): PageImpactRow | null {
  if (rows.length === 0) {
    return null;
  }
  return [...rows].sort((a, b) => b.removalEffect - a.removalEffect)[0];
}

export function DashboardPage() {
  const { activeProject, loading: activeProjectLoading } = useActiveProject();
  const { dateRange, setDateRange } = useDateRange();

  const [activeSegments, setActiveSegments] = useState<SegmentRecord[]>([]);
  const [segmentId, setSegmentId] = useState("");
  const [impactReport, setImpactReport] = useState<PageImpactReportResponse | null>(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactError, setImpactError] = useState<string | null>(null);
  const [impactProgressMessage, setImpactProgressMessage] = useState<string | null>(null);

  const [pathsReport, setPathsReport] = useState<ConvertingPathsReportResponse | null>(null);
  const [pathsLoading, setPathsLoading] = useState(false);
  const [pathsError, setPathsError] = useState<string | null>(null);
  const [pathsProgressMessage, setPathsProgressMessage] = useState<string | null>(null);

  const [blockSourceChannel, setBlockSourceChannel] = useState("");
  const [blockReport, setBlockReport] = useState<BlockFlowResponse | null>(null);
  const [blockLoading, setBlockLoading] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);
  const [blockProgressMessage, setBlockProgressMessage] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const impactEnabled = !activeProjectLoading && Boolean(activeProject?.isConnected && activeProject.goal);

  useEffect(() => {
    if (activeProjectLoading || !impactEnabled) {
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
  }, [impactEnabled, activeProjectLoading, activeProject?.id]);

  useEffect(() => {
    if (activeProjectLoading) {
      return;
    }

    if (!impactEnabled || !activeProject) {
      setImpactReport(null);
      setImpactError(null);
      setImpactLoading(false);
      setImpactProgressMessage(null);
      return;
    }

    let isMounted = true;
    const controller = new AbortController();
    setImpactLoading(true);
    setImpactError(null);
    setImpactReport(null);
    setImpactProgressMessage(null);

    generateAndAwaitReport<PageImpactReportResponse>(
      { slug: "page-impact-report" },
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
            setImpactProgressMessage(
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
          setImpactReport(data);
          setLastUpdated(new Date());
        }
      })
      .catch((requestError: unknown) => {
        const isAbort = requestError instanceof DOMException && requestError.name === "AbortError";
        if (isMounted && !isAbort) {
          setImpactError(requestError instanceof Error ? requestError.message : "Unable to load page impact.");
        }
      })
      .finally(() => {
        if (isMounted) {
          setImpactLoading(false);
          setImpactProgressMessage(null);
        }
      });

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [impactEnabled, activeProjectLoading, activeProject?.id, dateRange, segmentId]);

  useEffect(() => {
    if (activeProjectLoading) {
      return;
    }

    if (!impactEnabled || !activeProject) {
      setPathsReport(null);
      setPathsError(null);
      setPathsLoading(false);
      setPathsProgressMessage(null);
      return;
    }

    let isMounted = true;
    const controller = new AbortController();
    setPathsLoading(true);
    setPathsError(null);
    setPathsReport(null);
    setPathsProgressMessage(null);

    generateAndAwaitReport<ConvertingPathsReportResponse>(
      { slug: "top-converting-paths" },
      activeProject.id,
      {
        start: dateRange.start,
        end: dateRange.end
      },
      {
        signal: controller.signal,
        onProgress: (status) => {
          if (isMounted) {
            setPathsProgressMessage(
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
          setPathsReport(data);
          setLastUpdated(new Date());
        }
      })
      .catch((requestError: unknown) => {
        const isAbort = requestError instanceof DOMException && requestError.name === "AbortError";
        if (isMounted && !isAbort) {
          setPathsError(requestError instanceof Error ? requestError.message : "Unable to load converting paths.");
        }
      })
      .finally(() => {
        if (isMounted) {
          setPathsLoading(false);
          setPathsProgressMessage(null);
        }
      });

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [impactEnabled, activeProjectLoading, activeProject?.id, dateRange]);

  useEffect(() => {
    if (activeProjectLoading) {
      return;
    }

    if (!impactEnabled || !activeProject) {
      setBlockReport(null);
      setBlockError(null);
      setBlockLoading(false);
      setBlockProgressMessage(null);
      return;
    }

    let isMounted = true;
    const controller = new AbortController();
    setBlockLoading(true);
    setBlockError(null);
    setBlockReport(null);
    setBlockProgressMessage(null);

    generateAndAwaitReport<BlockFlowResponse>(
      { slug: "block-view" },
      activeProject.id,
      {
        start: dateRange.start,
        end: dateRange.end,
        segmentId: toSegmentId(segmentId),
        sourceChannel: blockSourceChannel || undefined
      },
      {
        signal: controller.signal,
        onProgress: (status) => {
          if (isMounted) {
            setBlockProgressMessage(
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
          setBlockReport(data);
          setLastUpdated(new Date());
        }
      })
      .catch((requestError: unknown) => {
        const isAbort = requestError instanceof DOMException && requestError.name === "AbortError";
        if (isMounted && !isAbort) {
          setBlockError(requestError instanceof Error ? requestError.message : "Unable to load journey flow.");
        }
      })
      .finally(() => {
        if (isMounted) {
          setBlockLoading(false);
          setBlockProgressMessage(null);
        }
      });

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [impactEnabled, activeProjectLoading, activeProject?.id, dateRange, segmentId, blockSourceChannel]);

  if (activeProjectLoading) {
    return (
      <section className="state-card dashboard-state">
        <CardLoader
          message="Loading analytics dashboard"
          subtitle="Fetching data for the current project…"
        />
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

  const canExport = Boolean(pathsReport || blockReport || impactReport);
  const leadingImpact = impactReport ? topRemovalRow(impactReport.rows) : null;
  const sourceSessions = blockReport
    ? blockReport.sources.reduce((sum, source) => sum + (Number.isFinite(source.sessions) ? source.sessions : 0), 0)
    : null;
  const topSource = blockReport?.sources.length
    ? blockReport.sources.reduce((best, source) => (source.sessions > best.sessions ? source : best))
    : null;
  const topSourceShare =
    topSource && sourceSessions && sourceSessions > 0 ? Math.round((topSource.sessions / sourceSessions) * 100) : null;

  function resetFilters() {
    setDateRange(getDefaultDateRange());
    setSegmentId("");
    setBlockSourceChannel("");
  }

  function exportReports() {
    const sections: Array<{ title: string; rows: unknown[][] }> = [];

    if (pathsReport) {
      sections.push({
        title: "Top converting paths",
        rows: [
          ["Rank", "Path", "Conversions", "Share", "Conversion change percent"],
          ...pathsReport.rows.map((row) => [
            row.rank,
            row.nodes.map((node) => node.label).join(" > "),
            row.conversions,
            row.share,
            row.conversionChangePercent
          ])
        ]
      });
    }

    if (blockReport) {
      sections.push({
        title: "Journey flow",
        rows: [
          ["Step", "Page", "Sessions", "CTR", "Impact", "Content block"],
          ...blockReport.nodes.map((node) => [
            node.step,
            node.page,
            node.sessions,
            node.ctr,
            node.impact,
            node.contentBlock
          ])
        ]
      });
    }

    if (impactReport) {
      sections.push({
        title: "Page impact",
        rows: [
          ["Rank", "Page", "Removal effect", "Attribution value", "Impact", "Goal-bound sessions", "Impact change"],
          ...impactReport.rows.map((row) => [
            row.rank,
            row.pageName,
            row.removalEffect,
            row.attributionValue,
            row.impact,
            row.goalBoundSessions,
            row.impactChange
          ])
        ]
      });
    }

    if (sections.length > 0) {
      downloadCsv("journey-overview.csv", sections);
    }
  }

  return (
    <main className="dashboard-page">
      <header className="dashboard-page-header overview-header">
        <div>
          <p className="overview-crumb">Reports / Performance data</p>
          <h1>Performance data</h1>
          <p className="overview-subtitle">
            Where goal-bound sessions come from, where they start, and where they drop off before{" "}
            {activeProject.goal?.path ?? "the goal"}.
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

      {!activeProject.goal ? (
        <section className="card entry-points-card entry-points-error">
          <h2>Conversion goal not set</h2>
          <p>
            Set a conversion goal for <strong>{activeProject.name}</strong> to view journey reports.
          </p>
          <Link className="primary-button" to="/dashboard/projects">
            Configure goal
          </Link>
        </section>
      ) : (
        <>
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

          <div className="overview-metrics">
            <article className="overview-metric">
              <span>Goal-bound sessions</span>
              <strong>{sourceSessions == null ? "—" : formatNumber(sourceSessions)}</strong>
            </article>
            <article className="overview-metric">
              <span>Conversions</span>
              <strong>—</strong>
            </article>
            <article className="overview-metric">
              <span>Conversion rate</span>
              <strong>
                {blockReport && Number.isFinite(blockReport.goalConversionRate)
                  ? `${(blockReport.goalConversionRate * 100).toFixed(2)}%`
                  : "—"}
              </strong>
            </article>
            <article className="overview-metric">
              <span>Top converting channel</span>
              <strong className="overview-metric-channel">{topSource?.label ?? "—"}</strong>
              {topSourceShare != null ? (
                <small>{topSourceShare}% of source sessions</small>
              ) : null}
            </article>
          </div>

          {leadingImpact ? (
            <p className="journey-insight">
              <strong>Insight</strong>
              {leadingImpact.pageName} has the highest removal effect ({leadingImpact.removalEffect.toFixed(2)}):
              journeys that skip it rarely convert.
            </p>
          ) : null}

          <section className="performance-report-section">
            {pathsLoading && !pathsReport ? (
              <section className="card converting-paths-card">
                <CardLoader
                  message={pathsProgressMessage ?? "Loading converting paths"}
                  subtitle={pathsProgressMessage ? "The custom model is generating your report…" : "Fetching data from BigQuery…"}
                />
              </section>
            ) : pathsError && !pathsReport ? (
              <section className="card converting-paths-card">
                <h2>Top Converting Paths failed to load</h2>
                <p>{pathsError}</p>
              </section>
            ) : pathsReport ? (
              <TopConvertingPaths data={pathsReport} />
            ) : null}
          </section>

          <section className="performance-report-section">
            {blockLoading && !blockReport ? (
              <section className="card block-view-card">
                <CardLoader
                  message={blockProgressMessage ?? "Loading journey flow"}
                  subtitle={blockProgressMessage ? "The custom model is generating your report…" : "Fetching data from BigQuery…"}
                />
              </section>
            ) : blockError && !blockReport ? (
              <section className="card block-view-card">
                <h2>Journey Flow failed to load</h2>
                <p>{blockError}</p>
              </section>
            ) : blockReport ? (
              <BlockView
                data={blockReport}
                sourceChannel={blockSourceChannel}
                onSourceChannelChange={setBlockSourceChannel}
              />
            ) : null}
          </section>

          <section className="performance-report-section">
            {impactLoading && !impactReport ? (
              <section className="card entry-points-card entry-points-loading">
                <CardLoader
                  message={impactProgressMessage ?? "Loading page impact report"}
                  subtitle={impactProgressMessage ? "The custom model is generating your report…" : "Fetching data from BigQuery…"}
                />
              </section>
            ) : impactError && !impactReport ? (
              <section className="card entry-points-card entry-points-error">
                <h2>Report failed to load</h2>
                <p>{impactError}</p>
              </section>
            ) : impactReport ? (
              <PageImpactTable data={impactReport} />
            ) : null}
          </section>
        </>
      )}
    </main>
  );
}
