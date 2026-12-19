import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { authFetchJson } from "../../auth/api";
import { FilterDropdown } from "../../components/ui/FilterDropdown";
import type { EventType, EventsResponse, SeasonalityEvent } from "../contracts";
import { eventRange, TypePill, UpliftPill } from "../EventsTable";
import { SAMPLE_SOURCE } from "../sample/base";
import { eventStatus, sampleEvents } from "../sample/samples";
import { useActiveSegments } from "../useReport";
import { useSampleEndpoint } from "../useSampleReport";
import { Pill, PreviewPage, ReportCard, ReportGate, ReportHeader, SampleBanner } from "../ui";

const TYPES: EventType[] = ["Promotion", "Campaign", "Holiday", "Site release", "Tracking issue", "Other"];
const EXPECTED: Record<EventType, string> = {
  Promotion: "Higher volume",
  Campaign: "Higher volume",
  Holiday: "Lower volume",
  "Site release": "Behaviour change",
  "Tracking issue": "Data gap",
  Other: "Behaviour change"
};
const STATUS_TONE = { Active: "good", Upcoming: "navy", Past: "plain" } as const;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function SeasonalityInputsPage() {
  return <PreviewPage>{(project) => <SeasonalityInputs projectId={project.id} />}</PreviewPage>;
}

function SeasonalityInputs({ projectId }: { projectId: number }) {
  const path = `/api/projects/${projectId}/events`;
  const loaded = useSampleEndpoint<EventsResponse>(path, () => ({ events: sampleEvents() }));

  return (
    <>
      <ReportHeader
        crumbs={[{ label: "Data" }, { label: "Seasonality inputs" }]}
        title="Seasonality inputs"
        description="Tell Tailkey about events that change normal behaviour, so reports can separate seasonal swings from real performance changes."
      />
      {loaded.sample ? <SampleBanner needs={`GET/POST/DELETE ${path}`} /> : null}
      <ReportGate state={loaded} label="Events">
        {(data) => <InputsBody initial={data.events} sample={loaded.sample} path={path} projectId={projectId} />}
      </ReportGate>
    </>
  );
}

function InputsBody({ initial, sample, path, projectId }: { initial: SeasonalityEvent[]; sample: boolean; path: string; projectId: number }) {
  const [events, setEvents] = useState(initial);
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const segments = useActiveSegments(true, projectId);

  useEffect(() => setEvents(initial), [initial]);

  const order = { Active: 0, Upcoming: 1, Past: 2 };
  const visible = useMemo(
    () =>
      events
        .filter((e) => type === "all" || e.type === type)
        .filter((e) => status === "all" || eventStatus(e) === status)
        .filter((e) => (!from || e.end >= from) && (!to || e.start <= to))
        .sort((a, b) => {
          const sa = eventStatus(a);
          const sb = eventStatus(b);
          return order[sa] - order[sb] || (sa === "Past" ? b.start.localeCompare(a.start) : a.start.localeCompare(b.start));
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events, type, status, from, to]
  );
  const dirty = type !== "all" || status !== "all" || from || to;

  async function remove(item: SeasonalityEvent) {
    if (!sample) {
      try {
        await authFetchJson(`${path}/${item.id}`, { method: "DELETE" });
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Couldn’t delete the event.");
        return;
      }
    }
    setEvents((list) => list.filter((e) => e.id !== item.id));
    setMessage(`“${item.name}” removed${sample ? " (sample data: not saved)" : ""}.`);
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const t = form.get("type") as EventType;
    const start = String(form.get("start"));
    const end = String(form.get("end") || start);
    const draft: Omit<SeasonalityEvent, "id"> = {
      name: String(form.get("name")).trim(),
      start,
      end: end < start ? start : end,
      type: t,
      expectedEffect: EXPECTED[t],
      upliftPercent: null,
      forecastPercent: null,
      appliesTo: String(form.get("appliesTo"))
    };
    let saved: SeasonalityEvent = { ...draft, id: `local-${Date.now()}` };
    if (!sample) {
      try {
        saved = await authFetchJson<SeasonalityEvent>(path, { method: "POST", body: JSON.stringify(draft) });
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Couldn’t save the event.");
        return;
      }
    }
    setEvents((list) => [...list, saved]);
    formRef.current?.reset();
    setMessage(`“${saved.name}” saved${sample ? " (sample data: not saved)" : ""}. It now shows on Trends and the Seasonality report.`);
  }

  return (
    <>
      <div className="overview-filters">
        <label className="overview-chip tkp-date-chip">
          <span className="overview-chip-copy">
            <span className="overview-chip-label">From</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Events from" />
          </span>
        </label>
        <label className="overview-chip tkp-date-chip">
          <span className="overview-chip-copy">
            <span className="overview-chip-label">To</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Events to" />
          </span>
        </label>
        <FilterDropdown appearance="chip" label="Type" value={type} onChange={setType} options={[{ value: "all", label: "All types" }, ...TYPES.map((t) => ({ value: t, label: t }))]} />
        <FilterDropdown
          appearance="chip"
          label="Status"
          value={status}
          onChange={setStatus}
          options={[{ value: "all", label: "All" }, ...(["Upcoming", "Active", "Past"] as const).map((s) => ({ value: s, label: s }))]}
        />
        {dirty ? (
          <button
            type="button"
            className="overview-reset"
            onClick={() => {
              setType("all");
              setStatus("all");
              setFrom("");
              setTo("");
            }}
          >
            Reset filters
          </button>
        ) : null}
      </div>

      {message ? (
        <p className="tkp-toast" role="status">
          {message}
        </p>
      ) : null}

      <ReportCard
        title="Events and campaigns"
        description="Events show as numbered markers and in the events table under report charts, and set the expected range in the Seasonality report."
        actions={
          <span className="tkp-muted small">
            {visible.length} event{visible.length === 1 ? "" : "s"}
          </span>
        }
        source={`Effect: measured vs the expected range for past events; forecast for active and upcoming ones.${sample ? ` ${SAMPLE_SOURCE}.` : ""}`}
      >
        {visible.length === 0 ? (
          <div className="tkp-empty-box">
            <strong>No events match these filters</strong>
            <p>Change the filters or add an event.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="page-impact-table tkp-table tkp-table-wide">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Dates</th>
                  <th>Type</th>
                  <th>Expected effect</th>
                  <th>Effect</th>
                  <th>Applies to</th>
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => {
                  const st = eventStatus(item);
                  return (
                    <tr key={item.id}>
                      <td className="page-impact-page">{item.name}</td>
                      <td className="tkp-nowrap">{eventRange(item)}</td>
                      <td>
                        <TypePill type={item.type} />
                      </td>
                      <td>{item.expectedEffect}</td>
                      <td>
                        <UpliftPill value={item.upliftPercent} forecast={item.forecastPercent} />
                      </td>
                      <td>{item.appliesTo}</td>
                      <td>
                        <Pill tone={STATUS_TONE[st]}>{st}</Pill>
                      </td>
                      <td>
                        <button type="button" className="tkp-icon-button" onClick={() => remove(item)} aria-label={`Delete ${item.name}`} title="Delete">
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </ReportCard>

      <div className="tkp-grid tkp-grid-2">
        <ReportCard title="Calendar settings" description="How weeks, fiscal years and report times are counted.">
          <div className="tkp-form">
            <label>
              <span>Week starts on</span>
              <select defaultValue="Monday">
                <option>Monday</option>
                <option>Sunday</option>
              </select>
            </label>
            <label>
              <span>Fiscal year starts</span>
              <select defaultValue="April">
                {MONTHS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Reporting timezone</span>
              <select defaultValue="Asia/Tokyo">
                {["Asia/Tokyo", "UTC", "Europe/London", "America/New_York"].map((tz) => (
                  <option key={tz}>{tz}</option>
                ))}
              </select>
            </label>
            <p className="tkp-note">Saving these needs a project settings field for each; until then changes aren’t kept.</p>
          </div>
        </ReportCard>

        <ReportCard title="Add an event">
          <form className="tkp-form" ref={formRef} onSubmit={add}>
            <label>
              <span>Event name</span>
              <input name="name" required placeholder="e.g. Spring launch" />
            </label>
            <div className="tkp-form-row">
              <label>
                <span>Start date</span>
                <input name="start" type="date" required />
              </label>
              <label>
                <span>End date</span>
                <input name="end" type="date" />
              </label>
            </div>
            <div className="tkp-form-row">
              <label>
                <span>Type</span>
                <select name="type" defaultValue="Campaign">
                  {TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>Applies to</span>
                <select name="appliesTo" defaultValue="All segments">
                  <option>All segments</option>
                  {segments.map((s) => (
                    <option key={s.id}>{s.name}</option>
                  ))}
                </select>
              </label>
            </div>
            <div>
              <button type="submit" className="primary-button">
                Save event
              </button>
            </div>
          </form>
        </ReportCard>
      </div>
    </>
  );
}
