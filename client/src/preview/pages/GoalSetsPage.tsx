import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { fetchProjectGoals } from "../../api/projects";
import { useDateRange } from "../../context/DateRangeContext";
import type { GoalEndpoint } from "../../types";
import { useActiveSegments } from "../useReport";
import { Pill, PreviewPage, ReportCard, ReportHeader } from "../ui";

export function GoalSetsPage() {
  return (
    <PreviewPage>
      {(project) => <GoalSets projectId={project.id} projectName={project.name} goal={project.goal} />}
    </PreviewPage>
  );
}

function GoalSets({ projectId, projectName, goal }: { projectId: number; projectName: string; goal: GoalEndpoint }) {
  const { dateRange } = useDateRange();
  const segments = useActiveSegments(true, projectId);
  const [candidates, setCandidates] = useState<GoalEndpoint[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState("");

  useEffect(() => {
    let isMounted = true;
    setCandidates(null);
    setError(null);
    fetchProjectGoals(projectId, dateRange)
      .then((goals) => {
        if (isMounted) setCandidates(goals);
      })
      .catch((e: unknown) => {
        if (isMounted) setError(e instanceof Error ? e.message : "Couldn’t load goals from BigQuery.");
      });
    return () => {
      isMounted = false;
    };
  }, [projectId, dateRange]);

  const others = (candidates ?? []).filter((c) => c.path !== goal.path).slice(0, 25);

  return (
    <>
      <ReportHeader
        crumbs={[{ label: "Data" }, { label: "MTA goal sets" }]}
        title="MTA goal sets"
        description="The goals Tailkey attributes credit toward. Each goal set has its own model run and reports."
      />

      <div className="tkp-grid tkp-grid-21">
        <ReportCard
          title="Goal sets"
          description="Reports use the goal set marked as primary."
          source={`Source: ${projectName} project settings · Occurrences from GA4 via BigQuery`}
        >
          <div className="table-scroll">
            <table className="page-impact-table tkp-table">
              <thead>
                <tr>
                  <th>Goal set</th>
                  <th>Type</th>
                  <th className="page-impact-metric">Occurrences</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr className="is-selected">
                  <td className="page-impact-page">
                    <span className="tkp-inline">
                      <b>{goal.path}</b>
                      <Pill tone="solid">Primary</Pill>
                    </span>
                  </td>
                  <td>
                    <Pill tone={goal.type === "Event" ? "teal" : "navy"}>{goal.type}</Pill>
                  </td>
                  <td className="page-impact-sessions">{goal.occurrences?.toLocaleString("en-US") ?? "—"}</td>
                  <td>
                    <Pill tone="good">Active</Pill>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="tkp-note">
            Each project has one goal today. <Link to={`/dashboard/projects/${projectId}/edit`}>Change it in project settings →</Link>
          </p>
        </ReportCard>

        <ReportCard title="New goal set">
          <form className="tkp-form" onSubmit={(e) => e.preventDefault()}>
            <label>
              <span>Goal page or event</span>
              <select value={choice} onChange={(e) => setChoice(e.target.value)} disabled={!candidates}>
                <option value="">{candidates ? "Choose a page or event" : error ? "Couldn’t load goals" : "Loading from BigQuery…"}</option>
                {others.map((c) => (
                  <option key={c.id} value={c.path}>
                    {c.path} · {c.type} · {c.occurrences.toLocaleString("en-US")}
                  </option>
                ))}
              </select>
              {error ? <small className="tkp-error">{error}</small> : <small>Pages and events found in your GA4 export</small>}
            </label>
            <label>
              <span>Goal set name</span>
              <input placeholder="e.g. Demo requests" />
            </label>
            <label>
              <span>Lookback window</span>
              <select defaultValue="30">
                {[7, 14, 30, 60, 90].map((d) => (
                  <option key={d} value={d}>
                    {d} days
                  </option>
                ))}
              </select>
              <small>How far back a journey can start before the goal</small>
            </label>
            <label>
              <span>Default segment</span>
              <select defaultValue="">
                <option value="">All users</option>
                {segments.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="tkp-form-foot">
              <span className="tkp-missing-pill">Needs back-end data</span>
              <button type="submit" className="primary-button" disabled title="Saving more goal sets needs the goal-sets API and a model run per goal">
                Save and run model
              </button>
            </div>
            <p className="tkp-note">
              Saving needs the goal-sets API (the <code>goal_sets</code> table exists) and a model run per goal set.
            </p>
          </form>
        </ReportCard>
      </div>
    </>
  );
}
