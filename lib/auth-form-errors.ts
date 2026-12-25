// Why a sign in, sign up or verification email request failed, and what the form says for each cause.
// A thrown request never reached the server. An HTTP error carries the status and, sometimes, a code.

export type AuthFormError = { code?: string; status?: number } | null | undefined;

export type SignInCause = "credentials" | "unverified" | "rate-limited" | "timeout" | "server" | "offline";
export type SignUpCause =
  | "details" | "terms-changed" | "profile-notice" | "username-taken"
  | "rate-limited" | "captcha-blocked" | "captcha-unavailable" | "timeout" | "server" | "offline";

/** What the button under the message does. */
export type AuthFormFix = "sign-in" | "reset" | "terms" | "retry" | "reload" | null;

/** Codes the signup CAPTCHA check sends when it reached Google and the answer was missing or failed. */
const CAPTCHA_REJECTED = new Set(["MISSING_RESPONSE", "VERIFICATION_FAILED"]);

/** A gateway or the server gave up waiting. The request may never have been handled, so it is not a server fault message. */
function timedOut(error: { status?: number }) {
  return error.status === 408 || error.status === 504;
}

/** Sign in. A wrong password and an unknown email give the same cause, so the form never says which one it was. */
export function signInCause(error: AuthFormError, thrown = false): SignInCause {
  if (thrown || !error) return "offline";
  if (error.status === 429) return "rate-limited";
  if (timedOut(error)) return "timeout";
  if (error.status !== undefined && error.status >= 500) return "server";
  if (error.code === "EMAIL_NOT_VERIFIED") return "unverified";
  return "credentials";
}

/**
 * Sign up. `captchaFailed` is set when the CAPTCHA script did not load or answer in time, before any request was sent.
 * An address that already has an account gets the same success reply as a new one, so no cause reveals it.
 */
export function signUpCause(error: AuthFormError, options: { thrown?: boolean; captchaFailed?: boolean; online?: boolean; publicProfileSignup?: boolean } = {}): SignUpCause {
  // A CAPTCHA that could not load while the device is offline is a connection problem, not a blocker.
  if (options.captchaFailed) return options.online === false ? "offline" : "captcha-unavailable";
  if (options.thrown || !error) return "offline";
  if (error.status === 429) return "rate-limited";
  if (error.code && CAPTCHA_REJECTED.has(error.code)) return "captcha-blocked";
  if (timedOut(error)) return "timeout";
  if (error.status !== undefined && error.status >= 500) return "server";
  if (error.code === "TERMS_ACCEPTANCE_REQUIRED") return "terms-changed";
  if (options.publicProfileSignup && error.code === "PROFILE_SIGNUP_REQUIRED") return "profile-notice";
  if (options.publicProfileSignup && error.code === "FAILED_TO_CREATE_USER") return "username-taken";
  return "details";
}

const KEPT = "What you typed is still here.";

export const SIGN_IN_MESSAGES: Record<Exclude<SignInCause, "unverified">, { text: string; fix: AuthFormFix }> = {
  credentials: { text: "That email and password did not match. Check them and try again, or reset your password.", fix: "reset" },
  "rate-limited": { text: "Too many sign in tries. Wait a minute, then try again.", fix: null },
  timeout: { text: `The server took too long to answer. Try again in a minute. ${KEPT}`, fix: "retry" },
  server: { text: `Something went wrong on our side, so we could not sign you in. Try again in a minute. ${KEPT}`, fix: "retry" },
  offline: { text: `We could not connect. Check your internet connection and try again. ${KEPT}`, fix: "retry" },
};

export const SIGN_UP_MESSAGES: Record<SignUpCause, { text: string; fix: AuthFormFix }> = {
  details: { text: "We could not create your account. Check that your email is spelled right and your password has at least 8 characters. If you already have an account, sign in instead.", fix: "sign-in" },
  "terms-changed": { text: "The Terms of Service have changed since this page opened. Reload the page, read them and tick the box again.", fix: "reload" },
  "profile-notice": { text: "Reload this page to review the current public profile notice and check your username.", fix: "reload" },
  "username-taken": { text: "We could not create your account. Try a different username, or sign in if you already have an account.", fix: "sign-in" },
  "rate-limited": { text: `Too many sign up tries. Wait a minute, then try again. ${KEPT}`, fix: null },
  "captcha-blocked": { text: `Our spam check could not confirm this sign up. Wait a minute and try again. If it keeps happening, try another browser or network. ${KEPT}`, fix: null },
  "captcha-unavailable": { text: `Our spam check did not load. An ad blocker or a slow connection can stop it. Allow it for this site, then try again. ${KEPT}`, fix: "retry" },
  timeout: { text: `The server took too long to answer. Check your inbox in case it worked, then try again. ${KEPT}`, fix: "retry" },
  server: { text: `Something went wrong on our side, so we could not create your account. Try again in a minute. ${KEPT}`, fix: "retry" },
  offline: { text: `We could not connect. Check your internet connection and try again. ${KEPT}`, fix: "retry" },
};

export type VerificationCause = "rate-limited" | "timeout" | "server" | "offline" | "other";

/** Resending a verification email. The reply is the same whether or not the address has an account. */
export function verificationCause(error: AuthFormError, thrown = false): VerificationCause {
  if (thrown || !error) return "offline";
  if (error.status === 429) return "rate-limited";
  if (timedOut(error)) return "timeout";
  if (error.status !== undefined && error.status >= 500) return "server";
  return "other";
}

export const VERIFICATION_MESSAGES: Record<VerificationCause, string> = {
  "rate-limited": "Too many requests. Wait a minute, then try again.",
  timeout: "The server took too long to answer. Check your inbox, then try again if nothing came.",
  server: "Something went wrong on our side, so the email was not sent. Try again in a few minutes.",
  offline: "We could not connect. Check your internet connection and try again.",
  other: "We could not send the email. Try again in a moment.",
};

export type SignOutCause = "rate-limited" | "timeout" | "server" | "offline" | "other";

/**
 * Signing out. `thrown` means the request never got a reply, which is a lost connection. A reply that came back with
 * an error carries its status. While the browser reports it is offline, the connection is the cause whatever came back.
 */
export function signOutCause(error: AuthFormError, thrown = false, online?: boolean): SignOutCause {
  if (online === false || thrown || !error) return "offline";
  if (error.status === 429) return "rate-limited";
  if (timedOut(error)) return "timeout";
  if (error.status !== undefined && error.status >= 500) return "server";
  return "other";
}

/** Short, because the top bar has little room. The sign out button stays, named Retry sign out. */
export const SIGN_OUT_MESSAGES: Record<SignOutCause, string> = {
  offline: "Can't connect. Check your internet and try again.",
  "rate-limited": "Too many tries. Try again a bit later.",
  timeout: "The server took too long. Try again.",
  server: "Server problem. Try again in a minute.",
  other: "Sign out didn't finish. Reload and try again.",
};

/** The sign-in page after a verification link worked. */
export const EMAIL_VERIFIED_MESSAGE = "Email verified. You can now sign in with your credentials.";

export type VerificationLinkCause = "expired" | "invalid" | "no-account";

/**
 * Why a verification link failed. Better Auth sends the reader back to the sign-in callback with `error=<code>` added,
 * for example TOKEN_EXPIRED, INVALID_TOKEN or USER_NOT_FOUND. Any other value is treated as a link that is not valid.
 */
export function verificationLinkCause(error: unknown): VerificationLinkCause | null {
  if (typeof error !== "string" || !error.trim()) return null;
  const code = error.trim().toUpperCase();
  if (code === "TOKEN_EXPIRED") return "expired";
  if (code === "USER_NOT_FOUND") return "no-account";
  return "invalid";
}

/** What the sign-in page says for each failed link, and what the button under it does. */
export const VERIFICATION_LINK_MESSAGES: Record<VerificationLinkCause, { title: string; text: string; fix: "resend" | "sign-up" }> = {
  expired: { title: "Verification link expired", text: "This link was more than 1 hour old, so your email is not verified yet. Request a new verification email and open the newest link.", fix: "resend" },
  invalid: { title: "Verification link not valid", text: "This link did not work, so your email is not verified yet. Check that you opened the whole link from the email, or request a new verification email.", fix: "resend" },
  "no-account": { title: "No account for this link", text: "We could not find the account this link belongs to. Create an account again, then open the link in the new email.", fix: "sign-up" },
};
