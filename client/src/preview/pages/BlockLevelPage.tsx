import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { FilterDropdown } from "../../components/ui/FilterDropdown";
import { useDateRange } from "../../context/DateRangeContext";
import type { BlockFlowResponse, ConvertingPathRow, ConvertingPathsReportResponse } from "../../types";
import { BlocksTable } from "../BlocksTable";
import { blocksForPage, pagesWithBlocks, type BlockSummary } from "../flow";
import { toSegmentId, useActiveSegments, useReport } from "../useReport";
import { FilterBar, Insight, PreviewPage, ReportCard, ReportGate, ReportHeader, SOURCE } from "../ui";
import { pageDetailLink } from "./PageLevelPage";

export function BlockLevelPage() {
  return <PreviewPage>{(project) => <BlockLevelReport projectId={project.id} goalPath={project.goal.path} />}</PreviewPage>;
}

function BlockLevelReport({ projectId, goalPath }: { projectId: number; goalPath: string }) {
  const { dateRange } = useDateRange();
  const [segmentId, setSegmentId] = useState("");
  const segments = useActiveSegments(true, projectId);

  const paths = useReport<ConvertingPathsReportResponse>("top-converting-paths", projectId, {
    start: dateRange.start,
    end: dateRange.end
  });
  const flow = useReport<BlockFlowResponse>("block-view", projectId, {
    start: dateRange.start,
    end: dateRange.end,
    segmentId: toSegmentId(segmentId)
  });

  return (
    <>
      <ReportHeader
        crumbs={[{ label: "Reports" }, { label: "Block level attribution" }]}
        title="Block level attribution"
        description="See which parts of a page earn its credit: CTAs, tables, forms and content blocks."
      />
      <FilterBar
        goalPath={goalPath}
        segments={segments}
        segmentId={segmentId}
        onSegmentChange={setSegmentId}
        onReset={() => setSegmentId("")}
      />
      <ReportGate state={paths} label="Converting paths">
        {(pathData) => (
          <ReportGate state={flow} label="Journey flow">
            {(flowData) => <BlockLevelBody paths={pathData.rows} flow={flowData} goalPath={goalPath} />}
          </ReportGate>
        )}
      </ReportGate>
    </>
  );
}

function touchpoints(row: ConvertingPathRow): string[] {
  return row.nodes.filter((node) => node.type === "touchpoint").map((node) => node.label);
}

function BlockLevelBody({ paths, flow, goalPath }: { paths: ConvertingPathRow[]; flow: BlockFlowResponse; goalPath: string }) {
  const [params, setParams] = useSearchParams();
  const withBlocks = useMemo(() => pagesWithBlocks(flow), [flow]);
  const [selectedBlock, setSelectedBlock] = useState<string | null>(null);

  const requested = params.get("path");
  const firstPathWithBlocks = paths.find((row) => touchpoints(row).some((page) => withBlocks.has(page)));
  const pathRank = Number(params.get("rank")) || (requested ? paths.find((row) => touchpoints(row).includes(requested))?.rank : undefined) || firstPathWithBlocks?.rank || paths[0]?.rank;
  const currentPath = paths.find((row) => row.rank === pathRank) ?? paths[0] ?? null;
  const pathPages = currentPath ? touchpoints(currentPath) : [];
  const page =
    (requested && withBlocks.has(requested) ? requested : null) ??
    pathPages.find((item) => withBlocks.has(item)) ??
    [...withBlocks][0] ??
    null;

  const blocks = page ? blocksForPage(flow, page) : [];
  const ranked = [...blocks].sort((a, b) => b.attributionValue - a.attributionValue);
  const best = ranked[0];
  const totalValue = blocks.reduce((sum, block) => sum + block.attributionValue, 0);
  const lowest = ranked.length > 1 ? ranked[ranked.length - 1] : null;

  function choose(next: { rank?: number; path?: string }) {
    const merged: Record<string, string> = {};
    const rank = next.rank ?? currentPath?.rank;
    if (rank) merged.rank = String(rank);
    if (next.path) merged.path = next.path;
    setParams(merged);
    setSelectedBlock(null);
  }

  if (withBlocks.size === 0) {
    return (
      <ReportCard title="No block events yet" source={SOURCE}>
        <div className="tkp-empty-box">
          <strong>None of your pages send block events for these dates</strong>
          <p>
            Block level attribution needs content-block events (CTA clicks, form starts, table views) in the journey flow. Once
            they arrive, each page’s blocks are ranked here.
          </p>
        </div>
      </ReportCard>
    );
  }

  const tabs = paths.slice(0, 3);

  return (
    <>
      <ReportCard
        title="Choose a page from a converting path"
        description="Click a page in the journey to see its blocks below. Pages without block events are greyed out."
        actions={
          <div className="tkp-path-actions">
            <div className="tkp-segmented" role="tablist" aria-label="Converting paths">
              {tabs.map((row) => (
                <button
                  key={row.rank}
                  type="button"
                  role="tab"
                  aria-selected={row.rank === currentPath?.rank}
                  className={row.rank === currentPath?.rank ? "is-on" : undefined}
                  onClick={() => choose({ rank: row.rank })}
                >
                  Path {row.rank}
                </button>
              ))}
            </div>
            {paths.length > 3 ? (
              <FilterDropdown
                appearance="chip"
                label="Other paths"
                value={currentPath && currentPath.rank > 3 ? String(currentPath.rank) : ""}
                onChange={(value) => value && choose({ rank: Number(value) })}
                options={[
                  { value: "", label: "Choose…" },
                  ...paths.slice(3).map((row) => ({
                    value: String(row.rank),
                    label: `Path ${row.rank}`,
                    detail: touchpoints(row).join(" › ")
                  }))
                ]}
              />
            ) : null}
          </div>
        }
      >
        {currentPath ? (
          <div className="tkp-path-row">
            {currentPath.nodes.map((node, index) => {
              const isPage = node.type === "touchpoint";
              const has = isPage && withBlocks.has(node.label);
              const on = isPage && node.label === page;
              return (
                <span key={`${index}-${node.label}`} className="tkp-path-step">
                  {index > 0 ? <span className="tkp-path-arrow">›</span> : null}
                  {isPage ? (
                    <button
                      type="button"
                      className={`tkp-path-node${on ? " is-on" : ""}${has ? "" : " is-off"}`}
                      disabled={!has}
                      onClick={() => choose({ path: node.label })}
                    >
                      {on ? <span className="tkp-viewing">Viewing</span> : null}
                      <b>{node.label}</b>
                      <small>
                        Step {index} · {has ? `${blocksForPage(flow, node.label).length} blocks` : "No block events"}
                      </small>
                    </button>
                  ) : (
                    <span className={`tkp-path-node is-static ${node.type}`}>
                      <b>{node.label}</b>
                      <small>{node.type === "entry" ? "Entry" : "Goal"}</small>
                    </span>
                  )}
                </span>
              );
            })}
          </div>
        ) : null}
        {page && !pathPages.includes(page) ? (
          <p className="tkp-note">
            Showing {page}, which isn’t on this path. Pick a highlighted page above to switch.
          </p>
        ) : null}
      </ReportCard>

      {page && best ? (
        <Insight>
          The {best.block} block carries {totalValue > 0 ? Math.round((best.attributionValue / totalValue) * 100) : 0}% of {page}’s block
          credit.
          {lowest && lowest.block !== best.block
            ? ` The ${lowest.block} block earns the least, so it’s the first candidate to shorten or move lower.`
            : ""}{" "}
          <Link to={pageDetailLink(page)}>Open page detail →</Link>
        </Insight>
      ) : null}

      {page ? (
        <div className="tkp-grid tkp-grid-preview">
          <ReportCard
            title="Page preview"
            description="Blocks in the order the data lists them, shaded by attribution value. A schematic, not a screenshot."
          >
            <BlockPreview page={page} blocks={blocks} selected={selectedBlock} onSelect={setSelectedBlock} />
          </ReportCard>
          <ReportCard
            title="Blocks ranked"
            description={`Click a block to highlight it in the preview. Interactions are goal-bound sessions that reached the block on the way to ${goalPath}.`}
            source={`${SOURCE} · Values are session-weighted across journey steps`}
          >
            <BlocksTable
              blocks={blocks}
              selected={selectedBlock}
              onSelect={(block) => setSelectedBlock((current) => (current === block ? null : block))}
            />
          </ReportCard>
        </div>
      ) : null}
    </>
  );
}

function BlockPreview({
  page,
  blocks,
  selected,
  onSelect
}: {
  page: string;
  blocks: BlockSummary[];
  selected: string | null;
  onSelect: (block: string | null) => void;
}) {
  const ordered = [...blocks].sort((a, b) => a.order - b.order);
  const max = Math.max(0.0001, ...blocks.map((block) => block.attributionValue));

  return (
    <div className="tkp-preview">
      <div className="tkp-preview-bar">{page}</div>
      <div className="tkp-preview-body">
        {ordered.map((block) => {
          const t = block.attributionValue / max;
          return (
            <button
              key={block.block}
              type="button"
              className={`tkp-preview-block${selected === block.block ? " is-on" : ""}`}
              style={{ background: `rgba(63, 109, 240, ${(0.06 + t * 0.45).toFixed(2)})` }}
              onClick={() => onSelect(selected === block.block ? null : block.block)}
            >
              <span>
                {block.block} · {block.attributionValue.toFixed(2)}
              </span>
            </button>
          );
        })}
      </div>
      <div className="tkp-preview-legend">
        <span>Low value</span>
        <span className="tkp-preview-scale" />
        <span>High value</span>
      </div>
    </div>
  );
}
