import React from "react";
import { createRoot } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { StudioContestTools } from "../components/authoring/studio-contest-tools";
createRoot(document.getElementById("root")!).render(
  <AppRouterContext.Provider value={{ prefetch() {}, push() {}, replace() {} } as never}>
    <StudioContestTools userId="sheet-author" />
  </AppRouterContext.Provider>
);
