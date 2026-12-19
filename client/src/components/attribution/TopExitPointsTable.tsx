import type { EntryPointSource, ExitPointsReportResponse } from "../../types";
import { formatNumber } from "../../utils/format";
import { usePagination } from "../../hooks/usePagination";
import { Link } from "react-router-dom";
import { PREVIEW_SCREENS } from "../../preview/flag";
import { pageDetailHref } from "../../preview/links";

type TopExitPointsTableProps = {
  data: ExitPointsReportResponse;
};

const PAGE_SIZE = 6;

function finiteNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function sourceName(source: EntryPointSource): string {
  return source.source || source.label;
}

export function TopExitPointsTable({ data }: TopExitPointsTableProps) {
  const pagination = usePagination(data.rows, PAGE_SIZE);
  const reportedTotal = data.totalPages && data.totalPages > 0 ? data.totalPages : data.rows.length;
  const rangeEnd = data.rows.length === 0 ? 0 : Math.min(pagination.endIndex, reportedTotal);
  const showingAll = data.rows.length > 0 && pagination.itemsPerPage >= data.rows.length;
  const maxExitRate = data.rows.reduce((max, row) => Math.max(max, finiteNumber(row.exitRate) ?? 0), 0);
  const goalPath = data.goal.path || "the goal";

  return (
    <section className="card table-card entry-points-card source-traffic-card">
      <div className="source-traffic-header">
        <div>
          <h2>Exit pages before conversion</h2>
          <p>Pages where goal-bound sessions most often leave before reaching {goalPath}. A rising exit rate shows in red.</p>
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
              <th>Page</th>
              <th>Sessions</th>
              <th>Exits</th>
              <th className="perf-meter-head">Exit rate</th>
              <th>Exit rate vs prior</th>
              <th className="perf-source-head">Top source</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.length === 0 ? (
              <tr>
                <td colSpan={7}>No exit pages found for the selected date range.</td>
              </tr>
            ) : (
              pagination.paginatedData.map((row) => {
                const exits = finiteNumber(row.exits);
                const exitRate = finiteNumber(row.exitRate);

                return (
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
                    <td>{exits == null ? <span className="source-missing">—</span> : formatNumber(exits)}</td>
                    <td className="perf-meter-cell">
                      {exitRate == null ? <span className="source-missing">—</span> : <RateMeter value={exitRate} max={maxExitRate} />}
                    </td>
                    <td>
                      <PointsPill value={row.exitRateChangePoints} />
                    </td>
                    <td className="perf-source-cell">
                      {row.topSources.length === 0 ? (
                        <span className="source-missing">—</span>
                      ) : (
                        <span className="perf-source-pill">{sourceName(row.topSources[0])}</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="source-traffic-footer">
        <p>Source: GA4 via BigQuery · Exit rate = exits ÷ goal-bound sessions on that page</p>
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

function PointsPill({ value }: { value: number | null | undefined }) {
  const change = finiteNumber(value);
  if (change == null) {
    return <span className="source-missing">—</span>;
  }

  const direction = change > 0 ? "down" : change < 0 ? "up" : "flat";
  const text = `${change > 0 ? "+" : ""}${change.toFixed(1)} pts`;
  return <span className={`page-impact-change ${direction}`}>{text}</span>;
}

function RateMeter({ value, max }: { value: number; max: number }) {
  const width = max > 0 ? Math.min(100, (value / max) * 100) : 0;

  return (
    <span className="perf-meter is-navy">
      <span className="perf-meter-track">
        <span style={{ width: `${width}%` }} />
      </span>
      <span className="perf-meter-value">{value.toFixed(1)}%</span>
    </span>
  );
}
