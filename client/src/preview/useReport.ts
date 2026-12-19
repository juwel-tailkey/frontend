import { useEffect, useState } from "react";

import { generateAndAwaitReport } from "../api/reportGenerator";
import { fetchSegments } from "../api/segments";
import type { SegmentRecord } from "../types";

export type ReportState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  progress: string | null;
};

/**
 * Runs one report through the existing generate/poll flow. Pass `payload` as
 * null to skip the request (for example while the project is still loading).
 * The request re-runs whenever the payload's contents change.
 */
export function useReport<T>(slug: string, projectId: number | null, payload: Record<string, unknown> | null): ReportState<T> {
  const [state, setState] = useState<ReportState<T>>({ data: null, loading: false, error: null, progress: null });
  const key = projectId != null && payload ? JSON.stringify(payload) : null;

  useEffect(() => {
    if (projectId == null || key == null) {
      setState({ data: null, loading: false, error: null, progress: null });
      return;
    }

    let isMounted = true;
    const controller = new AbortController();
    setState({ data: null, loading: true, error: null, progress: null });

    generateAndAwaitReport<T>({ slug }, projectId, JSON.parse(key) as Record<string, unknown>, {
      signal: controller.signal,
      onProgress: (status) => {
        if (isMounted && status.status !== "completed" && status.status !== "failed") {
          setState((current) => ({ ...current, progress: `Generating report… ${status.progress_percentage}%` }));
        }
      }
    })
      .then((data) => {
        if (isMounted) {
          setState({ data, loading: false, error: null, progress: null });
        }
      })
      .catch((requestError: unknown) => {
        const isAbort = requestError instanceof DOMException && requestError.name === "AbortError";
        if (isMounted && !isAbort) {
          setState({
            data: null,
            loading: false,
            error: requestError instanceof Error ? requestError.message : "Unable to load this report.",
            progress: null
          });
        }
      });

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [slug, projectId, key]);

  return state;
}

export function useActiveSegmentsState(enabled: boolean, projectId: number | null): { segments: SegmentRecord[]; loaded: boolean } {
  const [state, setState] = useState<{ segments: SegmentRecord[]; loaded: boolean }>({ segments: [], loaded: false });

  useEffect(() => {
    if (!enabled) {
      setState({ segments: [], loaded: true });
      return;
    }

    let isMounted = true;
    setState((current) => ({ ...current, loaded: false }));
    fetchSegments()
      .then((data) => {
        if (isMounted) {
          setState({ segments: data.filter((segment) => segment.status === "active"), loaded: true });
        }
      })
      .catch(() => {
        if (isMounted) {
          setState({ segments: [], loaded: true });
        }
      });

    return () => {
      isMounted = false;
    };
  }, [enabled, projectId]);

  return state;
}

export function useActiveSegments(enabled: boolean, projectId: number | null): SegmentRecord[] {
  return useActiveSegmentsState(enabled, projectId).segments;
}

export function toSegmentId(value: string): number | null {
  return value ? Number(value) : null;
}
