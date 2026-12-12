import { Outlet } from "react-router-dom";

import { ActiveProjectProvider } from "../context/ActiveProjectContext";
import { BillingStatusProvider } from "../context/BillingStatusContext";
import { DateRangeProvider } from "../context/DateRangeContext";

export function ProtectedAppShell() {
  return (
    <ActiveProjectProvider>
      <DateRangeProvider>
        <BillingStatusProvider>
          <Outlet />
        </BillingStatusProvider>
      </DateRangeProvider>
    </ActiveProjectProvider>
  );
}
