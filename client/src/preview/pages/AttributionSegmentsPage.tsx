import { useState } from "react";
import { Link } from "react-router-dom";

import { useDateRange } from "../../context/DateRangeContext";
import type { AttributionSegmentsResponse, AudienceCard, AudienceCell } from "../contracts";
import { SAMPLE_SOURCE } from "../sample/base";
import { sampleAttributionSegments } from "../sample/samples";
import { toSegmentId, useActiveSegments } from "../useReport";
import { useSampleReport } from "../useSampleReport";
import { FilterBar, Insight, Kpi, Pill, PreviewPage, ReportCard, ReportGate, ReportHeader, SampleBanner, ScoreBar, SOURCE } from "../ui";
import { pageDetailLink } from "./PageLevelPage";

const MIN_AUDIENCE = 100;

export function AttributionSegmentsPage() {
  return <PreviewPage>{(project) => <SegmentsReport projectId={project.id} goalPath={project.goal.path} />}</PreviewPage>;
}

function SegmentsReport({ projectId, goalPath }: { projectId: number; goalPath: string }) {
  const { dateRange } = useDateRange();
  const [segmentId, setSegmentId] = useState("");
  const segments = useActiveSegments(true, projectId);
  const report = useSampleReport<AttributionSegmentsResponse>(
    "attribution-segments",
    projectId,
    { start: dateRange.start, end: dateRange.end, segmentId: toSegmentId(segmentId) },
    sampleAttributionSegments
  );

  return (
    <>
      <ReportHeader
        crumbs={[{ label: "Reports" }, { label: "Attribution segments" }]}
        title="Attribution segments"
        description="Ready-to-use audiences built from your attribution results for the selected goal set. Each one inherits the scores shown in your journey report."
        actions={
          report.data?.modelRunAt ? (
            <span>
              Model last ran{" "}
              {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(
                new Date(report.data.modelRunAt)
              )}{" "}
              UTC
            </span>
          ) : null
        }
      />
      <FilterBar goalPath={goalPath} segments={segments} segmentId={segmentId} onSegmentChange={setSegmentId} onReset={() => setSegmentId("")} />
      {report.sample ? <SampleBanner needs='report slug "attribution-segments"' /> : null}
      <ReportGate state={report} label="Attribution segments">
        {(data) => <SegmentsBody data={data} sample={report.sample} goalPath={goalPath} />}
      </ReportGate>
    </>
  );
}

function SegmentsBody({ data, sample, goalPath }: { data: AttributionSegmentsResponse; sample: boolean; goalPath: string }) {
  const h = data.headline;
  const source = sample ? SAMPLE_SOURCE : SOURCE;
  const syncable = data.sections.flatMap((s) => s.cards).filter((c) => c.syncable);
  // Audiences under the minimum size can't be synced; the report marks them "Small audience".
  const small = syncable
    .flatMap((c) => c.rows)
    .filter((row) => row.some((cell) => cell.kind === "number" && cell.value < MIN_AUDIENCE)).length;

  function jump(id: string) {
    const el = document.getElementById(`tkp-sec-${id}`);
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 84, behavior: "smooth" });
  }

  return (
    <>
      <div className="overview-metrics">
        <Kpi label="Ready-to-use audiences" value={String(h.readyAudiences)} note={`across ${data.sections.length} sections`} />
        <Kpi
          label="In the retarget-now window"
          value={h.retargetNow.toLocaleString("en-US")}
          change={{ value: h.retargetNowChange, suffix: "", digits: 0 }}
          note="users vs previous period"
        />
        <Kpi
          label="High-strength journeys"
          value={h.highStrengthJourneys.toLocaleString("en-US")}
          change={{ value: h.highStrengthChangePercent, suffix: "%", digits: 1 }}
          note="vs previous period"
        />
        <Kpi label="Synced to Google Ads" value={`0 of ${h.readyAudiences}`} note={small ? `needs a Google Ads connection · ${small} audiences too small` : "needs a Google Ads connection"} />
      </div>

      <Insight>
        {h.retargetNow.toLocaleString("en-US")} users are inside the {data.retargetWindow.fromDays}–{data.retargetWindow.toDays} day retarget window for{" "}
        {goalPath}. Put retargeting budget here before the window closes, rather than on people past it.{" "}
        <button type="button" className="tkp-link-button" onClick={() => jump("card-retarget-window")}>
          See the retarget window →
        </button>
      </Insight>

      <div className="tkp-tabs" role="tablist">
        {data.sections.map((section) => (
          <button key={section.id} type="button" role="tab" onClick={() => jump(section.id)}>
            {section.title}
          </button>
        ))}
      </div>

      {data.sections.map((section) => (
        <div key={section.id}>
          <div className="tkp-section" id={`tkp-sec-${section.id}`}>
            <h2>{section.title}</h2>
            <p>{section.description}</p>
          </div>
          {section.cards.map((card) => (
            <AudienceCardView key={card.id} card={card} source={source} />
          ))}
        </div>
      ))}
    </>
  );
}

function AudienceCardView({ card, source }: { card: AudienceCard; source: string }) {
  return (
    <div id={`tkp-sec-card-${card.id}`}>
      <ReportCard
        title={card.title}
        description={
          <>
            <span className="tkp-based-on">Based on: {card.basedOn}</span>
            {card.description}
          </>
        }
        actions={
          card.syncable ? (
            <button type="button" className="tkp-chip-button tkp-small-button" disabled title="Needs a Google Ads connection, which isn’t built yet">
              Sync to Google Ads
            </button>
          ) : null
        }
        source={card.note ? `${source} · ${card.note}` : source}
        footer={<span className="tkp-muted small">{card.rows.length} rows</span>}
      >
        <div className="table-scroll">
          <table className="page-impact-table tkp-table">
            <thead>
              <tr>
                {card.columns.map((col) => (
                  <th key={col.label} className={col.numeric ? "page-impact-metric" : undefined}>
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {card.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j} className={card.columns[j]?.numeric ? "page-impact-sessions" : undefined}>
                      <Cell cell={cell} from={card.title} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ReportCard>
    </div>
  );
}

function Cell({ cell, from }: { cell: AudienceCell; from: string }) {
  switch (cell.kind) {
    case "number":
      return <>{cell.value.toLocaleString("en-US")}</>;
    case "score":
      return <ScoreBar value={cell.value} max={cell.max ?? 1} />;
    case "pill":
      return <Pill tone={cell.tone ?? "plain"}>{cell.value}</Pill>;
    case "touchpoint":
      return (
        <span className="tkp-touchpoint">
          <span>{cell.block ? `block: ${cell.block} on ${cell.page}` : cell.page}</span>
          <Link
            className="tkp-link small"
            to={cell.block ? `/dashboard/block-level?path=${encodeURIComponent(cell.page)}` : pageDetailLink(cell.page)}
            title={`From ${from}`}
          >
            View in journey →
          </Link>
        </span>
      );
    default:
      return <>{cell.value}</>;
  }
}
