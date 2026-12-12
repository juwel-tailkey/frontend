import type { DashboardSummary, JourneyOverview, PerformanceData } from "../../api/dashboardSummary";
import { formatNumber } from "../../utils/format";

type OverviewMetricsProps = {
  summary: DashboardSummary | null;
  variant?: "journey" | "performance";
};

function finite(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asPercent(value: number): number {
  return Math.abs(value) <= 1 ? value * 100 : value;
}

function signed(value: number, digits: number, suffix: string): string {
  const text = `${value > 0 ? "+" : ""}${value.toFixed(digits)}${suffix}`;
  return text;
}

function decimalDigits(value: number): number {
  const abs = Math.abs(value);
  if (Number.isInteger(value)) {
    return 0;
  }

  return abs < 0.1 ? 2 : 1;
}

function formatDecimal(value: number): string {
  return value.toFixed(decimalDigits(value));
}

function Change({
  value,
  suffix,
  digits,
  lowerIsBetter = false,
  label = "vs previous period"
}: {
  value: number | null;
  suffix: string;
  digits: number;
  lowerIsBetter?: boolean;
  label?: string;
}) {
  if (value == null) {
    return null;
  }

  const improved = lowerIsBetter ? value < 0 : value > 0;
  const direction = value === 0 ? "flat" : improved ? "up" : "down";

  return (
    <span className="overview-metric-meta">
      <span className={`overview-metric-change ${direction}`}>{signed(value, digits, suffix)}</span>
      <span className="overview-metric-change-label">{label}</span>
    </span>
  );
}

function comparisonLabel(value: number | null, lower: string, higher: string): string {
  if (value == null || value === 0) {
    return "vs previous period";
  }

  return value < 0 ? lower : higher;
}

function JourneyMetrics({ overview }: { overview: JourneyOverview | null }) {
  const conversions = finite(overview?.conversions);
  const rate = finite(overview?.conversionRate);
  const touchpoints = finite(overview?.avgTouchpointsToConvert);
  const days = finite(overview?.medianDaysToConvert);
  const touchpointChange = finite(overview?.avgTouchpointsChange);
  const dayChange = finite(overview?.medianDaysChange);
  const rateChange = finite(overview?.conversionRateChangePoints);

  return (
    <div className="overview-metrics">
      <article className="overview-metric">
        <span>Conversions</span>
        <strong>{conversions == null ? "—" : formatNumber(conversions)}</strong>
        <Change value={finite(overview?.conversionChangePercent)} suffix="%" digits={1} />
      </article>
      <article className="overview-metric">
        <span>Conversion rate</span>
        <strong>{rate == null ? "—" : `${asPercent(rate).toFixed(2)}%`}</strong>
        <Change value={rateChange == null ? null : asPercent(rateChange)} suffix=" pts" digits={2} />
      </article>
      <article className="overview-metric">
        <span>Avg. touchpoints to convert</span>
        <strong>{touchpoints == null ? "—" : formatDecimal(touchpoints)}</strong>
        <Change
          value={touchpointChange}
          suffix=""
          digits={touchpointChange == null ? 1 : decimalDigits(touchpointChange)}
          lowerIsBetter
          label={comparisonLabel(touchpointChange, "fewer than previous period", "more than previous period")}
        />
      </article>
      <article className="overview-metric">
        <span>Median time to convert</span>
        <strong>{days == null ? "—" : `${formatDecimal(days)} days`}</strong>
        <Change
          value={dayChange}
          suffix=" days"
          digits={dayChange == null ? 1 : decimalDigits(dayChange)}
          lowerIsBetter
          label={comparisonLabel(dayChange, "faster than previous period", "slower than previous period")}
        />
      </article>
    </div>
  );
}

function performanceFrom(summary: DashboardSummary | null): PerformanceData | null {
  if (!summary) {
    return null;
  }

  return (
    summary.performanceData ?? {
      goalBoundSessions: summary.goalBoundSessions,
      goalBoundSessionsChangePercent: summary.goalBoundSessionsChangePercent,
      conversions: summary.conversions,
      conversionsChangePercent: summary.conversionsChangePercent,
      conversionRate: summary.conversionRate,
      conversionRateChangePoints: summary.conversionRateChangePoints,
      topConvertingChannel: summary.topConvertingChannel,
      topConvertingChannelShare: summary.topConvertingChannelShare
    }
  );
}

function PerformanceMetrics({ data }: { data: PerformanceData | null }) {
  const sessions = finite(data?.goalBoundSessions);
  const conversions = finite(data?.conversions);
  const rate = finite(data?.conversionRate);
  const rateChange = finite(data?.conversionRateChangePoints);
  const share = finite(data?.topConvertingChannelShare);
  const channel = data?.topConvertingChannel?.trim() ? data.topConvertingChannel : null;

  return (
    <div className="overview-metrics">
      <article className="overview-metric">
        <span>Goal-bound sessions</span>
        <strong>{sessions == null ? "—" : formatNumber(sessions)}</strong>
        <Change value={finite(data?.goalBoundSessionsChangePercent)} suffix="%" digits={1} />
      </article>
      <article className="overview-metric">
        <span>Conversions</span>
        <strong>{conversions == null ? "—" : formatNumber(conversions)}</strong>
        <Change value={finite(data?.conversionsChangePercent)} suffix="%" digits={1} />
      </article>
      <article className="overview-metric">
        <span>Conversion rate</span>
        <strong>{rate == null ? "—" : `${asPercent(rate).toFixed(2)}%`}</strong>
        <Change value={rateChange == null ? null : asPercent(rateChange)} suffix=" pts" digits={2} />
      </article>
      <article className="overview-metric">
        <span>Top converting channel</span>
        <strong className="overview-metric-channel">{channel ?? "—"}</strong>
        {share != null ? <small>{Math.round(asPercent(share))}% of all conversions</small> : null}
      </article>
    </div>
  );
}

export function OverviewMetrics({ summary, variant = "performance" }: OverviewMetricsProps) {
  if (variant === "journey") {
    return <JourneyMetrics overview={summary?.journeyOverview ?? null} />;
  }

  return <PerformanceMetrics data={performanceFrom(summary)} />;
}
