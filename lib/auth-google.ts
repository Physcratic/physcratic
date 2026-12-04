import "server-only";
import { randomUUID } from "node:crypto";
import { verifyProviderIdToken, type BetterAuthOptions, type BetterAuthPlugin, type OAuth2Tokens } from "better-auth";
import { addOAuthServerContext, APIError, createAuthMiddleware, getAuthoritativeSessionFromCtx, getOAuthState } from "better-auth/api";
import { google } from "better-auth/social-providers";
import type { Pool } from "pg";
import { z } from "zod";
import { safeReturnTo } from "@/components/account/return-path";
import { googleCallbackPath, googleFlowLifetime, readGoogleFlow, type GoogleFlow } from "./auth-google-intent";
import { accountIsBanned } from "./community/account-restriction";
import { signupCaptchaVerifier } from "./signup-captcha";
import { profileSignupClaim, requireTerms } from "./signup-policy";

export function googleSignInSettings(env: NodeJS.ProcessEnv = process.env) {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (env.GOOGLE_SIGN_IN_ENABLED !== "true" || !clientId || !clientSecret || !env.BETTER_AUTH_URL) return null;
  try {
    const url = new URL(env.BETTER_AUTH_URL);
    const loopback = env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(url.hostname);
    if (url.protocol !== "https:" && !(loopback && url.protocol === "http:")) return null;
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return { clientId, clientSecret, origin: url.origin };
  } catch {
    return null;
  }
}

const fail = (code: string, status: "BAD_REQUEST" | "FORBIDDEN" | "SERVICE_UNAVAILABLE" = "BAD_REQUEST") =>
  new APIError(status, { code });
const proofKey = (id: string) => `physcratic-google:${id}`;
const linkLockKey = (id: string) => `physcratic-google-link:${id}`;
const googleCallback = (ctx: { path?: string; params?: Record<string, unknown> }) =>
  ctx.path === "/callback/:id" && ctx.params?.id === "google";
const startPaths = ["/sign-in/social", "/link-social"];
const signupInput = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  termsAccepted: z.literal(true),
  termsVersion: z.string().max(80),
  username: z.string().optional(),
  profileDisclosureVersion: z.string().optional(),
});
const googleSubject = z.string().min(1).max(255).regex(/^[!-~]+$/);

async function revokeGoogleAccess(tokens: OAuth2Tokens) {
  // The sign-in client has no Google API access to retain. Revoking a refresh
  // token, if Google ever returns one, also revokes the corresponding access.
  const token = tokens.refreshToken ?? tokens.accessToken;
  if (!token) return true;
  try {
    const response = await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST", body: new URLSearchParams({ token }),
      signal: AbortSignal.timeout(3000), cache: "no-store", redirect: "error",
    });
    if (response.ok) return true;
    return response.status === 400 && (await response.json()).error === "invalid_token";
  } catch {
    return false;
  }
}

function onGoogleOrigin(request: Request, origin: string) {
  // Next can reconstruct request.url with the internal listener behind HTTPS termination.
  // The browser-facing Host must exactly match our configured host.
  const host = request.headers.get("host");
  return host === null ? new URL(request.url).origin === origin : host.toLowerCase() === new URL(origin).host;
}

function googleReturnTo(value: unknown) {
  const path = safeReturnTo(value);
  const { pathname } = new URL(path, "https://return.invalid");
  return pathname === "/settings" || pathname === "/dashboard" || pathname.startsWith("/dashboard/")
    ? path : "/dashboard";
}

export function createGoogleAuth({ settings, pool, profileSignupEnabled }: {
  settings: NonNullable<ReturnType<typeof googleSignInSettings>>;
  pool: Pool;
  profileSignupEnabled: boolean;
}) {
  const { origin, clientId, clientSecret } = settings;
  const captcha = signupCaptchaVerifier();
  const native = google({ clientId, clientSecret });
  const linkLeases = new WeakMap<Request, { key: string; id: string }>();
  const googleProvider = {
    clientId, clientSecret,
    disableImplicitSignUp: true,
    disableIdTokenSignIn: true,
    overrideUserInfoOnSignIn: false,
    requireEmailVerification: true,
    includeGrantedScopes: false,
    accessType: "online" as const,
    async getUserInfo(tokens) {
      // Reuse Better Auth's Google JWKS, issuer, audience, algorithm and age checks.
      const [verified, revoked] = await Promise.all([
        tokens.idToken ? verifyProviderIdToken(native, tokens.idToken) : false,
        revokeGoogleAccess(tokens),
      ]);
      if (!verified || !revoked) return null;
      const result = await native.getUserInfo(tokens);
      if (!result || !googleSubject.safeParse(result.data.sub).success) return null;
      return { ...result, user: { email: result.user.email, emailVerified: result.data.email_verified === true, name: "" } };
    },
  } satisfies NonNullable<NonNullable<BetterAuthOptions["socialProviders"]>["google"]>;

  const plugin = {
    id: "physcratic-google",
    hooks: { before: [{
      matcher: googleCallback,
      handler: createAuthMiddleware(async (ctx) => {
        if (!ctx.request || ctx.request.method !== "GET" || !onGoogleOrigin(ctx.request, origin))
          throw fail("GOOGLE_ORIGIN", "FORBIDDEN");
      }),
    }, {
      matcher: (ctx) => startPaths.includes(ctx.path ?? "") && ctx.body?.provider === "google",
      handler: createAuthMiddleware(async (ctx) => {
        const request = ctx.request;
        if (!request || !onGoogleOrigin(request, origin) || request.headers.get("origin") !== origin)
          throw fail("GOOGLE_ORIGIN", "FORBIDDEN");
        const body = ctx.body ?? {};
        if (body.idToken || body.scopes || body.additionalParams || body.loginHint ||
            body.callbackURL || body.newUserCallbackURL || body.errorCallbackURL) throw fail("GOOGLE_REQUEST_INVALID");

        const id = randomUUID();
        const expiresAt = Date.now() + googleFlowLifetime;
        const returnTo = googleReturnTo(body.additionalData?.returnTo);
        const common = { id, expiresAt };
        let flow: GoogleFlow;
        let destination: string;
        if (ctx.path === "/link-social") {
          const session = await getAuthoritativeSessionFromCtx(ctx);
          const age = session ? Date.now() - new Date(session.session.createdAt).getTime() : Infinity;
          if (!session?.user.emailVerified || age < 0 || age > googleFlowLifetime)
            throw fail("GOOGLE_LINK_REAUTH", "FORBIDDEN");
          if (body.additionalData?.account !== session.user.id) throw fail("GOOGLE_LINK_REAUTH", "FORBIDDEN");
          if (await accountIsBanned(pool, session.user.id)) throw fail("ACCOUNT_BANNED", "FORBIDDEN");
          flow = { ...common, kind: "link", sessionId: session.session.id };
          destination = "/settings?google=linked#google-settings";
        } else if (body.requestSignUp === true) {
          requireTerms(body.additionalData);
          const parsed = signupInput.safeParse(body.additionalData);
          if (!parsed.success) throw fail("GOOGLE_SIGNUP_DETAILS");
          const claim = profileSignupEnabled ? profileSignupClaim(parsed.data) : undefined;
          const name = claim?.profileSignupHandle ?? parsed.data.name;
          if (!name) throw fail("GOOGLE_SIGNUP_DETAILS");
          const verdict = await captcha(request.headers);
          if (verdict) throw fail("GOOGLE_CAPTCHA", verdict === 500 ? "SERVICE_UNAVAILABLE" : "FORBIDDEN");
          flow = { ...common, ...parsed.data, kind: "sign-up", name, acceptedAt: Date.now() };
          destination = returnTo;
        } else {
          flow = { ...common, kind: "sign-in" };
          destination = returnTo;
        }
        const proof = await ctx.context.internalAdapter.createVerificationValue({
          identifier: proofKey(id), value: "1", expiresAt: new Date(expiresAt),
        });
        if (!proof) throw fail("GOOGLE_UNAVAILABLE", "SERVICE_UNAVAILABLE");
        delete body.additionalData;
        await addOAuthServerContext({ physcraticGoogle: flow });
        const errorPath = flow.kind === "link" ? "/settings" : flow.kind === "sign-up" ? "/sign-up" : "/sign-in";
        const errorURL = new URL(errorPath, origin);
        if (flow.kind !== "link") errorURL.searchParams.set("returnTo", returnTo);
        return { context: { body: {
          provider: "google", disableRedirect: true, requestSignUp: flow.kind === "sign-up",
          callbackURL: new URL(destination, origin).href, errorCallbackURL: errorURL.href,
        } } };
      }),
    }], after: [{
      matcher: googleCallback,
      handler: createAuthMiddleware(async ({ request }) => {
        const lease = request && linkLeases.get(request);
        if (lease) {
          // Only the callback that acquired the lease can release it. A crash leaves an expiring row.
          await pool.query('DELETE FROM "verification" WHERE id=$1 AND value=$2', [lease.key, lease.id])
            .catch(() => {});
        }
      }),
    }] },
  } satisfies BetterAuthPlugin;

  const validateUserInfo: NonNullable<NonNullable<BetterAuthOptions["user"]>["validateUserInfo"]> = async ({ user, source }, ctx) => {
    const { action, oauth } = source;
    if (oauth?.providerId !== "google") return;
    const flow = await readGoogleFlow();
    if (!flow || !ctx.request || !onGoogleOrigin(ctx.request, origin) ||
        !await ctx.context.internalAdapter.consumeVerificationValue(proofKey(flow.id)))
      return { error: "GOOGLE_FLOW_EXPIRED" };
    if (user.emailVerified !== true || !user.email) return { error: "GOOGLE_EMAIL_UNVERIFIED" };
    if (action === "create-user") {
      if (flow.kind !== "sign-up") return { error: "GOOGLE_FLOW_EXPIRED" };
      // Google is authoritative for Gmail and Workspace, but a verified third-party address can be stale.
      if (!user.email.toLowerCase().endsWith("@gmail.com") &&
          !(typeof oauth.profile?.hd === "string" && oauth.profile.hd.length))
        return { error: "GOOGLE_USE_EMAIL_SIGNUP" };
    }
    if (action === "sign-in") {
      const local = user.id && await ctx.context.internalAdapter.findUserById(user.id);
      if (!local || local.emailVerified !== true) return { error: "GOOGLE_EMAIL_UNVERIFIED" };
    }
    if (action === "link-account") {
      const state = await getOAuthState();
      const session = await getAuthoritativeSessionFromCtx(ctx);
      const age = session ? Date.now() - new Date(session.session.createdAt).getTime() : Infinity;
      if (flow.kind !== "link" || !session?.user.emailVerified || session.session.id !== flow.sessionId ||
          session.user.id !== user.id || session.user.email !== state?.link?.email ||
          age < 0 || age > 2 * googleFlowLifetime) return { error: "GOOGLE_LINK_REAUTH" };
      if (await accountIsBanned(pool, session.user.id)) return { error: "ACCOUNT_BANNED" };
      if (session.user.email.toLowerCase() !== user.email.toLowerCase()) return { error: "GOOGLE_LINK_CONFLICT" };
      // The provider key is unique via account.id. This short lease also serializes
      // two distinct Google subjects trying to attach to the same Physcratic user.
      const key = linkLockKey(session.user.id);
      const lease = await pool.query(`
        INSERT INTO "verification" (id, identifier, value, "expiresAt")
        VALUES ($1, $1, $2, $3)
        ON CONFLICT (id) DO UPDATE SET value=EXCLUDED.value, "expiresAt"=EXCLUDED."expiresAt"
        WHERE "verification"."expiresAt" < clock_timestamp()
      `, [key, flow.id, new Date(Date.now() + googleFlowLifetime)]);
      if (lease.rowCount !== 1) return { error: "GOOGLE_LINK_CONFLICT" };
      linkLeases.set(ctx.request, { key, id: flow.id });
      const accounts = await ctx.context.internalAdapter.findAccounts(session.user.id);
      if (accounts.some((account) => account.providerId === "google" && account.accountId !== oauth.profile?.sub))
        return { error: "GOOGLE_LINK_CONFLICT" };
    }
    return;
  };

  const accountHooks = {
    create: { before: async (account) => {
      if (account.providerId !== "google") return;
      // The legacy table has only an id primary key. A stable id makes subject ownership
      // unique across parallel registrations/links, even when provider email changes.
      return { data: { ...account, id: `google:${account.accountId}`, ...clearedProviderData } };
    } },
    update: { before: async (account, ctx) => {
      if (!ctx || !googleCallback(ctx)) return;
      return { data: { ...account, ...clearedProviderData } };
    } },
  } satisfies NonNullable<NonNullable<BetterAuthOptions["databaseHooks"]>["account"]>;

  return { plugin, googleProvider, validateUserInfo, accountHooks };
}

const clearedProviderData = {
  accessToken: null, refreshToken: null, idToken: null,
  accessTokenExpiresAt: null, refreshTokenExpiresAt: null, scope: null,
};

export function googleCallbackResponse(response: Response, request: Request) {
  const settings = googleSignInSettings();
  const url = new URL(request.url);
  if (!settings || !onGoogleOrigin(request, settings.origin) || url.pathname !== `/api/auth${googleCallbackPath}`) return response;
  const location = response.headers.get("location");
  const target = location ? new URL(location, settings.origin) : null;
  const isErrorPage = target && target.origin === settings.origin &&
    ["/sign-in", "/sign-up", "/settings", "/api/auth/error"].includes(target.pathname) &&
    (target.pathname === "/api/auth/error" || target.searchParams.has("error"));
  const headers = new Headers(response.headers);
  headers.set("cache-control", "private, no-store");
  headers.set("referrer-policy", "no-referrer");
  if (!isErrorPage && response.status < 400) return new Response(response.body, {
    status: response.status, headers,
  });

  const page = target && isErrorPage && ["/sign-up", "/settings"].includes(target.pathname) ? target.pathname : "/sign-in";
  const next = new URL(page, settings.origin);
  if (target && page !== "/settings") next.searchParams.set("returnTo", googleReturnTo(target.searchParams.get("returnTo")));
  next.searchParams.set("google", response.status === 429 ? "rate-limited" : googleErrorCode(target?.searchParams.get("error") ?? null));
  if (page === "/settings") next.hash = "google-settings";
  headers.delete("content-length");
  headers.delete("content-type");
  headers.set("location", next.href);
  return new Response(null, { status: 302, headers });
}

function googleErrorCode(error: string | null) {
  switch (error) {
    case "access_denied": return "cancelled";
    case "signup_disabled": return "sign-up-required";
    case "account_not_linked": return "existing-account";
    case "email_does_not_match":
    case "account_already_linked_to_different_user":
    case "GOOGLE_LINK_CONFLICT": return "conflict";
    case "ACCOUNT_BANNED": return "restricted";
    case "GOOGLE_LINK_REAUTH": return "reauth";
    case "GOOGLE_EMAIL_UNVERIFIED": return "unverified";
    case "GOOGLE_USE_EMAIL_SIGNUP": return "use-email";
    case "unable_to_create_user": return "signup-details";
    case "TERMS_ACCEPTANCE_REQUIRED":
    case "PROFILE_SIGNUP_REQUIRED":
    case "GOOGLE_FLOW_EXPIRED":
    case "state_mismatch":
    case "state_not_found":
    case "state_invalid": return "expired";
    default: return "error";
  }
}
