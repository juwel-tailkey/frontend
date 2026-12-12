import { FormEvent, useEffect, useMemo, useState } from "react";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";

import {
  cancelSubscription,
  createSetupIntent,
  downloadInvoice,
  fetchBillingSummary,
  resumeSubscription,
  savePaymentMethod,
  subscribeToPlan,
  updateBillingDetails,
  type BillingDetails,
  type BillingSummary
} from "../api/billing";
import { CardLoader } from "../components/ui/CardLoader";
import { useBillingStatus } from "../context/BillingStatusContext";

const emptyDetails: BillingDetails = {
  name: "",
  email: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  postalCode: "",
  country: ""
};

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

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

function statusLabel(summary: BillingSummary) {
  if (summary.status === "past_due") {
    return "Payment failed";
  }

  if (summary.onGracePeriod) {
    return summary.cancelAt ? `Ends ${formatDate(summary.cancelAt)}` : "Cancels at period end";
  }

  if (summary.status === "active") {
    const interval = summary.planInterval === "year" ? "Yearly" : summary.planInterval === "month" ? "Monthly" : null;
    return [summary.planName || "Active", interval].filter(Boolean).join(" · ");
  }

  if (summary.status === "trialing" && summary.daysLeft !== null) {
    const noun = summary.daysLeft === 1 ? "day" : "days";
    return `${summary.daysLeft} ${noun} left in trial`;
  }

  return summary.access ? "Billing" : "Trial ended";
}

function invoiceStatusClass(status: string | null) {
  if (status === "paid") {
    return "billing-badge paid";
  }

  if (status === "open" || status === "uncollectible") {
    return "billing-badge failed";
  }

  return "billing-badge";
}

export function BillingPage() {
  const { refresh: refreshStatus } = useBillingStatus();
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [details, setDetails] = useState<BillingDetails>(emptyDetails);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    let active = true;

    fetchBillingSummary()
      .then((next) => {
        if (!active) {
          return;
        }
        setSummary(next);
        setDetails(next.billingDetails ?? emptyDetails);
        setError(next.stripeError);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load billing.");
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

  async function run(action: () => Promise<BillingSummary>, success: string) {
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const next = await action();
      setSummary(next);
      setDetails(next.billingDetails ?? emptyDetails);
      setError(next.stripeError);
      setNotice(success);
      setClientSecret(null);
      setConfirmCancel(false);
      await refreshStatus();
    } catch (actionError: unknown) {
      setError(actionError instanceof Error ? actionError.message : "That billing change failed.");
    } finally {
      setBusy(false);
    }
  }

  async function startCardSetup() {
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const intent = await createSetupIntent();
      setClientSecret(intent.clientSecret);
    } catch (setupError: unknown) {
      setError(setupError instanceof Error ? setupError.message : "Unable to start card setup.");
    } finally {
      setBusy(false);
    }
  }

  function saveDetails(event: FormEvent) {
    event.preventDefault();
    void run(() => updateBillingDetails(details), "Billing information saved.");
  }

  const publishableKey = summary?.publishableKey || import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || "";
  const stripe = useMemo(() => (publishableKey ? stripeClient(publishableKey) : null), [publishableKey]);

  if (loading) {
    return (
      <main className="dashboard-page billing-page">
        <BillingHeader />
        <section className="card billing-card">
          <CardLoader message="Loading billing" subtitle="Fetching your plan and invoices…" />
        </section>
      </main>
    );
  }

  if (!summary) {
    return (
      <main className="dashboard-page billing-page">
        <BillingHeader />
        <section className="card billing-card billing-card-error">
          <h2>Billing failed to load</h2>
          <p>{error || "Unable to load billing."}</p>
        </section>
      </main>
    );
  }

  const canManageSubscription = summary.status === "active" || summary.status === "trialing" || summary.status === "past_due";

  return (
    <main className="dashboard-page billing-page">
      <BillingHeader status={statusLabel(summary)} />

      {error && (
        <div className="billing-banner is-error">
          <strong>Something went wrong</strong>
          <p>{error}</p>
        </div>
      )}
      {notice && (
        <div className="billing-banner is-success">
          <strong>Saved</strong>
          <p>{notice}</p>
        </div>
      )}
      {!summary.access && (
        <div className="billing-banner is-warning">
          <strong>{summary.status === "past_due" ? "Payment failed" : "Trial ended"}</strong>
          <p>
            {summary.status === "past_due"
              ? "Your last payment failed. Update your card to continue using Tailkey."
              : "Your trial has ended. Choose a plan to continue using Tailkey."}
          </p>
        </div>
      )}

      <section className="billing-plans-section">
        <div className="billing-card-header">
          <div>
            <h2>Plan</h2>
            <p>One subscription covers every project. Switch between monthly and yearly anytime.</p>
          </div>
        </div>
        <div className="billing-plans">
          {summary.plans.map((plan) => {
            const current = summary.priceKey === plan.key;
            const intervalLabel = plan.interval === "year" ? "per year" : "per month";
            let action = "Subscribe";

            if (current && summary.onGracePeriod) {
              action = "Resume";
            } else if (current) {
              action = "Current plan";
            } else if (summary.priceKey) {
              action = plan.interval === "year" ? "Switch to yearly" : "Switch to monthly";
            }

            return (
              <article key={plan.key} className={current ? "billing-plan is-current" : "billing-plan"}>
                <span>{plan.name}</span>
                {current && <em>Current</em>}
                <strong>{formatMoney(plan.unitAmount, plan.currency)}</strong>
                <small>{intervalLabel}</small>
                <button
                  type="button"
                  className="primary-button"
                  disabled={busy || !plan.available || (current && !summary.onGracePeriod)}
                  onClick={() => {
                    if (current && summary.onGracePeriod) {
                      void run(() => resumeSubscription(), "Subscription resumed.");
                      return;
                    }
                    void run(() => subscribeToPlan(plan.key), "Plan updated.");
                  }}
                >
                  {plan.available ? action : "Unavailable"}
                </button>
              </article>
            );
          })}
        </div>
        {summary.onGracePeriod && summary.cancelAt && (
          <p className="billing-note">Access continues until {formatDate(summary.cancelAt)}.</p>
        )}
      </section>

      <div className="billing-split">
        <section className="card billing-card">
          <div className="billing-card-header">
            <div>
              <h2>Payment method</h2>
              <p>A saved card is required before you subscribe.</p>
            </div>
          </div>
          {summary.paymentMethod ? (
            <div className="billing-card-on-file">
              <span>Card on file</span>
              <strong>
                {summary.paymentMethod.brand || "Card"} ···· {summary.paymentMethod.last4}
              </strong>
              {summary.paymentMethod.expMonth && summary.paymentMethod.expYear ? (
                <small>
                  Expires {summary.paymentMethod.expMonth}/{summary.paymentMethod.expYear}
                </small>
              ) : null}
            </div>
          ) : (
            <p className="billing-note">No card on file yet.</p>
          )}
          {!stripe && <p className="billing-note">Add the Stripe publishable key to save a card.</p>}
          {stripe && !clientSecret && (
            <button type="button" className="secondary-button" disabled={busy} onClick={() => void startCardSetup()}>
              {summary.paymentMethod ? "Replace card" : "Add payment method"}
            </button>
          )}
          {stripe && clientSecret && (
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
                onCancel={() => setClientSecret(null)}
                onSaved={(paymentMethodId) => run(() => savePaymentMethod(paymentMethodId), "Payment method saved.")}
              />
            </Elements>
          )}
        </section>

        <section className="card billing-card">
          <div className="billing-card-header">
            <div>
              <h2>Billing information</h2>
              <p>This name, email, and address appear on your invoices.</p>
            </div>
          </div>
          <form className="billing-form" onSubmit={saveDetails}>
            <label>
              <span>Name</span>
              <input value={details.name} onChange={(event) => setDetails({ ...details, name: event.target.value })} required />
            </label>
            <label>
              <span>Email</span>
              <input
                type="email"
                value={details.email}
                onChange={(event) => setDetails({ ...details, email: event.target.value })}
                required
              />
            </label>
            <label className="billing-span">
              <span>Address line 1</span>
              <input value={details.line1} onChange={(event) => setDetails({ ...details, line1: event.target.value })} required />
            </label>
            <label className="billing-span">
              <span>Address line 2</span>
              <input value={details.line2} onChange={(event) => setDetails({ ...details, line2: event.target.value })} />
            </label>
            <label>
              <span>City</span>
              <input value={details.city} onChange={(event) => setDetails({ ...details, city: event.target.value })} required />
            </label>
            <label>
              <span>State</span>
              <input value={details.state} onChange={(event) => setDetails({ ...details, state: event.target.value })} />
            </label>
            <label>
              <span>Postal code</span>
              <input
                value={details.postalCode}
                onChange={(event) => setDetails({ ...details, postalCode: event.target.value })}
                required
              />
            </label>
            <label>
              <span>Country</span>
              <input
                value={details.country}
                maxLength={2}
                placeholder="US"
                onChange={(event) => setDetails({ ...details, country: event.target.value.toUpperCase() })}
                required
              />
            </label>
            <div className="billing-span billing-form-actions">
              <button type="submit" className="primary-button" disabled={busy}>
                Save billing information
              </button>
            </div>
          </form>
        </section>
      </div>

      <section className="card billing-card">
        <div className="billing-card-header">
          <div>
            <h2>Invoices</h2>
            <p>Download a PDF for any invoice.</p>
          </div>
        </div>
        {summary.invoices.length === 0 ? (
          <p className="billing-note">No invoices yet.</p>
        ) : (
          <div className="page-impact-table-wrap">
            <table className="page-impact-table billing-invoices">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Number</th>
                  <th>Status</th>
                  <th>Amount</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {summary.invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td>{formatDate(invoice.date)}</td>
                    <td>{invoice.number || invoice.id}</td>
                    <td>
                      <span className={invoiceStatusClass(invoice.status)}>{invoice.status || "—"}</span>
                    </td>
                    <td>{formatMoney(invoice.total, invoice.currency)}</td>
                    <td>
                      <button
                        type="button"
                        className="billing-download"
                        onClick={() => {
                          void downloadInvoice(invoice.id).catch((downloadError: unknown) => {
                            setError(downloadError instanceof Error ? downloadError.message : "Unable to download invoice.");
                          });
                        }}
                      >
                        Download
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {canManageSubscription && (
        <section className="card billing-card">
          <div className="billing-card-header">
            <div>
              <h2>Cancel subscription</h2>
              <p>Cancellation keeps access until the end of the current period.</p>
            </div>
          </div>
          {summary.onGracePeriod ? (
            <>
              <p className="billing-note">
                This subscription ends {summary.cancelAt ? `on ${formatDate(summary.cancelAt)}` : "at the end of the current period"}.
                You can keep using Tailkey until then.
              </p>
              <button
                type="button"
                className="primary-button"
                disabled={busy}
                onClick={() => void run(() => resumeSubscription(), "Subscription resumed.")}
              >
                Resume subscription
              </button>
            </>
          ) : confirmCancel ? (
            <div className="billing-confirm">
              <p>Cancel at the end of the current period? You keep access until then.</p>
              <button
                type="button"
                className="primary-button billing-danger"
                disabled={busy}
                onClick={() => void run(() => cancelSubscription(), "Subscription will cancel at the end of the period.")}
              >
                Confirm cancellation
              </button>
              <button type="button" className="secondary-button" disabled={busy} onClick={() => setConfirmCancel(false)}>
                Keep subscription
              </button>
            </div>
          ) : (
            <button type="button" className="secondary-button" disabled={busy} onClick={() => setConfirmCancel(true)}>
              Cancel subscription
            </button>
          )}
        </section>
      )}
    </main>
  );
}

function BillingHeader({ status }: { status?: string }) {
  return (
    <header className="dashboard-page-header overview-header">
      <div>
        <p className="overview-crumb">Account</p>
        <h1>Billing</h1>
        <p className="overview-subtitle">Manage your plan, payment method, billing details, and invoices.</p>
      </div>
      {status ? (
        <div className="journey-header-actions">
          <span className="billing-status">{status}</span>
        </div>
      ) : null}
    </header>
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
