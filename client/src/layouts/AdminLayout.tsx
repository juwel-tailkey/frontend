import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";

import { ProjectSwitcher } from "../components/ProjectSwitcher";
import { CardLoader } from "../components/ui/CardLoader";
import { useActiveProject } from "../context/ActiveProjectContext";
import { useBillingStatus } from "../context/BillingStatusContext";
import { useAuth } from "../context/AuthContext";
import tailkeyLogo from "../assets/tailkey.jpg";
import { PREVIEW_SCREENS } from "../preview/flag";
import { PreviewSidebar } from "../preview/PreviewSidebar";

const navigation = [
  { label: "Dashboard", to: "/dashboard", icon: "grid", end: true },
  // { label: "Audience Flow Report", to: "/dashboard/audience-flow-report", icon: "bars" },
  // { label: "Page level attribution", to: "/dashboard/page-level-attribution", icon: "bars" },
  { label: "Performance data", to: "/dashboard/performance", icon: "bars" }
];

const dataNavigation = [{ label: "Segment inputs", to: "/dashboard/segment-inputs", icon: "bars" }];

const workspaceNavigation = [{ label: "Billing", to: "/dashboard/billing", icon: "billing" }];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const { activeProject, loading: activeProjectLoading } = useActiveProject();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="admin-frame">
      <aside className="admin-sidebar">
        <div className="brand-mark" aria-label="Tailkey">
          <img src={tailkeyLogo} alt="Tailkey Logo" className="brand-logo" />
          <span className="brand-name">Tailkey</span>
        </div>

        <ProjectSwitcher />

        {PREVIEW_SCREENS ? (
          <PreviewSidebar />
        ) : (
          <>
            <label className="search-box">
              <span>Search</span>
              <input aria-label="Search" />
            </label>

            <SidebarSection items={navigation} />
            <SidebarSection title="Data" items={dataNavigation} />
            <SidebarSection title="Workspace" items={workspaceNavigation} />
          </>
        )}

        <TrialCard />
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <p className="topbar-current-project">
            {activeProjectLoading ? (
              "Loading current project…"
            ) : activeProject ? (
              <>
                Current project: <strong>{activeProject.name}</strong>
              </>
            ) : (
              <>
                No project selected. <a href="/dashboard/projects">Create one</a>
              </>
            )}
          </p>
          <nav aria-label="Top navigation">
            <a href="/dashboard">Home</a>
            {/* <a href="/dashboard/users">Admin</a> */}
            {PREVIEW_SCREENS ? <a href="/dashboard/projects">Admin</a> : null}
            <a href="/dashboard/support">Support</a>
            {user && <span className="topbar-user">{user.name}</span>}
            <button type="button" className="link-button" onClick={handleLogout}>
              Logout
            </button>
          </nav>
        </header>
        <ProductOutlet />
      </div>
    </div>
  );
}

function ProductOutlet() {
  const { status, loading, error } = useBillingStatus();
  const location = useLocation();
  const onBilling = location.pathname.startsWith("/dashboard/billing");
  const onSetup = location.pathname.startsWith("/setup");

  if (loading) {
    return (
      <main className="state-card auth-state">
        <CardLoader
          message="Preparing your journey view"
          subtitle="Tailkey is opening the pages that carry your conversions."
        />
      </main>
    );
  }

  if (error || !status) {
    return (
      <main className="state-card auth-state">
        <h1>Billing unavailable</h1>
        <p>{error || "Unable to check your subscription."}</p>
      </main>
    );
  }

  if (!status.access && !onBilling) {
    if (status.needsProject) {
      return onSetup ? <Outlet /> : <Navigate to="/setup" replace />;
    }

    return <Navigate to="/dashboard/billing" replace />;
  }

  return <Outlet />;
}

function remainingTrialDays(trialEndsAt: string | null, daysLeft: number | null): number | null {
  if (typeof daysLeft === "number") {
    return daysLeft;
  }

  if (!trialEndsAt) {
    return null;
  }

  const remainingMs = new Date(trialEndsAt).getTime() - Date.now();

  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return 0;
  }

  return Math.ceil(remainingMs / 86_400_000);
}

function TrialCard() {
  const { status } = useBillingStatus();
  const navigate = useNavigate();

  if (!status) {
    return null;
  }

  const daysLeft = remainingTrialDays(status.trialEndsAt, status.daysLeft);
  let title = "Get more with Premium";
  let body = "Upgrade for unlimited access.";
  let action = "Upgrade";

  if (status.status === "past_due") {
    title = "Payment failed";
    body = "Your last payment failed. Update your card to continue.";
    action = "Update billing";
  } else if (status.onGracePeriod) {
    title = "Subscription ending";
    body = status.cancelAt
      ? `Access continues until ${new Date(status.cancelAt).toLocaleDateString()}.`
      : "Your subscription is set to cancel.";
    action = "Manage billing";
  } else if (status.access && status.status === "active") {
    title = status.planName || "Platform fee";
    body = status.planInterval === "year" ? "Yearly plan" : status.planInterval === "month" ? "Monthly plan" : "Current plan";
    action = "Manage billing";
  } else if (status.status === "trialing" && daysLeft !== null && daysLeft > 0) {
    const noun = daysLeft === 1 ? "day" : "days";
    const verb = daysLeft === 1 ? "is" : "are";
    body = `There ${verb} ${daysLeft} ${noun} left in your trial. Upgrade for unlimited access.`;
  } else {
    title = "Trial ended";
    body = "Your trial has ended. Upgrade to continue.";
  }

  return (
    <div className="premium-card">
      <strong>{title}</strong>
      <p>{body}</p>
      <button type="button" onClick={() => navigate("/dashboard/billing")}>
        {action}
      </button>
    </div>
  );
}

function navIconClass(icon?: string) {
  if (icon === "grid") {
    return "nav-icon grid";
  }

  if (icon === "billing") {
    return "nav-icon billing";
  }

  return "nav-icon bars";
}

function SidebarSection({
  title,
  items
}: {
  title?: string;
  items: Array<{ label: string; to: string; icon?: string; badge?: string; end?: boolean }>;
}) {
  return (
    <section className="sidebar-section">
      {title && <h2>{title}</h2>}
      {items.map((item) => (
        <NavLink
          key={item.label}
          to={item.to}
          end={item.end}
          className={({ isActive }) => (isActive ? "active" : undefined)}
        >
          <span className={navIconClass(item.icon)} />
          <span>{item.label}</span>
          {item.badge && <em>{item.badge}</em>}
        </NavLink>
      ))}
    </section>
  );
}
