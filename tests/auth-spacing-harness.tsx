import React from "react";
import { createRoot } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { AuthForm } from "@/components/auth-form";
const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} } as never;
const p = location.pathname;
const query = new URLSearchParams(location.search);
const google = { googleEnabled: query.get("provider") === "google", googleStatus: query.get("google") ?? undefined };
if (query.get("theme") === "dark") document.documentElement.classList.add("dark");
createRoot(document.getElementById("root")!).render(
  <AppRouterContext.Provider value={router}>
    {p === "/sign-in" ? <AuthForm {...google} mode="sign-in" returnTo="/dashboard" /> : p === "/sign-up-plain" ? <AuthForm {...google} mode="sign-up" returnTo="/dashboard" /> : <AuthForm {...google} mode="sign-up" returnTo="/dashboard" publicProfileSignup />}
  </AppRouterContext.Provider>,
);
