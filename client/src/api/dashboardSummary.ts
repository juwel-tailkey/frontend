import { authFetchJson } from "../auth/api";
import type { DateRange } from "../utils/dateRange";

export type DashboardSummary = {
  goalBoundSessions: number | null;
  goalBoundSessionsChangePercent: number | null;
  conversions: number | null;
  conversionsChangePercent: number | null;
  conversionRate: number | null;
  conversionRateChangePoints: number | null;
  topConvertingChannel: string | null;
  topConvertingChannelShare: number | null;
};

export function fetchDashboardSummary(projectId: number, range: DateRange, signal?: AbortSignal): Promise<DashboardSummary> {
  return authFetchJson<DashboardSummary>("/api/dashboard-summary", {
    method: "POST",
    body: JSON.stringify({
      project_id: projectId,
      start: range.start,
      end: range.end
    }),
    signal
  });
}
