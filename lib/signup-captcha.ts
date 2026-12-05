import "server-only";
import type { BetterAuthPlugin } from "better-auth";
import { SIGNUP_CAPTCHA_ACTION } from "./signup-captcha-action";

// The locked upstream plugin also accepts v2 responses without a numeric score.
// Require a complete v3 verdict. Google consumes tokens once, across instances.
export function signupCaptcha(env: Record<string, string | undefined> = process.env) {
  const verify = signupCaptchaVerifier(env);
  return {
    id: "signup-captcha",
    onRequest: async (request, ctx) => {
      const pathname = new URL(request.url).pathname;
      const base = ctx.options.basePath ?? "/api/auth";
      const path = (pathname.startsWith(base) ? pathname.slice(base.length) : pathname)
        .replace(/\/{2,}/g, "/").replace(/\/$/, "");
      if (path !== "/sign-up/email") return;
      const status = await verify(request.headers);
      if (status) return { response: Response.json({
        code: status === 400 ? "MISSING_RESPONSE" : status === 403 ? "VERIFICATION_FAILED" : "CAPTCHA_UNAVAILABLE",
        message: "Account verification could not be completed. Please try again.",
      }, { status, headers: { "Cache-Control": "private, no-store" } }) };
    },
  } satisfies BetterAuthPlugin;
}

export function signupCaptchaVerifier(env: Record<string, string | undefined> = process.env) {
  const secret = env.RECAPTCHA_SECRET_KEY?.trim();
  const hosts = env.RECAPTCHA_ALLOWED_HOSTNAMES?.split(",").map(host => host.trim()).filter(Boolean) ?? [];
  return async (headers: Headers): Promise<400 | 403 | 500 | undefined> => {
    if (!secret || !hosts.length) return 500;
    const token = headers.get("x-captcha-response")?.trim();
    if (!token || token.length > 8192) return 400;
    try {
      const response = await fetch("https://www.google.com/recaptcha/api/siteverify", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ secret, response: token }).toString(),
        signal: AbortSignal.timeout(5000), cache: "no-store", redirect: "error",
      });
      if (!response.ok) return 500;
      const result: unknown = await response.json();
      if (!result || typeof result !== "object") return 403;
      const verdict = result as Record<string, unknown>;
      if (verdict.success !== true || typeof verdict.score !== "number" ||
        !Number.isFinite(verdict.score) || verdict.score < 0.5 || verdict.score > 1 ||
        verdict.action !== SIGNUP_CAPTCHA_ACTION || typeof verdict.hostname !== "string" ||
        !hosts.includes(verdict.hostname)) return 403;
    } catch {
      // Never log provider payloads, tokens, credentials or request URLs.
      return 500;
    }
  };
}
