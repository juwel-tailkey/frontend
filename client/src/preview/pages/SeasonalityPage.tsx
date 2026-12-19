import { useState } from "react";
import { Link } from "react-router-dom";

import { FilterDropdown } from "../../components/ui/FilterDropdown";
import { useDateRange } from "../../context/DateRangeContext";
import { COMPARE_GREY, Legend, LineChart, rampColor, SERIES_BLUE, type ChartMarker } from "../charts";
import type { SeasonalityResponse } from "../contracts";
import { EventsTable, UPLIFT_NOTE } from "../EventsTable";
import { SAMPLE_SOURCE } from "../sample/base";
import { MONTH_NAMES, sampleSeasonality } from "../sample/samples";
import { toSegmentId, useActiveSegments } from "../useReport";
import { useSampleReport } from "../useSampleReport";
import { FilterBar, Insight, Kpi, Pill, PreviewPage, ReportCard, ReportGate, ReportHeader, SampleBanner, SOURCE } from "../ui";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TIMEZONES = ["Asia/Tokyo", "UTC", "Europe/London", "America/New_York"];

export function SeasonalityPage() {
  return <PreviewPage>{(project) => <SeasonalityReport projectId={project.id} goalPath={project.goal.path} />}</PreviewPage>;
}

function SeasonalityReport({ projectId, goalPath }: { projectId: number; goalPath: string }) {
  const { dateRange } = useDateRange();
  const [segmentId, setSegmentId] = useState("");
  const [compareTo, setCompareTo] = useState("yoy");
  const [timezone, setTimezone] = useState("Asia/Tokyo");
  const segments = useActiveSegments(true, projectId);
  const report = useSampleReport<SeasonalityResponse>(
    "seasonality",
    projectId,
    { start: dateRange.start, end: dateRange.end, segmentId: toSegmentId(segmentId), compareTo, timezone },
    sampleSeasonality
  );

  return (
    <>
      <ReportHeader
        crumbs={[{ label: "Reports" }, { label: "Seasonality report" }]}
        title="Seasonality report"
        description="When your audience converts across the year, how the events in Seasonality inputs moved results, and what to expect next."
      />
      <FilterBar
        goalPath={goalPath}
        segments={segments}
        segmentId={segmentId}
        onSegmentChange={setSegmentId}
        showCompare={false}
        onReset={() => {
          setSegmentId("");
          setCompareTo("yoy");
        }}
        extra={
          <>
            <FilterDropdown
              appearance="chip"
              label="Compare to"
              value={compareTo}
              onChange={setCompareTo}
              options={[
                { value: "yoy", label: "Same period last year" },
                { value: "previous", label: "Previous period" },
                { value: "none", label: "No comparison" }
              ]}
            />
            <FilterDropdown
              appearance="chip"
              label="Timezone"
              value={timezone}
              onChange={setTimezone}
              options={TIMEZONES.map((tz) => ({ value: tz, label: tz }))}
            />
          </>
        }
      />
      {report.sample ? <SampleBanner needs='report slug "seasonality"' /> : null}
      <ReportGate state={report} label="Seasonality">
        {(data) => <SeasonalityBody data={data} sample={report.sample} compareTo={compareTo} timezone={timezone} />}
      </ReportGate>
    </>
  );
}

function shortDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(`${value}T00:00:00`));
}

function SeasonalityBody({ data, sample, compareTo, timezone }: { data: SeasonalityResponse; sample: boolean; compareTo: string; timezone: string }) {
  const [highlight, setHighlight] = useState<number | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const source = sample ? SAMPLE_SOURCE : SOURCE;
  const h = data.headline;

  // Weeks shown: all, or two weeks either side of the chosen month.
  const allIdx = data.weeks.map((_, i) => i);
  let idx = allIdx;
  if (zoom != null) {
    const inMonth = allIdx.filter((i) => new Date(`${data.weeks[i].start}T00:00:00`).getMonth() === zoom);
    if (inMonth.length) idx = allIdx.slice(Math.max(0, inMonth[0] - 2), Math.min(allIdx.length, inMonth[inMonth.length - 1] + 3));
  }
  const weeks = idx.map((i) => data.weeks[i]);
  const forecastFrom = weeks.findIndex((w) => w.actual == null);
  const labels = weeks.map((w) => {
    const d = new Date(`${w.start}T00:00:00`);
    return zoom != null ? shortDate(w.start) : d.getDate() <= 7 ? MONTH_NAMES[d.getMonth()] : "";
  });
  const markers: ChartMarker[] = data.events
    .map((item, i) => ({ index: weeks.findIndex((w, j) => w.start <= item.start && (weeks[j + 1]?.start ?? "9999") > item.start), n: i + 1, title: item.name }))
    .filter((m) => m.index >= 0);
  const compareLabel = compareTo === "yoy" ? "Last year" : "Previous period";
  const peak = data.monthIndex.reduce((a, b) => (b.index > a.index ? b : a), data.monthIndex[0]);
  const low = data.monthIndex.reduce((a, b) => (b.index < a.index ? b : a), data.monthIndex[0]);
  const above = data.monthIndex.filter((m) => m.index >= 100).length;
  const heatPeak = data.heatmap.reduce((a, b) => (b.index > a.index ? b : a), data.heatmap[0]);

  return (
    <>
      <div className="overview-metrics">
        <Kpi label="Busiest vs quietest month" value={`${h.busiestVsQuietest.toFixed(1)}×`} note={`busiest ÷ quietest month (${h.busiestMonth} ÷ ${h.quietestMonth})`} />
        <Kpi label="Next expected peak" value={h.nextPeak?.dates ?? "—"} compact note={h.nextPeak ? `${h.nextPeak.label} · ${h.nextPeak.upliftRange}` : undefined} />
        <Kpi
          label="Biggest event effect"
          value={h.biggestEvent ? `${h.biggestEvent.upliftPercent > 0 ? "+" : ""}${h.biggestEvent.upliftPercent}%` : "—"}
          note={h.biggestEvent?.name}
        />
        <Kpi
          label="Next quiet period"
          value={h.nextQuiet?.dates ?? "—"}
          compact
          note={h.nextQuiet ? `${h.nextQuiet.label} · ${h.nextQuiet.changePercent}% last year` : undefined}
        />
      </div>

      {h.nextQuiet && h.biggestEvent ? (
        <Insight>
          {MONTH_NAMES[peak.month]} is your strongest month and {h.biggestEvent.name} added {h.biggestEvent.upliftPercent}% while it ran. Last
          year conversions fell {Math.abs(h.nextQuiet.changePercent)}% over {h.nextQuiet.label.toLowerCase()}, so hold retargeting budget for
          early January rather than late December.
        </Insight>
      ) : null}

      <ReportCard
        title="Event uplift and forecast"
        description="Shaded band = expected range. The shaded weeks on the right are predicted, not actual data. Numbered markers match the events listed below the chart."
        actions={
          zoom != null ? (
            <button type="button" className="tkp-link-button" onClick={() => setZoom(null)}>
              Show all months
            </button>
          ) : null
        }
        source={`${source} · Forecasts are predicted, not actual data · ${UPLIFT_NOTE}`}
        footer={
          <Link className="tkp-link small" to="/dashboard/seasonality-inputs">
            All events in Seasonality inputs →
          </Link>
        }
      >
        <Legend
          items={[
            { label: "This year", color: SERIES_BLUE },
            ...(compareTo === "none" ? [] : [{ label: compareLabel, color: COMPARE_GREY, dashed: true }]),
            { label: "Expected range", color: SERIES_BLUE, band: true },
            { label: "Forecast (predicted)", color: SERIES_BLUE, dashed: true }
          ]}
        />
        <LineChart
          ariaLabel="Weekly conversions with forecast"
          labels={labels}
          tips={weeks.map((w) => `Week of ${shortDate(w.start)}${w.actual == null ? " · forecast" : ""}`)}
          series={[
            { name: "This year", values: weeks.map((w) => w.actual), color: SERIES_BLUE, width: 2.5 },
            ...(compareTo === "none" ? [] : [{ name: compareLabel, values: weeks.map((w) => w.comparison), color: COMPARE_GREY, dashed: true, width: 1.5 }]),
            { name: "Forecast", values: weeks.map((w) => w.forecast), color: SERIES_BLUE, dashed: true, width: 2.2 }
          ]}
          band={{ low: weeks.map((w) => w.expectedLow), high: weeks.map((w) => w.expectedHigh) }}
          forecastFrom={forecastFrom >= 0 ? forecastFrom : null}
          markers={markers}
          highlight={highlight}
          onMarker={(n) => setHighlight((current) => (current === n ? null : n))}
          height={300}
        />
        <EventsTable events={data.events} highlight={highlight} onHighlight={setHighlight} />
      </ReportCard>

      <div className="tkp-grid tkp-grid-2">
        <ReportCard
          title="Monthly seasonal index"
          description="100 = an average month. Click a month to zoom the chart above to it."
          source={source}
        >
          <div className="tkp-index-stats">
            <div>
              <small>Peak month</small>
              <b>
                {MONTH_NAMES[peak.month]} · {peak.index}
              </b>{" "}
              <Pill tone="good">+{peak.index - 100}%</Pill>
            </div>
            <div>
              <small>Low month</small>
              <b>
                {MONTH_NAMES[low.month]} · {low.index}
              </b>{" "}
              <Pill tone="bad">−{100 - low.index}%</Pill>
            </div>
            <div>
              <small>Above average</small>
              <b>{above} of 12 months</b>
            </div>
          </div>
          <div className="tkp-month-bars" role="group" aria-label="Monthly seasonal index">
            <span className="tkp-month-baseline" style={{ bottom: `${((100 - 70) / 60) * 100}%` }} />
            {data.monthIndex.map((m) => (
              <button
                key={m.month}
                type="button"
                className={`tkp-month-bar${zoom === m.month ? " is-on" : ""}`}
                onClick={() => setZoom(zoom === m.month ? null : m.month)}
                title={`${MONTH_NAMES[m.month]}: ${m.index}${m.hasEvent ? " · has an event" : ""}`}
              >
                <span className="tkp-month-value">{m.index}</span>
                <i style={{ height: `${Math.max(4, ((m.index - 70) / 60) * 100)}%`, background: m.index >= 100 ? SERIES_BLUE : "#b6d5f8" }} />
              </button>
            ))}
          </div>
          <div className="tkp-month-labels">
            {data.monthIndex.map((m) => (
              <span key={m.month}>
                {MONTH_NAMES[m.month]}
                {m.hasEvent ? <b aria-label="has an event">●</b> : null}
              </span>
            ))}
          </div>
          <Legend
            items={[
              { label: "Above average", color: SERIES_BLUE },
              { label: "Below average", color: "#b6d5f8" },
              { label: "● Month has an event", color: "transparent" }
            ]}
          />
        </ReportCard>

        <ReportCard
          title="Channel seasonality"
          description="How many times more conversions each channel gets in its busiest month than in its quietest."
          source={source}
        >
          <div className="table-scroll">
            <table className="page-impact-table tkp-table">
              <thead>
                <tr>
                  <th>Channel</th>
                  <th>Busiest vs quietest</th>
                  <th>Peak</th>
                  <th>Low</th>
                </tr>
              </thead>
              <tbody>
                {data.channels.map((c) => (
                  <tr key={c.label}>
                    <td className="page-impact-page">{c.label}</td>
                    <td>
                      <div className="page-impact-meter">
                        <div className="page-impact-meter-track">
                          <span className="page-impact-meter-bar" style={{ width: `${Math.min(100, (c.busiestVsQuietest - 1) * 100)}%` }} />
                        </div>
                        <span className="page-impact-meter-value">{c.busiestVsQuietest.toFixed(1)}×</span>
                      </div>
                    </td>
                    <td>{c.peakMonth}</td>
                    <td>{c.lowMonth}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.channels[0] ? (
            <p className="tkp-note">
              {data.channels[0].label} swings most: plan its budget around {data.channels[0].peakMonth}, and lean on steadier channels in quiet
              months.
            </p>
          ) : null}
        </ReportCard>
      </div>

      <ReportCard
        title="Peak days & times"
        description={`Conversions by weekday and hour, ${timezone}. Peak: ${WEEKDAYS[heatPeak.weekday]} ${String(heatPeak.hour).padStart(2, "0")}:00. Time email sends and paid boosts just before it.`}
        actions={
          <span className="tkp-ramp-key">
            Fewer <span className="tkp-ramp" /> More
          </span>
        }
        source={source}
      >
        <div className="table-scroll">
          <div className="tkp-heatmap" role="grid" aria-label="Conversions by weekday and hour">
            {WEEKDAYS.map((day, d) => (
              <div key={day} className="tkp-heat-row" role="row">
                <span className="tkp-heat-day">{day}</span>
                {data.heatmap
                  .filter((cell) => cell.weekday === d)
                  .map((cell) => (
                    <i
                      key={cell.hour}
                      role="gridcell"
                      title={`${day} ${String(cell.hour).padStart(2, "0")}:00 · index ${cell.index}`}
                      style={{ background: rampColor(cell.index / 100) }}
                    />
                  ))}
              </div>
            ))}
            <div className="tkp-heat-row tkp-heat-hours">
              <span />
              {data.heatmap
                .filter((cell) => cell.weekday === 0)
                .map((cell) => (
                  <span key={cell.hour}>{cell.hour % 3 === 0 ? `${String(cell.hour).padStart(2, "0")}:00` : ""}</span>
                ))}
            </div>
          </div>
        </div>
      </ReportCard>
    </>
  );
}
