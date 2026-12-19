import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { FilterDropdown } from "../../components/ui/FilterDropdown";
import { useDateRange } from "../../context/DateRangeContext";
import type { BlockFlowResponse, ExitPointsReportResponse, PageImpactReportResponse } from "../../types";
import { formatNumber } from "../../utils/format";
import { BlocksTable } from "../BlocksTable";
import { blocksForPage, neighboursOf } from "../flow";
import { toSegmentId, useActiveSegments, useReport } from "../useReport";
import {
  FilterBar,
  Insight,
  Kpi,
  NotYetAvailable,
  PreviewPage,
  ReportCard,
  ReportGate,
  ReportHeader,
  ShareRow,
  SOURCE
} from "../ui";

export function PageDetailPage() {
  return <PreviewPage>{(project) => <PageDetailReport projectId={project.id} goalPath={project.goal.path} />}</PreviewPage>;
}

function PageDetailReport({ projectId, goalPath }: { projectId: number; goalPath: string }) {
  const { dateRange } = useDateRange();
  const [params, setParams] = useSearchParams();
  const [segmentId, setSegmentId] = useState("");
  const segments = useActiveSegments(true, projectId);
  const segment = toSegmentId(segmentId);

  const impact = useReport<PageImpactReportResponse>("page-impact-report", projectId, {
    start: dateRange.start,
    end: dateRange.end,
    segmentId: segment
  });
  const flow = useReport<BlockFlowResponse>("block-view", projectId, {
    start: dateRange.start,
    end: dateRange.end,
    segmentId: segment
  });
  const exits = useReport<ExitPointsReportResponse>("exit-report-from-conversion-path", projectId, {
    start: dateRange.start,
    end: dateRange.end
  });

  const ranked = useMemo(
    () => [...(impact.data?.rows ?? [])].sort((a, b) => b.removalEffect - a.removalEffect),
    [impact.data]
  );
  const path = params.get("path") || ranked[0]?.pageName || "";

  return (
    <>
      <ReportHeader
        crumbs={[{ label: "Reports" }, { label: "Page level attribution", to: "/dashboard/pages" }, { label: path || "Page" }]}
        title={path || "Page detail"}
        description={`Every goal-bound journey that touched ${path || "this page"} in the selected dates, and what it contributes to ${goalPath}.`}
      />
      <FilterBar
        goalPath={goalPath}
        segments={segments}
        segmentId={segmentId}
        onSegmentChange={setSegmentId}
        onReset={() => setSegmentId("")}
        extra={
          ranked.length > 0 ? (
            <FilterDropdown
              appearance="chip"
              label="Page"
              value={path}
              onChange={(value) => setParams({ path: value })}
              options={ranked.map((row) => ({ value: row.pageName, label: row.pageName }))}
            />
          ) : null
        }
      />

      <ReportGate state={impact} label="Page impact">
        {(data) => {
          const row = ranked.find((item) => item.pageName === path) ?? null;
          if (!row) {
            return (
              <ReportCard title={path || "Page"} source={SOURCE}>
                <p className="tkp-empty">
                  {path} isn’t among the ranked pages for these dates. <Link to="/dashboard/pages">Choose another page</Link>.
                </p>
              </ReportCard>
            );
          }
          const rank = ranked.indexOf(row) + 1;
          const totalCredit = data.rows.reduce((sum, item) => sum + Math.max(0, item.attributionValue), 0);
          const share = totalCredit > 0 ? Math.max(0, row.attributionValue) / totalCredit : null;
          const exitRow = exits.data?.rows.find((item) => item.pageName === path) ?? null;
          const blocks = flow.data ? blocksForPage(flow.data, path) : [];
          const bestBlock = [...blocks].sort((a, b) => b.attributionValue - a.attributionValue)[0];

          return (
            <>
              <div className="overview-metrics">
                <Kpi label="Goal-bound sessions" value={formatNumber(row.goalBoundSessions ?? 0)} note="that touched this page" />
                <Kpi
                  label="Removal effect"
                  value={row.removalEffect.toFixed(2)}
                  change={{ value: row.impactChange, suffix: "", digits: 2 }}
                  note={rank === 1 ? `highest of ${ranked.length} pages` : `#${rank} of ${ranked.length} pages`}
                />
                <Kpi
                  label="Share of attribution credit"
                  value={share == null ? "—" : `${Math.round(share * 100)}%`}
                  note={`of all ${goalPath} credit`}
                />
                <Kpi
                  label={`Exit rate before ${goalPath}`}
                  value={exitRow?.exitRate == null ? "—" : `${exitRow.exitRate.toFixed(1)}%`}
                  change={exitRow ? { value: exitRow.exitRateChangePoints ?? null, suffix: " pts", digits: 1, lowerIsBetter: true } : undefined}
                  note={exitRow ? "vs previous period" : exits.loading ? "loading…" : "not among the top exit pages"}
                />
              </div>

              <Insight>
                {rank === 1
                  ? `Journeys that skip ${path} rarely reach ${goalPath}: it has the highest removal effect of any page.`
                  : `${path} ranks #${rank} of ${ranked.length} pages by removal effect.`}
                {bestBlock ? ` Its ${bestBlock.block} block earns the most of its credit, so start any test there.` : ""}
              </Insight>

              <div className="tkp-grid tkp-grid-21">
                <ReportCard
                  title={`Blocks on ${path}`}
                  description={`Which parts of ${path} carry its credit, from block events in the journey flow.`}
                  actions={
                    blocks.length > 0 ? (
                      <Link className="tkp-link" to={`/dashboard/block-level?path=${encodeURIComponent(path)}`}>
                        Open Block level attribution →
                      </Link>
                    ) : null
                  }
                  source={blocks.length > 0 ? `${SOURCE} · Values are session-weighted across journey steps` : undefined}
                >
                  {flow.loading ? (
                    <p className="tkp-empty">Loading block events…</p>
                  ) : blocks.length > 0 ? (
                    <BlocksTable blocks={blocks} limit={5} />
                  ) : (
                    <div className="tkp-empty-box">
                      <strong>No block events for this page</strong>
                      <p>When this page sends block events (CTA clicks, form starts, table views) they appear here.</p>
                    </div>
                  )}
                </ReportCard>

                <ReportCard
                  title={`Before and after ${path}`}
                  source={flow.data ? `${SOURCE} · Share of linked sessions in the journey flow` : undefined}
                >
                  {flow.data ? <Neighbours data={flow.data} path={path} /> : <p className="tkp-empty">Loading journey flow…</p>}
                </ReportCard>
              </div>

              <div className="tkp-grid tkp-grid-2">
                <NotYetAvailable
                  title="Goal-bound sessions over time"
                  description={`Daily sessions on ${path} heading toward ${goalPath}, with numbered event markers and the events table below.`}
                  needs="a daily series of goal-bound sessions for one page, and the events list (name, type, dates, conversions, uplift)."
                />
                <NotYetAvailable
                  title="Segments that over-index"
                  description="How often each segment converts on the selected goal after visiting this page, compared with all users."
                  needs="conversion rate after visiting a page, per segment and for all users."
                />
              </div>
            </>
          );
        }}
      </ReportGate>
    </>
  );
}

function Neighbours({ data, path }: { data: BlockFlowResponse; path: string }) {
  const { from, next } = neighboursOf(data, path);

  if (from.length === 0 && next.length === 0) {
    return <p className="tkp-empty">This page isn’t linked to other pages in the journey flow for these dates.</p>;
  }

  return (
    <div className="tkp-neighbours">
      <div>
        <p className="tkp-cap">Came from</p>
        {from.length > 0 ? (
          from.map((item) => <ShareRow key={item.label} label={item.label} share={item.share} />)
        ) : (
          <p className="tkp-empty small">First page of the journey</p>
        )}
      </div>
      <div>
        <p className="tkp-cap">Went next</p>
        {next.length > 0 ? (
          next.map((item) => <ShareRow key={item.label} label={item.label} share={item.share} />)
        ) : (
          <p className="tkp-empty small">Last page before the goal</p>
        )}
      </div>
    </div>
  );
}
