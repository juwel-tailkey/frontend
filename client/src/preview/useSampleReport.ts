import { useEffect, useState } from "react";

import { generateAndAwaitReport } from "../api/reportGenerator";
import { authFetchJson } from "../auth/api";

/**
 * True when the back end doesn't offer this report or endpoint yet:
 * an unknown report slug fails validation ("The selected slug is invalid.")
 * and an unknown route answers 404.
 */
export function isNotBuiltYet(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  return /selected slug is invalid|slug field|: 404$|: 405$/i.test(error.message);
}

export type SampleState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  progress: string | null;
  /** True while the screen shows example figures because the report isn't built yet. */
  sample: boolean;
};

/**
 * Asks the real report pipeline for `slug` first. While the back end has no
 * handler for that slug, it falls back to `makeSample()` and flags the result
 * as sample data, so the screen switches to real data as soon as the
 * developers add the report — no front-end change needed.
 */
export function useSampleReport<T>(
  slug: string,
  projectId: number | null,
  payload: Record<string, unknown> | null,
  makeSample: (payload: Record<string, unknown>) => T
): SampleState<T> {
  const [state, setState] = useState<SampleState<T>>({ data: null, loading: false, error: null, progress: null, sample: false });
  const key = projectId != null && payload ? JSON.stringify(payload) : null;

  useEffect(() => {
    if (projectId == null || key == null) {
      setState({ data: null, loading: false, error: null, progress: null, sample: false });
      return;
    }

    let isMounted = true;
    const controller = new AbortController();
    const body = JSON.parse(key) as Record<string, unknown>;
    setState({ data: null, loading: true, error: null, progress: null, sample: false });

    generateAndAwaitReport<T>({ slug }, projectId, body, {
      signal: controller.signal,
      onProgress: (status) => {
        if (isMounted && status.status !== "completed" && status.status !== "failed") {
          setState((current) => ({ ...current, progress: `Generating report… ${status.progress_percentage}%` }));
        }
      }
    })
      .then((data) => {
        if (isMounted) setState({ data, loading: false, error: null, progress: null, sample: false });
      })
      .catch((error: unknown) => {
        const isAbort = error instanceof DOMException && error.name === "AbortError";
        if (!isMounted || isAbort) return;
        if (isNotBuiltYet(error)) {
          setState({ data: makeSample(body), loading: false, error: null, progress: null, sample: true });
          return;
        }
        setState({
          data: null,
          loading: false,
          error: error instanceof Error ? error.message : "Unable to load this report.",
          progress: null,
          sample: false
        });
      });

    return () => {
      isMounted = false;
      controller.abort();
    };
    // makeSample is a pure function of the payload; leaving it out keeps the request stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, projectId, key]);

  return state;
}

/** Same idea for a plain GET endpoint (events, alerts, usage, team). */
export function useSampleEndpoint<T>(path: string | null, makeSample: (() => T) | null): SampleState<T> {
  const [state, setState] = useState<SampleState<T>>({ data: null, loading: Boolean(path), error: null, progress: null, sample: false });

  useEffect(() => {
    if (!path) {
      setState({ data: null, loading: false, error: null, progress: null, sample: false });
      return;
    }
    let isMounted = true;
    setState({ data: null, loading: true, error: null, progress: null, sample: false });
    authFetchJson<T>(path)
      .then((data) => {
        if (isMounted) setState({ data, loading: false, error: null, progress: null, sample: false });
      })
      .catch((error: unknown) => {
        if (!isMounted) return;
        if (isNotBuiltYet(error)) {
          setState({ data: makeSample ? makeSample() : null, loading: false, error: null, progress: null, sample: Boolean(makeSample) });
          return;
        }
        setState({ data: null, loading: false, error: error instanceof Error ? error.message : "Unable to load.", progress: null, sample: false });
      });
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  return state;
}
