import type { DashboardSummary } from "../../api/dashboardSummary";
import { formatNumber } from "../../utils/format";

type OverviewMetricsProps = {
  summary: DashboardSummary | null;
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

function Change({ value, suffix, digits }: { value: number | null; suffix: string; digits: number }) {
  if (value == null) {
    return null;
  }

  const direction = value > 0 ? "up" : value < 0 ? "down" : "flat";

  return (
    <span className="overview-metric-meta">
      <span className={`overview-metric-change ${direction}`}>{signed(value, digits, suffix)}</span>
      <span className="overview-metric-change-label">vs previous period</span>
    </span>
  );
}

export function OverviewMetrics({ summary }: OverviewMetricsProps) {
  const sessions = finite(summary?.goalBoundSessions);
  const conversions = finite(summary?.conversions);
  const rate = finite(summary?.conversionRate);
  const share = finite(summary?.topConvertingChannelShare);
  const channel = summary?.topConvertingChannel?.trim() ? summary.topConvertingChannel : null;

  return (
    <div className="overview-metrics">
      <article className="overview-metric">
        <span>Goal-bound sessions</span>
        <strong>{sessions == null ? "—" : formatNumber(sessions)}</strong>
        <Change value={finite(summary?.goalBoundSessionsChangePercent)} suffix="%" digits={1} />
      </article>
      <article className="overview-metric">
        <span>Conversions</span>
        <strong>{conversions == null ? "—" : formatNumber(conversions)}</strong>
        <Change value={finite(summary?.conversionsChangePercent)} suffix="%" digits={1} />
      </article>
      <article className="overview-metric">
        <span>Conversion rate</span>
        <strong>{rate == null ? "—" : `${asPercent(rate).toFixed(2)}%`}</strong>
        <Change value={finite(summary?.conversionRateChangePoints)} suffix=" pts" digits={2} />
      </article>
      <article className="overview-metric">
        <span>Top converting channel</span>
        <strong className="overview-metric-channel">{channel ?? "—"}</strong>
        {share != null ? <small>{Math.round(asPercent(share))}% of all conversions</small> : null}
      </article>
    </div>
  );
}
