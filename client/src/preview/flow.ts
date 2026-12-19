import type { BlockFlowNode, BlockFlowResponse } from "../types";

export type BlockSummary = {
  block: string;
  sessions: number;
  ctr: number;
  attributionValue: number;
  impact: number;
  order: number;
};

function blockName(node: BlockFlowNode): string | null {
  const value = typeof node.contentBlock === "string" ? node.contentBlock.trim() : "";
  return value === "" ? null : value;
}

/**
 * Combines a page's block nodes across journey steps into one row per block.
 * Sessions add up; CTR, attribution value and impact are session-weighted.
 */
export function blocksForPage(data: BlockFlowResponse, path: string): BlockSummary[] {
  const byBlock = new Map<string, { sessions: number; ctr: number; value: number; impact: number; order: number; weight: number }>();

  for (const node of data.nodes) {
    const block = blockName(node);
    if (node.page !== path || !block) {
      continue;
    }
    const weight = Math.max(1, node.sessions);
    const current = byBlock.get(block) ?? { sessions: 0, ctr: 0, value: 0, impact: 0, order: node.order, weight: 0 };
    current.sessions += node.sessions;
    current.ctr += node.ctr * weight;
    current.value += node.attributionValue * weight;
    current.impact += node.impact * weight;
    current.weight += weight;
    current.order = Math.min(current.order, node.order);
    byBlock.set(block, current);
  }

  return [...byBlock.entries()].map(([block, item]) => ({
    block,
    sessions: item.sessions,
    ctr: item.ctr / item.weight,
    attributionValue: item.value / item.weight,
    impact: item.impact / item.weight,
    order: item.order
  }));
}

export function pagesWithBlocks(data: BlockFlowResponse): Set<string> {
  return new Set(data.nodes.filter((node) => blockName(node) !== null).map((node) => node.page));
}

export type Neighbour = { label: string; sessions: number; share: number };

function toShares(totals: Map<string, number>, limit: number): Neighbour[] {
  const all = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const sum = all.reduce((total, [, value]) => total + value, 0);
  return all.slice(0, limit).map(([label, sessions]) => ({ label, sessions, share: sum > 0 ? sessions / sum : 0 }));
}

/** Pages that lead into and out of `path` in the journey flow, by linked sessions. */
export function neighboursOf(data: BlockFlowResponse, path: string, limit = 4): { from: Neighbour[]; next: Neighbour[] } {
  const nodes = new Map(data.nodes.map((node) => [node.id, node]));
  const from = new Map<string, number>();
  const next = new Map<string, number>();

  for (const edge of data.edges) {
    const a = nodes.get(edge.fromNodeId);
    const b = nodes.get(edge.toNodeId);
    if (!a || !b || a.page === b.page) {
      continue;
    }
    if (b.page === path) {
      from.set(a.page, (from.get(a.page) ?? 0) + edge.sessions);
    }
    if (a.page === path) {
      next.set(b.page, (next.get(b.page) ?? 0) + edge.sessions);
    }
  }

  return { from: toShares(from, limit), next: toShares(next, limit) };
}
