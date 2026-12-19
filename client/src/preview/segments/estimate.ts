import { useEffect, useState } from "react";

import { authFetchJson } from "../../auth/api";
import type { SegmentCondition } from "../../types";
import { isNotBuiltYet } from "../useSampleReport";

/**
 * POST /api/segments/estimate { conditions } → AudienceEstimate
 * Not built on the back end yet. Until it is, the estimate card says so
 * instead of showing a number.
 */
export type AudienceEstimate = { users: number; totalUsers: number; days: number };

let available: boolean | null = null;
const cache = new Map<string, Promise<AudienceEstimate>>();

export function estimateAudience(conditions: SegmentCondition[]): Promise<AudienceEstimate> {
  const key = JSON.stringify(conditions);
  let request = cache.get(key);
  if (!request) {
    request = authFetchJson<AudienceEstimate>("/api/segments/estimate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conditions })
    });
    cache.set(key, request);
    request.catch(() => cache.delete(key));
  }
  return request;
}

export type EstimateState =
  | { status: "unavailable" }
  | { status: "incomplete" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; estimate: AudienceEstimate };

/** Debounced estimate for the conditions being edited. Pass null while they're incomplete. */
export function useAudienceEstimate(conditions: SegmentCondition[] | null): EstimateState {
  const key = conditions ? JSON.stringify(conditions) : null;
  const [state, setState] = useState<EstimateState>(available === false ? { status: "unavailable" } : { status: "loading" });

  useEffect(() => {
    if (available === false) {
      setState({ status: "unavailable" });
      return;
    }
    if (!key) {
      setState({ status: "incomplete" });
      return;
    }
    let live = true;
    setState({ status: "loading" });
    const timer = window.setTimeout(() => {
      estimateAudience(JSON.parse(key) as SegmentCondition[])
        .then((estimate) => {
          available = true;
          if (live) setState({ status: "ready", estimate });
        })
        .catch((error: unknown) => {
          if (isNotBuiltYet(error)) {
            available = false;
            if (live) setState({ status: "unavailable" });
            return;
          }
          if (live) setState({ status: "error", message: error instanceof Error ? error.message : "Couldn’t estimate this audience." });
        });
    }, 400);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [key]);

  return state;
}

export function estimateIsAvailable(): boolean | null {
  return available;
}
