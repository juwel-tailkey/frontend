import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import type { AlertItem, AlertRule, AlertsResponse } from "../contracts";
import { sampleAlerts } from "../sample/samples";
import { useSampleEndpoint } from "../useSampleReport";
import { PreviewPage, ReportCard, ReportGate, ReportHeader, SampleBanner } from "../ui";

export function AlertsPage() {
  return <PreviewPage>{() => <Alerts />}</PreviewPage>;
}

function Alerts() {
  const loaded = useSampleEndpoint<AlertsResponse>("/api/alerts", sampleAlerts);
  return (
    <>
      <ReportHeader
        crumbs={[{ label: "Workspace" }, { label: "Alerts" }]}
        title="Alerts"
        description="Changes worth acting on. Every alert appears here; rules can also send it by email."
        actions={
          <button type="button" className="tkp-chip-button tkp-small-button" disabled title="Creating rules needs the alerts API">
            + New alert rule
          </button>
        }
      />
      {loaded.sample ? <SampleBanner needs="GET /api/alerts (and rule endpoints)" /> : null}
      <ReportGate state={loaded} label="Alerts">
        {(data) => <AlertsBody initial={data} />}
      </ReportGate>
    </>
  );
}

const DOT = { good: "#0aac23", bad: "#dc3c3d", info: "#257de0" } as const;

function AlertsBody({ initial }: { initial: AlertsResponse }) {
  const [alerts, setAlerts] = useState<AlertItem[]>(initial.alerts);
  const [rules, setRules] = useState<AlertRule[]>(initial.rules);
  const [tab, setTab] = useState<"all" | "unread" | "archived">("all");
  useEffect(() => {
    setAlerts(initial.alerts);
    setRules(initial.rules);
  }, [initial]);

  const list = alerts.filter((a) => (tab === "archived" ? a.archived : !a.archived && (tab === "all" || !a.read)));
  const update = (id: string, change: Partial<AlertItem>) => setAlerts((all) => all.map((a) => (a.id === id ? { ...a, ...change } : a)));

  return (
    <div className="tkp-grid tkp-grid-alerts">
      <ReportCard
        title="Recent"
        actions={
          <div className="tkp-segmented" role="tablist" aria-label="Filter alerts">
            {(["all", "unread", "archived"] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "is-on" : undefined} onClick={() => setTab(t)}>
                {t === "all" ? "All" : t === "unread" ? "Unread" : "Archived"}
              </button>
            ))}
          </div>
        }
      >
        {list.length === 0 ? (
          <div className="tkp-empty-box">
            <strong>Nothing here</strong>
            <p>New alerts appear after the next daily import.</p>
          </div>
        ) : (
          <div className="tkp-alerts">
            {list.map((a) => (
              <div key={a.id} className={`tkp-alert${a.read ? "" : " is-unread"}`}>
                <span className="tkp-alert-dot" style={{ background: DOT[a.tone] }} aria-hidden />
                <div className="tkp-alert-body">
                  <b>{a.title}</b>
                  <p>{a.detail}</p>
                </div>
                <div className="tkp-alert-side">
                  <span>{a.when}</span>
                  <Link className="tkp-link small" to={a.link.to} onClick={() => update(a.id, { read: true })}>
                    {a.link.label} →
                  </Link>
                </div>
                <div className="tkp-alert-actions">
                  <button type="button" className="tkp-icon-button" onClick={() => update(a.id, { read: !a.read })} title={a.read ? "Mark as unread" : "Mark as read"} aria-label={a.read ? "Mark as unread" : "Mark as read"}>
                    {a.read ? "●" : "✓"}
                  </button>
                  <button
                    type="button"
                    className="tkp-icon-button"
                    onClick={() => update(a.id, { archived: !a.archived, read: true })}
                    title={a.archived ? "Move back to All" : "Archive"}
                    aria-label={a.archived ? "Move back to All" : "Archive"}
                  >
                    {a.archived ? "↩" : "⌫"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </ReportCard>

      <ReportCard title="Alert rules">
        <div className="tkp-rules">
          {rules.map((r) => (
            <div key={r.id} className="tkp-rule">
              <div>
                <b>{r.name}</b>
                <p>{r.condition}</p>
                <small>{r.delivery}</small>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={r.on}
                aria-label={r.name}
                className={`tkp-switch${r.on ? " is-on" : ""}`}
                onClick={() => setRules((all) => all.map((x) => (x.id === r.id ? { ...x, on: !x.on } : x)))}
              />
            </div>
          ))}
        </div>
        <p className="tkp-note">System alerts are always on: Model run complete and Import failed.</p>
      </ReportCard>
    </div>
  );
}
