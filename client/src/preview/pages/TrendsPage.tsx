import { useState } from "react";

import { useDateRange } from "../../context/DateRangeContext";
import { CATEGORICAL, COMPARE_GREY, Legend, LineChart, OTHER_GREY, SERIES_BLUE, StackedBars, type ChartMarker } from "../charts";
import type { TrendsMetric, TrendsResponse } from "../contracts";
import { EventsTable, UPLIFT_NOTE } from "../EventsTable";
import { SAMPLE_SOURCE } from "../sample/base";
import { sampleTrends } from "../sample/samples";
import { toSegmentId, useActiveSegments } from "../useReport";
import { useSampleReport } from "../useSampleReport";
import { FilterBar, PreviewPage, ReportCard, ReportGate, ReportHeader, SampleBanner, SignedChange, SOURCE } from "../ui";

const METRICS: Array<{ value: TrendsMetric; label: string; noun: string }> = [
  { value: "conversions", label: "Conversions", noun: "conversions" },
  { value: "attribution_credit", label: "Attribution credit", noun: "conversions of attribution credit" },
  { value: "goal_bound_sessions", label: "Goal-bound sessions", noun: "goal-bound sessions" }
];

export function TrendsPage() {
  return <PreviewPage>{(project) => <TrendsReport projectId={project.id} goalPath={project.goal.path} />}</PreviewPage>;
}

function TrendsReport({ projectId, goalPath }: { projectId: number; goalPath: string }) {
  const { dateRange } = useDateRange();
  const [segmentId, setSegmentId] = useState("");
  const [metric, setMetric] = useState<TrendsMetric>("conversions");
  const [granularity, setGranularity] = useState<"daily" | "weekly">("daily");
  const segments = useActiveSegments(true, projectId);
  const report = useSampleReport<TrendsResponse>(
    "trends",
    projectId,
    { start: dateRange.start, end: dateRange.end, segmentId: toSegmentId(segmentId), metric, granularity },
    sampleTrends
  );

  return (
    <>
      <ReportHeader
        crumbs={[{ label: "Reports" }, { label: "Trends" }]}
        title="Trends"
        description={`How ${goalPath} conversions and attribution credit change over time, with the moments that moved them.`}
      />
      <FilterBar goalPath={goalPath} segments={segments} segmentId={segmentId} onSegmentChange={setSegmentId} onReset={() => setSegmentId("")} />
      {report.sample ? <SampleBanner needs='report slug "trends"' /> : null}
      <ReportGate state={report} label="Trends">
        {(data) => (
          <TrendsBody
            data={data}
            sample={report.sample}
            metric={metric}
            onMetric={setMetric}
            granularity={granularity}
            onGranularity={setGranularity}
          />
        )}
      </ReportGate>
    </>
  );
}

function TrendsBody({
  data,
  sample,
  metric,
  onMetric,
  granularity,
  onGranularity
}: {
  data: TrendsResponse;
  sample: boolean;
  metric: TrendsMetric;
  onMetric: (value: TrendsMetric) => void;
  granularity: "daily" | "weekly";
  onGranularity: (value: "daily" | "weekly") => void;
}) {
  const [highlight, setHighlight] = useState<number | null>(null);
  const info = METRICS.find((m) => m.value === metric) ?? METRICS[0];
  const source = sample ? SAMPLE_SOURCE : SOURCE;
  const dates = data.points.map((p) => p.date);
  const markers: ChartMarker[] = data.events.map((item, i) => {
    let index = dates.findIndex((d) => d >= item.start);
    if (granularity === "weekly") {
      index = dates.findIndex((d, j) => d <= item.start && (dates[j + 1] ?? "9999") > item.start);
    }
    return { index: index < 0 ? 0 : index, n: i + 1, title: item.name };
  });
  const channelColors = data.channels.map((c, i) => (c === "Other" ? OTHER_GREY : CATEGORICAL[i] ?? OTHER_GREY));
  const changeText =
    data.changePercent == null
      ? "."
      : `, ${data.changePercent >= 0 ? "up" : "down"} ${Math.abs(data.changePercent).toFixed(1)}% on the previous period.`;

  return (
    <>
      <ReportCard
        title={`${info.label} over time`}
        description={`${data.total.toLocaleString("en-US")} ${info.noun} this period${changeText}`}
        actions={
          <>
            <div className="tkp-segmented" role="group" aria-label="Metric">
              {METRICS.map((m) => (
                <button key={m.value} type="button" className={m.value === metric ? "is-on" : undefined} onClick={() => onMetric(m.value)}>
                  {m.label}
                </button>
              ))}
            </div>
            <div className="tkp-segmented" role="group" aria-label="Granularity">
              {(["daily", "weekly"] as const).map((g) => (
                <button key={g} type="button" className={g === granularity ? "is-on" : undefined} onClick={() => onGranularity(g)}>
                  {g === "daily" ? "Daily" : "Weekly"}
                </button>
              ))}
            </div>
          </>
        }
        source={`${source} · ${UPLIFT_NOTE}`}
      >
        <Legend
          items={[
            { label: "This period", color: SERIES_BLUE },
            { label: "Previous period", color: COMPARE_GREY, dashed: true }
          ]}
        />
        <LineChart
          ariaLabel={`${info.label} over time`}
          labels={data.points.map((p) => p.label)}
          tips={data.points.map((p) => (granularity === "weekly" ? `Week of ${p.label}` : p.label))}
          series={[
            { name: "This period", values: data.points.map((p) => p.current), color: SERIES_BLUE, width: 2.5 },
            { name: "Previous period", values: data.points.map((p) => p.previous), color: COMPARE_GREY, dashed: true, width: 1.6 }
          ]}
          markers={markers}
          highlight={highlight}
          onMarker={(n) => setHighlight((current) => (current === n ? null : n))}
          height={300}
        />
        <EventsTable events={data.events} highlight={highlight} onHighlight={setHighlight} />
      </ReportCard>

      <div className="tkp-grid tkp-grid-2">
        <ReportCard title="Attribution credit by channel" description="Weekly conversions credited to each channel." source={source}>
          <Legend items={data.channels.map((c, i) => ({ label: c, color: channelColors[i] }))} />
          <StackedBars
            ariaLabel="Attribution credit by channel"
            labels={data.channelWeeks.map((w) => w.label)}
            keys={data.channels}
            colors={channelColors}
            rows={data.channelWeeks.map((w) => w.values)}
          />
        </ReportCard>
        <ReportCard title="Biggest movers" description="Pages and channels with the largest change on the previous period." source={source}>
          <div className="table-scroll">
            <table className="page-impact-table tkp-table">
              <thead>
                <tr>
                  <th>Page or channel</th>
                  <th className="page-impact-metric">This period</th>
                  <th className="page-impact-metric">Previous</th>
                  <th className="page-impact-metric">Change</th>
                </tr>
              </thead>
              <tbody>
                {data.movers.map((m) => (
                  <tr key={m.name}>
                    <td className="page-impact-page" title={m.name}>
                      <span className="tkp-code">{m.name}</span>
                    </td>
                    <td className="page-impact-sessions">{m.current.toLocaleString("en-US")}</td>
                    <td className="page-impact-sessions">{m.previous.toLocaleString("en-US")}</td>
                    <td className="page-impact-change-cell">
                      <SignedChange value={m.changePercent} digits={1} suffix="%" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ReportCard>
      </div>
    </>
  );
}
