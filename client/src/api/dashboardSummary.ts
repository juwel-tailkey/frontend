import { authFetchJson } from "../auth/api";
import type { DateRange } from "../utils/dateRange";

export type JourneyOverview = {
  conversions: number | null;
  conversionChangePercent: number | null;
  conversionRate: number | null;
  conversionRateChangePoints: number | null;
  avgTouchpointsToConvert: number | null;
  avgTouchpointsChange: number | null;
  medianDaysToConvert: number | null;
  medianDaysChange: number | null;
};

export type PerformanceData = {
  goalBoundSessions: number | null;
  goalBoundSessionsChangePercent: number | null;
  conversions: number | null;
  conversionsChangePercent: number | null;
  conversionRate: number | null;
  conversionRateChangePoints: number | null;
  topConvertingChannel: string | null;
  topConvertingChannelShare: number | null;
};

export type DashboardSummary = {
  journeyOverview: JourneyOverview | null;
  performanceData: PerformanceData | null;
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
