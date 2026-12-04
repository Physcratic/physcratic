import "server-only";
import { z } from "zod";
import { authoringStagingAuth } from "./authoring-staging";

type Environment = Record<string, string | undefined>;
const googleOrigin = "https://google-sign-in-preview.physcratic.com";
const googleBranch = "codex/google-sign-in";
const googleProject = "prj_NzGzSjyXitA8QpTr29WRsLHf60PY";
const emailAddress = z.email();
const googleUnavailable = () => new Error("Protected Google acceptance email is unavailable.");

function parseAllowlist(value: string | undefined) {
  const raw = value?.trim();
  if (!raw || raw.length > 4096) return;
  const addresses = raw.split(/[,\n]/).map(address => address.trim().toLowerCase());
  if (addresses.length <= 50 && addresses.every(address => emailAddress.safeParse(address).success)) return addresses;
}

export function googleAcceptanceEmailAllowlist(env: Environment) {
  const raw = env.GOOGLE_ACCEPTANCE_EMAIL_ALLOWLIST;
  // Branch identity requires the guard even with the allowlist and origin missing.
  // Either acceptance setting on a different deployment is a configuration error.
  if (env.VERCEL_GIT_COMMIT_REF !== googleBranch && raw === undefined && env.BETTER_AUTH_URL !== googleOrigin) return;
  if (env.VERCEL !== "1" || env.VERCEL_ENV !== "preview" || env.VERCEL_PROJECT_ID !== googleProject ||
      env.VERCEL_GIT_COMMIT_REF !== googleBranch || env.BETTER_AUTH_URL !== googleOrigin ||
      (env.BETTER_AUTH_TRUSTED_ORIGINS && env.BETTER_AUTH_TRUSTED_ORIGINS !== googleOrigin)) throw googleUnavailable();
  const allowed = parseAllowlist(raw);
  if (!allowed) throw googleUnavailable();
  return allowed;
}

function googleCallbackAllowed(callback: string, destination: URL, reset: boolean) {
  const allowedPaths = reset ? ["/reset-password"] : ["/", "/sign-in", "/email-change"];
  return !destination.hash && allowedPaths.includes(destination.pathname) &&
    !/[\\\u0000-\u0020\u007f]/.test(callback) &&
    (callback.startsWith("https://") || (callback.startsWith("/") && !callback.startsWith("//")));
}

export function verificationRecipient(email: string, url: string, env: Environment = process.env) {
  const google = googleAcceptanceEmailAllowlist(env);
  const authoring = authoringStagingAuth(env);
  const origin = google ? googleOrigin : authoring?.baseURL;
  if (!origin) return email;
  const fail = google ? googleUnavailable : () => new Error("Staging verification email is unavailable.");
  try {
    const allowed = google ?? parseAllowlist(env.STAGING_VERIFICATION_EMAIL_ALLOWLIST);
    const recipient = email.trim().toLowerCase();
    if (!emailAddress.safeParse(recipient).success || !allowed?.includes(recipient)) throw fail();
    const link = new URL(url);
    const reset = /^\/api\/auth\/reset-password\/[A-Za-z0-9_-]{1,128}$/.test(link.pathname);
    if (link.origin !== origin || link.username || link.password || (!reset && link.pathname !== "/api/auth/verify-email")) throw fail();
    const callback = link.searchParams.get("callbackURL");
    if (google && (!callback || link.hash || link.searchParams.getAll("callbackURL").length !== 1)) throw fail();
    if (callback !== null) {
      const destination = new URL(callback, origin);
      if (destination.origin !== origin || destination.username || destination.password ||
          (google && !googleCallbackAllowed(callback, destination, reset))) throw fail();
    }
    return recipient;
  } catch { throw fail(); }
}
