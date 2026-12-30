"use client";
import Link from "next/link";
import React, { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, KeyRound, Mail } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { accountErrorMessage, EMAIL_NOT_READY_MESSAGE } from "@/lib/account-messages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingLines } from "@/components/loading-lines";
import { PracticeBadgesSlot } from "@/components/practice-points/practice-badges";
import { actionRow, fieldClass, inputClass, labelClass, SaveFeedback as Feedback, SectionHeader, settingsCard as sectionClass, SettingsNotice } from "./settings-section";

export function EmailNotReady() {
  return <SettingsNotice role="status">{EMAIL_NOT_READY_MESSAGE}</SettingsNotice>;
}

export function EmailSection({ email, hasPassword, emailReady }: { email: string; hasPassword: boolean | null; emailReady: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [success, setSuccess] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const newEmail = String(data.get("newEmail")).trim(), currentPassword = String(data.get("currentPassword"));
    setError(""); setSuccess("");
    if (newEmail.toLowerCase() === email.toLowerCase()) { setError("That’s already your email."); return; }
    setBusy(true);
    try {
      const result = await authClient.changeEmail({ newEmail, callbackURL: "/email-change?step=approved" }, { body: { currentPassword } });
      if (result.error) { setError(accountErrorMessage("change-email", result.error)); return; }
      form.reset();
      setSuccess(`Check ${email} and approve the change. Then click the link we send to ${newEmail}. Your email changes after that.`);
    } catch { setError(accountErrorMessage("change-email", undefined)); }
    finally { setBusy(false); }
  }
  return <section id="email-settings" aria-labelledby="email-heading" className={sectionClass}>
    <SectionHeader id="email-heading" title="Email" icon={Mail} tone="security" description={<>You are signed in with <span className="break-all font-medium text-foreground">{email}</span>.</>} />
    {!emailReady ? <EmailNotReady /> : hasPassword === false && <SettingsNotice>Set a password first. Then you can change your email.</SettingsNotice>}
    <form onSubmit={submit} className="space-y-6">
      <fieldset disabled={busy || hasPassword !== true || !emailReady} className="grid min-w-0 gap-6 sm:grid-cols-2">
        <legend className="sr-only">Change email</legend>
        {/* Autofill off, so the field starts empty and does not repeat the current email shown above. */}
        <div className={fieldClass}><label htmlFor="new-email" className={labelClass}>New email</label><Input id="new-email" name="newEmail" type="email" autoComplete="off" required maxLength={254} className={inputClass} /></div>
        <div className={fieldClass}><label htmlFor="email-current-password" className={labelClass}>Current password</label><Input id="email-current-password" name="currentPassword" type="password" autoComplete="current-password" required maxLength={128} className={inputClass} /></div>
      </fieldset>
      <Feedback error={error} success={success} />
      <div className={actionRow}><Button type="submit" disabled={busy || hasPassword !== true || !emailReady}>{busy ? "Sending…" : "Send approval link"}</Button><Link href="/forgot-password" className="inline-flex min-h-11 items-center rounded px-1 text-sm underline underline-offset-4">Forgot password?</Link></div>
    </form>
  </section>;
}

export function PasswordSection({ email, hasPassword, emailReady }: { email: string; hasPassword: boolean | null; emailReady: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [success, setSuccess] = useState("");
  async function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const newPassword = String(data.get("newPassword"));
    setError(""); setSuccess("");
    if (newPassword !== String(data.get("confirmPassword"))) { setError("The new passwords don’t match. Type them again."); return; }
    setBusy(true);
    try {
      const result = await authClient.changePassword({ currentPassword: String(data.get("currentPassword")), newPassword, revokeOtherSessions: data.get("revokeOtherSessions") === "on" });
      if (result.error) { setError(accountErrorMessage("change-password", result.error)); return; }
      form.reset();
      setSuccess("Password changed.");
    } catch { setError(accountErrorMessage("change-password", undefined)); }
    finally { setBusy(false); }
  }
  async function sendSetLink() {
    if (busy) return;
    setBusy(true); setError(""); setSuccess("");
    try {
      const result = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
      if (result.error) { setError(accountErrorMessage("request-reset", result.error)); return; }
      setSuccess(`Check ${email} for the link. It expires in 1 hour.`);
    } catch { setError(accountErrorMessage("request-reset", undefined)); }
    finally { setBusy(false); }
  }
  if (hasPassword === null) return <section id="password-settings" aria-labelledby="password-heading" className={sectionClass}><SectionHeader id="password-heading" title="Password" icon={KeyRound} tone="security" /><LoadingLines label="Loading…" /></section>;
  if (!hasPassword) return <section id="password-settings" aria-labelledby="password-heading" className={sectionClass}>
    <SectionHeader id="password-heading" title="Set a password" icon={KeyRound} tone="security" description="We’ll email you a link to set one." />
    {!emailReady && <EmailNotReady />}
    <Feedback error={error} success={success} />
    <div className={actionRow}><Button type="button" disabled={busy || !emailReady} onClick={sendSetLink}>{busy ? "Sending…" : "Email me a link"}</Button></div>
  </section>;
  return <section id="password-settings" aria-labelledby="password-heading" className={sectionClass}>
    <SectionHeader id="password-heading" title="Password" icon={KeyRound} tone="security" description="At least 8 characters." />
    <form onSubmit={change} className="space-y-6">
      <fieldset disabled={busy} className="grid min-w-0 gap-6 sm:grid-cols-2">
        <legend className="sr-only">Change password</legend>
        {/* Lets password managers tie the new password to this account. */}
        <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
        <div className={`${fieldClass} sm:col-span-2`}><label htmlFor="current-password" className={labelClass}>Current password</label><Input id="current-password" name="currentPassword" type="password" autoComplete="current-password" required maxLength={128} className={inputClass} /></div>
        <div className={fieldClass}><label htmlFor="new-password" className={labelClass}>New password</label><Input id="new-password" name="newPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={128} className={inputClass} /></div>
        <div className={fieldClass}><label htmlFor="confirm-password" className={labelClass}>New password again</label><Input id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={128} className={inputClass} /></div>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="revokeOtherSessions" defaultChecked className="size-5 shrink-0 accent-[hsl(var(--foreground))]" />Sign out my other devices</label>
      </fieldset>
      <Feedback error={error} success={success} />
      <div className={actionRow}><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Change password"}</Button><Link href="/forgot-password" className="inline-flex min-h-11 items-center rounded px-1 text-sm underline underline-offset-4">Forgot password?</Link></div>
    </form>
  </section>;
}

/**
 * Sign-in details, then the private practice badges card. The card sits here because Settings renders this section
 * only for a signed-in account, and the Settings layout file is pinned. The card shows only when the page turns it on.
 */
export function AccountSecurity(props: { email: string; emailReady?: boolean }) {
  return <>
    <SignInDetails {...props} />
    <PracticeBadgesSlot />
  </>;
}

function SignInDetails({ email, emailReady = true }: { email: string; emailReady?: boolean }) {
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    let live = true;
    authClient.listAccounts().then((result) => {
      if (!live) return;
      if (result.error || !Array.isArray(result.data)) { setLoadFailed(true); return; }
      setHasPassword(result.data.some((account) => account.providerId === "credential"));
    }).catch(() => { if (live) setLoadFailed(true); });
    return () => { live = false; };
  }, []);
  if (loadFailed) return <section id="email-settings" aria-labelledby="email-heading" className={sectionClass}><SectionHeader id="email-heading" title="Email and password" icon={Mail} tone="security" /><p role="alert" className="flex items-start gap-2 rounded-lg bg-danger-tint p-4 text-sm text-danger-ink"><AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />Your sign-in details didn’t load. Reload the page to try again.</p></section>;
  return <>
    <EmailSection email={email} hasPassword={hasPassword} emailReady={emailReady} />
    <PasswordSection email={email} hasPassword={hasPassword} emailReady={emailReady} />
  </>;
}
