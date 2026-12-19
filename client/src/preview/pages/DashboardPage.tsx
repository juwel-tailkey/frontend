import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import type { JourneyOverview } from "../../api/dashboardSummary";
import { useDateRange } from "../../context/DateRangeContext";
import type { BlockFlowResponse, ConvertingPathRow, ConvertingPathsReportResponse, PageImpactReportResponse } from "../../types";
import { formatNumber } from "../../utils/format";
import { AllPathsModal } from "../dashboard/AllPathsModal";
import { JourneyFlowCard } from "../dashboard/JourneyFlow";
import { downloadCsv, formatUpdated, type CsvSection } from "../exportCsv";
import { pageDetailHref } from "../links";
import {
  FilterBar,
  ImpactBadge,
  Insight,
  Kpi,
  PathChips,
  PreviewPage,
  ReportCard,
  ReportHeader,
  ScoreBar,
  SignedChange,
  SOURCE,
  usePaged
} from "../ui";
import { toSegmentId, useActiveSegments, useReport, type ReportState } from "../useReport";
import { useSummary } from "../useSummary";
import { CardLoader } from "../../components/ui/CardLoader";

/*
 * Journey overview in the prototype's design. Same requests as the current
 * dashboard; with a segment chosen, the summary and top paths get it too:
 *   POST /api/dashboard-summary {project_id, start, end, segmentId?} → headline numbers
 *   page-impact-report {start, end, segmentId}                   → insight + page impact
 *   top-converting-paths {start, end, segmentId?}                → top paths
 *   block-view {start, end, segmentId, sourceChannel?}           → journey flow
 *   GET /api/segments (active only)                              → Segment filter
 * Export downloads the same CSV (journey-overview.csv).
 */

export function PreviewDashboardPage() {
  return <PreviewPage>{(project) => <JourneyOverviewReport projectId={project.id} goalPath={project.goal.path} />}</PreviewPage>;
}

const finite = (value: number | null | undefined): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

/**
 * The model service's rate units aren't fixed in the contract. Read the change
 * in the same unit as the rate: a rate of 1 or less is a fraction (0.034), so
 * both are multiplied by 100; otherwise both are already percentages (3.4).
 */
function rateAndChange(overview: JourneyOverview | null): { rate: number | null; change: number | null } {
  const rate = finite(overview?.conversionRate);
  const change = finite(overview?.conversionRateChangePoints);
  if (rate == null) {
    return { rate: null, change: change == null ? null : Math.abs(change) <= 1 ? change * 100 : change };
  }
  const scale = rate <= 1 ? 100 : 1;
  return { rate: rate * scale, change: change == null ? null : change * scale };
}

const oneOrTwo = (value: number) => (Math.abs(value) < 0.1 && value !== 0 ? 2 : 1);

function JourneyOverviewReport({ projectId, goalPath }: { projectId: number; goalPath: string }) {
  const { dateRange } = useDateRange();
  const [segmentId, setSegmentId] = useState("");
  const [sourceChannel, setSourceChannel] = useState("");
  const [pathFilter, setPathFilter] = useState<ConvertingPathRow | null>(null);
  const [showAllPaths, setShowAllPaths] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const segments = useActiveSegments(true, projectId);
  const segment = toSegmentId(segmentId);
  const summary = useSummary(projectId, dateRange, segment);
  const impact = useReport<PageImpactReportResponse>("page-impact-report", projectId, { start: dateRange.start, end: dateRange.end, segmentId: segment });
  const paths = useReport<ConvertingPathsReportResponse>(
    "top-converting-paths",
    projectId,
    segment != null ? { start: dateRange.start, end: dateRange.end, segmentId: segment } : { start: dateRange.start, end: dateRange.end }
  );
  const block = useReport<BlockFlowResponse>("block-view", projectId, {
    start: dateRange.start,
    end: dateRange.end,
    segmentId: segment,
    sourceChannel: sourceChannel || undefined
  });

  // "Last updated": when the newest loaded report was produced (generatedAt), else when it loaded.
  useEffect(() => {
    const loaded = [impact.data, paths.data, block.data].filter(Boolean) as Array<{ generatedAt?: string }>;
    if (loaded.length === 0) return;
    const times = loaded.map((d) => (d.generatedAt ? Date.parse(d.generatedAt) : NaN)).filter((t) => Number.isFinite(t));
    setLastUpdated(times.length > 0 ? new Date(Math.max(...times)) : new Date());
  }, [impact.data, paths.data, block.data]);
  useEffect(() => setPathFilter(null), [paths.data]);

  const overview = summary?.journeyOverview ?? null;
  const { rate, change: rateChange } = rateAndChange(overview);
  const touchChange = finite(overview?.avgTouchpointsChange);
  const daysChange = finite(overview?.medianDaysChange);
  const touch = finite(overview?.avgTouchpointsToConvert);
  const days = finite(overview?.medianDaysToConvert);
  const conversions = finite(overview?.conversions);

  const impactRows = useMemo(() => [...(impact.data?.rows ?? [])].sort((a, b) => b.removalEffect - a.removalEffect), [impact.data]);
  const top = impactRows[0] ?? null;
  const canExport = Boolean(paths.data || block.data || impact.data);

  function exportReports() {
    const sections: CsvSection[] = [];
    if (paths.data) {
      sections.push({
        title: "Top converting paths",
        rows: [
          ["Rank", "Path", "Conversions", "Share", "Conversion change percent"],
          ...paths.data.rows.map((row) => [row.rank, row.nodes.map((n) => n.label).join(" > "), row.conversions, row.share, row.conversionChangePercent])
        ]
      });
    }
    if (block.data) {
      sections.push({
        title: "Journey flow",
        rows: [
          ["Step", "Page", "Sessions", "CTR", "Impact", "Content block"],
          ...block.data.nodes.map((n) => [n.step, n.page, n.sessions, n.ctr, n.impact, n.contentBlock])
        ]
      });
    }
    if (impact.data) {
      sections.push({
        title: "Page impact",
        rows: [
          ["Rank", "Page", "Removal effect", "Attribution value", "Impact", "Goal-bound sessions", "Impact change"],
          ...impact.data.rows.map((r) => [r.rank, r.pageName, r.removalEffect, r.attributionValue, r.impact, r.goalBoundSessions, r.impactChange])
        ]
      });
    }
    if (sections.length > 0) downloadCsv("journey-overview.csv", sections);
  }

  const impactChange = finite(top?.impactChange);

  return (
    <>
      <ReportHeader
        crumbs={[{ label: "Dashboard" }]}
        title="Journey overview"
        description="How goal-bound journeys move through your site, and which pages carry the most weight in converting."
        actions={
          <>
            {lastUpdated ? <span>Last updated {formatUpdated(lastUpdated)}</span> : null}
            {canExport ? (
              <button type="button" className="overview-export" onClick={exportReports}>
                <span aria-hidden>↓</span>
                Export
              </button>
            ) : null}
          </>
        }
      />

      <FilterBar
        goalPath={goalPath}
        segments={segments}
        segmentId={segmentId}
        onSegmentChange={setSegmentId}
        onReset={() => {
          setSegmentId("");
          setSourceChannel("");
          setPathFilter(null);
        }}
      />


      <div className="overview-metrics">
        <Kpi label="Conversions" value={conversions == null ? "—" : formatNumber(conversions)} change={{ value: finite(overview?.conversionChangePercent), suffix: "%", digits: 1 }} note="vs previous period" />
        <Kpi label="Conversion rate" value={rate == null ? "—" : `${rate.toFixed(2)}%`} change={{ value: rateChange, suffix: " pts", digits: 2 }} note="vs previous period" />
        <Kpi
          label="Avg. touchpoints to convert"
          value={touch == null ? "—" : touch.toFixed(Number.isInteger(touch) ? 0 : 1)}
          change={{ value: touchChange, suffix: "", digits: touchChange == null ? 1 : oneOrTwo(touchChange), lowerIsBetter: true }}
          note={touchChange == null || touchChange === 0 ? "vs previous period" : touchChange < 0 ? "fewer than previous period" : "more than previous period"}
        />
        <Kpi
          label="Median time to convert"
          value={days == null ? "—" : `${days.toFixed(Number.isInteger(days) ? 0 : 1)} days`}
          change={{ value: daysChange, suffix: " days", digits: daysChange == null ? 1 : oneOrTwo(daysChange), lowerIsBetter: true }}
          note={daysChange == null || daysChange === 0 ? "vs previous period" : daysChange < 0 ? "faster than previous period" : "slower than previous period"}
        />
      </div>

      {top ? (
        <Insight
          action={
            <Link className="tkp-link" to={pageDetailHref(top.pageName)}>
              Open page detail →
            </Link>
          }
        >
          {top.pageName} has the highest removal effect ({top.removalEffect.toFixed(2)}): journeys that skip it rarely convert.
          {impactChange != null && impactChange !== 0
            ? ` Its impact ${impactChange > 0 ? "rose" : "fell"} ${Math.abs(impactChange).toFixed(2)} vs the previous period,`
            : ""}{" "}
          <span className="tkp-insight-em">
            {impactChange != null && impactChange !== 0 ? "so" : "So"} improving {top.pageName} is the biggest single lever right now.
          </span>
        </Insight>
      ) : null}

      <TopPathsCard
        state={paths}
        goalPath={goalPath}
        selected={pathFilter}
        onSelect={(row) => {
          setPathFilter((current) => (current?.rank === row.rank ? null : row));
          document.querySelector(".tkp-flow-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
        }}
        onViewAll={() => setShowAllPaths(true)}
      />

      <JourneyFlowCard
        state={block}
        goalPath={goalPath}
        sourceChannel={sourceChannel}
        onSourceChannelChange={setSourceChannel}
        path={pathFilter}
        onClearPath={() => setPathFilter(null)}
        filtered={Boolean(sourceChannel)}
      />

      <PageImpactCard state={impact} rows={impactRows} goalPath={goalPath} />

      {showAllPaths && paths.data ? (
        <AllPathsModal
          rows={paths.data.rows}
          goalPath={goalPath}
          onClose={() => setShowAllPaths(false)}
          onPick={(row) => {
            setShowAllPaths(false);
            setPathFilter(row);
            window.setTimeout(() => document.querySelector(".tkp-flow-card")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
          }}
        />
      ) : null}
    </>
  );
}

/* ---------- Top converting paths ---------- */

function TopPathsCard({
  state,
  goalPath,
  selected,
  onSelect,
  onViewAll
}: {
  state: ReportState<ConvertingPathsReportResponse>;
  goalPath: string;
  selected: ConvertingPathRow | null;
  onSelect: (row: ConvertingPathRow) => void;
  onViewAll: () => void;
}) {
  const rows = state.data?.rows ?? [];
  const paged = usePaged(rows, 4);
  const { reset } = paged;
  useEffect(() => reset(), [state.data]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <ReportCard
      title="Top converting paths"
      description={
        <>
          The journeys that most often end in a {goalPath} conversion this period.
          {" "}Click a path to follow it in the journey flow.
        </>
      }
      actions={
        <div className="tkp-legend tkp-path-legend">
          <span>
            <i className="is-entry" />
            Entry source
          </span>
          <span>
            <i className="is-page" />
            Page
          </span>
          <span>
            <i className="is-goal" />
            Goal
          </span>
        </div>
      }
      source={`${SOURCE} · Share = path conversions ÷ all conversions in this result`}
      footer={
        state.data ? (
          <div className="tkp-foot-actions">
            {rows.length > 0 ? (
              <button type="button" className="tkp-link-button" onClick={onViewAll}>
                View all paths →
              </button>
            ) : null}
            {paged.pager}
          </div>
        ) : undefined
      }
    >
      {state.data ? (
        rows.length === 0 ? (
          <p className="tkp-empty">No converting paths found for the selected date range.</p>
        ) : (
          <div className="table-scroll">
            <table className="tkp-table tkp-paths-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Path</th>
                  <th className="page-impact-metric">Conversions</th>
                  <th className="page-impact-metric">Share</th>
                  <th className="page-impact-metric">vs prior</th>
                </tr>
              </thead>
              <tbody>
                {paged.visible.map((row) => (
                  <tr
                    key={row.rank}
                    className={`tkp-row-link${selected?.rank === row.rank ? " is-selected" : ""}`}
                    onClick={() => onSelect(row)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelect(row);
                      }
                    }}
                    tabIndex={0}
                    aria-pressed={selected?.rank === row.rank}
                    title="Follow this path in the journey flow"
                  >
                    <td>{row.rank}</td>
                    <td>
                      <PathChips nodes={row.nodes} />
                    </td>
                    <td className="page-impact-sessions">{formatNumber(row.conversions)}</td>
                    <td className="page-impact-sessions">{row.share == null ? "—" : `${Math.round(row.share)}%`}</td>
                    <td className="page-impact-change-cell">
                      <SignedChange value={row.conversionChangePercent} digits={1} suffix="%" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : state.error ? (
        <p className="tkp-error">Top converting paths failed to load: {state.error}</p>
      ) : (
        <CardLoader
          message={state.progress ?? "Loading converting paths"}
          subtitle={state.progress ? "The custom model is generating your report…" : "Fetching data from BigQuery…"}
        />
      )}
    </ReportCard>
  );
}

/* ---------- Page impact ---------- */

function PageImpactCard({
  state,
  rows,
  goalPath
}: {
  state: ReportState<PageImpactReportResponse>;
  rows: PageImpactReportResponse["rows"];
  goalPath: string;
}) {
  const navigate = useNavigate();
  const paged = usePaged(rows, 6);
  const { reset } = paged;
  useEffect(() => reset(), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const maxRemoval = Math.max(1, ...rows.map((r) => r.removalEffect));

  return (
    <ReportCard
      title="Page impact report"
      description={`How much each page contributes to ${goalPath} conversions, ranked by removal effect. Click a page for its detail view.`}
      actions={
        <Link className="tkp-outline-button" to="/dashboard/pages">
          View all pages
        </Link>
      }
      source={`${SOURCE} · Removal effect: how much conversions fall when journeys skip the page (0–1)`}
      footer={state.data && rows.length > 0 ? paged.pager : undefined}
    >
      {state.data ? (
        rows.length === 0 ? (
          <p className="tkp-empty">No page impact data found for the selected filters.</p>
        ) : (
          <div className="table-scroll page-impact-table-wrap">
            <table className="page-impact-table tkp-table tkp-table-wide">
              <thead>
                <tr>
                  <th className="page-impact-rank">#</th>
                  <th>Page</th>
                  <th>Removal effect</th>
                  <th>Attribution value</th>
                  <th>Impact</th>
                  <th className="page-impact-metric">Goal-bound sessions</th>
                  <th className="page-impact-metric">Impact vs prior</th>
                </tr>
              </thead>
              <tbody>
                {paged.visible.map((row, index) => (
                  <tr key={row.pageName} className="tkp-row-link" onClick={() => navigate(pageDetailHref(row.pageName))}>
                    <td className="page-impact-rank">{paged.offset + index + 1}</td>
                    <td className="page-impact-page" title={row.pageName}>
                      <Link to={pageDetailHref(row.pageName)} onClick={(e) => e.stopPropagation()}>
                        {row.pageName}
                      </Link>
                    </td>
                    <td>
                      <ScoreBar value={row.removalEffect} max={maxRemoval} />
                    </td>
                    <td>
                      <ScoreBar value={row.attributionValue} />
                    </td>
                    <td>
                      <ImpactBadge level={row.impact} />
                    </td>
                    <td className="page-impact-sessions">{formatNumber(row.goalBoundSessions ?? 0)}</td>
                    <td className="page-impact-change-cell">
                      <SignedChange value={row.impactChange} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : state.error ? (
        <p className="tkp-error">Page impact report failed to load: {state.error}</p>
      ) : (
        <CardLoader
          message={state.progress ?? "Loading page impact report"}
          subtitle={state.progress ? "The custom model is generating your report…" : "Fetching data from BigQuery…"}
        />
      )}
    </ReportCard>
  );
}
