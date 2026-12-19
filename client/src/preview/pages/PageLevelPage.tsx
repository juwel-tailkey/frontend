import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useDateRange } from "../../context/DateRangeContext";
import type { PageImpactReportResponse } from "../../types";
import { formatNumber } from "../../utils/format";
import { toSegmentId, useActiveSegments, useReport } from "../useReport";
import {
  FilterBar,
  ImpactBadge,
  Insight,
  Kpi,
  PreviewPage,
  ReportCard,
  ReportGate,
  ReportHeader,
  ScoreBar,
  SignedChange,
  SOURCE,
  usePaged
} from "../ui";

export function pageDetailLink(path: string): string {
  return `/dashboard/pages/detail?path=${encodeURIComponent(path)}`;
}

export function PageLevelPage() {
  return <PreviewPage>{(project) => <PageLevelReport projectId={project.id} goalPath={project.goal.path} />}</PreviewPage>;
}

function PageLevelReport({ projectId, goalPath }: { projectId: number; goalPath: string }) {
  const { dateRange } = useDateRange();
  const [segmentId, setSegmentId] = useState("");
  const segments = useActiveSegments(true, projectId);
  const impact = useReport<PageImpactReportResponse>("page-impact-report", projectId, {
    start: dateRange.start,
    end: dateRange.end,
    segmentId: toSegmentId(segmentId)
  });

  return (
    <>
      <ReportHeader
        crumbs={[{ label: "Reports" }, { label: "Page level attribution" }]}
        title="Page level attribution"
        description={`Every page ranked by how much it contributes to ${goalPath} conversions. Open a page for its detail view.`}
      />
      <FilterBar
        goalPath={goalPath}
        segments={segments}
        segmentId={segmentId}
        onSegmentChange={setSegmentId}
        onReset={() => setSegmentId("")}
      />
      <ReportGate state={impact} label="Page impact">
        {(data) => <PageLevelBody data={data} goalPath={goalPath} />}
      </ReportGate>
    </>
  );
}

function PageLevelBody({ data, goalPath }: { data: PageImpactReportResponse; goalPath: string }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const rows = useMemo(() => [...data.rows].sort((a, b) => b.removalEffect - a.removalEffect), [data.rows]);
  const totalCredit = rows.reduce((sum, row) => sum + Math.max(0, row.attributionValue), 0);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? rows.filter((row) => row.pageName.toLowerCase().includes(q)) : rows;
  }, [rows, query]);
  const paged = usePaged(filtered, 10);

  const top = rows[0] ?? null;
  const withCredit = rows.filter((row) => row.attributionValue > 0).length;
  const highImpact = rows.filter((row) => row.impact === "high").length;
  const topThreeShare =
    totalCredit > 0 ? rows.slice(0, 3).reduce((sum, row) => sum + Math.max(0, row.attributionValue), 0) / totalCredit : null;
  const maxRemoval = Math.max(1, ...rows.map((row) => row.removalEffect));

  if (rows.length === 0) {
    return (
      <ReportCard title="Pages ranked by removal effect" source={SOURCE}>
        <p className="tkp-empty">No page impact data found for the selected date range.</p>
      </ReportCard>
    );
  }

  return (
    <>
      <div className="overview-metrics">
        <Kpi label="Pages with credit" value={formatNumber(withCredit)} note={`of ${formatNumber(data.totalPages ?? rows.length)} pages ranked`} />
        <Kpi label="Top page" value={top?.pageName ?? "—"} compact note={top ? `removal effect ${top.removalEffect.toFixed(2)}` : undefined} />
        <Kpi label="High-impact pages" value={formatNumber(highImpact)} note="rated High by the model" />
        <Kpi
          label="Credit held by the top 3 pages"
          value={topThreeShare == null ? "—" : `${Math.round(topThreeShare * 100)}%`}
          note="of all attribution value"
        />
      </div>

      {top ? (
        <Insight>
          {top.pageName} carries the most weight: journeys that skip it rarely reach {goalPath}.
          {topThreeShare != null ? ` The top three pages hold ${Math.round(topThreeShare * 100)}% of the credit, so changes there move conversions most.` : ""}
        </Insight>
      ) : null}

      <ReportCard
        title="Pages ranked by removal effect"
        description="Removal effect shows how much conversions fall when journeys skip a page. Click a page to see where its visitors come from and which blocks earn its credit."
        actions={
          <label className="tkp-search">
            <span className="tkp-visually-hidden">Filter pages</span>
            <input
              type="search"
              placeholder="Filter pages"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                paged.reset();
              }}
            />
          </label>
        }
        source={`${SOURCE} · Credit share = the page's attribution value ÷ the total for all ranked pages`}
        footer={paged.pager}
      >
        <div className="table-scroll page-impact-table-wrap">
          <table className="page-impact-table tkp-table tkp-table-wide">
            <thead>
              <tr>
                <th className="page-impact-rank">#</th>
                <th>Page</th>
                <th>Removal effect</th>
                <th>Attribution value</th>
                <th className="page-impact-metric">Credit share</th>
                <th className="page-impact-metric">Goal-bound sessions</th>
                <th>Impact</th>
                <th className="page-impact-metric">vs prior</th>
              </tr>
            </thead>
            <tbody>
              {paged.visible.length === 0 ? (
                <tr>
                  <td colSpan={8}>No pages match “{query}”.</td>
                </tr>
              ) : (
                paged.visible.map((row) => (
                  <tr key={row.pageName} className="tkp-row-link" onClick={() => navigate(pageDetailLink(row.pageName))}>
                    <td className="page-impact-rank">{rows.indexOf(row) + 1}</td>
                    <td className="page-impact-page" title={row.pageName}>
                      <Link to={pageDetailLink(row.pageName)} onClick={(event) => event.stopPropagation()}>
                        {row.pageName}
                      </Link>
                    </td>
                    <td>
                      <ScoreBar value={row.removalEffect} max={maxRemoval} />
                    </td>
                    <td>
                      <ScoreBar value={row.attributionValue} />
                    </td>
                    <td className="page-impact-sessions">
                      {totalCredit > 0 ? `${Math.round((Math.max(0, row.attributionValue) / totalCredit) * 100)}%` : "—"}
                    </td>
                    <td className="page-impact-sessions">{formatNumber(row.goalBoundSessions ?? 0)}</td>
                    <td>
                      <ImpactBadge level={row.impact} />
                    </td>
                    <td className="page-impact-change-cell">
                      <SignedChange value={row.impactChange} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </ReportCard>
    </>
  );
}
