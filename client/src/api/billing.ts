import { authFetch, authFetchJson } from "../auth/api";

export type BillingStatusName = "trialing" | "active" | "past_due" | "incomplete" | "locked";

export interface BillingStatus {
  access: boolean;
  needsProject: boolean;
  status: BillingStatusName;
  trialDays: number;
  trialEndsAt: string | null;
  daysLeft: number | null;
  planName: string | null;
  planInterval: "month" | "year" | null;
  priceKey: string | null;
  onGracePeriod: boolean;
  cancelAt: string | null;
}

export interface BillingPlan {
  key: string;
  name: string;
  unitAmount: number;
  currency: string;
  interval: "month" | "year";
  available: boolean;
}

export interface BillingPaymentMethod {
  brand: string | null;
  last4: string | null;
  expMonth: number | null;
  expYear: number | null;
}

export interface BillingDetails {
  name: string;
  email: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface BillingInvoice {
  id: string;
  number: string | null;
  status: string | null;
  total: number;
  currency: string;
  date: string;
}

export interface BillingSummary extends BillingStatus {
  publishableKey: string | null;
  stripeReady: boolean;
  plans: BillingPlan[];
  paymentMethod: BillingPaymentMethod | null;
  billingDetails: BillingDetails | null;
  invoices: BillingInvoice[];
  stripeError: string | null;
}

export function fetchBillingStatus(): Promise<BillingStatus> {
  return authFetchJson<BillingStatus>("/api/billing/status");
}

export function startTrial(): Promise<BillingStatus> {
  return authFetchJson<BillingStatus>("/api/billing/trial", { method: "POST" });
}

export function fetchBillingSummary(): Promise<BillingSummary> {
  return authFetchJson<BillingSummary>("/api/billing");
}

export function createSetupIntent(): Promise<{ clientSecret: string }> {
  return authFetchJson("/api/billing/setup-intent", { method: "POST" });
}

export function savePaymentMethod(paymentMethodId: string): Promise<BillingSummary> {
  return authFetchJson("/api/billing/payment-method", {
    method: "POST",
    body: JSON.stringify({ paymentMethodId })
  });
}

export function updateBillingDetails(details: BillingDetails): Promise<BillingSummary> {
  return authFetchJson("/api/billing/customer", {
    method: "PUT",
    body: JSON.stringify(details)
  });
}

export function subscribeToPlan(priceKey: string): Promise<BillingSummary> {
  return authFetchJson("/api/billing/subscription", {
    method: "POST",
    body: JSON.stringify({ priceKey })
  });
}

export function cancelSubscription(): Promise<BillingSummary> {
  return authFetchJson("/api/billing/subscription/cancel", { method: "POST" });
}

export function resumeSubscription(): Promise<BillingSummary> {
  return authFetchJson("/api/billing/subscription/resume", { method: "POST" });
}

export async function downloadInvoice(invoiceId: string): Promise<void> {
  const response = await authFetch(`/api/billing/invoices/${encodeURIComponent(invoiceId)}/download`, {
    headers: { Accept: "application/pdf" }
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error || `Could not download invoice ${invoiceId}.`);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `invoice-${invoiceId}.pdf`;
  link.click();
  URL.revokeObjectURL(url);
}
