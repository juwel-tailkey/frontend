import { formatNumber } from "../utils/format";
import type { BlockSummary } from "./flow";
import { ScoreBar } from "./ui";

/** Blocks ranked by attribution value. Rows are clickable when `onSelect` is given. */
export function BlocksTable({
  blocks,
  selected,
  onSelect,
  limit
}: {
  blocks: BlockSummary[];
  selected?: string | null;
  onSelect?: (block: string) => void;
  limit?: number;
}) {
  const ranked = [...blocks].sort((a, b) => b.attributionValue - a.attributionValue).slice(0, limit ?? blocks.length);

  return (
    <div className="table-scroll page-impact-table-wrap">
      <table className="page-impact-table tkp-table">
        <thead>
          <tr>
            <th>Block</th>
            <th className="page-impact-metric">Interactions</th>
            <th className="page-impact-metric">CTR</th>
            <th>Attribution value</th>
          </tr>
        </thead>
        <tbody>
          {ranked.map((block) => (
            <tr
              key={block.block}
              className={`${onSelect ? "tkp-row-link" : ""}${selected === block.block ? " is-selected" : ""}`}
              onClick={onSelect ? () => onSelect(block.block) : undefined}
            >
              <td className="page-impact-page">
                <span className="tkp-code">{block.block}</span>
              </td>
              <td className="page-impact-sessions">{formatNumber(block.sessions)}</td>
              <td className="page-impact-sessions">{Math.round(block.ctr * 100)}%</td>
              <td>
                <ScoreBar value={block.attributionValue} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
