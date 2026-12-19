import { Link } from "react-router-dom";

import type { EventType, ReportEvent } from "./contracts";
import { usePaged } from "./ui";

export const UPLIFT_NOTE = "Uplift = conversions in the event period vs expected";

export function dmy(value: string): string {
  const [y, m, d] = value.split("-");
  return `${d}/${m}/${y}`;
}

export function eventRange(item: { start: string; end: string }): string {
  return item.end && item.end !== item.start ? `${dmy(item.start)} – ${dmy(item.end)}` : dmy(item.start);
}

const TYPE_TONE: Record<EventType, string> = {
  Promotion: "teal",
  Campaign: "navy",
  Holiday: "amber",
  "Site release": "plain",
  "Tracking issue": "bad",
  Other: "plain"
};

export function TypePill({ type }: { type: EventType }) {
  return <span className={`tkp-pill tone-${TYPE_TONE[type]}`}>{type}</span>;
}

export function UpliftPill({ value, forecast }: { value: number | null; forecast?: number | null }) {
  if (value != null) {
    return <span className={`tkp-pill tone-${value >= 0 ? "good" : "bad"}`}>{`${value > 0 ? "+" : ""}${value}%`}</span>;
  }
  if (forecast != null) {
    return (
      <span className="tkp-forecast">
        <span className="tkp-pill tone-plain">{`${forecast > 0 ? "+" : ""}${forecast}%`}</span>
        <small>forecast</small>
      </span>
    );
  }
  return (
    <span className="tkp-muted" title="Measured after the event ends">
      —
    </span>
  );
}

/**
 * Events under a line chart: four a page, numbered to match the chart markers.
 * The pager always shows, even when there is nothing more to page.
 */
export function EventsTable({
  events,
  highlight,
  onHighlight
}: {
  events: ReportEvent[];
  highlight: number | null;
  onHighlight: (n: number | null) => void;
}) {
  const paged = usePaged(events, 4);

  if (events.length === 0) {
    return (
      <p className="tkp-empty small tkp-events-empty">
        No events in this date range. <Link to="/dashboard/seasonality-inputs">Add one in Seasonality inputs →</Link>
      </p>
    );
  }

  return (
    <div className="tkp-events">
      <div className="table-scroll">
        <table className="page-impact-table tkp-table tkp-events-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Event</th>
              <th>Date range</th>
              <th>Type</th>
              <th className="page-impact-metric">Conversions</th>
              <th className="page-impact-metric">Conversion uplift</th>
            </tr>
          </thead>
          <tbody>
            {paged.visible.map((item) => {
              const n = events.indexOf(item) + 1;
              return (
                <tr
                  key={item.id}
                  className={`tkp-row-link${highlight === n ? " is-selected" : ""}`}
                  onClick={() => onHighlight(highlight === n ? null : n)}
                  title="Highlight on the chart"
                >
                  <td>
                    <span className="tkp-event-num">{n}</span>
                  </td>
                  <td className="tkp-nowrap">{item.name}</td>
                  <td className="tkp-nowrap">{eventRange(item)}</td>
                  <td>
                    <TypePill type={item.type} />
                  </td>
                  <td className="page-impact-sessions">
                    {item.conversions == null ? (
                      <span className="tkp-muted" title="Counted once the event starts">
                        —
                      </span>
                    ) : (
                      item.conversions.toLocaleString("en-US")
                    )}
                  </td>
                  <td className="page-impact-sessions">
                    <UpliftPill value={item.upliftPercent} forecast={item.forecastPercent} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="tkp-events-pager">{paged.pager}</div>
    </div>
  );
}
