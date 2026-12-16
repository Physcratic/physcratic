import { createRoot } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { SWRConfig } from "swr";
import { ContestAdmin } from "../components/contests/contest-admin";
import { Rankings } from "../components/physics/rankings";

createRoot(document.getElementById("root")!).render(
  <AppRouterContext.Provider value={{ prefetch() {}, push() {}, replace() {} } as never}>
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      {location.pathname === "/manage" ? <ContestAdmin /> : <Rankings enabled search="" onSearchChange={() => {}} />}
    </SWRConfig>
  </AppRouterContext.Provider>,
);
