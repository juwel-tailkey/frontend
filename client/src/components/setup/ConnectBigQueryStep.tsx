import { useMemo, useState } from "react";

import { BigQueryConnectionForm } from "../projects/BigQueryConnectionForm";
import { BigQueryHelpModal } from "../ui/BigQueryHelpModal";
import { CardLoader } from "../ui/CardLoader";
import type { GoalEndpoint, SetupState } from "../../types";
import { formatNumber } from "../../utils/format";

type ConnectBigQueryStepProps = {
  setup: SetupState;
  saving: boolean;
  goals: GoalEndpoint[];
  goalsLoading: boolean;
  onConnect: (formData: FormData) => Promise<void>;
  onSelectGoal: (goal: GoalEndpoint) => void;
};

function isSameGoal(a: GoalEndpoint | null, b: GoalEndpoint): boolean {
  if (!a) {
    return false;
  }

  return a.id === b.id || (a.path === b.path && a.type === b.type);
}

function typeLabel(type: GoalEndpoint["type"]): string {
  return type === "Event" ? "Event" : "Page view";
}

export function ConnectBigQueryStep({
  setup,
  saving,
  goals,
  goalsLoading,
  onConnect,
  onSelectGoal
}: ConnectBigQueryStepProps) {
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [search, setSearch] = useState("");
  const connected = setup.connection.directConnected;

  const filteredGoals = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) {
      return goals;
    }

    return goals.filter(
      (goal) =>
        goal.path.toLowerCase().includes(query) ||
        goal.type.toLowerCase().includes(query) ||
        typeLabel(goal.type).toLowerCase().includes(query)
    );
  }, [goals, search]);

  return (
    <div className="setup-content setup-content-wide setup-datasource">
      <section className="setup-panel setup-bq-card">
        <div className="setup-intro-header">
          <div>
            <h2>BigQuery connection</h2>
            <p className="setup-panel-lead">
              Direct connection to your GA4 BigQuery export. Tailkey only needs read access.
            </p>
          </div>
          <div className="setup-bq-actions">
            {connected && <span className="setup-connected-badge">Connected</span>}
            <button
              type="button"
              className="help-button"
              onClick={() => setShowHelpModal(true)}
              aria-label="Show connection help"
            >
              <span className="help-icon">?</span>
              <span>How to connect</span>
            </button>
          </div>
        </div>
        <BigQueryConnectionForm
          variant="setup"
          values={{
            gcpProjectId: setup.connection.gcpProjectId || "",
            datasetId: setup.connection.datasetId || "",
            location: setup.connection.location || "US"
          }}
          existingFilename={setup.connection.serviceAccountFile}
          isConnected={connected}
          selectedReport={setup.connection.selectedReport}
          submitLabel={connected ? "Reconnect" : "Connect"}
          saving={saving}
          onSubmit={onConnect}
        />
      </section>

      <section className="setup-panel setup-goal-card">
        <div className="setup-goal-header">
          <div>
            <h2>Choose your goal</h2>
            <p className="setup-panel-lead">
              The page or event that counts as a conversion. Pick one to start; you can add more goal sets later.
            </p>
          </div>
          <label className="setup-goal-search">
            <span className="visually-hidden">Search pages or events</span>
            <input
              value={search}
              placeholder="Search pages or events"
              onChange={(event) => setSearch(event.target.value)}
              disabled={!connected}
            />
          </label>
        </div>

        <div className="setup-goal-table-wrap">
          {!connected ? (
            <p className="setup-goal-empty">Connect BigQuery to load conversion goals.</p>
          ) : (
            <table className="setup-goal-table">
              <thead>
                <tr>
                  <th />
                  <th>Page or event</th>
                  <th>Type</th>
                  <th>Occurrences</th>
                </tr>
              </thead>
              <tbody>
                {goalsLoading ? (
                  <tr>
                    <td colSpan={4}>
                      <CardLoader message="Loading goals" subtitle="Fetching pages and events from BigQuery…" />
                    </td>
                  </tr>
                ) : filteredGoals.length === 0 ? (
                  <tr>
                    <td colSpan={4}>
                      {goals.length === 0
                        ? "No goals found for this project."
                        : "No goals match your search."}
                    </td>
                  </tr>
                ) : (
                  filteredGoals.map((goal) => {
                    const selected = isSameGoal(setup.goal, goal);

                    return (
                      <tr key={goal.id} className={selected ? "is-selected" : undefined}>
                        <td>
                          <button
                            type="button"
                            className={selected ? "setup-goal-radio is-selected" : "setup-goal-radio"}
                            onClick={() => onSelectGoal(goal)}
                            aria-label={`Select ${goal.path}`}
                          />
                        </td>
                        <td>{goal.path}</td>
                        <td>
                          <span className={goal.type === "Event" ? "setup-goal-pill is-event" : "setup-goal-pill"}>
                            {typeLabel(goal.type)}
                          </span>
                        </td>
                        <td>{formatNumber(goal.occurrences)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <BigQueryHelpModal isOpen={showHelpModal} onClose={() => setShowHelpModal(false)} />
    </div>
  );
}
