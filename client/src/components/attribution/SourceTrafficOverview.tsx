import type { SourceChannelGroup, SourceTrafficReportResponse, SourceTrafficRow } from "../../types";
import { usePagination } from "../../hooks/usePagination";
import { formatNumber, formatPercent } from "../../utils/format";
import { Link } from "react-router-dom";
import { PREVIEW_SCREENS } from "../../preview/flag";
import { channelHref } from "../../preview/links";

type SourceTrafficOverviewProps = {
  data: SourceTrafficReportResponse;
};

const PAGE_SIZE = 6;

function channelColor(label: string): string {
  const key = label.toLowerCase();
  if (key.includes("organic")) {
    return "#2bb8c9";
  }
  if (key.includes("paid")) {
    return "#3b6cff";
  }
  if (key.includes("owned") || key.includes("referral") || key.includes("crm")) {
    return "#1b2a4a";
  }
  return "#98a2b0";
}

function sourceLabel(row: SourceTrafficRow): string {
  if (row.source && row.medium) {
    return `${row.source}_${row.medium}`.replace(/\s+/g, "_");
  }
  return row.label || row.source || "(direct)";
}

function finiteNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function ChangePill({ value }: { value: number | null | undefined }) {
  const change = finiteNumber(value);
  if (change == null) {
    return <span className="source-missing">—</span>;
  }

  const direction = change > 0 ? "up" : change < 0 ? "down" : "flat";
  const text = `${change > 0 ? "+" : ""}${change.toFixed(1)}%`;
  return <span className={`page-impact-change ${direction}`}>{text}</span>;
}

export function SourceTrafficOverview({ data }: SourceTrafficOverviewProps) {
  const pagination = usePagination(data.rows, PAGE_SIZE);
  const groups = channelGroupsFor(data);
  const sessionTotal = finiteNumber(data.totalGoalBoundSessions) ?? groupTotal(groups);
  const reportedTotal = data.totalSources && data.totalSources > 0 ? data.totalSources : data.rows.length;
  const rangeEnd = data.rows.length === 0 ? 0 : Math.min(pagination.endIndex, reportedTotal);
  const showingAll = data.rows.length > 0 && pagination.itemsPerPage >= data.rows.length;

  return (
    <section className="card table-card entry-points-card source-traffic-card" id="source-traffic">
      <div className="source-traffic-header">
        <div>
          <h2>Source traffic overview</h2>
          <p>Which channels send goal-bound sessions, and how well each one converts.</p>
        </div>
        <button
          type="button"
          className="overview-export"
          onClick={() => pagination.handleItemsPerPageChange(showingAll ? PAGE_SIZE : Math.max(data.rows.length, PAGE_SIZE))}
          disabled={data.rows.length <= PAGE_SIZE}
        >
          {showingAll && data.rows.length > PAGE_SIZE ? "Show less" : "View all sources"}
        </button>
      </div>

      <div className="source-traffic-layout">
        <aside className="source-traffic-summary">
          <ChannelDonut groups={groups} totalSessions={sessionTotal} />
          <div className="source-channel-legend">
            {groups.map((channel) => (
              <div key={channel.label} className="source-channel-legend-row">
                <span className="source-channel-dot" style={{ background: channelColor(channel.label) }} />
                <span>{channel.label}</span>
                <strong>{formatPercent(channel.percentage)}</strong>
              </div>
            ))}
          </div>
        </aside>

        <div className="table-scroll entry-points-table-wrap">
          <table className="source-traffic-table">
            <thead>
              <tr>
                <th>Source</th>
                <th>Sessions</th>
                <th>Goal-bound sessions</th>
                <th>Bounce rate</th>
                <th>Engagement rate</th>
                <th>Conversions</th>
                <th>vs prior</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.length === 0 ? (
                <tr>
                  <td colSpan={7}>No traffic sources found for the selected date range.</td>
                </tr>
              ) : (
                pagination.paginatedData.map((row) => {
                  const goalBound = finiteNumber(row.goalBoundSessions);
                  const conversions = finiteNumber(row.conversions);

                  return (
                    <tr key={`${row.rank}-${row.label}`}>
                      <td className="source-name" title={row.label}>
                        <span className="source-channel-dot" style={{ background: channelColor(row.channel || row.medium || "") }} />
                        {PREVIEW_SCREENS ? (
                          <Link className="tkp-drill" to={channelHref(row.source, row.medium)}>
                            <span>{sourceLabel(row)}</span>
                          </Link>
                        ) : (
                          <span>{sourceLabel(row)}</span>
                        )}
                      </td>
                      <td>{formatNumber(row.sessions)}</td>
                      <td>{goalBound == null ? <span className="source-missing">—</span> : formatNumber(goalBound)}</td>
                      <td>{formatPercent(row.bounceRate)}</td>
                      <td>{formatPercent(row.engagementRate)}</td>
                      <td>{conversions == null ? <span className="source-missing">—</span> : formatNumber(conversions)}</td>
                      <td>
                        <ChangePill value={row.conversionChangePercent} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="source-traffic-footer">
        <p>Source: GA4 via BigQuery</p>
        <div className="source-traffic-pager">
          <span>{data.rows.length === 0 ? "0 of 0" : `${pagination.startIndex}–${rangeEnd} of ${formatNumber(reportedTotal)}`}</span>
          <button type="button" onClick={pagination.handlePrevious} disabled={pagination.currentPage <= 1} aria-label="Previous sources">
            ‹
          </button>
          <button
            type="button"
            onClick={pagination.handleNext}
            disabled={pagination.currentPage >= pagination.totalPages}
            aria-label="Next sources"
          >
            ›
          </button>
        </div>
      </div>
    </section>
  );
}

function channelGroupsFor(data: SourceTrafficReportResponse): SourceChannelGroup[] {
  if (data.channelGroups && data.channelGroups.length > 0) {
    return data.channelGroups;
  }

  return data.channels.map((channel) => ({
    label: channel.label,
    percentage: channel.percentage,
    sessions: channel.sessions
  }));
}

function groupTotal(groups: SourceChannelGroup[]): number {
  return groups.reduce((sum, group) => {
    const value = finiteNumber(group.goalBoundSessions) ?? finiteNumber(group.sessions) ?? 0;
    return sum + value;
  }, 0);
}

function groupWeight(group: SourceChannelGroup): number {
  return finiteNumber(group.goalBoundSessions) ?? finiteNumber(group.sessions) ?? finiteNumber(group.percentage) ?? 0;
}

function ChannelDonut({ groups, totalSessions }: { groups: SourceChannelGroup[]; totalSessions: number }) {
  const size = 168;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = groups.reduce((sum, group) => sum + groupWeight(group), 0);

  let offset = 0;
  const segments = groups.map((channel) => {
    const fraction = total > 0 ? groupWeight(channel) / total : 0;
    const length = fraction * circumference;
    const segment = {
      label: channel.label,
      color: channelColor(channel.label),
      dashArray: `${length} ${circumference - length}`,
      dashOffset: -offset
    };
    offset += length;
    return segment;
  });

  return (
    <div className="source-donut">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Goal-bound sessions by channel">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#eef1f5" strokeWidth={strokeWidth} />
        {segments.map((segment) => (
          <circle
            key={segment.label}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={segment.color}
            strokeWidth={strokeWidth}
            strokeDasharray={segment.dashArray}
            strokeDashoffset={segment.dashOffset}
            strokeLinecap="butt"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ))}
      </svg>
      <div className="source-donut-center">
        <strong>{formatNumber(totalSessions)}</strong>
        <span>goal-bound sessions</span>
      </div>
    </div>
  );
}
