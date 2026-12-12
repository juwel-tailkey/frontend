import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { fetchBillingStatus, type BillingStatus } from "../api/billing";

interface BillingStatusContextValue {
  status: BillingStatus | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const BillingStatusContext = createContext<BillingStatusContextValue | null>(null);

export function BillingStatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const next = await fetchBillingStatus();
    setStatus(next);
    setError(null);
  }, []);

  useEffect(() => {
    let active = true;

    fetchBillingStatus()
      .then((next) => {
        if (active) {
          setStatus(next);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load billing status.");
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

  const value = useMemo(() => ({ status, loading, error, refresh }), [status, loading, error, refresh]);

  return <BillingStatusContext.Provider value={value}>{children}</BillingStatusContext.Provider>;
}

export function useBillingStatus(): BillingStatusContextValue {
  const value = useContext(BillingStatusContext);

  if (!value) {
    throw new Error("useBillingStatus must be used inside BillingStatusProvider");
  }

  return value;
}
