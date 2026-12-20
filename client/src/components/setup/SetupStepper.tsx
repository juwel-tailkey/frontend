const steps = [
  { number: 1, label: "Plan & billing", hint: "Choose a plan" },
  { number: 2, label: "Project", hint: "Organisation and project" },
  { number: 3, label: "Data source", hint: "Connect BigQuery" }
];

export const lastSetupStep = 3;

export const setupHeaders: Record<number, { title: string; subtitle: string; note: string }> = {
  1: {
    title: "Choose a plan",
    subtitle: "Pick the plan that fits your data volume. You can change plans or cancel at any time.",
    note: "You can change or cancel your plan later from Billing."
  },
  2: {
    title: "Create your project",
    subtitle: "Name your workspace and first project. You can add more projects later.",
    note: "You can rename the project later in Settings."
  },
  3: {
    title: "Connect your data source",
    subtitle: "Connect your project to Google BigQuery, then choose a conversion goal.",
    note: "Connect BigQuery and select a conversion goal to finish."
  }
};

type SetupStepperProps = {
  currentStep: number;
  saving: boolean;
  onStepChange: (step: number) => void;
};

export function SetupStepper({ currentStep, saving, onStepChange }: SetupStepperProps) {
  const header = setupHeaders[currentStep] ?? setupHeaders[1];

  return (
    <header className="setup-header">
      <div className="setup-header-top">
        <div>
          <p className="setup-crumb">
            Project setup <span>/</span> Step {currentStep} of {lastSetupStep}
          </p>
          <h1>{header.title}</h1>
          <p className="setup-header-subtitle">{header.subtitle}</p>
        </div>
      </div>

      <nav className="setup-progress" aria-label="Setup steps">
        {steps.map((step, index) => {
          const done = step.number < currentStep;
          const active = step.number === currentStep;
          const state = done ? "is-done" : active ? "is-active" : "is-upcoming";

          return (
            <div key={step.number} className={`setup-progress-item ${state}`}>
              {index > 0 && (
                <span
                  className={step.number <= currentStep ? "setup-progress-line is-complete" : "setup-progress-line"}
                  aria-hidden="true"
                />
              )}
              <button
                type="button"
                className="setup-progress-step"
                onClick={() => onStepChange(step.number)}
                disabled={saving}
                aria-current={active ? "step" : undefined}
                aria-label={`Go to step ${step.number}: ${step.label}`}
              >
                <span className="setup-progress-index" aria-hidden="true">
                  {done ? <CheckIcon /> : step.number}
                </span>
                <span className="setup-progress-copy">
                  <strong>{step.label}</strong>
                  <em>{done ? "Done" : step.hint}</em>
                </span>
              </button>
            </div>
          );
        })}
      </nav>
    </header>
  );
}

type SetupFooterProps = {
  currentStep: number;
  saving: boolean;
  nextDisabled?: boolean;
  onNext: () => void;
  onBack: () => void;
};

export function SetupFooter({ currentStep, saving, nextDisabled, onNext, onBack }: SetupFooterProps) {
  const header = setupHeaders[currentStep] ?? setupHeaders[1];

  return (
    <div className="setup-footer">
      <p>
        Step {currentStep} of {lastSetupStep} · {header.note}
      </p>
      <div className="step-actions">
        <button type="button" className="secondary-button" onClick={onBack} disabled={currentStep === 1 || saving}>
          Back
        </button>
        <button type="button" className="primary-button" onClick={onNext} disabled={saving || Boolean(nextDisabled)}>
          {currentStep === lastSetupStep ? "Finish" : "Continue"}
        </button>
      </div>
    </div>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
      <path
        d="M3.5 8.5 6.5 11.5 12.5 4.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
