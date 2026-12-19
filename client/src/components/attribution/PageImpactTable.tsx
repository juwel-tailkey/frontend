import type { PageImpactLevel, PageImpactReportResponse } from "../../types";
import { formatNumber } from "../../utils/format";
import { usePagination } from "../../hooks/usePagination";
import { Link } from "react-router-dom";
import { PREVIEW_SCREENS } from "../../preview/flag";
import { pageDetailHref } from "../../preview/links";

type PageImpactTableProps = {
  data: PageImpactReportResponse;
};

const IMPACT_LABELS: Record<PageImpactLevel, string> = {
  high: "High",
  medium: "Medium",
  low: "Low"
};

const DEFAULT_RANK_BY = "removal_effect";

export function PageImpactTable({ data }: PageImpactTableProps) {
  const pagination = usePagination(data.rows);
  const goalLabel = data.goal.path || "goal";
  const rankBy = data.rankBy || DEFAULT_RANK_BY;
  const rankLabel = rankBy.replaceAll("_", " ");
  const reportedTotal = data.totalPages && data.totalPages > 0 ? data.totalPages : data.rows.length;
  const showingAll = data.rows.length > 0 && pagination.itemsPerPage >= data.rows.length;

  return (
    <section className="card page-impact-card">
      <div className="page-impact-header">
        <div>
          <h2>{data.title}</h2>
          <p className="attribution-report-description">
            How much each page contributes to {goalLabel} conversions, ranked by {rankLabel}.
          </p>
        </div>
        <button
          type="button"
          className="page-impact-view-all"
          onClick={() => pagination.handleItemsPerPageChange(data.rows.length)}
          disabled={data.rows.length === 0 || showingAll}
        >
          View all pages
        </button>
      </div>

      <div className="table-scroll page-impact-table-wrap">
        <table className="page-impact-table">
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
            {data.rows.length === 0 ? (
              <tr>
                <td colSpan={7}>No page impact data found for the selected date range.</td>
              </tr>
            ) : (
              pagination.paginatedData.map((row) => (
                <tr key={`${row.rank}-${row.pageName}`}>
                  <td className="page-impact-rank">{row.rank}</td>
                  <td className="page-impact-page" title={row.pageName}>
                    {PREVIEW_SCREENS ? (
                      <Link className="tkp-drill" to={pageDetailHref(row.pageName)}>
                        {row.pageName}
                      </Link>
                    ) : (
                      row.pageName
                    )}
                  </td>
                  <td>
                    <ScoreBar value={row.removalEffect} />
                  </td>
                  <td>
                    <ScoreBar value={row.attributionValue} />
                  </td>
                  <td>
                    <span className={`page-impact-badge ${row.impact}`}>{IMPACT_LABELS[row.impact]}</span>
                  </td>
                  <td className="page-impact-sessions">{formatNumber(row.goalBoundSessions ?? 0)}</td>
                  <td className="page-impact-change-cell">
                    <ImpactChange value={row.impactChange} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <footer className="page-impact-footer">
        <p>
          Source: GA4 via BigQuery · Removal effect: how much conversions fall when journeys skip the page (0–1)
        </p>
        {data.rows.length > 0 ? (
          <div className="page-impact-pager">
            <span>
              {pagination.startIndex}–{Math.min(pagination.endIndex, reportedTotal)} of {reportedTotal}
            </span>
            <button
              type="button"
              onClick={pagination.handlePrevious}
              disabled={pagination.currentPage === 1}
              aria-label="Previous page"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={pagination.handleNext}
              disabled={pagination.currentPage === pagination.totalPages || pagination.totalPages === 0}
              aria-label="Next page"
            >
              ›
            </button>
          </div>
        ) : null}
      </footer>
    </section>
  );
}

function ScoreBar({ value }: { value: number }) {
  const width = Math.max(0, Math.min(100, value * 100));

  return (
    <div className="page-impact-meter">
      <div className="page-impact-meter-track">
        <span className="page-impact-meter-bar" style={{ width: `${width}%` }} />
      </div>
      <span className="page-impact-meter-value">{value.toFixed(2)}</span>
    </div>
  );
}

function ImpactChange({ value }: { value: number | null }) {
  if (value == null || Number.isNaN(value)) {
    return <span className="page-impact-change flat">—</span>;
  }

  const formatted = `${value > 0 ? "+" : ""}${value.toFixed(2)}`;
  const tone = value > 0 ? "up" : value < 0 ? "down" : "flat";

  return <span className={`page-impact-change ${tone}`}>{formatted}</span>;
}
