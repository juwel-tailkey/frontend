import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { FilterDropdown } from "../../components/ui/FilterDropdown";
import type { BlockFlowEdge, BlockFlowNode, BlockFlowResponse, BlockFlowSourceOption, ConvertingPathRow } from "../../types";
import { formatNumber } from "../../utils/format";
import { pageDetailHref } from "../links";
import type { ReportState } from "../useReport";
import { CardLoader } from "../../components/ui/CardLoader";
import { SOURCE } from "../ui";

/*
 * Journey flow in the prototype's layout, fed by the existing block-view
 * report. Shows the top 3 nodes per step with the rest grouped behind a
 * "+ N more pages" button, curved links weighted by sessions and shaded by
 * attribution impact, a node detail popover, and highlighting for one node's
 * journeys or for a path picked in Top converting paths.
 */

const TOP_PER_STEP = 3;
const COL = 260; // column pitch
const NODE_W = 196;
const NODE_H = 58;
const ROW = 74; // row pitch
const HEAD = 28; // step label height
const PAD = 12;

type NodeMetric = "sessions" | "ctr" | "attributionValue" | "impact";

const METRIC_OPTIONS: Array<{ value: NodeMetric; label: string }> = [
  { value: "sessions", label: "Goal-bound sessions" },
  { value: "ctr", label: "CTR" },
  { value: "attributionValue", label: "Attribution value" },
  { value: "impact", label: "Attribution impact" }
];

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
export function impactColor(t: number): string {
  const from = [201, 211, 236];
  const to = [37, 57, 109];
  const k = Math.max(0, Math.min(1, t));
  return `rgb(${from.map((v, i) => Math.round(v + (to[i] - v) * k)).join(",")})`;
}

function formatGoalRate(rate: number): string {
  if (!Number.isFinite(rate)) return "—";
  return `${(Math.abs(rate) <= 1 ? rate * 100 : rate).toFixed(2)}%`;
}

type StepColumn = { step: number; all: BlockFlowNode[]; grouped: number };

function columnsFor(data: BlockFlowResponse): StepColumn[] {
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
      const all = (byStep.get(step) ?? []).slice().sort((a, b) => num(b.sessions) - num(a.sessions) || a.order - b.order);
      const grouped = Math.max(0, data.steps.find((s) => s.step === step)?.groupedPages ?? 0);
      return { step, all, grouped };
    });
}

/** Which nodes a converting path passes through: its k-th page at the k-th step. */
function pathMatches(columns: StepColumn[], path: ConvertingPathRow | null): Map<number, string> {
  const matched = new Map<number, string>(); // column index -> node id
  if (!path) return matched;
  const steps = path.nodes.filter((n) => n.type !== "entry");
  steps.forEach((step, k) => {
    // Pages line up with steps from the entry; the goal sits in whichever step holds it.
    const order = step.type === "goal" ? [k, ...columns.map((_, i) => columns.length - 1 - i)] : [k];
    for (const index of order) {
      const node = columns[index]?.all.find((n) => n.page === step.label);
      if (node && !matched.has(index)) {
        matched.set(index, node.id);
        return;
      }
    }
  });
  return matched;
}

type Popover = { node: BlockFlowNode; columnIndex: number; left: number; top: number; scrollLeft: number };

export function JourneyFlowCard({
  state,
  goalPath,
  sourceChannel,
  onSourceChannelChange,
  path,
  onClearPath
}: {
  state: ReportState<BlockFlowResponse>;
  goalPath: string;
  sourceChannel: string;
  onSourceChannelChange: (value: string) => void;
  path: ConvertingPathRow | null;
  onClearPath: () => void;
}) {
  const [metric, setMetric] = useState<NodeMetric>("sessions");
  // Keep the last filter options while a new source channel loads, so the filters stay put.
  const [lastSources, setLastSources] = useState<{ sources: BlockFlowSourceOption[]; rate: number | null }>({ sources: [], rate: null });
  useEffect(() => {
    if (state.data) setLastSources({ sources: state.data.sources ?? [], rate: state.data.goalConversionRate });
  }, [state.data]);

  const allSessions = lastSources.sources.reduce((sum, s) => sum + num(s.sessions), 0);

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
              {lastSources.rate != null ? ` · GCR ${formatGoalRate(lastSources.rate)}` : ""}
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
            ...lastSources.sources.map((s) => ({ value: s.value, label: s.label, detail: `${formatNumber(num(s.sessions))} sessions` }))
          ]}
        />
        <FilterDropdown appearance="chip" label="Show on nodes" value={metric} onChange={(v) => setMetric(v as NodeMetric)} options={METRIC_OPTIONS} />
      </div>

      {state.data ? (
        <FlowBody data={state.data} goalPath={goalPath} metric={metric} path={path} onClearPath={onClearPath} />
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
          {SOURCE} · Top {TOP_PER_STEP} pages per step; the rest are grouped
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
  onClearPath
}: {
  data: BlockFlowResponse;
  goalPath: string;
  metric: NodeMetric;
  path: ConvertingPathRow | null;
  onClearPath: () => void;
}) {
  const columns = useMemo(() => columnsFor(data), [data]);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [highlight, setHighlight] = useState<{ nodeId: string; columnIndex: number } | null>(null);
  const [popover, setPopover] = useState<Popover | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ left: 0, width: 1, scroll: 1 });

  const matched = useMemo(() => pathMatches(columns, path), [columns, path]);

  // Picking a path replaces any node highlight; new data resets the view.
  useEffect(() => {
    if (path) setHighlight(null);
    setPopover(null);
  }, [path]);
  useEffect(() => {
    setHighlight(null);
    setPopover(null);
    setOpen(new Set());
  }, [data]);

  // Open any step whose matched page sits below the top 3, so the path is visible.
  const effectiveOpen = useMemo(() => {
    const next = new Set(open);
    matched.forEach((nodeId, columnIndex) => {
      const index = columns[columnIndex]?.all.findIndex((n) => n.id === nodeId) ?? -1;
      if (index >= TOP_PER_STEP) next.add(columnIndex);
    });
    if (highlight) {
      const index = columns[highlight.columnIndex]?.all.findIndex((n) => n.id === highlight.nodeId) ?? -1;
      if (index >= TOP_PER_STEP) next.add(highlight.columnIndex);
    }
    return next;
  }, [open, matched, highlight, columns]);

  const lastIsGoal = columns.length > 0 && columns[columns.length - 1].all.length > 0 && columns[columns.length - 1].all.every((n) => n.page === goalPath);

  const layout = useMemo(() => {
    const positions = new Map<string, { x: number; y: number; columnIndex: number }>();
    let height = HEAD + NODE_H + PAD;
    const groups: Array<{ columnIndex: number; x: number; y: number; extra: number; grouped: number; isOpen: boolean }> = [];

    columns.forEach((column, columnIndex) => {
      const isOpen = effectiveOpen.has(columnIndex);
      const visible = isOpen ? column.all : column.all.slice(0, TOP_PER_STEP);
      const x = PAD + columnIndex * COL;
      visible.forEach((node, row) => positions.set(node.id, { x, y: HEAD + row * ROW, columnIndex }));
      const extra = Math.max(0, column.all.length - TOP_PER_STEP);
      const bottom = HEAD + visible.length * ROW;
      if (extra > 0 || column.grouped > 0) {
        groups.push({ columnIndex, x, y: bottom, extra, grouped: column.grouped, isOpen });
        height = Math.max(height, bottom + 34 + (isOpen && extra > 0 && column.grouped > 0 ? 40 : 0) + PAD);
      } else {
        height = Math.max(height, bottom - (ROW - NODE_H) + PAD);
      }
    });

    const width = PAD * 2 + Math.max(0, columns.length - 1) * COL + NODE_W;
    return { positions, groups, width, height };
  }, [columns, effectiveOpen]);

  const nodeById = useMemo(() => new Map(data.nodes.map((n) => [n.id, n])), [data.nodes]);

  // Active set for dimming.
  const active = useMemo(() => {
    if (highlight) {
      const nodes = new Set<string>([highlight.nodeId]);
      const edges = new Set<string>();
      for (const edge of data.edges) {
        if (edge.fromNodeId === highlight.nodeId || edge.toNodeId === highlight.nodeId) {
          edges.add(edge.id);
          nodes.add(edge.fromNodeId);
          nodes.add(edge.toNodeId);
        }
      }
      return { on: true, nodes, edges, strong: new Set([highlight.nodeId]) };
    }
    if (path) {
      const nodes = new Set(matched.values());
      const edges = new Set<string>();
      for (const edge of data.edges) {
        const from = layout.positions.get(edge.fromNodeId);
        const to = layout.positions.get(edge.toNodeId);
        if (from && to && to.columnIndex === from.columnIndex + 1 && matched.get(from.columnIndex) === edge.fromNodeId && matched.get(to.columnIndex) === edge.toNodeId) {
          edges.add(edge.id);
        }
      }
      return { on: true, nodes, edges, strong: nodes };
    }
    return { on: false, nodes: new Set<string>(), edges: new Set<string>(), strong: new Set<string>() };
  }, [highlight, path, matched, data.edges, layout.positions]);

  const links = useMemo(() => {
    const maxSessions = Math.max(1, ...data.edges.map((e) => num(e.sessions)));
    const maxImpact = Math.max(0.0001, ...data.edges.map((e) => num(e.impact)));
    const drawn: Array<{ edge: BlockFlowEdge; d: string; width: number; color: string; opacity: number; title: string }> = [];
    for (const edge of data.edges) {
      const a = layout.positions.get(edge.fromNodeId);
      const b = layout.positions.get(edge.toNodeId);
      if (!a || !b || b.columnIndex <= a.columnIndex) continue;
      const sx = a.x + NODE_W;
      const sy = a.y + NODE_H / 2;
      const ex = b.x;
      const ey = b.y + NODE_H / 2;
      const mx = (sx + ex) / 2;
      const isOn = active.edges.has(edge.id);
      const from = nodeById.get(edge.fromNodeId);
      const to = nodeById.get(edge.toNodeId);
      drawn.push({
        edge,
        d: `M${sx} ${sy}C${mx} ${sy} ${mx} ${ey} ${ex} ${ey}`,
        width: 1 + (num(edge.sessions) / maxSessions) * 9,
        color: impactColor(0.25 + (num(edge.impact) / maxImpact) * 0.75),
        opacity: active.on ? (isOn ? 0.9 : 0.07) : 0.85,
        title: `${from?.page ?? "?"} → ${to?.page ?? "?"} · ${formatNumber(num(edge.sessions))} sessions · impact ${num(edge.impact).toFixed(2)}`
      });
    }
    // Draw thin links first so the heaviest journeys sit on top; active ones last.
    return drawn.sort((p, q) => Number(active.edges.has(p.edge.id)) - Number(active.edges.has(q.edge.id)) || p.width - q.width);
  }, [data.edges, layout.positions, active, nodeById]);

  // Scrubber state follows the scroll position.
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

  // Bring the highlighted path or node into view.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const target = highlight ? layout.positions.get(highlight.nodeId) : path ? layout.positions.get([...matched.values()][0] ?? "") : null;
    if (target) el.scrollTo({ left: Math.max(0, target.x - COL), behavior: "smooth" });
  }, [highlight, path, matched, layout.positions]);

  // Close the popover on Escape and outside clicks (sideways scrolling closes it too, below).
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
  const highlightNode = highlight ? nodeById.get(highlight.nodeId) : null;
  const matchedSteps = matched.size;
  const pathPages = path ? path.nodes.filter((n) => n.type !== "entry").map((n) => n.label) : [];

  return (
    <div className="tkp-flow-wrap" ref={wrapRef}>
      {highlightNode ? (
        <div className="tkp-flow-banner" role="status">
          <span className="tkp-pill tone-blue">Highlight</span>
          <p>
            Highlighting journeys through <b>{blockLabel(highlightNode)}</b> on <b>{highlightNode.page}</b> at step {columns[highlight!.columnIndex]?.step}.
          </p>
          <button type="button" className="tkp-link-button" onClick={() => setHighlight(null)}>
            Clear highlight
          </button>
        </div>
      ) : path ? (
        <div className="tkp-flow-banner" role="status">
          <span className="tkp-pill tone-blue">Path {path.rank}</span>
          <p>
            {matchedSteps > 0 ? (
              <>
                Showing journeys that follow <b>{pathPages.join(" › ")}</b>
                {matchedSteps < pathPages.length ? ` (${matchedSteps} of ${pathPages.length} steps are in this flow)` : ""}.
              </>
            ) : (
              <>This path’s pages aren’t in the journey flow for these filters.</>
            )}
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
              <path key={link.edge.id} d={link.d} stroke={link.color} strokeOpacity={link.opacity} strokeWidth={link.width.toFixed(1)} fill="none">
                <title>{link.title}</title>
              </path>
            ))}
          </svg>

          {columns.map((column, columnIndex) => (
            <div key={`h-${column.step}`} className="tkp-flow-step" style={{ left: PAD + columnIndex * COL }}>
              {lastIsGoal && columnIndex === columns.length - 1 ? "Goal" : `Step ${column.step}`}
            </div>
          ))}

          {[...layout.positions.entries()].map(([id, pos]) => {
            const node = nodeById.get(id);
            if (!node) return null;
            const isGoal = node.page === goalPath;
            const isStrong = active.strong.has(id);
            const dim = active.on && !active.nodes.has(id);
            return (
              <button
                key={id}
                type="button"
                className={`tkp-flow-node${isGoal ? " is-goal" : ""}${isStrong ? " is-on" : ""}${dim ? " is-dim" : ""}`}
                style={{ left: pos.x, top: pos.y, width: NODE_W, height: NODE_H }}
                aria-label={`${node.page}, ${blockLabel(node)}, step ${node.step}: ${metricText(node, metric)}`}
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  const wrap = wrapRef.current?.getBoundingClientRect();
                  if (!wrap) return;
                  setPopover((current) =>
                    current?.node.id === id
                      ? null
                      : {
                          node,
                          columnIndex: pos.columnIndex,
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

          {layout.groups.map((group) =>
            group.extra > 0 ? (
              <button
                key={`g-${group.columnIndex}`}
                type="button"
                className="tkp-flow-group"
                style={{ left: group.x, top: group.y, width: NODE_W }}
                aria-expanded={group.isOpen}
                onClick={() =>
                  setOpen((current) => {
                    const next = new Set(current);
                    if (group.isOpen) next.delete(group.columnIndex);
                    else next.add(group.columnIndex);
                    return next;
                  })
                }
              >
                {group.isOpen ? "Show top 3 only" : `+ ${formatNumber(group.extra + group.grouped)} more pages`}
              </button>
            ) : null
          )}

          {layout.groups.map((group) =>
            group.extra > 0 && group.isOpen && group.grouped > 0 ? (
              <div
                key={`gs-${group.columnIndex}`}
                className="tkp-flow-group is-static"
                style={{ left: group.x, top: group.y + 40, width: NODE_W }}
                title="The report groups these pages and doesn’t list them"
              >
                + {formatNumber(group.grouped)} more grouped by the report
              </div>
            ) : group.extra === 0 ? (
              <div
                key={`g-${group.columnIndex}`}
                className="tkp-flow-group is-static"
                style={{ left: group.x, top: group.y, width: NODE_W }}
                title="The report groups these pages and doesn’t list them"
              >
                + {formatNumber(group.grouped)} more pages
              </div>
            ) : null
          )}
        </div>
      </div>

      <div className="tkp-flow-scrubber">
        <button type="button" onClick={() => scrollBy(-1)} disabled={view.left <= 0} aria-label="Scroll journey left">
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
          {columns.map((column, index) => (
            <span key={`t-${column.step}`} className="tkp-flow-tick" style={{ left: `${((index + 0.5) / stepCount) * 100}%` }}>
              {lastIsGoal && index === stepCount - 1 ? "Goal" : `Step ${column.step}`}
            </span>
          ))}
        </div>
        <button type="button" onClick={() => scrollBy(1)} disabled={view.left + view.width >= view.scroll - 1} aria-label="Scroll journey right">
          ›
        </button>
        <span className="tkp-flow-range">
          Steps {first}–{last} of {stepCount}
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
          Grouped pages (click to expand)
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
                setHighlight({ nodeId: popover.node.id, columnIndex: popover.columnIndex });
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
