import { useEffect, useMemo, useRef, useState } from "react";

import { FilterDropdown } from "../../components/ui/FilterDropdown";
import type { ConvertingPathRow } from "../../types";
import { formatNumber } from "../../utils/format";
import { PathChips, SignedChange, SOURCE, usePaged } from "../ui";

type Sort = "conversions" | "share" | "steps" | "rise";

const SORTS: Array<{ value: Sort; label: string }> = [
  { value: "conversions", label: "Conversions" },
  { value: "share", label: "Share" },
  { value: "steps", label: "Steps · longest first" },
  { value: "rise", label: "Change vs prior" }
];

const entryOf = (row: ConvertingPathRow) => row.nodes.find((n) => n.type === "entry")?.label ?? "";
const pagesOf = (row: ConvertingPathRow) => row.nodes.filter((n) => n.type === "touchpoint").map((n) => n.label);

/** Every converting path the report returned, with filters. Picking one shows it in the journey flow. */
export function AllPathsModal({
  rows,
  goalPath,
  onPick,
  onClose
}: {
  rows: ConvertingPathRow[];
  goalPath: string;
  onPick: (row: ConvertingPathRow) => void;
  onClose: () => void;
}) {
  const [source, setSource] = useState("");
  const [page, setPage] = useState("");
  const [sort, setSort] = useState<Sort>("conversions");
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const sources = useMemo(() => [...new Set(rows.map(entryOf).filter(Boolean))].sort(), [rows]);
  const pages = useMemo(() => [...new Set(rows.flatMap(pagesOf))].sort(), [rows]);

  const filtered = useMemo(() => {
    const list = rows.filter((row) => (!source || entryOf(row) === source) && (!page || pagesOf(row).includes(page)));
    const by: Record<Sort, (a: ConvertingPathRow, b: ConvertingPathRow) => number> = {
      conversions: (a, b) => b.conversions - a.conversions,
      share: (a, b) => (b.share ?? 0) - (a.share ?? 0),
      steps: (a, b) => b.nodes.length - a.nodes.length || b.conversions - a.conversions,
      rise: (a, b) => (b.conversionChangePercent ?? -Infinity) - (a.conversionChangePercent ?? -Infinity)
    };
    return list.sort(by[sort]);
  }, [rows, source, page, sort]);

  const paged = usePaged(filtered, 10);
  const { reset } = paged;
  useEffect(() => reset(), [source, page, sort]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="tkp-modal-backdrop" onClick={onClose}>
      <div className="tkp-modal tkp-modal-wide" role="dialog" aria-modal="true" aria-labelledby="tkp-allpaths-title" onClick={(e) => e.stopPropagation()}>
        <div className="tkp-modal-head">
          <div>
            <h3 id="tkp-allpaths-title">All converting paths</h3>
            <p>
              {formatNumber(rows.length)} journeys that ended in a {goalPath} conversion this period. Pick one to show it in the journey flow.
            </p>
          </div>
          <button type="button" className="tkp-icon-button" onClick={onClose} ref={closeRef} aria-label="Close">
            ×
          </button>
        </div>

        <div className="tkp-flow-filters">
          <FilterDropdown appearance="chip" label="Entry source" value={source} onChange={setSource} options={[{ value: "", label: "All" }, ...sources.map((s) => ({ value: s, label: s }))]} />
          <FilterDropdown appearance="chip" label="Includes page" value={page} onChange={setPage} options={[{ value: "", label: "Any" }, ...pages.map((p) => ({ value: p, label: p }))]} />
          <FilterDropdown appearance="chip" label="Sort by" value={sort} onChange={(v) => setSort(v as Sort)} options={SORTS} />
        </div>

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
              {paged.visible.length === 0 ? (
                <tr>
                  <td colSpan={5}>No paths match these filters.</td>
                </tr>
              ) : (
                paged.visible.map((row) => (
                  <tr key={row.rank} className="tkp-row-link" onClick={() => onPick(row)} title="Show this path in the journey flow">
                    <td>{row.rank}</td>
                    <td>
                      <PathChips nodes={row.nodes} />
                    </td>
                    <td className="page-impact-sessions">{formatNumber(row.conversions)}</td>
                    <td className="page-impact-sessions">{row.share == null ? "—" : `${row.share.toFixed(row.share % 1 === 0 ? 0 : 1)}%`}</td>
                    <td className="page-impact-change-cell">
                      <SignedChange value={row.conversionChangePercent} digits={1} suffix="%" />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <footer className="page-impact-footer">
          <p>{SOURCE} · Share = path conversions ÷ all conversions in this result</p>
          {paged.pager}
        </footer>
      </div>
    </div>
  );
}
