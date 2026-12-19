import type { EntryPointRow, EntryPointSource, EntryPointsReportResponse } from "../../types";
import { formatNumber } from "../../utils/format";
import { usePagination } from "../../hooks/usePagination";
import { Link } from "react-router-dom";
import { PREVIEW_SCREENS } from "../../preview/flag";
import { pageDetailHref } from "../../preview/links";

type TopEntryPointsTableProps = {
  data: EntryPointsReportResponse;
};

const PAGE_SIZE = 6;

function finiteNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function sourceName(source: EntryPointSource): string {
  return source.source || source.label;
}

export function TopEntryPointsTable({ data }: TopEntryPointsTableProps) {
  const pagination = usePagination(data.rows, PAGE_SIZE);
  const reportedTotal = data.totalPages && data.totalPages > 0 ? data.totalPages : data.rows.length;
  const rangeEnd = data.rows.length === 0 ? 0 : Math.min(pagination.endIndex, reportedTotal);
  const showingAll = data.rows.length > 0 && pagination.itemsPerPage >= data.rows.length;
  const maxCvr = data.rows.reduce((max, row) => Math.max(max, finiteNumber(row.cvrToGoal) ?? 0), 0);

  return (
    <section className="card table-card entry-points-card source-traffic-card">
      <div className="source-traffic-header">
        <div>
          <h2>Top entry points to conversion</h2>
          <p>Landing pages where goal-bound sessions begin, ranked by sessions.</p>
        </div>
        <button
          type="button"
          className="overview-export"
          onClick={() => pagination.handleItemsPerPageChange(showingAll ? PAGE_SIZE : Math.max(data.rows.length, PAGE_SIZE))}
          disabled={data.rows.length <= PAGE_SIZE}
        >
          {showingAll && data.rows.length > PAGE_SIZE ? "Show less" : "View all pages"}
        </button>
      </div>

      <div className="table-scroll entry-points-table-wrap perf-table-wrap">
        <table className="source-traffic-table perf-points-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Landing page</th>
              <th>Sessions</th>
              <th>Goal-bound</th>
              <th className="perf-source-head">Top source</th>
              <th>Traffic vs prior</th>
              <th className="perf-meter-head">CVR to goal</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.length === 0 ? (
              <tr>
                <td colSpan={7}>No entry points found for the selected date range.</td>
              </tr>
            ) : (
              pagination.paginatedData.map((row) => (
                <tr key={`${row.rank}-${row.pageName}`}>
                  <td className="perf-rank">{row.rank}</td>
                  <td className="perf-page" title={row.pageName}>
                    {PREVIEW_SCREENS ? (
                      <Link className="tkp-drill" to={pageDetailHref(row.pageName)}>
                        {row.pageName}
                      </Link>
                    ) : (
                      row.pageName
                    )}
                  </td>
                  <td>{formatNumber(row.sessions)}</td>
                  <td>
                    {finiteNumber(row.goalBoundSessions) == null ? (
                      <span className="source-missing">—</span>
                    ) : (
                      formatNumber(row.goalBoundSessions ?? 0)
                    )}
                  </td>
                  <td className="perf-source-cell">
                    <SourcePills sources={row.topSources} />
                  </td>
                  <td>
                    <PercentPill value={row.trafficChangePercent} />
                  </td>
                  <td className="perf-meter-cell">
                    <RateMeter value={finiteNumber(row.cvrToGoal) ?? 0} max={maxCvr} tone="teal" />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="source-traffic-footer">
        <p>Source: GA4 via BigQuery</p>
        <div className="source-traffic-pager">
          <span>{data.rows.length === 0 ? "0 of 0" : `${pagination.startIndex}–${rangeEnd} of ${formatNumber(reportedTotal)}`}</span>
          <button type="button" onClick={pagination.handlePrevious} disabled={pagination.currentPage <= 1} aria-label="Previous pages">
            ‹
          </button>
          <button
            type="button"
            onClick={pagination.handleNext}
            disabled={pagination.currentPage >= pagination.totalPages || pagination.totalPages === 0}
            aria-label="Next pages"
          >
            ›
          </button>
        </div>
      </div>
    </section>
  );
}

function SourcePills({ sources }: { sources: EntryPointRow["topSources"] }) {
  if (sources.length === 0) {
    return <span className="source-missing">—</span>;
  }

  const extra = sources.length - 1;

  return (
    <span className="perf-source-pills">
      <span className="perf-source-pill">{sourceName(sources[0])}</span>
      {extra > 0 ? <span className="perf-source-more">+ {extra} more</span> : null}
    </span>
  );
}

function PercentPill({ value }: { value: number | null }) {
  const change = finiteNumber(value);
  if (change == null) {
    return <span className="source-missing">—</span>;
  }

  const direction = change > 0 ? "up" : change < 0 ? "down" : "flat";
  const text = `${change > 0 ? "+" : ""}${change.toFixed(1)}%`;
  return <span className={`page-impact-change ${direction}`}>{text}</span>;
}

function RateMeter({ value, max, tone }: { value: number; max: number; tone: "teal" | "navy" }) {
  const width = max > 0 ? Math.min(100, (value / max) * 100) : 0;

  return (
    <span className={`perf-meter is-${tone}`}>
      <span className="perf-meter-track">
        <span style={{ width: `${width}%` }} />
      </span>
      <span className="perf-meter-value">{value.toFixed(value % 1 === 0 ? 0 : 1)}%</span>
    </span>
  );
}
