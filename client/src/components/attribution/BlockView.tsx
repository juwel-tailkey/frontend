import { useEffect, useMemo, useRef, useState } from "react";

import type { BlockFlowResponse, BlockFlowStep } from "../../types";
import { FilterDropdown } from "../ui/FilterDropdown";
import { formatNumber, formatPercent } from "../../utils/format";

type BlockViewProps = {
  data: BlockFlowResponse;
  sourceChannel: string;
  onSourceChannelChange: (value: string) => void;
};

const STEP_WINDOW = 6;
const COLUMN_GAP = 28;
const STEP_HEADING_H = 28;
const CARD_HEIGHT = 64;
const MORE_PAGES_H = 34;
const V_GAP = 12;
const CANVAS_PADDING = 4;

type PositionedNode = {
  id: string;
  page: string;
  sessions: number;
  contentBlock: string | null;
  ctr: number;
  x: number;
  y: number;
  height: number;
};

type StepHeading = {
  step: number;
  x: number;
  groupedPages: number;
  moreY: number | null;
};

type Link = {
  id: string;
  path: string;
  color: string;
  width: number;
};

function interpolateBlue(t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const from = { r: 0xcf, g: 0xe0, b: 0xfb };
  const to = { r: 0x0b, g: 0x3d, b: 0x91 };
  const r = Math.round(from.r + (to.r - from.r) * clamped);
  const g = Math.round(from.g + (to.g - from.g) * clamped);
  const b = Math.round(from.b + (to.b - from.b) * clamped);
  return `rgb(${r}, ${g}, ${b})`;
}

function visibleContentBlock(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function metricLabel(metric: string | undefined): string {
  if (!metric || metric === "goal_bound_sessions") {
    return "Goal-bound sessions";
  }
  return metric.replaceAll("_", " ");
}

function formatGoalRate(rate: number): string {
  if (!Number.isFinite(rate)) {
    return "—";
  }
  return `${(rate * 100).toFixed(2)}%`;
}

function stepsFor(data: BlockFlowResponse): BlockFlowStep[] {
  if (data.steps.length > 0) {
    return [...data.steps].sort((a, b) => a.step - b.step);
  }

  const seen = new Set<number>();
  for (const node of data.nodes) {
    seen.add(node.step);
  }

  return [...seen]
    .sort((a, b) => a - b)
    .map((step) => ({
      step,
      totalPages: 0,
      visiblePages: 0,
      groupedPages: 0,
      totalSessions: 0
    }));
}

function pagesPerStep(data: BlockFlowResponse, steps: BlockFlowStep[]): number {
  if (data.maxVisiblePagesPerStep && data.maxVisiblePagesPerStep > 0) {
    return data.maxVisiblePagesPerStep;
  }

  const visible = steps.reduce((max, step) => Math.max(max, step.visiblePages), 0);
  return visible > 0 ? visible : 3;
}

export function BlockView({ data, sourceChannel, onSourceChannelChange }: BlockViewProps) {
  const [windowStart, setWindowStart] = useState(0);
  const [trackWidth, setTrackWidth] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const steps = useMemo(() => stepsFor(data), [data]);
  const maxStart = Math.max(0, steps.length - STEP_WINDOW);
  const start = Math.min(windowStart, maxStart);
  const columnCount = Math.max(1, Math.min(STEP_WINDOW, steps.length));
  const cardWidth = useMemo(() => {
    const available = trackWidth > 0 ? trackWidth : 1120;
    const raw = Math.floor((available - CANVAS_PADDING * 2 - COLUMN_GAP * (columnCount - 1)) / columnCount);
    return Math.max(156, Math.min(250, raw));
  }, [columnCount, trackWidth]);

  useEffect(() => {
    setWindowStart(0);
  }, [data]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) {
      return;
    }

    const update = () => setTrackWidth(node.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [data]);

  const layout = useMemo(() => {
    const visibleSteps = steps.slice(start, start + STEP_WINDOW);
    const columnIndex = new Map(visibleSteps.map((step, index) => [step.step, index]));
    const visibleNodes = data.nodes.filter((node) => columnIndex.has(node.step));
    const columnRunningY = new Map<number, number>();
    const positioned = new Map<string, PositionedNode>();

    let maxImpact = 0;
    for (const node of visibleNodes) {
      maxImpact = Math.max(maxImpact, node.impact);
    }
    for (const edge of data.edges) {
      if (columnIndex.has(data.nodes.find((node) => node.id === edge.fromNodeId)?.step ?? -1)) {
        maxImpact = Math.max(maxImpact, edge.impact);
      }
    }
    const impactDivisor = maxImpact > 0 ? maxImpact : 1;

    let maxEdgeSessions = 0;
    for (const edge of data.edges) {
      if (Number.isFinite(edge.sessions)) {
        maxEdgeSessions = Math.max(maxEdgeSessions, edge.sessions);
      }
    }

    const sorted = [...visibleNodes].sort((a, b) => a.step - b.step || a.order - b.order);

    for (const node of sorted) {
      const contentBlock = visibleContentBlock(node.contentBlock);
      const height = CARD_HEIGHT;
      const column = columnIndex.get(node.step) ?? 0;
      const runningY = columnRunningY.get(node.step) ?? CANVAS_PADDING + STEP_HEADING_H;
      const x = CANVAS_PADDING + column * (cardWidth + COLUMN_GAP);

      positioned.set(node.id, {
        id: node.id,
        page: node.page,
        sessions: Number.isFinite(node.sessions) ? node.sessions : 0,
        contentBlock,
        ctr: Number.isFinite(node.ctr) ? node.ctr : 0,
        x,
        y: runningY,
        height
      });

      columnRunningY.set(node.step, runningY + height + V_GAP);
    }

    let columnBottom = CANVAS_PADDING + STEP_HEADING_H;
    for (const columnEnd of columnRunningY.values()) {
      columnBottom = Math.max(columnBottom, columnEnd);
    }

    const headings: StepHeading[] = visibleSteps.map((step) => {
      const column = columnIndex.get(step.step) ?? 0;
      const groupedPages = step.groupedPages > 0 ? step.groupedPages : 0;

      return {
        step: step.step,
        x: CANVAS_PADDING + column * (cardWidth + COLUMN_GAP),
        groupedPages,
        moreY: groupedPages > 0 ? columnBottom : null
      };
    });

    const links: Link[] = [];
    for (const edge of data.edges) {
      const source = positioned.get(edge.fromNodeId);
      const target = positioned.get(edge.toNodeId);
      if (!source || !target) {
        continue;
      }

      const sx = source.x + cardWidth;
      const sy = source.y + source.height / 2;
      const tx = target.x;
      const ty = target.y + target.height / 2;
      const midX = sx + (tx - sx) / 2;
      const sessions = Number.isFinite(edge.sessions) ? edge.sessions : 0;
      const thickness = maxEdgeSessions > 0 ? 1.25 + (sessions / maxEdgeSessions) * 6.75 : 1.75;

      links.push({
        id: edge.id,
        path: `M ${sx},${sy} C ${midX},${sy} ${midX},${ty} ${tx},${ty}`,
        color: interpolateBlue(edge.impact / impactDivisor),
        width: thickness
      });
    }

    links.sort((a, b) => a.width - b.width);

    let width = CANVAS_PADDING * 2;
    let height = CANVAS_PADDING * 2 + STEP_HEADING_H;
    for (const node of positioned.values()) {
      width = Math.max(width, node.x + cardWidth + CANVAS_PADDING);
      height = Math.max(height, node.y + node.height + CANVAS_PADDING);
    }
    for (const heading of headings) {
      width = Math.max(width, heading.x + cardWidth + CANVAS_PADDING);
      if (heading.moreY !== null) {
        height = Math.max(height, heading.moreY + MORE_PAGES_H + CANVAS_PADDING);
      }
    }

    return {
      nodes: [...positioned.values()],
      headings,
      links,
      width,
      height,
      firstStep: visibleSteps[0]?.step ?? 0,
      lastStep: visibleSteps[visibleSteps.length - 1]?.step ?? 0
    };
  }, [cardWidth, data, start, steps]);

  const sourceSessions = data.sources.reduce(
    (sum, source) => sum + (Number.isFinite(source.sessions) ? source.sessions : 0),
    0
  );
  const totalSteps = data.totalSteps > 0 ? data.totalSteps : steps.length;
  const goalLabel = data.goal.path || "goal";
  const shownPages = pagesPerStep(data, steps);
  const tickLabels = Array.from({ length: totalSteps }, (_, index) =>
    index + 1 === totalSteps ? "Goal" : `Step ${index + 1}`
  );
  const visibleSpan = Math.max(0, layout.lastStep - layout.firstStep + 1);
  const fillLeft = totalSteps > 0 ? ((Math.max(layout.firstStep, 1) - 1) / totalSteps) * 100 : 0;
  const fillWidth = totalSteps > 0 ? (visibleSpan / totalSteps) * 100 : 0;

  return (
    <section className="card block-view-card">
      <div className="journey-flow-header">
        <div>
          <h2>Journey flow</h2>
          <p className="attribution-report-description">
            How goal-bound sessions move from step to step on the way to {goalLabel}. Scroll sideways to follow longer
            journeys.
          </p>
        </div>
      </div>

      <div className="journey-flow-filters">
        <div className="journey-flow-chip">
          <span className="journey-flow-chip-copy">
            <span className="journey-flow-chip-label">Goal set</span>
            <span className="journey-flow-chip-value">
              {data.goal.path} · GCR {formatGoalRate(data.goalConversionRate)}
            </span>
          </span>
          <span className="journey-flow-chip-chevron" aria-hidden>
            ▾
          </span>
        </div>
        <FilterDropdown
          appearance="chip"
          showDetail
          label="Source channel"
          value={sourceChannel}
          onChange={onSourceChannelChange}
          options={[
            { value: "", label: "All", detail: `${formatNumber(sourceSessions)} sessions` },
            ...data.sources.map((option) => ({
              value: option.value,
              label: option.label,
              detail: `${formatNumber(option.sessions)} sessions`
            }))
          ]}
        />
        <div className="journey-flow-chip">
          <span className="journey-flow-chip-copy">
            <span className="journey-flow-chip-label">Show on nodes</span>
            <span className="journey-flow-chip-value">{metricLabel(data.nodeMetric)}</span>
          </span>
          <span className="journey-flow-chip-chevron" aria-hidden>
            ▾
          </span>
        </div>
      </div>

      {data.nodes.length === 0 ? (
        <p className="block-view-empty">No page flow data found for the selected date range.</p>
      ) : (
        <>
          <div className="journey-flow-stage" ref={scrollRef}>
            <div className="block-view-scroll">
            <div className="block-view-canvas" style={{ width: layout.width, height: layout.height }}>
              <svg className="block-view-links" width={layout.width} height={layout.height}>
                {layout.links.map((link) => (
                  <path
                    key={link.id}
                    d={link.path}
                    stroke={link.color}
                    strokeWidth={link.width}
                    fill="none"
                    strokeLinecap="round"
                    opacity={0.9}
                  />
                ))}
              </svg>

              {layout.headings.map((heading) => (
                <div key={`step-${heading.step}`} className="journey-step-label" style={{ left: heading.x }}>
                  Step {heading.step}
                </div>
              ))}

              {layout.nodes.map((node) => (
                <article
                  key={node.id}
                  className="journey-node"
                  style={{ left: node.x, top: node.y, width: cardWidth, height: node.height }}
                >
                  <div className="journey-node-top">
                    <span className="journey-node-page" title={node.page}>
                      {node.page}
                    </span>
                    <strong>{formatNumber(node.sessions)}</strong>
                  </div>
                  <div className="journey-node-meta">
                    {node.contentBlock ? (
                      <span className="journey-node-content" title={node.contentBlock}>
                        {node.contentBlock}
                      </span>
                    ) : (
                      <span />
                    )}
                    <span className="journey-node-ctr">CTR {formatPercent(node.ctr * 100)}</span>
                  </div>
                </article>
              ))}

              {layout.headings.map((heading) =>
                heading.moreY !== null ? (
                  <div key={`more-${heading.step}`} className="journey-more-pages" style={{ left: heading.x, top: heading.moreY }}>
                    <em>+ {formatNumber(heading.groupedPages)}</em> more pages
                  </div>
                ) : null
              )}
            </div>
            </div>
          </div>

          <div className="journey-scrubber">
            <button
              type="button"
              onClick={() => setWindowStart((current) => Math.max(0, Math.min(current, maxStart) - 1))}
              disabled={start === 0}
              aria-label="Previous steps"
            >
              ‹
            </button>
            <div className="journey-scrubber-rail">
              <div className="journey-scrubber-track">
                <div className="journey-scrubber-fill" style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }} />
              </div>
              {tickLabels.length > 0 ? (
                <div className="journey-scrubber-ticks">
                  {tickLabels.map((label, index) => (
                    <span key={`${label}-${index}`}>{label}</span>
                  ))}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setWindowStart((current) => Math.min(maxStart, Math.min(current, maxStart) + 1))}
              disabled={start >= maxStart}
              aria-label="Next steps"
            >
              ›
            </button>
            <span className="journey-scrubber-count">
              Steps {layout.firstStep}–{layout.lastStep} of {formatNumber(totalSteps)}
            </span>
          </div>

          <div className="journey-flow-legend">
            <span className="journey-impact-key">
              <strong>Attribution impact</strong>
              <em>Low</em>
              <span className="journey-impact-bar" />
              <em>High</em>
            </span>
            <span>Line weight = sessions</span>
            <span className="journey-grouped-key">
              <span className="journey-grouped-icon" aria-hidden />
              Grouped pages (click to expand)
            </span>
          </div>
        </>
      )}

      <p className="journey-flow-source">
        Source: GA4 via BigQuery · Top {formatNumber(shownPages)} pages per step; the rest are grouped
      </p>
    </section>
  );
}
