import "server-only";
import type { BetterAuthOptions } from "better-auth";
import type { Pool } from "pg";
import { createGoogleAuth, googleSignInSettings } from "@/lib/auth-google";
import { createSignupPolicy } from "@/lib/signup-policy";
import { signupCaptcha } from "@/lib/signup-captcha";
import { authoringStagingAuth } from "@/lib/authoring-staging";
import { accountEmailOptions, accountSecurity, type Defer } from "@/lib/auth-account";
import { assertAccountCanSignIn } from "@/lib/community/account-restriction";
import { hasSessionCookie } from "@/lib/seo/home-audience";

/** The get-session cap per IP for requests that carry a session cookie. */
export const GET_SESSION_RULE = { window: 60, max: 1000 };

// One place for the auth settings, so the database tests run the same flows and limits as the app.
export function createAuthOptions({ pool, defer, profileSignupEnabled = false, overrides = {} }: {
  pool: Pool;
  defer: Defer;
  profileSignupEnabled?: boolean;
  overrides?: Partial<BetterAuthOptions>;
}) {
  const stagingAuth = authoringStagingAuth();
  const emails = accountEmailOptions({ pool, defer });
  const signupPolicy = createSignupPolicy(profileSignupEnabled);
  const googleSettings = googleSignInSettings();
  const google = googleSettings && createGoogleAuth({ settings: googleSettings, profileSignupEnabled });
  return {
    database: pool,
    plugins: [signupCaptcha(), accountSecurity({ pool }), ...(google ? [google.plugin] : [])],
    disabledPaths: ["/link-social"],
    account: {
      accountLinking: { enabled: false },
      ...(google && { updateAccountOnSignIn: false, storeAccountCookie: false, storeStateStrategy: "database" as const }),
    },
    ...(google && { socialProviders: { google: google.googleProvider } }),
    ...signupPolicy,
    databaseHooks: {
      ...signupPolicy.databaseHooks,
      ...(google && { account: google.accountHooks }),
      session: { create: { before: async session => {
        await assertAccountCanSignIn(pool, session.userId);
        return { data: session };
      } } },
    },
    user: {
      ...signupPolicy.user,
      ...(google && { validateUserInfo: google.validateUserInfo }),
      // Strict mode: the current address approves, then the new address verifies. Only then does the email switch.
      changeEmail: { enabled: true, updateEmailWithoutVerification: false, sendChangeEmailConfirmation: emails.sendChangeEmailConfirmation },
    },
    baseURL:
      googleSettings?.origin ?? stagingAuth?.baseURL ??
      process.env.BETTER_AUTH_URL ??
      (process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : process.env.VERCEL_URL
          ? `https://${process.env.VERCEL_URL}`
          : process.env.V0_RUNTIME_URL),
    emailAndPassword: {
      enabled: true,
      autoSignIn: false,
      requireEmailVerification: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: emails.sendResetPassword,
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: false,
      expiresIn: 60 * 60,
      sendVerificationEmail: emails.sendVerificationEmail,
    },
    rateLimit: {
      enabled: true,
      // Deploy only after the reviewed rateLimit table and runtime grants exist.
      storage: "database",
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 3 },
        ...(google && {
          "/sign-in/social": { window: 60, max: 3 },
          "/callback/google": { window: 60, max: 10 },
        }),
        "/send-verification-email": { window: 60, max: 3 },
        "/change-email": { window: 60, max: 3 },
        "/change-password": { window: 60, max: 3 },
        "/request-password-reset": { window: 60, max: 3 },
        "/reset-password": { window: 60, max: 5 },
        "/verify-email": { window: 60, max: 10 },
        // Every page view and every tab refocus reads the session, and a classroom or camp shares one IP.
        // 1000 a minute covers about 300 active students at three reads a minute each. Each request costs a read
        // and a write on its rate limit row, then the session read. 1000 a minute from one IP is about 17 requests
        // a second against that one row.
        // Without a session cookie there is no session to read and the reply is null, so the limit would be the
        // only database work. Those calls are not counted, which keeps guest page views off the database.
        "/get-session": (request) => (hasSessionCookie(request?.headers.get("cookie")) ? GET_SESSION_RULE : false),
      },
    },
    trustedOrigins: stagingAuth?.trustedOrigins ?? [
      ...(process.env.NODE_ENV === "development"
        ? [
            "http://localhost:3000",
            ...(process.env.V0_RUNTIME_URL ? [process.env.V0_RUNTIME_URL] : []),
            ...(process.env.V0_DEV_APP_URL ? [process.env.V0_DEV_APP_URL] : []),
            ...(process.env.V0_BUILD_URL ? [process.env.V0_BUILD_URL] : []),
            ...(process.env.V0_SANDBOX_URL ? [process.env.V0_SANDBOX_URL] : []),
          ]
        : []),
      ...(process.env.NODE_ENV === "production"
        ? [
            ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
            ...(process.env.VERCEL_PROJECT_PRODUCTION_URL ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`] : []),
          ]
        : []),
    ],
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    ...(process.env.NODE_ENV === "development"
      ? {
          advanced: {
            // The cross-site v0 preview requires secure SameSite=None cookies.
            defaultCookieAttributes: { sameSite: "none" as const, secure: true },
          },
        }
      : {}),
    ...overrides,
  } satisfies BetterAuthOptions;
}
