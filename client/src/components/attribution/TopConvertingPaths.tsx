import type { ConvertingPathNodeType, ConvertingPathsReportResponse } from "../../types";
import { formatNumber, formatPercent } from "../../utils/format";

type TopConvertingPathsProps = {
  data: ConvertingPathsReportResponse;
};

const LEGEND: Array<{ type: ConvertingPathNodeType; label: string }> = [
  { type: "entry", label: "Entry source" },
  { type: "touchpoint", label: "Page" },
  { type: "goal", label: "Goal" }
];

export function TopConvertingPaths({ data }: TopConvertingPathsProps) {
  const goalLabel = data.goal.path || "goal";

  return (
    <section className="card converting-paths-card">
      <div className="converting-paths-header">
        <div>
          <h2>{data.title}</h2>
          <p className="attribution-report-description">
            The journeys that most often end in a {goalLabel} conversion this period.
          </p>
        </div>
        <div className="converting-paths-legend">
          {LEGEND.map((item) => (
            <span key={item.type} className="converting-paths-legend-item">
              <span className={`path-node-dot ${item.type}`} />
              {item.label}
            </span>
          ))}
        </div>
      </div>

      {data.rows.length === 0 ? (
        <p className="converting-paths-empty">No converting paths found for the selected date range.</p>
      ) : (
        <div className="table-scroll converting-paths-table-wrap">
          <table className="converting-paths-table">
            <thead>
              <tr>
                <th className="converting-paths-rank">#</th>
                <th>Path</th>
                <th className="converting-paths-metric">Conversions</th>
                <th className="converting-paths-metric">Share</th>
                <th className="converting-paths-metric">vs prior</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={row.rank}>
                  <td className="converting-paths-rank">{row.rank}</td>
                  <td>
                    <div className="converting-paths-flow">
                      {row.nodes.map((node, index) => (
                        <span key={`${row.rank}-${index}-${node.label}`} className="converting-paths-step">
                          <span className={`path-node ${node.type}`} title={node.label}>
                            {node.label}
                          </span>
                          {index < row.nodes.length - 1 ? <span className="converting-paths-chevron">›</span> : null}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="converting-paths-conversions">{formatNumber(row.conversions ?? 0)}</td>
                  <td className="converting-paths-share">
                    {row.share == null ? "—" : formatPercent(row.share)}
                  </td>
                  <td className="converting-paths-change-cell">
                    <ConversionChange value={row.conversionChangePercent} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function ConversionChange({ value }: { value: number | null }) {
  if (value == null || Number.isNaN(value)) {
    return <span className="converting-paths-change flat">—</span>;
  }

  const formatted = `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;

  if (value > 0) {
    return <span className="converting-paths-change up">{formatted}</span>;
  }

  if (value < 0) {
    return <span className="converting-paths-change down">{formatted}</span>;
  }

  return <span className="converting-paths-change flat">{formatted}</span>;
}
