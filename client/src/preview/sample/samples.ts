import type {
  AlertsResponse,
  AttributionSegmentsResponse,
  EventType,
  ImportsResponse,
  ReportEvent,
  SeasonalityEvent,
  SeasonalityResponse,
  TrendsMetric,
  TrendsResponse
} from "../contracts";
import { addDays, dailyLevel, daysBetween, MONTH_INDEX, parseDay, payloadRange, seeded, toDay } from "./base";

/* ---------- Events (Seasonality inputs) ---------- */

const EXPECTED: Record<EventType, string> = {
  Promotion: "Higher volume",
  Campaign: "Higher volume",
  Holiday: "Lower volume",
  "Site release": "Behaviour change",
  "Tracking issue": "Data gap",
  Other: "Behaviour change"
};

function event(
  id: string,
  name: string,
  start: string,
  end: string,
  type: EventType,
  uplift: number | null,
  forecast: number | null = null,
  appliesTo = "All segments"
): SeasonalityEvent {
  return { id, name, start, end, type, expectedEffect: EXPECTED[type], upliftPercent: uplift, forecastPercent: forecast, appliesTo };
}

export function sampleEvents(): SeasonalityEvent[] {
  return [
    event("e1", "Spring launch", "2026-03-03", "2026-03-10", "Campaign", 11),
    event("e2", "Summer sale", "2026-07-14", "2026-07-21", "Promotion", 8),
    event("e3", "Pricing page redesign", "2026-11-04", "2026-11-04", "Site release", 9),
    event("e4", "Q4 LinkedIn webinar", "2026-11-10", "2026-11-17", "Campaign", 14, null, "High-intent EMEA"),
    event("e5", "Black Friday promotion", "2026-11-27", "2026-11-30", "Promotion", 21),
    event("e6", "GA4 tag outage", "2026-12-03", "2026-12-04", "Tracking issue", -18),
    event("e7", "December newsletter", "2026-12-09", "2026-12-09", "Campaign", 6),
    event("e8", "Year-end holidays", "2026-12-24", "2027-01-03", "Holiday", null, -31),
    event("e9", "Spring launch 2027", "2027-03-02", "2027-03-09", "Campaign", null, 12),
    event("e0", "Year-end holidays 2025", "2025-12-24", "2026-01-03", "Holiday", -31)
  ];
}

export function eventStatus(item: SeasonalityEvent, today = new Date()): "Upcoming" | "Active" | "Past" {
  const day = toDay(today);
  if (item.start > day) return "Upcoming";
  if (item.end < day) return "Past";
  return "Active";
}

function eventsInRange(start: Date, end: Date, scope: number, base: number): ReportEvent[] {
  const today = new Date();
  return sampleEvents()
    .filter((item) => parseDay(item.start) <= end && parseDay(item.end) >= start)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((item) => {
      const s = parseDay(item.start);
      if (s > today) return { ...item, conversions: null };
      const last = parseDay(item.end) > today ? today : parseDay(item.end);
      let total = 0;
      for (let d = new Date(s); d <= last; d = addDays(d, 1)) {
        total += dailyLevel(d, base) * (1 + (item.upliftPercent ?? 0) / 100);
      }
      return { ...item, conversions: Math.round(total * scope) };
    });
}

function eventFactor(date: Date): number {
  let factor = 1;
  for (const item of sampleEvents()) {
    if (parseDay(item.start) <= date && parseDay(item.end) >= date && item.upliftPercent != null) {
      factor *= 1 + item.upliftPercent / 100;
    }
  }
  return factor;
}

/* ---------- Trends ---------- */

const CHANNELS = ["google / organic", "linkedin / paid", "google / cpc", "newsletter / email", "Other"];
const CHANNEL_SHARE = [0.375, 0.223, 0.164, 0.14, 0.098];

export function sampleTrends(payload: Record<string, unknown>): TrendsResponse {
  const { start, end } = payloadRange(payload);
  const metric = (payload.metric as TrendsMetric) || "conversions";
  const weekly = payload.granularity === "weekly";
  const seg = payload.segmentId ? 0.22 : 1;
  const base = { conversions: 58, attribution_credit: 58, goal_bound_sessions: 410 }[metric] * seg;
  const rand = seeded(`trends:${metric}:${payload.segmentId ?? "all"}:${toDay(start)}`);
  const n = daysBetween(start, end);

  const days = Array.from({ length: n }, (_, i) => {
    const date = addDays(start, i);
    const current = dailyLevel(date, base) * eventFactor(date) * (0.9 + rand() * 0.2);
    const previous = dailyLevel(addDays(date, -n), base) * (0.85 + rand() * 0.2);
    return { date, current, previous };
  });

  const label = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(d);
  let points: TrendsResponse["points"];
  if (weekly) {
    points = [];
    for (let i = 0; i < days.length; i += 7) {
      const chunk = days.slice(i, i + 7);
      points.push({
        date: toDay(chunk[0].date),
        label: `${label(chunk[0].date)} – ${label(chunk[chunk.length - 1].date)}`,
        current: Math.round(chunk.reduce((s, d) => s + d.current, 0)),
        previous: Math.round(chunk.reduce((s, d) => s + d.previous, 0))
      });
    }
  } else {
    points = days.map((d) => ({ date: toDay(d.date), label: label(d.date), current: Math.round(d.current), previous: Math.round(d.previous) }));
  }

  const total = points.reduce((s, p) => s + p.current, 0);
  const prevTotal = points.reduce((s, p) => s + (p.previous ?? 0), 0);
  const weeksBack = 8;
  const channelWeeks = Array.from({ length: weeksBack }, (_, w) => {
    const wStart = addDays(end, -(weeksBack - w) * 7 + 1);
    const wEnd = addDays(wStart, 6);
    const values: Record<string, number> = {};
    CHANNELS.forEach((channel, i) => {
      values[channel] = Math.round(58 * seg * 7 * (MONTH_INDEX[wStart.getMonth()] / 100) * CHANNEL_SHARE[i] * (0.85 + rand() * 0.3));
    });
    return { label: `${label(wStart)} – ${label(wEnd)}`, values };
  });

  return {
    metric,
    total,
    changePercent: prevTotal > 0 ? ((total - prevTotal) / prevTotal) * 100 : null,
    points,
    channelWeeks,
    channels: CHANNELS,
    movers: [
      { name: "linkedin / paid", kind: "channel", current: 268, previous: 227, changePercent: 18.2 },
      { name: "/features", kind: "page", current: 4980, previous: 4120, changePercent: 21.0 },
      { name: "/blog/multi-touch-attribution", kind: "page", current: 3150, previous: 3450, changePercent: -8.7 },
      { name: "google / cpc", kind: "channel", current: 197, previous: 203, changePercent: -3.1 }
    ],
    events: eventsInRange(start, end, seg, 58)
  };
}

/* ---------- Seasonality ---------- */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function sampleSeasonality(payload: Record<string, unknown>): SeasonalityResponse {
  const { end } = payloadRange(payload);
  const seg = payload.segmentId ? 0.22 : 1;
  const compare = (payload.compareTo as string) || "yoy";
  const rand = seeded(`seasonality:${payload.segmentId ?? "all"}:${compare}`);
  const actualWeeks = 52;
  const first = addDays(end, -(actualWeeks * 7 - 1));
  const weeks: SeasonalityResponse["weeks"] = [];

  for (let i = 0; i < actualWeeks + 6; i++) {
    const wStart = addDays(first, i * 7);
    const level = 262 * seg * (MONTH_INDEX[wStart.getMonth()] / 100);
    const isForecast = i >= actualWeeks;
    let factor = 1;
    for (const item of sampleEvents()) {
      const effect = item.upliftPercent ?? item.forecastPercent;
      if (effect != null && parseDay(item.start) <= addDays(wStart, 6) && parseDay(item.end) >= wStart) {
        factor *= 1 + (effect / 100) * 0.9;
      }
    }
    const actual = isForecast ? null : level * (0.93 + rand() * 0.14) * factor;
    weeks.push({
      start: toDay(wStart),
      actual: actual == null ? null : Math.round(actual),
      comparison: compare === "none" || isForecast ? null : Math.round(level * 0.9 * (0.9 + rand() * 0.2)),
      expectedLow: Math.round(level * 0.84),
      expectedHigh: Math.round(level * 1.14),
      forecast: isForecast ? Math.round(level * 0.99 * factor) : null
    });
  }
  const lastActual = weeks[actualWeeks - 1];
  lastActual.forecast = lastActual.actual;

  const heat: SeasonalityResponse["heatmap"] = [];
  const raw: number[] = [];
  for (let d = 0; d < 7; d++) {
    for (let h = 6; h < 24; h++) {
      const work = h >= 9 && h <= 18 ? 1 : h >= 7 && h <= 21 ? 0.5 : 0.15;
      const day = d < 5 ? 1 : 0.4;
      const peak = d >= 1 && d <= 2 && h >= 10 && h <= 11 ? 1.45 : 1;
      raw.push(work * day * peak * (0.85 + rand() * 0.3));
    }
  }
  const max = Math.max(...raw);
  let k = 0;
  for (let d = 0; d < 7; d++) {
    for (let h = 6; h < 24; h++) {
      heat.push({ weekday: d, hour: h, index: Math.round((raw[k++] / max) * 100) });
    }
  }

  const eventMonths = new Set(sampleEvents().map((item) => parseDay(item.start).getMonth()));
  return {
    weeks,
    headline: {
      busiestVsQuietest: 1.5,
      busiestMonth: "Nov",
      quietestMonth: "Dec",
      nextPeak: { label: "Spring launch", dates: "2 – 9 Mar 2027", upliftRange: "+10–15%" },
      biggestEvent: { name: "Black Friday promotion", upliftPercent: 21 },
      nextQuiet: { label: "Year-end holidays", dates: "24 Dec – 3 Jan", changePercent: -31 }
    },
    monthIndex: MONTH_INDEX.map((index, month) => ({ month, index, hasEvent: eventMonths.has(month) })),
    channels: [
      { label: "google / cpc", busiestVsQuietest: 1.9, peakMonth: "Nov", lowMonth: "Dec" },
      { label: "linkedin / paid", busiestVsQuietest: 1.6, peakMonth: "Oct", lowMonth: "Aug" },
      { label: "google / organic", busiestVsQuietest: 1.3, peakMonth: "Mar", lowMonth: "Dec" },
      { label: "newsletter / email", busiestVsQuietest: 1.1, peakMonth: "Sep", lowMonth: "Aug" }
    ],
    heatmap: heat,
    events: eventsInRange(first, addDays(end, 42), seg * 7, 58).map((item) => ({ ...item }))
  };
}

export const MONTH_NAMES = MONTHS;

/* ---------- Attribution segments ---------- */

export function sampleAttributionSegments(payload: Record<string, unknown>): AttributionSegmentsResponse {
  const k = payload.segmentId ? 0.22 : 1;
  const n = (v: number) => Math.round(v * k);
  const status = (size: number) =>
    size < 100 ? ({ kind: "pill", value: "Small audience", tone: "amber" } as const) : ({ kind: "pill", value: "Not synced", tone: "plain" } as const);
  return {
    modelRunAt: "2026-12-18T14:02:00Z",
    headline: { readyAudiences: 5, retargetNow: n(412), retargetNowChange: 38, highStrengthJourneys: n(3204), highStrengthChangePercent: 6.2 },
    retargetWindow: { fromDays: 5, toDays: 16 },
    sections: [
      {
        id: "targeting",
        title: "Targeting audiences",
        description: "Ready to plug into a campaign. Each audience has a clear purpose and channel.",
        cards: [
          {
            id: "high-engagement",
            title: "High-engagement touchpoint audiences",
            basedOn: "assembly score",
            description: "Double down on people who engaged with your best-performing pages, whether or not they have converted yet.",
            syncable: true,
            columns: [{ label: "Tier" }, { label: "Touchpoints", numeric: true }, { label: "Engagement score" }, { label: "Audience size", numeric: true }, { label: "Status" }],
            rows: [
              [{ kind: "pill", value: "4+ touchpoints", tone: "navy" }, { kind: "text", value: "4+" }, { kind: "score", value: 3.02, max: 3.2 }, { kind: "number", value: n(96) }, status(n(96))],
              [{ kind: "pill", value: "2–3 touchpoints", tone: "teal" }, { kind: "text", value: "2–3" }, { kind: "score", value: 1.55, max: 3.2 }, { kind: "number", value: n(412) }, status(n(412))],
              [{ kind: "pill", value: "Single touchpoint", tone: "plain" }, { kind: "text", value: "1" }, { kind: "score", value: 0.68, max: 3.2 }, { kind: "number", value: n(1204) }, status(n(1204))]
            ]
          },
          {
            id: "drop-off",
            title: "Drop-off retargeting",
            basedOn: "removal effect + journey strength",
            description: "Retarget people who got close to converting but dropped off at a page the model rates as important.",
            syncable: true,
            columns: [{ label: "Exit-relevant touchpoint" }, { label: "Removal effect" }, { label: "Journey strength" }, { label: "Audience size", numeric: true }, { label: "Status" }],
            rows: [
              [{ kind: "touchpoint", page: "/pricing", block: "pricing-table" }, { kind: "score", value: 0.63 }, { kind: "score", value: 0.79 }, { kind: "number", value: n(212) }, status(n(212))],
              [{ kind: "touchpoint", page: "/demo-request" }, { kind: "score", value: 0.55 }, { kind: "score", value: 0.74 }, { kind: "number", value: n(96) }, status(n(96))]
            ]
          },
          {
            id: "retarget-window",
            title: "Retarget window",
            basedOn: "return-probability curve",
            description: "Prioritise the retarget-now group. Waiting longer rarely brings these people back on their own.",
            syncable: true,
            columns: [{ label: "Window" }, { label: "Days since drop-off" }, { label: "What it means" }, { label: "Audience size", numeric: true }, { label: "Status" }],
            rows: [
              [{ kind: "pill", value: "Too early", tone: "plain" }, { kind: "text", value: "0–4 days" }, { kind: "text", value: "Still a normal browsing gap. Hold budget for now." }, { kind: "number", value: n(1204) }, { kind: "pill", value: "Not synced", tone: "plain" }],
              [{ kind: "pill", value: "Retarget now", tone: "good" }, { kind: "text", value: "5–16 days" }, { kind: "text", value: "Inside the effective window. Act before it closes." }, { kind: "number", value: n(412) }, status(n(412))],
              [{ kind: "pill", value: "Likely lost", tone: "bad" }, { kind: "text", value: "17+ days" }, { kind: "text", value: "Past the point where retargeting usually brings people back." }, { kind: "number", value: n(3880) }, { kind: "pill", value: "Not synced", tone: "plain" }]
            ]
          },
          {
            id: "near-misses",
            title: "Repeat near-misses",
            basedOn: "repeat visits without converting",
            description: "Address a specific objection with a discount, FAQ or live chat rather than a generic reminder.",
            syncable: true,
            columns: [{ label: "Near-misses before converting" }, { label: "Audience size", numeric: true }, { label: "Status" }],
            rows: [
              [{ kind: "text", value: "2 near-misses" }, { kind: "number", value: n(288) }, status(n(288))],
              [{ kind: "text", value: "3 near-misses" }, { kind: "number", value: n(64) }, status(n(64))],
              [{ kind: "text", value: "4 or more" }, { kind: "number", value: n(19) }, status(n(19))]
            ]
          },
          {
            id: "graduates",
            title: "Next-goal graduates",
            basedOn: "two goal sets",
            description: "Nudge existing customers who show interest in something new, through an owned channel like email.",
            syncable: true,
            columns: [{ label: "Graduation" }, { label: "Audience size", numeric: true }, { label: "Readiness score" }, { label: "Status" }],
            rows: [
              [{ kind: "text", value: "Signup → purchase" }, { kind: "number", value: n(288) }, { kind: "score", value: 0.71 }, status(n(288))],
              [{ kind: "text", value: "Purchase → referral" }, { kind: "number", value: n(64) }, { kind: "score", value: 0.66 }, status(n(64))]
            ]
          }
        ]
      },
      {
        id: "confidence",
        title: "Model confidence",
        description: "How much to trust the audiences above, and which results deserve a manual look. These are checks, not audiences.",
        cards: [
          {
            id: "strength",
            title: "Journey strength tiers",
            basedOn: "journey strength",
            description: "Build campaigns from high-strength journeys with confidence; avoid building audiences from the low tier.",
            syncable: false,
            columns: [{ label: "Tier" }, { label: "Users", numeric: true }, { label: "Strength score" }, { label: "Guidance" }],
            rows: [
              [{ kind: "pill", value: "High strength", tone: "good" }, { kind: "number", value: n(3204) }, { kind: "score", value: 0.81 }, { kind: "text", value: "Safe to build audiences from" }],
              [{ kind: "pill", value: "Moderate strength", tone: "plain" }, { kind: "number", value: n(5110) }, { kind: "score", value: 0.58 }, { kind: "text", value: "Use alongside other signals" }],
              [{ kind: "pill", value: "Low strength", tone: "bad" }, { kind: "number", value: n(1900) }, { kind: "score", value: 0.22 }, { kind: "text", value: "Avoid as a standalone audience" }]
            ]
          },
          {
            id: "review",
            title: "Results to review",
            basedOn: "model agreement",
            description: "Where the attribution models disagree most. Review these journeys manually before acting on them.",
            syncable: false,
            columns: [{ label: "Step" }, { label: "Journeys", numeric: true }, { label: "Disagreement" }, { label: "Suggested action" }],
            rows: [
              [{ kind: "touchpoint", page: "/features" }, { kind: "number", value: n(88) }, { kind: "score", value: 0.31, max: 0.4 }, { kind: "text", value: "Review manually" }],
              [{ kind: "touchpoint", page: "/", block: "hero-cta" }, { kind: "number", value: n(54) }, { kind: "score", value: 0.29, max: 0.4 }, { kind: "text", value: "Review manually" }]
            ]
          },
          {
            id: "engagement-credit",
            title: "Engagement vs credit",
            basedOn: "engagement compared with attribution credit",
            description: "Sanity-check pages that may be getting more credit than their engagement supports before investing more in them.",
            syncable: false,
            columns: [{ label: "Page" }, { label: "Credit vs engagement gap" }, { label: "Audience size", numeric: true }, { label: "Suggested action" }],
            rows: [
              [{ kind: "touchpoint", page: "/", block: "hero-cta" }, { kind: "score", value: 0.38, max: 0.4 }, { kind: "number", value: n(140) }, { kind: "text", value: "Check before investing" }],
              [{ kind: "touchpoint", page: "/pricing" }, { kind: "score", value: 0.11, max: 0.4 }, { kind: "number", value: n(62) }, { kind: "text", value: "No action needed" }]
            ],
            note: "Paths with no engagement are excluded"
          }
        ]
      },
      {
        id: "pacing",
        title: "Campaign pacing",
        description: "Modifiers to layer on the audiences above. They change cadence, not who is targeted.",
        cards: [
          {
            id: "time-to-convert",
            title: "Time to convert",
            basedOn: "time from first touch to goal",
            description: "Time your follow-ups: message fast deciders quickly and give slow deciders more room before reaching out again.",
            syncable: true,
            columns: [{ label: "Decider type" }, { label: "Users", numeric: true }, { label: "Avg time to convert", numeric: true }, { label: "Suggested follow-up" }],
            rows: [
              [{ kind: "pill", value: "Fast deciders", tone: "good" }, { kind: "number", value: n(1890) }, { kind: "text", value: "8.4 hrs" }, { kind: "text", value: "Follow up within 24 hours" }],
              [{ kind: "pill", value: "Moderate deciders", tone: "plain" }, { kind: "number", value: n(3204) }, { kind: "text", value: "78.2 hrs" }, { kind: "text", value: "Follow up after about 3 days" }],
              [{ kind: "pill", value: "Slow deciders", tone: "navy" }, { kind: "number", value: n(640) }, { kind: "text", value: "412.6 hrs" }, { kind: "text", value: "Follow up after about 2 weeks" }]
            ]
          }
        ]
      }
    ]
  };
}

/* ---------- Alerts ---------- */

export function sampleAlerts(): AlertsResponse {
  return {
    alerts: [
      { id: "a1", title: "Exit rate on /pricing rose 4.2 pts", detail: "More goal-bound sessions now leave /pricing before /checkout than last week.", when: "2 hours ago", tone: "bad", link: { label: "Open page detail", to: "/dashboard/pages/detail?path=%2Fpricing" }, read: false, archived: false },
      { id: "a2", title: "linkedin / paid conversions up 18%", detail: "Conversions with LinkedIn on the path grew 18% on the previous period.", when: "Yesterday", tone: "good", link: { label: "Open channel detail", to: "/dashboard/channel?channel=linkedin%7Cpaid" }, read: false, archived: false },
      { id: "a3", title: "Retarget-now audience passed 400 users", detail: "412 users are inside the 5–16 day retarget window.", when: "2 days ago", tone: "info", link: { label: "Open Attribution segments", to: "/dashboard/attribution-segments" }, read: true, archived: false },
      { id: "a4", title: "Model run complete", detail: "Attribution results for /checkout were refreshed with yesterday’s data.", when: "3 days ago", tone: "info", link: { label: "Open journey overview", to: "/dashboard" }, read: true, archived: false },
      { id: "a5", title: "Import failed: BigQuery quota exceeded", detail: "The daily import was retried automatically and succeeded an hour later.", when: "8 days ago", tone: "bad", link: { label: "Open Data import", to: "/dashboard/data-import" }, read: true, archived: true }
    ],
    rules: [
      { id: "r1", name: "Page exit rate", condition: "Any page’s exit rate before /checkout increases or decreases by 2 pts vs last week", delivery: "Alerts page + email", on: true },
      { id: "r2", name: "Channel conversions", condition: "Any channel’s conversions increase or decrease by 15% vs last week", delivery: "Alerts page + email", on: true },
      { id: "r3", name: "Audience size", condition: "Any audience’s size goes above 100", delivery: "Alerts page only", on: true },
      { id: "r4", name: "Report summary", condition: "Email a summary of /checkout reports every week", delivery: "Alerts page + email", on: false },
      { id: "r6", name: "Data used", condition: "Data used goes above 75% of the allowance", delivery: "Alerts page + email", on: true }
    ]
  };
}

/* ---------- Data import ---------- */

export function sampleImports(): ImportsResponse {
  const today = new Date();
  const rows: ImportsResponse["imports"] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, -i);
    const r = seeded(`import:${i}`);
    const failed = i === 4;
    rows.push({
      date: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(d) + ", 04:00 UTC",
      eventsRead: failed ? null : Math.round(1_150_000 + r() * 150_000),
      goalBoundSessions: failed ? null : Math.round(1_700 + r() * 250),
      processedGb: failed ? null : Math.round((0.18 + r() * 0.05) * 100) / 100,
      duration: failed ? null : `${2 + Math.floor(r() * 2)} min ${String(Math.floor(r() * 60)).padStart(2, "0")} s`,
      status: failed ? "Failed" : "Success",
      reason: failed ? "BigQuery quota exceeded" : undefined
    });
  }
  return {
    dataUpTo: toDay(addDays(today, -1)),
    nextImport: "Daily at 04:00 UTC",
    lastModelRun: toDay(addDays(today, -1)),
    dailyImport: true,
    imports: rows
  };
}
