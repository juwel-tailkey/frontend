import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import {
  completeSetup,
  connectBigQuery,
  fetchSetupGoals,
  fetchSetupState,
  updateGoal,
  updateProjectSetup
} from "../api";
import { ConnectBigQueryStep } from "../components/setup/ConnectBigQueryStep";
import { OrganisationProjectStep } from "../components/setup/OrganisationProjectStep";
import { PlanBillingStep } from "../components/setup/PlanBillingStep";
import { SetupFooter, SetupStepper } from "../components/setup/SetupStepper";
import { useActiveProject } from "../context/ActiveProjectContext";
import { useBillingStatus } from "../context/BillingStatusContext";
import { useDateRange } from "../context/DateRangeContext";
import type { GoalEndpoint, SetupState } from "../types";

const minStep = 1;
const maxStep = 3;

export function SetupPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [setup, setSetup] = useState<SetupState | null>(null);
  const [availableGoals, setAvailableGoals] = useState<GoalEndpoint[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [goalsLoading, setGoalsLoading] = useState(false);
  const { dateRange } = useDateRange();
  const { status: billingStatus, refresh: refreshBilling } = useBillingStatus();
  const { refresh: refreshProject } = useActiveProject();
  const navigate = useNavigate();

  const stepParam = searchParams.get("step");

  const requestedStep = useMemo(() => {
    const step = Number(stepParam || 1);
    return clampStep(step);
  }, [stepParam]);

  const [currentStep, setCurrentStep] = useState(requestedStep);

  useEffect(() => {
    if (stepParam !== null) {
      setCurrentStep(requestedStep);
    }
  }, [requestedStep, stepParam]);

  useEffect(() => {
    let isMounted = true;

    fetchSetupState()
      .then((state) => {
        if (isMounted) {
          if (state.completed) {
            navigate("/dashboard/projects", { replace: true });
            return;
          }
          setSetup(state);
          setAvailableGoals([]);
          // Honour an explicit ?step= in the URL, otherwise land on the step
          // the backend computed from billing + project progress.
          setCurrentStep(clampStep(stepParam !== null ? requestedStep : state.currentStep));
          void refreshBilling().catch(() => undefined);
          void refreshProject();
        }
      })
      .catch((requestError: unknown) => {
        if (isMounted) {
          setError(requestError instanceof Error ? requestError.message : "Unable to load setup state.");
        }
      });

    return () => {
      isMounted = false;
    };
    // Refresh helpers are invoked after load; they must not retrigger this fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedStep, stepParam, navigate]);

  async function goToStep(step: number) {
    const nextStep = clampStep(step);
    setCurrentStep(nextStep);
    setSearchParams(nextStep === 1 ? {} : { step: String(nextStep) });
  }

  const billingReady =
    billingStatus?.access === true &&
    (billingStatus.status === "trialing" || billingStatus.status === "active");

  async function handleNext() {
    if (!setup) {
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (currentStep === 1) {
        if (!billingReady) {
          setError("Start a free trial or choose a plan before continuing.");
          return;
        }
        await goToStep(2);
      } else if (currentStep === 2) {
        if (!setup.basics.organization.trim()) {
          setError("Enter an organisation name before continuing.");
          return;
        }
        if (!setup.project.projectName.trim()) {
          setError("Enter a project name before continuing.");
          return;
        }
        const nextState = await updateProjectSetup({
          ...setup.project,
          organization: setup.basics.organization,
          industry: setup.project.industry || setup.basics.industry
        });
        setSetup(nextState);
        await refreshProject();
        await goToStep(3);
      } else if (currentStep === 3) {
        if (!setup.connection.directConnected) {
          setError("Connect to BigQuery before finishing setup.");
          return;
        }
        if (!setup.goal) {
          setError("Select a conversion goal before finishing setup.");
          return;
        }
        const nextState = await completeSetup();
        setSetup(nextState);
        await refreshProject();
        navigate("/dashboard/projects", { replace: true });
      }
    } catch (nextError: unknown) {
      setError(nextError instanceof Error ? nextError.message : "Unable to save setup.");
    } finally {
      setSaving(false);
    }
  }

  async function loadGoals() {
    setGoalsLoading(true);
    setAvailableGoals([]);

    try {
      const goals = await fetchSetupGoals(dateRange);
      setAvailableGoals(goals);
    } catch (loadError: unknown) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load goals.");
      setAvailableGoals([]);
    } finally {
      setGoalsLoading(false);
    }
  }

  useEffect(() => {
    if (currentStep !== 3 || !setup?.connection.directConnected) {
      return;
    }

    void loadGoals();
    // Load once when the data source step is opened with an existing connection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, setup?.connection.directConnected, dateRange.start, dateRange.end]);

  async function handleConnect(formData: FormData) {
    const nextState = await connectBigQuery(formData);
    setSetup(nextState);
    await loadGoals();
  }

  async function handleGoalSelect(goal: GoalEndpoint) {
    const nextState = await updateGoal(goal);
    setSetup(nextState);
  }

  if (error && !setup) {
    return (
      <main className="setup-page">
        <section className="state-card">
          <h1>Setup failed to load</h1>
          <p>{error}</p>
        </section>
      </main>
    );
  }

  if (!setup) {
    return (
      <main className="setup-page">
        <section className="state-card">
          <h1>Loading setup</h1>
          <p>Fetching your project setup...</p>
        </section>
      </main>
    );
  }

  const nextDisabled = currentStep === 1 && !billingReady;

  return (
    <main className="setup-page">
      <SetupStepper currentStep={currentStep} saving={saving} onStepChange={goToStep} />

      {error && <p className="setup-error">{error}</p>}

      {currentStep === 1 && <PlanBillingStep />}
      {currentStep === 2 && <OrganisationProjectStep setup={setup} onChange={setSetup} />}
      {currentStep === 3 && (
        <ConnectBigQueryStep
          setup={setup}
          saving={saving}
          goals={availableGoals}
          goalsLoading={goalsLoading}
          onConnect={handleConnect}
          onSelectGoal={(goal) => void handleGoalSelect(goal)}
        />
      )}

      <SetupFooter
        currentStep={currentStep}
        saving={saving}
        nextDisabled={nextDisabled}
        onNext={() => void handleNext()}
        onBack={() => goToStep(currentStep - 1)}
      />
    </main>
  );
}

function clampStep(step: number): number {
  if (!Number.isFinite(step)) {
    return minStep;
  }

  return Math.min(maxStep, Math.max(minStep, step));
}
