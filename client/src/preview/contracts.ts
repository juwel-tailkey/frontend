/**
 * Response shapes the new screens expect. These double as the API contract for
 * the developers: each screen asks for these through the existing report
 * pipeline (POST /api/reports/generate with the slug noted below) or the GET
 * endpoint noted below, and shows example figures until that exists.
 */

export type EventType = "Promotion" | "Campaign" | "Holiday" | "Site release" | "Tracking issue" | "Other";

/** GET /api/projects/{id}/events → { events: SeasonalityEvent[] } */
export type SeasonalityEvent = {
  id: string;
  name: string;
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD, same as start for one-day events
  type: EventType;
  expectedEffect: string; // e.g. "Higher volume"
  upliftPercent: number | null; // measured after the event ends
  forecastPercent: number | null; // for active and upcoming events
  appliesTo: string; // "All segments" or a segment name
};

export type EventsResponse = { events: SeasonalityEvent[] };

/** An event as a report returns it: with conversions over its dates, scoped to that report. */
export type ReportEvent = SeasonalityEvent & { conversions: number | null };

/** Report slug "trends". Payload: start, end, segmentId, metric, granularity. */
export type TrendsMetric = "conversions" | "attribution_credit" | "goal_bound_sessions";

export type TrendsResponse = {
  metric: TrendsMetric;
  total: number;
  changePercent: number | null; // vs previous period
  points: Array<{ date: string; label: string; current: number; previous: number | null }>;
  channelWeeks: Array<{ label: string; values: Record<string, number> }>; // conversions credited per channel per week
  channels: string[]; // ordered, largest first; the last may be "Other"
  movers: Array<{ name: string; kind: "page" | "channel"; current: number; previous: number; changePercent: number }>;
  events: ReportEvent[];
};

/** Report slug "seasonality". Payload: start, end, segmentId, compareTo ("yoy" | "previous" | "none"), timezone. */
export type SeasonalityResponse = {
  weeks: Array<{
    start: string;
    actual: number | null; // null for forecast weeks
    comparison: number | null; // last year or previous period
    expectedLow: number;
    expectedHigh: number;
    forecast: number | null; // the last actual week and the forecast weeks
  }>;
  headline: {
    busiestVsQuietest: number;
    busiestMonth: string;
    quietestMonth: string;
    nextPeak: { label: string; dates: string; upliftRange: string } | null;
    biggestEvent: { name: string; upliftPercent: number } | null;
    nextQuiet: { label: string; dates: string; changePercent: number } | null;
  };
  monthIndex: Array<{ month: number; index: number; hasEvent: boolean }>;
  channels: Array<{ label: string; busiestVsQuietest: number; peakMonth: string; lowMonth: string }>;
  heatmap: Array<{ weekday: number; hour: number; index: number }>; // weekday 0 = Monday; index 0–100
  events: ReportEvent[];
};

/** Report slug "attribution-segments". Payload: start, end, segmentId. */
export type AudienceCell =
  | { kind: "text"; value: string }
  | { kind: "number"; value: number }
  | { kind: "score"; value: number; max?: number }
  | { kind: "pill"; value: string; tone?: "good" | "bad" | "navy" | "teal" | "amber" | "plain" }
  | { kind: "touchpoint"; page: string; block?: string | null };

export type AudienceCard = {
  id: string;
  title: string;
  basedOn: string;
  description: string;
  syncable: boolean;
  columns: Array<{ label: string; numeric?: boolean }>;
  rows: AudienceCell[][];
  note?: string;
};

export type AttributionSegmentsResponse = {
  modelRunAt: string | null;
  headline: {
    readyAudiences: number;
    retargetNow: number;
    retargetNowChange: number | null;
    highStrengthJourneys: number;
    highStrengthChangePercent: number | null;
  };
  retargetWindow: { fromDays: number; toDays: number };
  sections: Array<{ id: string; title: string; description: string; cards: AudienceCard[] }>;
};

/** GET /api/alerts → { alerts, rules } */
export type AlertItem = {
  id: string;
  title: string;
  detail: string;
  when: string;
  tone: "good" | "bad" | "info";
  link: { label: string; to: string };
  read: boolean;
  archived: boolean;
};

export type AlertRule = { id: string; name: string; condition: string; delivery: string; on: boolean };

export type AlertsResponse = { alerts: AlertItem[]; rules: AlertRule[] };

/** GET /api/billing/usage → DataUsage */
export type DataUsage = {
  usedGb: number;
  allowanceGb: number;
  planName: string;
  overagePerGb: number | null;
};

/** GET /api/projects/{id}/imports → { freshness, imports } */
export type ImportsResponse = {
  dataUpTo: string | null;
  nextImport: string | null;
  lastModelRun: string | null;
  dailyImport: boolean;
  imports: Array<{
    date: string;
    eventsRead: number | null;
    goalBoundSessions: number | null;
    processedGb: number | null;
    duration: string | null;
    status: "Success" | "Running" | "Failed";
    reason?: string;
  }>;
};

/** GET /api/team → { members } */
export type TeamMember = {
  name: string;
  email: string;
  role: "Owner" | "Admin" | "Analyst" | "Marketer" | "Viewer";
  status: "Active" | "Invited" | "Disabled";
  lastActive: string;
};
