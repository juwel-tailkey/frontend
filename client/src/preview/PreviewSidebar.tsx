import { useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";

import { useBillingStatus } from "../context/BillingStatusContext";
import type { DataUsage } from "./contracts";
import { useSampleEndpoint } from "./useSampleReport";

const ICONS: Record<string, string> = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z",
  trend: "M3 17l6-6 4 4 8-8M15 7h6v6",
  bars: "M5 20V12M10 20V8M15 20V4M20 20v-6",
  bars2: "M5 20v-4M10 20V11M15 20V7M20 20V4",
  file: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  cols: "M3 4h7v16H3zM14 4h7v16h-7z",
  cal: "M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM16 2v4M8 2v4M3 10h18",
  db: "M12 8c4.97 0 9-1.34 9-3s-4.03-3-9-3-9 1.34-9 3 4.03 3 9 3zM21 12c0 1.66-4 3-9 3s-9-1.34-9-3M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0",
  card: "M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 10h20",
  pin: "M12 22s7-6.1 7-12a7 7 0 0 0-14 0c0 5.9 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"
};

type NavItem = { label: string; to: string; icon: keyof typeof ICONS };

/** The prototype's menu. Every item points at a working route. */
export const PREVIEW_MENU: Array<{ title: string | null; items: NavItem[] }> = [
  { title: null, items: [{ label: "Dashboard", to: "/dashboard", icon: "grid" }] },
  {
    title: "Reports",
    items: [
      { label: "Performance data", to: "/dashboard/performance", icon: "bars" },
      { label: "Trends", to: "/dashboard/trends", icon: "trend" },
      { label: "Page level attribution", to: "/dashboard/pages", icon: "bars2" },
      { label: "Block level attribution", to: "/dashboard/block-level", icon: "bars2" },
      { label: "Segment comparison", to: "/dashboard/segment-comparison", icon: "cols" },
      { label: "Attribution segments", to: "/dashboard/attribution-segments", icon: "file" },
      { label: "Seasonality report", to: "/dashboard/seasonality", icon: "file" }
    ]
  },
  {
    title: "Data",
    items: [
      { label: "Segment inputs", to: "/dashboard/segment-inputs", icon: "users" },
      { label: "Seasonality inputs", to: "/dashboard/seasonality-inputs", icon: "cal" },
      { label: "MTA goal sets", to: "/dashboard/goal-sets", icon: "pin" },
      { label: "Data import", to: "/dashboard/data-import", icon: "db" }
    ]
  },
  {
    title: "Workspace",
    items: [
      { label: "Alerts", to: "/dashboard/alerts", icon: "bell" },
      { label: "Team", to: "/dashboard/team", icon: "users" },
      { label: "Billing & usage", to: "/dashboard/billing", icon: "card" }
    ]
  }
];

/** Drill-down screens highlight the menu item they belong to. */
const PARENTS: Array<[string, string]> = [
  ["/dashboard/channel", "/dashboard/performance"],
  ["/dashboard/pages/detail", "/dashboard/pages"]
];

export function menuItemFor(pathname: string): string | null {
  const parent = PARENTS.find(([prefix]) => pathname.startsWith(prefix));
  const path = parent ? parent[1] : pathname.replace(/\/$/, "");
  const all = PREVIEW_MENU.flatMap((s) => s.items);
  return all.find((item) => item.to === path)?.to ?? null;
}

function Icon({ name }: { name: string }) {
  return (
    <svg className="tkp-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICONS[name]} />
    </svg>
  );
}

export function PreviewSidebar() {
  const location = useLocation();
  const [query, setQuery] = useState("");
  const current = menuItemFor(location.pathname);
  const q = query.trim().toLowerCase();

  return (
    <>
      <label className="search-box">
        <span>Search</span>
        <input aria-label="Search reports" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>

      {PREVIEW_MENU.map((section) => {
        const items = section.items.filter((item) => !q || item.label.toLowerCase().includes(q));
        if (items.length === 0) return null;
        return (
          <section key={section.title ?? "top"} className="sidebar-section tkp-nav">
            {section.title ? <h2>{section.title}</h2> : null}
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end
                className={() => (current === item.to ? "active" : "")}
                aria-current={current === item.to ? "page" : undefined}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </section>
        );
      })}
      {q && PREVIEW_MENU.every((s) => s.items.every((i) => !i.label.toLowerCase().includes(q))) ? (
        <p className="tkp-nav-empty">No reports match “{query}”.</p>
      ) : null}

      <UsageMeter />
    </>
  );
}

/**
 * Data used against the plan's allowance, from GET /api/billing/usage.
 * Until that endpoint exists the block says so rather than showing a number.
 */
export function UsageMeter() {
  const usage = useSampleEndpoint<DataUsage>("/api/billing/usage", null);
  const { status } = useBillingStatus();

  if (usage.loading) {
    return (
      <div className="tkp-meter" aria-busy="true">
        <div className="tkp-meter-title">Data used</div>
        <div className="tkp-meter-note">Loading…</div>
      </div>
    );
  }

  if (!usage.data) {
    return (
      <Link className="tkp-meter is-missing" to="/dashboard/billing" aria-label="Data used, open Billing and usage">
        <div className="tkp-meter-title">Data used</div>
        <div className="tkp-meter-value">Not available yet</div>
        <div className="tkp-meter-bar">
          <i style={{ width: "0%" }} />
        </div>
        <div className="tkp-meter-note">
          {usage.error ? usage.error : `Waiting on GET /api/billing/usage${status?.planName ? ` · ${status.planName}` : ""}`}
        </div>
      </Link>
    );
  }

  const { usedGb, allowanceGb, planName, overagePerGb } = usage.data;
  const share = allowanceGb > 0 ? usedGb / allowanceGb : 0;
  const tone = share > 1 ? "is-over" : share >= 0.9 ? "is-near" : "";
  const note =
    share > 1
      ? `${(usedGb - allowanceGb).toFixed(1)} GB over${overagePerGb != null ? ` · $${overagePerGb} per extra GB` : ""}`
      : share >= 0.9
        ? `${(allowanceGb - usedGb).toFixed(1)} GB left · upgrade or remove data`
        : `${(allowanceGb - usedGb).toFixed(1)} GB left on ${planName}`;

  return (
    <Link className={`tkp-meter ${tone}`} to="/dashboard/billing" aria-label="Data used, open Billing and usage">
      <div className="tkp-meter-title">Data used</div>
      <div className="tkp-meter-value">
        {usedGb.toFixed(1)} of {allowanceGb} GB
      </div>
      <div className="tkp-meter-bar">
        <i style={{ width: `${Math.min(100, share * 100)}%` }} />
      </div>
      <div className="tkp-meter-pct">{Math.round(share * 100)}% of plan allowance</div>
      <div className="tkp-meter-note">{note}</div>
    </Link>
  );
}
