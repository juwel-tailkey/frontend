import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { BlockView } from "../../components/attribution/BlockView";
import { FilterDropdown } from "../../components/ui/FilterDropdown";
import { useDateRange } from "../../context/DateRangeContext";
import type {
  BlockFlowResponse,
  ConvertingPathsReportResponse,
  SourceTrafficReportResponse,
  SourceTrafficRow
} from "../../types";
import { formatNumber, formatPercent } from "../../utils/format";
import { toSegmentId, useActiveSegments, useReport } from "../useReport";
import {
  FilterBar,
  Insight,
  Kpi,
  NotYetAvailable,
  PathChips,
  PreviewPage,
  ReportCard,
  ReportGate,
  ReportHeader,
  SignedChange,
  SOURCE,
  usePaged
} from "../ui";

export function channelKey(row: Pick<SourceTrafficRow, "source" | "medium">): string {
  return `${row.source}|${row.medium}`;
}

function channelName(row: Pick<SourceTrafficRow, "source" | "medium">): string {
  return `${row.source} / ${row.medium}`;
}

function normalise(value: string): string {
  return value.toLowerCase().replace(/[\s_/|]+/g, "");
}

export function ChannelDetailPage() {
  return <PreviewPage>{(project) => <ChannelReport projectId={project.id} goalPath={project.goal.path} />}</PreviewPage>;
}

function ChannelReport({ projectId, goalPath }: { projectId: number; goalPath: string }) {
  const { dateRange } = useDateRange();
  const [params, setParams] = useSearchParams();
  const [segmentId, setSegmentId] = useState("");
  const segments = useActiveSegments(true, projectId);

  const traffic = useReport<SourceTrafficReportResponse>("source-traffic", projectId, {
    start: dateRange.start,
    end: dateRange.end
  });
  const rows = useMemo(
    () => [...(traffic.data?.rows ?? [])].sort((a, b) => (b.conversions ?? 0) - (a.conversions ?? 0)),
    [traffic.data]
  );
  const key = params.get("channel") || (rows[0] ? channelKey(rows[0]) : "");
  const row = rows.find((item) => channelKey(item) === key) ?? null;

  const flow = useReport<BlockFlowResponse>(
    "block-view",
    projectId,
    key
      ? { start: dateRange.start, end: dateRange.end, segmentId: toSegmentId(segmentId), sourceChannel: key }
      : null
  );
  const paths = useReport<ConvertingPathsReportResponse>("top-converting-paths", projectId, {
    start: dateRange.start,
    end: dateRange.end
  });

  const title = row ? channelName(row) : "Channel detail";

  return (
    <>
      <ReportHeader
        crumbs={[{ label: "Reports" }, { label: "Performance data", to: "/dashboard/performance" }, { label: title }]}
        title={title}
        description={
          row
            ? `${row.channel || "Channel"} · its role in goal-bound journeys toward ${goalPath} in the selected dates.`
            : "Pick a channel to see its role in goal-bound journeys."
        }
      />
      <FilterBar
        goalPath={goalPath}
        segments={segments}
        segmentId={segmentId}
        onSegmentChange={setSegmentId}
        onReset={() => setSegmentId("")}
        extra={
          rows.length > 0 ? (
            <FilterDropdown
              appearance="chip"
              label="Channel"
              value={key}
              onChange={(value) => setParams({ channel: value })}
              options={rows.map((item) => ({
                value: channelKey(item),
                label: channelName(item),
                detail: item.conversions == null ? undefined : `${formatNumber(item.conversions)} conversions`
              }))}
            />
          ) : null
        }
      />

      <ReportGate state={traffic} label="Source traffic">
        {(data) => {
          if (!row) {
            return (
              <ReportCard title="Channel not found" source={SOURCE}>
                <p className="tkp-empty">This channel has no traffic in the selected dates. Pick another from the Channel filter.</p>
              </ReportCard>
            );
          }
          const totalConversions = data.rows.reduce((sum, item) => sum + (item.conversions ?? 0), 0);
          const totalGoalBound =
            data.totalGoalBoundSessions ?? data.rows.reduce((sum, item) => sum + (item.goalBoundSessions ?? 0), 0);
          const convShare = totalConversions > 0 && row.conversions != null ? row.conversions / totalConversions : null;
          const gbShare = totalGoalBound > 0 && row.goalBoundSessions != null ? row.goalBoundSessions / totalGoalBound : null;

          return (
            <>
              <div className="overview-metrics">
                <Kpi
                  label="Goal-bound sessions"
                  value={row.goalBoundSessions == null ? "—" : formatNumber(row.goalBoundSessions)}
                  note={gbShare == null ? undefined : `${Math.round(gbShare * 100)}% of all goal-bound sessions`}
                />
                <Kpi
                  label="Conversions"
                  value={row.conversions == null ? "—" : formatNumber(row.conversions)}
                  change={{ value: row.conversionChangePercent ?? null, suffix: "%", digits: 1 }}
                  note="vs previous period"
                />
                <Kpi
                  label="Share of conversions"
                  value={convShare == null ? "—" : `${Math.round(convShare * 100)}%`}
                  note={`of all ${goalPath} conversions`}
                />
                <Kpi
                  label="Engagement rate"
                  value={formatPercent(row.engagementRate)}
                  note={`bounce rate ${formatPercent(row.bounceRate)}`}
                />
              </div>

              {convShare != null && gbShare != null ? (
                <Insight>
                  {channelName(row)} sends {Math.round(gbShare * 100)}% of goal-bound sessions and wins {Math.round(convShare * 100)}% of
                  conversions.{" "}
                  {convShare > gbShare * 1.1
                    ? "It converts better than its traffic share, so it’s a candidate for more budget."
                    : convShare < gbShare * 0.9
                      ? "It converts below its traffic share: check which pages its visitors leave from in the flow below."
                      : "It converts in line with its traffic share."}
                </Insight>
              ) : null}

              <ReportGate state={paths} label="Converting paths">
                {(pathData) => <ChannelPaths data={pathData} row={row} />}
              </ReportGate>
            </>
          );
        }}
      </ReportGate>

      {row ? (
        <section className="performance-report-section">
          <ReportGate state={flow} label="Journey flow">
            {(data) => (
              <BlockView
                data={data}
                sourceChannel={key}
                onSourceChannelChange={(value) => value && setParams({ channel: value })}
              />
            )}
          </ReportGate>
        </section>
      ) : null}

      {row ? (
        <div className="tkp-grid tkp-grid-3">
          <NotYetAvailable
            title="Conversions with this channel on the path"
            description="Daily conversions where this channel appeared anywhere in the journey, with event markers."
            needs="a daily conversion series filtered to journeys that include a channel."
          />
          <NotYetAvailable
            title="Role in the journey"
            description="How often this channel is the first, a middle or the last touch."
            needs="first, middle and last-touch shares per channel."
          />
          <NotYetAvailable
            title="Campaigns"
            description="Sessions, conversions and credit share for each UTM campaign in this channel."
            needs="a campaign breakdown (utm_campaign) per channel with attribution credit."
          />
        </div>
      ) : null}
    </>
  );
}

function ChannelPaths({ data, row }: { data: ConvertingPathsReportResponse; row: SourceTrafficRow }) {
  const wanted = new Set([normalise(channelName(row)), normalise(channelKey(row)), normalise(row.label ?? "")]);
  const matching = data.rows.filter((path) => {
    const entry = path.nodes.find((node) => node.type === "entry");
    return entry ? wanted.has(normalise(entry.label)) : false;
  });
  const total = matching.reduce((sum, path) => sum + path.conversions, 0);
  const paged = usePaged(matching, 5);

  return (
    <ReportCard
      title="Converting paths that start here"
      description={`Top converting journeys whose entry source is ${channelName(row)}.`}
      source={`${SOURCE} · Share = path conversions ÷ conversions on all paths shown here`}
      footer={matching.length > 0 ? paged.pager : undefined}
    >
      {matching.length === 0 ? (
        <p className="tkp-empty">None of the top converting paths for these dates start with this channel.</p>
      ) : (
        <div className="table-scroll converting-paths-table-wrap">
          <table className="converting-paths-table">
            <thead>
              <tr>
                <th>Path</th>
                <th className="converting-paths-metric">Conversions</th>
                <th className="converting-paths-metric">Share</th>
                <th className="converting-paths-metric">vs prior</th>
              </tr>
            </thead>
            <tbody>
              {paged.visible.map((path) => (
                <tr key={path.rank}>
                  <td>
                    <PathChips nodes={path.nodes} />
                  </td>
                  <td className="converting-paths-conversions">{formatNumber(path.conversions)}</td>
                  <td className="converting-paths-share">{total > 0 ? `${Math.round((path.conversions / total) * 100)}%` : "—"}</td>
                  <td className="converting-paths-change-cell">
                    <SignedChange value={path.conversionChangePercent} digits={1} suffix="%" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ReportCard>
  );
}
