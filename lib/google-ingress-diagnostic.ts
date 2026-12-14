import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getIP } from "better-auth/api";

const windowMs = 15 * 60 * 1000;
const hexKey = /^[0-9a-f]{64}$/;
const utcSecond = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const operatorHosts = new Set(["physcratic.com", "financial-dashboard-woad-one.vercel.app"]);
const responseHeaders = {
  "Cache-Control": "private, no-store",
  "CDN-Cache-Control": "no-store",
  "Vercel-CDN-Cache-Control": "no-store",
  "Vary": "Authorization",
};

function windowStart(value: string | undefined) {
  if (!value || !utcSecond.test(value)) return null;
  const start = new Date(value);
  if (!Number.isFinite(start.getTime()) || start.toISOString() !== value.replace("Z", ".000Z")) return null;
  return start.getTime();
}

function describeHeader(value: string | null, key: Buffer, start: number) {
  if (value === null) return { classification: "absent" };
  // Classify each observation independently with the same default header parser as the limiter.
  const normalized = getIP(new Headers({ "x-forwarded-for": value }), {});
  if (normalized === null) return { classification: "unusable" };
  const fingerprint = createHmac("sha256", key)
    .update(`physcratic:g52-ingress:v1\0${start}\0${normalized}`)
    .digest("hex");
  return { classification: "normalized", fingerprint };
}

export function googleIngressDiagnostic(
  request: Request,
  env: Partial<NodeJS.ProcessEnv> = process.env,
  now = Date.now(),
): Response {
  const unavailable = () => new Response(null, { status: 404, headers: responseHeaders });
  if (env.VERCEL_ENV !== "production" || env.GOOGLE_SIGN_IN_ENABLED !== "false") return unavailable();

  const host = request.headers.get("host")?.toLowerCase();
  if (!host || !operatorHosts.has(host) || new URL(request.url).search) return unavailable();

  const start = windowStart(env.GOOGLE_INGRESS_DIAGNOSTIC_START_UTC);
  if (start === null || now < start || now >= start + windowMs) return unavailable();

  const token = env.GOOGLE_INGRESS_DIAGNOSTIC_TOKEN;
  const fingerprintKey = env.GOOGLE_INGRESS_DIAGNOSTIC_HMAC_KEY;
  if (!token || !fingerprintKey || !hexKey.test(token) || !hexKey.test(fingerprintKey) || token === fingerprintKey) {
    return unavailable();
  }
  const supplied = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!supplied || !timingSafeEqual(Buffer.from(supplied, "hex"), Buffer.from(token, "hex"))) return unavailable();

  // An empty header set must have no address. Better Auth substitutes localhost in test and development.
  if (getIP(new Headers(), {}) !== null) return unavailable();

  const key = Buffer.from(fingerprintKey, "hex");
  return Response.json({
    "x-forwarded-for": describeHeader(request.headers.get("x-forwarded-for"), key, start),
    "x-vercel-forwarded-for": describeHeader(request.headers.get("x-vercel-forwarded-for"), key, start),
  }, { headers: responseHeaders });
}
