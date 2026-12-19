import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";

import { FilterDropdown } from "../../components/ui/FilterDropdown";
import { useDateRange } from "../../context/DateRangeContext";
import type { BlockFlowResponse, PageImpactReportResponse, SegmentRecord } from "../../types";
import { toSegmentId, useActiveSegmentsState, useReport, type ReportState } from "../useReport";
import { FilterBar, Insight, PreviewPage, ReportCard, ReportHeader, segmentOptions, SOURCE, usePaged } from "../ui";
import { CardLoader } from "../../components/ui/CardLoader";

export function SegmentComparisonPage() {
  return <PreviewPage>{(project) => <ComparisonReport projectId={project.id} goalPath={project.goal.path} />}</PreviewPage>;
}

function segmentName(segments: SegmentRecord[], value: string): string {
  return value ? segments.find((segment) => String(segment.id) === value)?.name ?? "Segment" : "All users";
}

function ComparisonReport({ projectId, goalPath }: { projectId: number; goalPath: string }) {
  const { dateRange } = useDateRange();
  const [params, setParams] = useSearchParams();
  const { segments, loaded } = useActiveSegmentsState(true, projectId);

  const a = params.get("a") ?? (segments[0] ? String(segments[0].id) : "");
  const b = params.get("b") ?? (segments[1] ? String(segments[1].id) : "");
  const ready = loaded && (segments.length > 0 || params.has("a"));

  const base = { start: dateRange.start, end: dateRange.end };
  const impactA = useReport<PageImpactReportResponse>("page-impact-report", projectId, ready ? { ...base, segmentId: toSegmentId(a) } : null);
  const impactB = useReport<PageImpactReportResponse>("page-impact-report", projectId, ready ? { ...base, segmentId: toSegmentId(b) } : null);
  const flowA = useReport<BlockFlowResponse>("block-view", projectId, ready ? { ...base, segmentId: toSegmentId(a) } : null);
  const flowB = useReport<BlockFlowResponse>("block-view", projectId, ready ? { ...base, segmentId: toSegmentId(b) } : null);

  const nameA = segmentName(segments, a);
  const nameB = segmentName(segments, b);
  const options = segmentOptions(segments);

  return (
    <>
      <ReportHeader
        crumbs={[{ label: "Reports" }, { label: "Segment comparison" }]}
        title="Segment comparison"
        description="Put two segments side by side to see how their journeys and attribution differ."
      />
      <FilterBar
        goalPath={goalPath}
        onReset={() => setParams({})}
        extra={
          <>
            <FilterDropdown appearance="chip" label="Segment A" value={a} onChange={(value) => setParams({ a: value, b })} options={options} />
            <FilterDropdown appearance="chip" label="Segment B" value={b} onChange={(value) => setParams({ a, b: value })} options={options} />
            <button type="button" className="tkp-chip-button" onClick={() => setParams({ a: b, b: a })}>
              ⇄ Swap segments
            </button>
          </>
        }
      />

      {!loaded ? (
        <section className="card page-impact-card tkp-card">
          <CardLoader message="Loading segments" subtitle="Fetching your active segments…" />
        </section>
      ) : !ready ? (
        <ReportCard title="No active segments yet">
          <div className="tkp-empty-box">
            <strong>Create a segment to compare</strong>
            <p>Segments are defined in Segment inputs. Once one is active, compare it with all users or with another segment here.</p>
          </div>
        </ReportCard>
      ) : a === b ? (
        <ReportCard title="Pick two different segments">
          <p className="tkp-empty">Segment A and Segment B are the same. Choose a different segment for one of them.</p>
        </ReportCard>
      ) : (
        <ComparisonBody
          goalPath={goalPath}
          nameA={nameA}
          nameB={nameB}
          impactA={impactA}
          impactB={impactB}
          flowA={flowA}
          flowB={flowB}
        />
      )}
    </>
  );
}

function stateOf(states: Array<ReportState<unknown>>): { loading: boolean; error: string | null; progress: string | null } {
  return {
    loading: states.some((state) => state.loading),
    error: states.find((state) => state.error)?.error ?? null,
    progress: states.find((state) => state.progress)?.progress ?? null
  };
}

function topSource(flow: BlockFlowResponse | null): string {
  const best = [...(flow?.sources ?? [])].sort((x, y) => y.sessions - x.sessions)[0];
  return best?.label ?? "—";
}

function ComparisonBody({
  goalPath,
  nameA,
  nameB,
  impactA,
  impactB,
  flowA,
  flowB
}: {
  goalPath: string;
  nameA: string;
  nameB: string;
  impactA: ReportState<PageImpactReportResponse>;
  impactB: ReportState<PageImpactReportResponse>;
  flowA: ReportState<BlockFlowResponse>;
  flowB: ReportState<BlockFlowResponse>;
}) {
  const status = stateOf([impactA, impactB, flowA, flowB] as Array<ReportState<unknown>>);
  const rows = useMemo(() => {
    if (!impactA.data || !impactB.data) {
      return [];
    }
    const byPage = new Map<string, { a: number | null; b: number | null }>();
    for (const row of impactA.data.rows) byPage.set(row.pageName, { a: row.removalEffect, b: null });
    for (const row of impactB.data.rows) byPage.set(row.pageName, { a: byPage.get(row.pageName)?.a ?? null, b: row.removalEffect });
    return [...byPage.entries()]
      .map(([page, value]) => ({ page, a: value.a, b: value.b, diff: value.a != null && value.b != null ? value.b - value.a : null }))
      .sort((x, y) => Math.abs(y.diff ?? 0) - Math.abs(x.diff ?? 0));
  }, [impactA.data, impactB.data]);
  const paged = usePaged(rows, 10);

  if (status.error) {
    return (
      <ReportCard title="Comparison failed to load">
        <p className="tkp-empty">{status.error}</p>
      </ReportCard>
    );
  }
  if (!impactA.data || !impactB.data || !flowA.data || !flowB.data) {
    return (
      <section className="card page-impact-card tkp-card">
        <CardLoader
          message={status.progress ?? "Loading both segments"}
          subtitle={status.progress ? "The custom model is generating your reports…" : "Fetching data from BigQuery…"}
        />
      </section>
    );
  }

  const topA = [...impactA.data.rows].sort((x, y) => y.removalEffect - x.removalEffect)[0];
  const topB = [...impactB.data.rows].sort((x, y) => y.removalEffect - x.removalEffect)[0];
  const highA = impactA.data.rows.filter((row) => row.impact === "high").length;
  const highB = impactB.data.rows.filter((row) => row.impact === "high").length;
  const crA = flowA.data.goalConversionRate;
  const crB = flowB.data.goalConversionRate;
  const crDiff = Number.isFinite(crA) && Number.isFinite(crB) ? (crB - crA) * 100 : null;
  const biggest = rows.find((row) => row.diff != null);
  const maxDiff = Math.max(0.0001, ...rows.map((row) => Math.abs(row.diff ?? 0)));

  return (
    <>
      <div className="overview-metrics tkp-compare-metrics">
        <CompareKpi
          label="Goal conversion rate"
          a={`${(crA * 100).toFixed(2)}%`}
          b={`${(crB * 100).toFixed(2)}%`}
          delta={crDiff == null ? null : `${crDiff > 0 ? "+" : ""}${crDiff.toFixed(2)} pts`}
        />
        <CompareKpi label="Top page by removal effect" a={topA?.pageName ?? "—"} b={topB?.pageName ?? "—"} small />
        <CompareKpi label="Top source of goal-bound sessions" a={topSource(flowA.data)} b={topSource(flowB.data)} small />
        <CompareKpi
          label="High-impact pages"
          a={String(highA)}
          b={String(highB)}
          delta={`${highB - highA > 0 ? "+" : ""}${highB - highA}`}
        />
      </div>

      {biggest && biggest.diff != null ? (
        <Insight>
          {biggest.page} matters more for {biggest.diff > 0 ? nameB : nameA}: removal effect{" "}
          {Math.max(biggest.a ?? 0, biggest.b ?? 0).toFixed(2)} vs {Math.min(biggest.a ?? 0, biggest.b ?? 0).toFixed(2)} for{" "}
          {biggest.diff > 0 ? nameA : nameB}.
          {crDiff != null && Math.abs(crDiff) >= 0.01
            ? ` ${nameB} converts ${Math.abs(crDiff).toFixed(2)} pts ${crDiff > 0 ? "higher" : "lower"} than ${nameA}, so tailor that page for the segment that leans on it.`
            : " Tailor that page for the segment that leans on it."}
        </Insight>
      ) : null}

      <ReportCard
        title="Where the segments differ"
        description={`Removal effect for each page toward ${goalPath}, by segment. Bars to the right mean the page matters more for segment B (${nameB}).`}
        source={`${SOURCE} · Removal effect: how much conversions fall when journeys skip the page (0–1)`}
        footer={paged.pager}
      >
        <div className="table-scroll page-impact-table-wrap">
          <table className="page-impact-table tkp-table tkp-table-wide">
            <thead>
              <tr>
                <th>Page</th>
                <th className="page-impact-metric">Removal effect · A</th>
                <th className="page-impact-metric">Removal effect · B</th>
                <th>Difference (B − A)</th>
              </tr>
            </thead>
            <tbody>
              {paged.visible.map((row) => (
                <tr key={row.page}>
                  <td className="page-impact-page" title={row.page}>
                    {row.page}
                  </td>
                  <td className="page-impact-sessions">{row.a == null ? "—" : row.a.toFixed(2)}</td>
                  <td className="page-impact-sessions">{row.b == null ? "—" : row.b.toFixed(2)}</td>
                  <td>
                    {row.diff == null ? (
                      <span className="page-impact-change flat">Only in one segment</span>
                    ) : (
                      <span className="tkp-diverge">
                        <span className="tkp-diverge-track">
                          <i
                            className={row.diff >= 0 ? "is-pos" : "is-neg"}
                            style={{ width: `${(Math.abs(row.diff) / maxDiff) * 50}%` }}
                          />
                        </span>
                        <span className="tkp-diverge-value">
                          {row.diff > 0 ? "+" : row.diff < 0 ? "−" : ""}
                          {Math.abs(row.diff).toFixed(2)}
                        </span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ReportCard>
    </>
  );
}

function CompareKpi({ label, a, b, delta, small }: { label: string; a: string; b: string; delta?: string | null; small?: boolean }) {
  return (
    <article className="overview-metric tkp-kpi tkp-compare">
      <span>{label}</span>
      <div className="tkp-compare-values">
        <div>
          <small>Segment A</small>
          <strong className={small ? "tkp-kpi-compact" : undefined} title={a}>
            {a}
          </strong>
        </div>
        <div>
          <small>Segment B</small>
          <strong className={small ? "tkp-kpi-compact" : undefined} title={b}>
            {b}
          </strong>
        </div>
      </div>
      {delta ? (
        <span className="overview-metric-meta">
          <span className="overview-metric-change flat">{delta}</span>
          <span className="overview-metric-change-label">B vs A</span>
        </span>
      ) : null}
    </article>
  );
}
