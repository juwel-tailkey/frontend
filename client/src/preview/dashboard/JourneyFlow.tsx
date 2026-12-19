import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { CardLoader } from "../../components/ui/CardLoader";
import { FilterDropdown } from "../../components/ui/FilterDropdown";
import type { BlockFlowEdge, BlockFlowNode, BlockFlowResponse, BlockFlowSourceOption, ConvertingPathRow } from "../../types";
import { formatNumber } from "../../utils/format";
import { pageDetailHref } from "../links";
import { SOURCE } from "../ui";
import type { ReportState } from "../useReport";

/*
 * Journey flow: the current dashboard's flow (BlockView) in the prototype's
 * design. As today, the model's block-view response decides what is drawn:
 * every page and block it returns for each step, the grouped-page counts, the
 * figure on each node (nodeMetric), the number of steps and the goal rate.
 * Date range, segment and source channel re-run it.
 *
 * Added clicks only use data in that same response:
 *  - node details and "Highlight journeys" (the node's own links)
 *  - a choice of node figure (the model's choice is the default)
 *  - following a converting path by walking the flow's own links, page by page,
 *    without assuming a path's k-th page sits at step k
 *  - each step starts with its first 3 rows, as on the live dashboard;
 *    "+ N more" reveals the rest of what the response sent for that step,
 *    with their links. Pages the model grouped and didn't send link to the
 *    full page list in Page level attribution instead.
 */

const COL = 260; // column pitch
const NODE_W = 196;
const NODE_H = 58;
const ROW = 74; // row pitch
const HEAD = 28; // step label height
const PAD = 12;
const GROUP_H = 32;
/** Rows each step shows before it's expanded, as on the live dashboard. */
const STARTING_ROWS = 3;

type NodeMetric = "sessions" | "ctr" | "attributionValue" | "impact";

const METRICS: Array<{ value: NodeMetric; label: string }> = [
  { value: "sessions", label: "Goal-bound sessions" },
  { value: "ctr", label: "CTR" },
  { value: "attributionValue", label: "Attribution value" },
  { value: "impact", label: "Attribution impact" }
];

/** The model names the node figure in `nodeMetric`; map it to a node field. */
function modelMetric(name: string | undefined): NodeMetric {
  const key = (name ?? "").toLowerCase();
  if (key.includes("ctr") || key.includes("click")) return "ctr";
  if (key.includes("attribution_value") || key.includes("attributionvalue")) return "attributionValue";
  if (key.includes("impact") || key.includes("removal")) return "impact";
  return "sessions";
}

/** Optional per-page figures the back end's BigQuery version also sends. */
type FlowNode = BlockFlowNode & { users?: number; dropOffs?: number };

const num = (value: number | null | undefined) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const pct = (fraction: number) => `${Math.round(num(fraction) * 100)}%`;
const blockLabel = (node: BlockFlowNode) => (node.contentBlock && node.contentBlock.trim() ? node.contentBlock.trim() : "page view");

function metricText(node: BlockFlowNode, metric: NodeMetric): string {
  if (metric === "ctr") return pct(node.ctr);
  if (metric === "attributionValue") return num(node.attributionValue).toFixed(2);
  if (metric === "impact") return num(node.impact).toFixed(2);
  return formatNumber(num(node.sessions));
}

/** Light slate-blue to navy: one hue, light to dark, so darker means more impact. */
function impactColor(t: number): string {
  const from = [201, 211, 236];
  const to = [37, 57, 109];
  const k = Math.max(0, Math.min(1, t));
  return `rgb(${from.map((v, i) => Math.round(v + (to[i] - v) * k)).join(",")})`;
}

function formatGoalRate(rate: number): string {
  if (!Number.isFinite(rate)) return "—";
  return `${(Math.abs(rate) <= 1 ? rate * 100 : rate).toFixed(2)}%`;
}

type Column = {
  step: number;
  shown: BlockFlowNode[]; // the first rows, in the model's order
  extra: BlockFlowNode[]; // the rest of the rows the response sent for this step
  extraPages: number; // pages among the extra rows that aren't already shown
  extraBlocks: number; // extra rows for pages that are already shown
  grouped: number; // the model's count of grouped pages it didn't send
};

function columnsFor(data: BlockFlowResponse): Column[] {
  const byStep = new Map<number, BlockFlowNode[]>();
  for (const node of data.nodes) {
    const list = byStep.get(node.step) ?? [];
    list.push(node);
    byStep.set(node.step, list);
  }
  const stepNumbers = new Set<number>([...byStep.keys(), ...data.steps.map((s) => s.step)]);
  return [...stepNumbers]
    .sort((a, b) => a - b)
    .map((step) => {
      const info = data.steps.find((s) => s.step === step);
      // Same order as the current flow: the model's own order within a step.
      const nodes = (byStep.get(step) ?? []).slice().sort((a, b) => a.order - b.order);
      const shown = nodes.slice(0, STARTING_ROWS);
      const extra = nodes.slice(STARTING_ROWS);
      const shownPages = new Set(shown.map((n) => n.page));
      const newPages = new Set(extra.filter((n) => !shownPages.has(n.page)).map((n) => n.page));
      return {
        step,
        shown,
        extra,
        extraPages: newPages.size,
        extraBlocks: extra.filter((n) => shownPages.has(n.page)).length,
        grouped: Math.max(0, info?.groupedPages ?? 0)
      };
    });
}

/** Path pages after the entry source, goal included. */
const pathPages = (row: ConvertingPathRow) => row.nodes.filter((n) => n.type !== "entry").map((n) => n.label);

/**
 * Traces a converting path through the flow's own links: start at a node for its
 * first page, then keep following a link to a node for the next page. Picks the
 * longest such chain (ties: more sessions).
 */
function tracePath(data: BlockFlowResponse, pages: string[]): { nodes: string[]; edges: string[] } {
  if (pages.length === 0) return { nodes: [], edges: [] };
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const out = new Map<string, BlockFlowEdge[]>();
  for (const edge of data.edges) {
    const list = out.get(edge.fromNodeId) ?? [];
    list.push(edge);
    out.set(edge.fromNodeId, list);
  }
  let best: { nodes: string[]; edges: string[]; sessions: number } = { nodes: [], edges: [], sessions: -1 };
  const walk = (nodeId: string, k: number, nodes: string[], edges: string[], sessions: number) => {
    const better = nodes.length > best.nodes.length || (nodes.length === best.nodes.length && sessions > best.sessions);
    if (better) best = { nodes: [...nodes], edges: [...edges], sessions };
    if (k + 1 >= pages.length) return;
    for (const edge of out.get(nodeId) ?? []) {
      const next = byId.get(edge.toNodeId);
      if (next && next.page === pages[k + 1] && !nodes.includes(next.id)) {
        walk(next.id, k + 1, [...nodes, next.id], [...edges, edge.id], sessions + num(edge.sessions));
      }
    }
  };
  // A path can start at any of its pages the flow has, so a missing first page doesn't hide the rest.
  pages.forEach((page, k) => {
    for (const node of data.nodes) if (node.page === page) walk(node.id, k, [node.id], [], 0);
  });
  return { nodes: best.nodes, edges: best.edges };
}

type PopoverAt = { node: BlockFlowNode; column: number; left: number; top: number; scrollLeft: number };

export function JourneyFlowCard({
  state,
  goalPath,
  sourceChannel,
  onSourceChannelChange,
  path,
  onClearPath,
  filtered
}: {
  state: ReportState<BlockFlowResponse>;
  goalPath: string;
  sourceChannel: string;
  onSourceChannelChange: (value: string) => void;
  path: ConvertingPathRow | null;
  onClearPath: () => void;
  /** A source channel is chosen for the flow (Top converting paths covers every channel). */
  filtered: boolean;
}) {
  // Keep the last filter options while the flow re-runs, so the filters stay put.
  const [last, setLast] = useState<{ sources: BlockFlowSourceOption[]; rate: number | null; metric: NodeMetric; perStep: number | null }>({
    sources: [],
    rate: null,
    metric: "sessions",
    perStep: null
  });
  const [metric, setMetric] = useState<NodeMetric | null>(null); // null = the model's choice
  useEffect(() => {
    if (!state.data) return;
    const perStep =
      state.data.maxVisiblePagesPerStep && state.data.maxVisiblePagesPerStep > 0
        ? state.data.maxVisiblePagesPerStep
        : state.data.steps.reduce((max, s) => Math.max(max, s.visiblePages), 0) || null;
    setLast({ sources: state.data.sources ?? [], rate: state.data.goalConversionRate, metric: modelMetric(state.data.nodeMetric), perStep });
  }, [state.data]);

  const activeMetric = metric ?? last.metric;
  const allSessions = last.sources.reduce((sum, s) => sum + num(s.sessions), 0);

  return (
    <section className="card page-impact-card tkp-card tkp-flow-card">
      <div className="page-impact-header">
        <div>
          <h2>Journey flow</h2>
          <p className="attribution-report-description">
            How goal-bound sessions move from step to step on the way to {goalPath}. Scroll sideways to follow longer journeys.
          </p>
        </div>
      </div>

      <div className="tkp-flow-filters">
        <div className="overview-chip">
          <span className="overview-chip-copy">
            <span className="overview-chip-label">Goal set</span>
            <span className="overview-chip-value">
              {goalPath}
              {last.rate != null ? ` · GCR ${formatGoalRate(last.rate)}` : ""}
            </span>
          </span>
        </div>
        <FilterDropdown
          appearance="chip"
          showDetail
          label="Source channel"
          value={sourceChannel}
          onChange={onSourceChannelChange}
          options={[
            { value: "", label: "All", detail: `${formatNumber(allSessions)} sessions` },
            ...last.sources.map((s) => ({ value: s.value, label: s.label, detail: `${formatNumber(num(s.sessions))} sessions` }))
          ]}
        />
        <FilterDropdown
          appearance="chip"
          label="Show on nodes"
          value={activeMetric}
          onChange={(v) => setMetric(v as NodeMetric)}
          options={METRICS.map((m) => ({ ...m, label: m.value === last.metric ? `${m.label} (model default)` : m.label }))}
        />
      </div>

      {state.data ? (
        <FlowBody data={state.data} goalPath={goalPath} metric={activeMetric} path={path} onClearPath={onClearPath} filtered={filtered} />
      ) : state.error ? (
        <p className="tkp-error">Journey flow failed to load: {state.error}</p>
      ) : (
        <CardLoader
          message={state.progress ?? "Loading journey flow"}
          subtitle={state.progress ? "The custom model is generating your report…" : "Fetching data from BigQuery…"}
        />
      )}

      <footer className="page-impact-footer">
        <p>
          {SOURCE}
          {` · Top ${STARTING_ROWS} rows per step; the rest are grouped`}
        </p>
      </footer>
    </section>
  );
}

function FlowBody({
  data,
  goalPath,
  metric,
  path,
  onClearPath,
  filtered
}: {
  data: BlockFlowResponse;
  goalPath: string;
  metric: NodeMetric;
  path: ConvertingPathRow | null;
  onClearPath: () => void;
  filtered: boolean;
}) {
  const columns = useMemo(() => columnsFor(data), [data]);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [highlight, setHighlight] = useState<{ id: string; column: number } | null>(null);
  const [popover, setPopover] = useState<PopoverAt | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ left: 0, width: 1, scroll: 1 });

  const columnOf = useMemo(() => {
    const map = new Map<number, number>();
    columns.forEach((c, i) => map.set(c.step, i));
    return map;
  }, [columns]);
  const lastIsGoal =
    columns.length > 0 && columns[columns.length - 1].shown.length > 0 && columns[columns.length - 1].shown.every((n) => n.page === goalPath);
  const totalSteps = Math.max(columns.length, data.totalSteps || 0);
  const nodeById = useMemo(() => new Map(data.nodes.map((n) => [n.id, n])), [data.nodes]);

  const pages = useMemo(() => (path ? pathPages(path) : []), [path]);
  const trace = useMemo(() => tracePath(data, pages), [data, pages]);

  useEffect(() => {
    if (path) setHighlight(null);
    setPopover(null);
  }, [path]);
  useEffect(() => {
    setHighlight(null);
    setPopover(null);
    setOpen(new Set());
  }, [data]);

  // Open steps whose extra (returned but grouped) nodes are on the traced path or highlighted.
  const effectiveOpen = useMemo(() => {
    const next = new Set(open);
    const reveal = (id: string) => {
      const node = nodeById.get(id);
      const index = node ? columnOf.get(node.step) : undefined;
      if (node && index != null && columns[index].extra.some((n) => n.id === id)) next.add(index);
    };
    trace.nodes.forEach(reveal);
    if (highlight) reveal(highlight.id);
    return next;
  }, [open, trace.nodes, highlight, nodeById, columnOf, columns]);

  const layout = useMemo(() => {
    const positions = new Map<string, { x: number; y: number; column: number }>();
    const groups: Array<{ column: number; x: number; y: number; grouped: number; extraRows: number; extraPages: number; extraBlocks: number; isOpen: boolean }> = [];
    let height = HEAD + NODE_H + PAD;

    columns.forEach((column, index) => {
      const x = PAD + index * COL;
      const isOpen = effectiveOpen.has(index);
      const nodes = isOpen ? [...column.shown, ...column.extra] : column.shown;
      nodes.forEach((node, row) => positions.set(node.id, { x, y: HEAD + row * ROW, column: index }));
      const bottom = HEAD + nodes.length * ROW;
      if (column.grouped > 0 || column.extra.length > 0) {
        groups.push({
          column: index,
          x,
          y: bottom,
          grouped: column.grouped,
          extraRows: column.extra.length,
          extraPages: column.extraPages,
          extraBlocks: column.extraBlocks,
          isOpen
        });
        const both = column.extra.length > 0 && column.grouped > 0 && isOpen;
        height = Math.max(height, bottom + GROUP_H + (both ? GROUP_H + 8 : 0) + PAD);
      } else {
        height = Math.max(height, bottom - (ROW - NODE_H) + PAD);
      }
    });

    const width = PAD * 2 + Math.max(0, columns.length - 1) * COL + NODE_W;
    return { positions, groups, width, height };
  }, [columns, effectiveOpen]);

  const active = useMemo(() => {
    if (highlight) {
      const nodes = new Set<string>([highlight.id]);
      const links = new Set<string>();
      for (const edge of data.edges) {
        if (edge.fromNodeId === highlight.id || edge.toNodeId === highlight.id) {
          links.add(edge.id);
          nodes.add(edge.fromNodeId);
          nodes.add(edge.toNodeId);
        }
      }
      return { on: true, nodes, links, strong: new Set([highlight.id]) };
    }
    if (path) {
      const nodes = new Set(trace.nodes);
      return { on: true, nodes, links: new Set(trace.edges), strong: nodes };
    }
    return { on: false, nodes: new Set<string>(), links: new Set<string>(), strong: new Set<string>() };
  }, [highlight, path, trace, data.edges]);

  const links = useMemo(() => {
    const maxSessions = Math.max(1, ...data.edges.map((e) => num(e.sessions)));
    const maxImpact = Math.max(0.0001, ...data.edges.map((e) => num(e.impact)));
    return data.edges
      .map((edge) => {
        const a = layout.positions.get(edge.fromNodeId);
        const b = layout.positions.get(edge.toNodeId);
        if (!a || !b || b.column <= a.column) return null;
        const from = nodeById.get(edge.fromNodeId);
        const to = nodeById.get(edge.toNodeId);
        return {
          id: edge.id,
          from: edge.fromNodeId,
          to: edge.toNodeId,
          d: curve(a, b),
          width: 1.25 + (num(edge.sessions) / maxSessions) * 6.75,
          color: impactColor(0.25 + (num(edge.impact) / maxImpact) * 0.75),
          title: `${from?.page ?? "?"} → ${to?.page ?? "?"} · ${formatNumber(num(edge.sessions))} sessions · impact ${num(edge.impact).toFixed(2)}`
        };
      })
      .filter((link): link is NonNullable<typeof link> => link !== null)
      .sort((p, q) => Number(active.links.has(p.id)) - Number(active.links.has(q.id)) || p.width - q.width);
  }, [data.edges, layout.positions, nodeById, active]);

  const updateView = useCallback(() => {
    const el = scrollRef.current;
    if (el) setView({ left: el.scrollLeft, width: el.clientWidth, scroll: Math.max(el.scrollWidth, 1) });
  }, []);
  useEffect(() => {
    updateView();
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(updateView);
    observer.observe(el);
    return () => observer.disconnect();
  }, [updateView, layout.width]);

  // Bring the highlighted node or the traced path into view.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const firstId = highlight ? highlight.id : path ? trace.nodes[0] : undefined;
    const first = firstId ? layout.positions.get(firstId) : undefined;
    if (first) el.scrollTo({ left: Math.max(0, first.x - COL), behavior: "smooth" });
  }, [highlight, path]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!popover) return;
    const close = () => setPopover(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest(".tkp-flow-pop") && !target.closest(".tkp-flow-node")) close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [popover]);

  if (data.nodes.length === 0) {
    return <p className="tkp-empty">No page flow data found for the selected filters.</p>;
  }

  const stepCount = columns.length;
  const first = Math.min(stepCount, Math.floor(view.left / COL) + 1);
  const last = Math.max(first, Math.min(stepCount, Math.floor((view.left + view.width + 40) / COL)));
  const scrollBy = (dir: number) => scrollRef.current?.scrollBy({ left: dir * COL, behavior: "smooth" });
  const stepLabel = (index: number) => (lastIsGoal && index === columns.length - 1 ? "Goal" : `Step ${columns[index].step}`);
  const highlightNode = highlight ? nodeById.get(highlight.id) : null;
  const tracedPages = trace.nodes.map((id) => nodeById.get(id)?.page ?? "");

  return (
    <div className="tkp-flow-wrap" ref={wrapRef}>
      {highlightNode && highlight ? (
        <div className="tkp-flow-banner" role="status">
          <span className="tkp-pill tone-blue">Highlight</span>
          <p>
            Highlighting journeys through <b>{blockLabel(highlightNode)}</b> on <b>{highlightNode.page}</b> at {stepLabel(highlight.column).toLowerCase()}.
          </p>
          <button type="button" className="tkp-link-button" onClick={() => setHighlight(null)}>
            Clear highlight
          </button>
        </div>
      ) : path ? (
        <div className="tkp-flow-banner" role="status">
          <span className="tkp-pill tone-blue">Path {path.rank}</span>
          <p>
            {trace.nodes.length === 0 ? (
              <>None of this path’s pages are in the journey flow for these filters.</>
            ) : trace.nodes.length === pages.length ? (
              <>
                Following <b>{pages.join(" › ")}</b> through the flow’s own links.
              </>
            ) : trace.nodes.length === 1 ? (
              <>
                The flow has <b>{tracedPages[0]}</b> from this path, but doesn’t link it to the path’s other pages.
              </>
            ) : (
              <>
                The flow links <b>{tracedPages.join(" › ")}</b>, {trace.nodes.length} of this path’s {pages.length} pages.
              </>
            )}
            {filtered ? " Top converting paths covers every source channel, so with one chosen here some of its journeys may not be in the flow." : ""}
          </p>
          <button type="button" className="tkp-link-button" onClick={onClearPath}>
            Clear
          </button>
        </div>
      ) : null}

      <div
        className="tkp-flow"
        ref={scrollRef}
        onScroll={() => {
          updateView();
          if (popover && scrollRef.current && Math.abs(scrollRef.current.scrollLeft - popover.scrollLeft) > 4) setPopover(null);
        }}
      >
        <div className="tkp-flow-canvas" style={{ width: layout.width, height: layout.height }}>
          <svg className="tkp-flow-edges" width={layout.width} height={layout.height} aria-hidden="true">
            {links.map((link) => (
              <path
                key={link.id}
                data-from={link.from}
                data-to={link.to}
                d={link.d}
                stroke={link.color}
                strokeOpacity={active.on ? (active.links.has(link.id) ? 0.9 : 0.07) : 0.85}
                strokeWidth={link.width.toFixed(1)}
                fill="none"
              >
                <title>{link.title}</title>
              </path>
            ))}
          </svg>

          {columns.map((_, index) => (
            <div key={`h-${index}`} className="tkp-flow-step" style={{ left: PAD + index * COL }}>
              {stepLabel(index)}
            </div>
          ))}

          {[...layout.positions.entries()].map(([id, pos]) => {
            const node = nodeById.get(id);
            if (!node) return null;
            const isGoal = node.page === goalPath;
            const dim = active.on && !active.nodes.has(id);
            return (
              <button
                key={id}
                type="button"
                data-node={id}
                className={`tkp-flow-node${isGoal ? " is-goal" : ""}${active.strong.has(id) ? " is-on" : ""}${dim ? " is-dim" : ""}`}
                style={{ left: pos.x, top: pos.y, width: NODE_W, height: NODE_H }}
                aria-label={`${node.page}, ${blockLabel(node)}, ${stepLabel(pos.column)}: ${metricText(node, metric)}`}
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  const wrap = wrapRef.current?.getBoundingClientRect();
                  if (!wrap) return;
                  setPopover((current) =>
                    current?.node.id === id
                      ? null
                      : {
                          node,
                          column: pos.column,
                          left: Math.max(0, Math.min(rect.left - wrap.left, wrap.width - 300)),
                          top: rect.bottom - wrap.top + 8,
                          scrollLeft: scrollRef.current?.scrollLeft ?? 0
                        }
                  );
                }}
              >
                <span className="tkp-flow-l1">
                  <b title={node.page}>{node.page}</b>
                  <em>{metricText(node, metric)}</em>
                </span>
                <span className="tkp-flow-l2">
                  <span title={blockLabel(node)}>{isGoal ? "Goal" : blockLabel(node)}</span>
                  <span>CTR {pct(node.ctr)}</span>
                </span>
              </button>
            );
          })}

          {layout.groups.map((group) => {
            // Pages the model grouped and didn't send can't be drawn with links, so
            // they point to the full page list instead.
            const groupedLink = (top: number) => (
              <Link
                key={`gl-${group.column}`}
                className="tkp-flow-group is-link"
                style={{ left: group.x, top, width: NODE_W }}
                to="/dashboard/pages"
                title="The model groups these pages and doesn't send them with the flow. See every page in Page level attribution."
              >
                + {formatNumber(group.grouped)} more {group.grouped === 1 ? "page" : "pages"} <span aria-hidden>→</span>
              </Link>
            );
            if (group.extraRows === 0) return groupedLink(group.y);
            const pages = group.extraPages + group.grouped;
            const label =
              pages > 0 && group.extraBlocks > 0
                ? `+ ${formatNumber(pages)} more pages, ${formatNumber(group.extraBlocks)} ${group.extraBlocks === 1 ? "block" : "blocks"}`
                : pages > 0
                  ? `+ ${formatNumber(pages)} more ${pages === 1 ? "page" : "pages"}`
                  : `+ ${formatNumber(group.extraBlocks)} more ${group.extraBlocks === 1 ? "block" : "blocks"}`;
            return (
              <div key={`g-${group.column}`}>
                <button
                  type="button"
                  className="tkp-flow-group"
                  style={{ left: group.x, top: group.y, width: NODE_W }}
                  aria-expanded={group.isOpen}
                  onClick={() =>
                    setOpen((current) => {
                      const next = new Set(current);
                      if (next.has(group.column)) next.delete(group.column);
                      else next.add(group.column);
                      return next;
                    })
                  }
                >
                  {group.isOpen ? `Show top ${STARTING_ROWS} only` : label}
                </button>
                {group.isOpen && group.grouped > 0 ? groupedLink(group.y + GROUP_H + 8) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div className="tkp-flow-scrubber">
        <button type="button" onClick={() => scrollBy(-1)} disabled={view.left <= 0} aria-label="Previous steps">
          ‹
        </button>
        <div
          className="tkp-flow-track"
          onClick={(event) => {
            const el = scrollRef.current;
            if (!el) return;
            const rect = event.currentTarget.getBoundingClientRect();
            el.scrollTo({ left: ((event.clientX - rect.left) / rect.width) * el.scrollWidth - el.clientWidth / 2, behavior: "smooth" });
          }}
        >
          <span className="tkp-flow-thumb" style={{ left: `${(view.left / view.scroll) * 100}%`, width: `${Math.min(100, (view.width / view.scroll) * 100)}%` }} />
          {columns.map((_, index) => (
            <span key={`t-${index}`} className="tkp-flow-tick" style={{ left: `${((index + 0.5) / stepCount) * 100}%` }}>
              {stepLabel(index)}
            </span>
          ))}
        </div>
        <button type="button" onClick={() => scrollBy(1)} disabled={view.left + view.width >= view.scroll - 1} aria-label="Next steps">
          ›
        </button>
        <span className="tkp-flow-range">
          Steps {first}–{last} of {formatNumber(totalSteps)}
        </span>
      </div>

      <div className="tkp-flow-legend">
        <span>
          <b>Attribution impact</b>
          <em>Low</em>
          <i className="tkp-flow-ramp" aria-hidden />
          <em>High</em>
        </span>
        <span>
          <b>Line weight = sessions</b>
        </span>
        <span>
          <i className="tkp-flow-grouped" aria-hidden />
          Grouped pages
        </span>
      </div>

      {popover ? (
        <div className="tkp-flow-pop" role="dialog" aria-label={`${popover.node.page} details`} style={{ left: popover.left, top: popover.top }}>
          <b>
            {popover.node.page} · {blockLabel(popover.node)}
          </b>
          <dl>
            <dt>Goal-bound sessions</dt>
            <dd>{formatNumber(num(popover.node.sessions))}</dd>
            <dt>CTR</dt>
            <dd>{pct(popover.node.ctr)}</dd>
            <dt>Attribution impact</dt>
            <dd>{num(popover.node.impact).toFixed(2)}</dd>
            <dt>Attribution value</dt>
            <dd>{num(popover.node.attributionValue).toFixed(2)}</dd>
            {typeof (popover.node as FlowNode).users === "number" ? (
              <>
                <dt>Users</dt>
                <dd>{formatNumber(num((popover.node as FlowNode).users))}</dd>
              </>
            ) : null}
            {typeof (popover.node as FlowNode).dropOffs === "number" ? (
              <>
                <dt>Drop-offs</dt>
                <dd>{formatNumber(num((popover.node as FlowNode).dropOffs))}</dd>
              </>
            ) : null}
          </dl>
          <div className="tkp-flow-pop-actions">
            <Link className="tkp-link" to={pageDetailHref(popover.node.page)}>
              Open page detail →
            </Link>
            <button
              type="button"
              className="tkp-link-button"
              onClick={() => {
                onClearPath();
                setHighlight({ id: popover.node.id, column: popover.column });
                setPopover(null);
              }}
            >
              Highlight journeys
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function curve(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const sx = a.x + NODE_W;
  const sy = a.y + NODE_H / 2;
  const ex = b.x;
  const ey = b.y + NODE_H / 2;
  const mx = (sx + ex) / 2;
  return `M${sx} ${sy}C${mx} ${sy} ${mx} ${ey} ${ex} ${ey}`;
}
