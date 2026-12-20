import { FormEvent, useEffect, useMemo, useState } from "react";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";

import {
  createSetupIntent,
  fetchBillingSummary,
  savePaymentMethod,
  startTrial,
  subscribeToPlan,
  type BillingSummary
} from "../../api/billing";
import { useBillingStatus } from "../../context/BillingStatusContext";

let stripePromise: Promise<Stripe | null> | null = null;
let stripeKey = "";

function stripeClient(publishableKey: string) {
  if (!stripePromise || stripeKey !== publishableKey) {
    stripeKey = publishableKey;
    stripePromise = loadStripe(publishableKey);
  }

  return stripePromise;
}

function formatMoney(cents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase()
  }).format(cents / 100);
}

export function PlanBillingStep() {
  const { refresh: refreshStatus } = useBillingStatus();
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [pendingPlan, setPendingPlan] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    fetchBillingSummary()
      .then((next) => {
        if (active) {
          setSummary(next);
          setError(next.stripeError);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load plans.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function reload() {
    const next = await fetchBillingSummary();
    setSummary(next);
    setError(next.stripeError);
    await refreshStatus();
  }

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);

    try {
      await action();
      await reload();
      setClientSecret(null);
      setPendingPlan(null);
    } catch (actionError: unknown) {
      setError(actionError instanceof Error ? actionError.message : "That action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function choosePlan(planKey: string) {
    if (!summary) {
      return;
    }

    // A saved card is required before subscribing to a paid plan.
    if (!summary.paymentMethod) {
      setBusy(true);
      setError(null);
      setPendingPlan(planKey);

      try {
        const intent = await createSetupIntent();
        setClientSecret(intent.clientSecret);
      } catch (setupError: unknown) {
        setError(setupError instanceof Error ? setupError.message : "Unable to start card setup.");
        setPendingPlan(null);
      } finally {
        setBusy(false);
      }

      return;
    }

    await run(() => subscribeToPlan(planKey));
  }

  async function onCardSaved(paymentMethodId: string) {
    const planKey = pendingPlan;
    await run(async () => {
      await savePaymentMethod(paymentMethodId);
      if (planKey) {
        await subscribeToPlan(planKey);
      }
    });
  }

  const publishableKey = summary?.publishableKey || import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || "";
  const stripe = useMemo(() => (publishableKey ? stripeClient(publishableKey) : null), [publishableKey]);

  const trialActive = summary?.status === "trialing" && !summary.priceKey;
  const subscriptionActive = summary?.status === "active" || (summary?.status === "trialing" && Boolean(summary.priceKey));
  const trialDays = summary?.trialDays ?? 15;
  const selectedPlan = summary?.plans.find((plan) => plan.key === summary.priceKey);

  return (
    <div className="setup-content setup-content-wide">
      {error && <p className="setup-error">{error}</p>}

      {loading ? (
        <section className="setup-panel">
          <p>Loading plans…</p>
        </section>
      ) : (
        <>
          <div className="setup-plan-grid">
            <article className={trialActive ? "setup-plan-card is-current" : "setup-plan-card"}>
              <h2>Free trial</h2>
              {trialActive && <em>Active</em>}
              <p className="setup-plan-price">
                <strong>$0</strong>
                <span>for {trialDays} days</span>
              </p>
              <p className="setup-plan-blurb">Try Tailkey on a single project. No card required.</p>
              <button
                type="button"
                className={trialActive ? "primary-button" : "secondary-button"}
                disabled={busy || trialActive || subscriptionActive}
                onClick={() => void run(() => startTrial())}
              >
                {trialActive
                  ? summary?.daysLeft != null
                    ? `${summary.daysLeft} day${summary.daysLeft === 1 ? "" : "s"} left`
                    : "Trial active"
                  : "Start free trial"}
              </button>
            </article>

            {summary?.plans.map((plan) => {
              const current = summary.priceKey === plan.key;
              const intervalLabel = plan.interval === "year" ? "per year" : "per month";

              return (
                <article key={plan.key} className={current ? "setup-plan-card is-current" : "setup-plan-card"}>
                  <h2>{plan.name}</h2>
                  {current && <em>Current</em>}
                  <p className="setup-plan-price">
                    <strong>{formatMoney(plan.unitAmount, plan.currency)}</strong>
                    <span>{intervalLabel}</span>
                  </p>
                  <p className="setup-plan-blurb">
                    {plan.interval === "year" ? "Billed yearly." : "Billed monthly."} Change or cancel anytime from
                    Billing.
                  </p>
                  <button
                    type="button"
                    className={current ? "primary-button" : "secondary-button"}
                    disabled={busy || !plan.available || current}
                    onClick={() => void choosePlan(plan.key)}
                  >
                    {current ? "Selected" : plan.available ? `Choose ${plan.name}` : "Unavailable"}
                  </button>
                </article>
              );
            })}
          </div>

          {summary && summary.plans.length === 0 && (
            <p className="billing-note">No paid plans are configured yet. Start the free trial to continue.</p>
          )}

          {!stripe && pendingPlan && (
            <p className="billing-note">Stripe is not configured, so paid plans are unavailable right now.</p>
          )}

          {stripe && clientSecret && (
            <section className="setup-panel setup-card-setup">
              <h2>Payment details</h2>
              <p className="billing-note">A saved card is required before you subscribe. Change or cancel anytime from Billing.</p>
              <Elements
                stripe={stripe}
                options={{
                  clientSecret,
                  appearance: {
                    theme: "stripe",
                    variables: {
                      colorPrimary: "#4076ff",
                      colorText: "#1f2933",
                      colorTextSecondary: "#8b95a1",
                      borderRadius: "10px",
                      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
                    }
                  }
                }}
              >
                <CardSetup
                  disabled={busy}
                  onCancel={() => {
                    setClientSecret(null);
                    setPendingPlan(null);
                  }}
                  onSaved={(paymentMethodId) => void onCardSaved(paymentMethodId)}
                />
              </Elements>
            </section>
          )}

          {(trialActive || subscriptionActive) && (
            <section className="setup-panel setup-order-summary">
              <h2>Order summary</h2>
              {subscriptionActive && selectedPlan ? (
                <>
                  <div className="setup-order-row">
                    <span>{selectedPlan.name}</span>
                    <strong>
                      {formatMoney(selectedPlan.unitAmount, selectedPlan.currency)}
                      {selectedPlan.interval === "year" ? " / yr" : " / mo"}
                    </strong>
                  </div>
                  <div className="setup-order-row is-total">
                    <span>Total due today</span>
                    <strong>{formatMoney(selectedPlan.unitAmount, selectedPlan.currency)}</strong>
                  </div>
                </>
              ) : (
                <>
                  <div className="setup-order-row">
                    <span>Free trial</span>
                    <strong>$0</strong>
                  </div>
                  <div className="setup-order-row is-total">
                    <span>Total due today</span>
                    <strong>$0</strong>
                  </div>
                </>
              )}
              <p className="billing-note">
                {subscriptionActive ? "Your plan is active." : "Your free trial has started."} Continue to set up your
                project.
              </p>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function CardSetup({
  disabled,
  onCancel,
  onSaved
}: {
  disabled: boolean;
  onCancel: () => void;
  onSaved: (paymentMethodId: string) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [localError, setLocalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function confirm(event: FormEvent) {
    event.preventDefault();

    if (!stripe || !elements) {
      return;
    }

    setSaving(true);
    setLocalError(null);

    const result = await stripe.confirmSetup({
      elements,
      redirect: "if_required"
    });

    if (result.error) {
      setLocalError(result.error.message || "The card could not be saved.");
      setSaving(false);
      return;
    }

    const paymentMethodId = result.setupIntent?.payment_method;

    if (typeof paymentMethodId !== "string" || paymentMethodId === "") {
      setLocalError("The card could not be saved.");
      setSaving(false);
      return;
    }

    onSaved(paymentMethodId);
    setSaving(false);
  }

  return (
    <form className="billing-card-form" onSubmit={(event) => void confirm(event)}>
      <PaymentElement />
      {localError && <p className="billing-field-error">{localError}</p>}
      <div className="step-actions">
        <button type="submit" className="primary-button" disabled={disabled || saving || !stripe}>
          Save card
        </button>
        <button type="button" className="secondary-button" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
