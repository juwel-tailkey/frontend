import { useEffect, useState } from "react";

import { fetchDashboardSummary, type DashboardSummary } from "../api/dashboardSummary";
import type { DateRange } from "../utils/dateRange";

export function useDashboardSummary(projectId: number | null, dateRange: DateRange, enabled: boolean): DashboardSummary | null {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);

  useEffect(() => {
    if (!enabled || projectId == null) {
      setSummary(null);
      return;
    }

    let isMounted = true;
    const controller = new AbortController();
    setSummary(null);

    fetchDashboardSummary(projectId, dateRange, controller.signal)
      .then((data) => {
        if (isMounted) {
          setSummary(data);
        }
      })
      .catch((requestError: unknown) => {
        const isAbort = requestError instanceof DOMException && requestError.name === "AbortError";
        if (isMounted && !isAbort) {
          setSummary(null);
        }
      });

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [enabled, projectId, dateRange.start, dateRange.end]);

  return summary;
}
