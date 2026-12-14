import assert from "node:assert/strict";
import test from "node:test";
import { googleIngressDiagnostic } from "./google-ingress-diagnostic";

const token = "11".repeat(32);
const key = "22".repeat(32);
const start = "2026-01-02T03:04:05Z";
const now = Date.parse(start);
const env = {
  VERCEL_ENV: "production",
  GOOGLE_SIGN_IN_ENABLED: "false",
  GOOGLE_INGRESS_DIAGNOSTIC_START_UTC: start,
  GOOGLE_INGRESS_DIAGNOSTIC_TOKEN: token,
  GOOGLE_INGRESS_DIAGNOSTIC_HMAC_KEY: key,
};
const auth = { authorization: `Bearer ${token}` };

function request(headers: HeadersInit = auth, host = "physcratic.com", search = "") {
  const incoming = new Headers(headers);
  if (host) incoming.set("host", host);
  return new Request(`https://physcratic.com/api/operator/google-ingress${search}`, {
    method: "POST",
    headers: incoming,
  });
}

test("disabled, unauthorized and out-of-window requests are uniformly unavailable", async () => {
  const cases = [
    googleIngressDiagnostic(request(), {}, now),
    googleIngressDiagnostic(request(), { ...env, VERCEL_ENV: "preview" }, now),
    googleIngressDiagnostic(request(), { ...env, GOOGLE_SIGN_IN_ENABLED: "true" }, now),
    googleIngressDiagnostic(request(), { ...env, GOOGLE_SIGN_IN_ENABLED: undefined }, now),
    googleIngressDiagnostic(request(), { ...env, GOOGLE_INGRESS_DIAGNOSTIC_TOKEN: "too-short" }, now),
    googleIngressDiagnostic(request(), { ...env, GOOGLE_INGRESS_DIAGNOSTIC_HMAC_KEY: undefined }, now),
    googleIngressDiagnostic(request(), { ...env, GOOGLE_INGRESS_DIAGNOSTIC_HMAC_KEY: token }, now),
    googleIngressDiagnostic(request(), { ...env, GOOGLE_INGRESS_DIAGNOSTIC_START_UTC: "2026-02-30T00:00:00Z" }, now),
    googleIngressDiagnostic(request(), env, now - 1),
    googleIngressDiagnostic(request(), env, now + 15 * 60 * 1000),
    googleIngressDiagnostic(request({}), env, now),
    googleIngressDiagnostic(request({ authorization: `Bearer ${"33".repeat(32)}` }), env, now),
    googleIngressDiagnostic(request({ authorization: `Bearer ${token}, Bearer ${token}` }), env, now),
    googleIngressDiagnostic(request({ cookie: `operator=${token}` }), env, now),
    googleIngressDiagnostic(request(auth, "physcratic.com", "?mode=diagnostic"), env, now),
    googleIngressDiagnostic(request(auth, ""), env, now),
    googleIngressDiagnostic(request({ ...auth, "x-forwarded-host": "physcratic.com" }, "example.vercel.app"), env, now),
  ];
  for (const result of cases) {
    assert.equal(result.status, 404);
    assert.equal(await result.text(), "");
    assert.match(result.headers.get("cache-control") ?? "", /no-store/);
  }
});

test("Better Auth's test-mode localhost fallback closes the diagnostic", async () => {
  const previousTest = process.env.TEST;
  process.env.TEST = "true";
  try {
    const response = googleIngressDiagnostic(request(), env, now);
    assert.equal(response.status, 404);
    assert.equal(await response.text(), "");
  } finally {
    if (previousTest === undefined) delete process.env.TEST;
    else process.env.TEST = previousTest;
  }
});

test("only normalized header classifications and HMAC fingerprints are returned on each approved host", async () => {
  for (const host of ["physcratic.com", "financial-dashboard-woad-one.vercel.app"]) {
    const result = googleIngressDiagnostic(request({
      ...auth,
      "x-forwarded-for": "192.0.2.40",
      "x-vercel-forwarded-for": "::ffff:192.0.2.40",
      "cf-connecting-ip": "198.51.100.12",
    }, host), env, now);
    assert.equal(result.status, 200);
    assert.match(result.headers.get("cache-control") ?? "", /no-store/);
    assert.equal(result.headers.get("cdn-cache-control"), "no-store");
    assert.equal(result.headers.get("vercel-cdn-cache-control"), "no-store");
    assert.equal(result.headers.get("vary"), "Authorization");
    const raw = await result.text();
    for (const privateValue of [token, key, "192.0.2.40", "198.51.100.12", "::ffff"]) {
      assert.equal(raw.includes(privateValue), false);
    }
    const parsed = JSON.parse(raw);
    const fingerprint = parsed["x-forwarded-for"].fingerprint;
    assert.match(fingerprint, /^[0-9a-f]{64}$/);
    assert.deepEqual(parsed, {
      "x-forwarded-for": { classification: "normalized", fingerprint },
      "x-vercel-forwarded-for": { classification: "normalized", fingerprint },
    });
  }
});

test("absent, empty, malformed and multiple addresses follow the pinned no-proxy parser", async () => {
  for (const value of [undefined, "", "not-an-ip", "192.0.2.1, 198.51.100.2"]) {
    const headers = value === undefined ? auth : { ...auth, "x-forwarded-for": value };
    const response = googleIngressDiagnostic(request(headers), env, now);
    assert.deepEqual(await response.json(), {
      "x-forwarded-for": { classification: value === undefined ? "absent" : "unusable" },
      "x-vercel-forwarded-for": { classification: "absent" },
    });
  }
});

test("fingerprints follow Better Auth's IPv6 /64 and change with the window or key", async () => {
  const read = async (ip: string, settings = env, time = now) => {
    const result = googleIngressDiagnostic(request({ ...auth, "x-forwarded-for": ip }), settings, time);
    return (await result.json())["x-forwarded-for"].fingerprint;
  };
  const first = await read("2001:DB8:1:2::a");
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal(first, await read("2001:db8:1:2::b"));
  assert.notEqual(first, await read("2001:db8:1:3::b"));
  assert.notEqual(first, await read("2001:db8:1:2::a", { ...env, GOOGLE_INGRESS_DIAGNOSTIC_HMAC_KEY: "33".repeat(32) }));
  assert.notEqual(first, await read("2001:db8:1:2::a", {
    ...env, GOOGLE_INGRESS_DIAGNOSTIC_START_UTC: "2026-01-02T03:19:05Z",
  }, now + 15 * 60 * 1000));
});
