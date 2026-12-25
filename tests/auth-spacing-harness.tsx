import React from "react";
import { createRoot } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { AuthForm } from "@/components/auth-form";
import { AccountNav } from "@/components/account-nav";
const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} } as never;
const p = location.pathname;
const query = new URLSearchParams(location.search);
const google = { googleEnabled: query.get("provider") === "google", googleStatus: query.get("google") ?? undefined };
const verificationError = p.startsWith("/sign-in-error/") ? p.slice("/sign-in-error/".length) : null;
const verified = p === "/sign-in-verified" || verificationError !== null;
const signingIn = p === "/sign-in" || verified;
if (query.get("theme") === "dark") document.documentElement.classList.add("dark");
createRoot(document.getElementById("root")!).render(
  <AppRouterContext.Provider value={router}>
    {p === "/account-nav"
      ? <header className="flex h-[72px] items-center justify-end border-b px-8"><AccountNav narrow={query.get("narrow") === "1"} /></header>
      : signingIn
      ? <AuthForm {...google} mode="sign-in" returnTo="/dashboard" verified={verified} verificationError={verificationError} />
      : <AuthForm {...google} mode="sign-up" returnTo="/dashboard" publicProfileSignup={p !== "/sign-up-plain"} />}
  </AppRouterContext.Provider>,
);
