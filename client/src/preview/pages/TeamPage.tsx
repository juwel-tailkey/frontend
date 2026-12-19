import { useAuth } from "../../context/AuthContext";
import type { TeamMember } from "../contracts";
import { useSampleEndpoint } from "../useSampleReport";
import { Pill, PreviewPage, ReportCard, ReportGate, ReportHeader } from "../ui";

const ROLES = ["Owner", "Admin", "Analyst", "Marketer", "Viewer"] as const;
const PERMISSIONS: Array<[string, boolean[]]> = [
  ["View reports", [true, true, true, true, true]],
  ["Export reports", [true, true, true, true, false]],
  ["Create and edit segments", [true, true, true, true, false]],
  ["Sync audiences to Google Ads", [true, true, false, true, false]],
  ["Edit goal sets and run models", [true, true, true, false, false]],
  ["Manage seasonality inputs", [true, true, true, true, false]],
  ["Manage data connections", [true, true, false, false, false]],
  ["Invite and manage people", [true, true, false, false, false]],
  ["Billing and plan", [true, false, false, false, false]],
  ["Delete project", [true, false, false, false, false]]
];

function initials(name: string): string {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function TeamPage() {
  return <PreviewPage>{() => <Team />}</PreviewPage>;
}

function Team() {
  const { user } = useAuth();
  // No sample fallback: a team list should only ever show real people.
  const loaded = useSampleEndpoint<{ members: TeamMember[] }>("/api/team", null);
  const notBuilt = !loaded.loading && !loaded.error && !loaded.data;
  const members: TeamMember[] =
    loaded.data?.members ??
    (user ? [{ name: user.name || user.email, email: user.email, role: "Owner", status: "Active", lastActive: "Now" }] : []);

  return (
    <>
      <ReportHeader
        crumbs={[{ label: "Workspace" }, { label: "Team" }]}
        title="Team"
        description="People with access to this project and what they can do."
        actions={
          <button type="button" className="tkp-chip-button tkp-small-button" disabled={notBuilt} title={notBuilt ? "Invites need the team API" : undefined}>
            + Invite people
          </button>
        }
      />
      {notBuilt ? (
        <div className="tkp-sample-banner" role="note">
          <span className="tkp-missing-pill">Needs back-end data</span>
          <p>
            Only you are listed: accounts belong to one person today, and the setup invite endpoint answers “Team invites are not available yet”.
            Inviting people needs <code>GET/POST /api/team</code> plus roles on the back end.
          </p>
        </div>
      ) : null}
      <ReportGate state={{ ...loaded, data: loaded.loading ? null : { members } }} label="Team">
        {(data) => (
          <ReportCard title="Members" description="Roles decide what each person can see and change.">
            <div className="table-scroll">
              <table className="page-impact-table tkp-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Last active</th>
                  </tr>
                </thead>
                <tbody>
                  {data.members.map((m) => (
                    <tr key={m.email}>
                      <td>
                        <span className="tkp-person">
                          <span className="tkp-avatar">{initials(m.name)}</span>
                          <span>
                            <b>{m.name}</b>
                            <small>{m.email}</small>
                          </span>
                        </span>
                      </td>
                      <td>{m.role}</td>
                      <td>
                        <Pill tone={m.status === "Active" ? "good" : m.status === "Invited" ? "navy" : "plain"}>{m.status}</Pill>
                      </td>
                      <td>{m.lastActive}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ReportCard>
        )}
      </ReportGate>

      <ReportCard title="What each role can do" description="Pick the smallest role that lets someone do their job.">
        <div className="table-scroll">
          <table className="page-impact-table tkp-table tkp-table-wide">
            <thead>
              <tr>
                <th>Permission</th>
                {ROLES.map((r) => (
                  <th key={r} className="tkp-center">
                    {r}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSIONS.map(([label, allowed]) => (
                <tr key={label}>
                  <td>{label}</td>
                  {allowed.map((ok, i) => (
                    <td key={ROLES[i]} className="tkp-center" aria-label={ok ? "Allowed" : "Not allowed"}>
                      <span className={ok ? "tkp-yes" : "tkp-no"}>{ok ? "✓" : "–"}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ReportCard>
    </>
  );
}
