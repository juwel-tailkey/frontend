import { useEffect, useState } from "react";

import type { DashboardSummary } from "../api/dashboardSummary";
import { authFetchJson } from "../auth/api";
import type { DateRange } from "../utils/dateRange";

/**
 * POST /api/dashboard-summary, as the current dashboard sends it
 * ({project_id, start, end}), plus segmentId when a segment is chosen.
 * With no segment the request is identical to today's.
 */
export function useSummary(projectId: number | null, dateRange: DateRange, segmentId: number | null): DashboardSummary | null {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);

  useEffect(() => {
    if (projectId == null) {
      setSummary(null);
      return;
    }
    let live = true;
    const controller = new AbortController();
    setSummary(null);
    const body: Record<string, unknown> = { project_id: projectId, start: dateRange.start, end: dateRange.end };
    if (segmentId != null) body.segmentId = segmentId;

    authFetchJson<DashboardSummary>("/api/dashboard-summary", { method: "POST", body: JSON.stringify(body), signal: controller.signal })
      .then((data) => live && setSummary(data))
      .catch(() => live && setSummary(null));

    return () => {
      live = false;
      controller.abort();
    };
  }, [projectId, dateRange.start, dateRange.end, segmentId]);

  return summary;
}
