// Sign in, sign up and the verification email form in real Chromium: each failure cause shows its own words in an
// alert, never colour alone. Auth replies are faked with page.route. No database or provider.
// Run: AUTHORING_BROWSER_TOOLS=/path node --import tsx tests/auth-errors.browser.mjs   (CHROMIUM_PATH optional)
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFile, mkdtemp } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, basename } from "node:path";
import { tmpdir } from "node:os";
import { SIGN_IN_MESSAGES, SIGN_OUT_MESSAGES, SIGN_UP_MESSAGES, VERIFICATION_MESSAGES } from "../lib/auth-form-errors.ts";
const require = createRequire(import.meta.url);
const tools = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : require;
const { chromium } = tools("playwright");
const { build } = createRequire(require.resolve("tsx"))("esbuild");
const temp = await mkdtemp(join(tmpdir(), "physcratic-auth-errors-"));
await build({ entryPoints: ["tests/auth-spacing-harness.tsx"], outfile: join(temp, "bundle.js"), bundle: true, platform: "browser", jsx: "automatic", alias: { "@": process.cwd() }, define: { "process.env.NODE_ENV": '"development"', "process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY": '"synthetic-site-key"', "process.env": "{}" }, logLevel: "silent" });
execFileSync("node_modules/.bin/tailwindcss", ["-i", "app/globals.css", "-o", join(temp, "style.css")], { stdio: "pipe" });
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  if (path === "/bundle.js" || path === "/style.css") { res.setHeader("Content-Type", path.endsWith("js") ? "application/javascript" : "text/css"); return res.end(await readFile(join(temp, basename(path)))); }
  if (path.startsWith("/api/")) { res.setHeader("Content-Type", "application/json"); return res.end("null"); }
  res.setHeader("Content-Type", "text/html");
  res.end('<!doctype html><html lang="en" class="dark"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Auth errors</title><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), headless: true, args: ["--no-sandbox"] });

const json = (status, body) => (route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
const abort = (route) => route.abort("internetdisconnected");

/** Opens a form, fakes one auth reply, submits, and returns the alert text. */
async function failure(path, endpoint, reply, { captcha = "ok", offline = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 900 } });
  const page = await context.newPage();
  // Never reach Google. A stubbed grecaptcha answers at once. Without it the script request fails.
  await page.route("https://www.google.com/**", abort);
  if (captcha === "ok") await page.addInitScript(() => { window.grecaptcha = { ready: (callback) => callback(), execute: async () => "synthetic-token" }; });
  await page.route(`**/api/auth/${endpoint}`, reply);
  await page.goto(`${origin}${path}`);
  if (path === "/sign-up") {
    await page.getByLabel("Username").fill("ada_lovelace");
    await page.getByRole("checkbox", { name: "I agree to the Terms of Service." }).click();
  }
  await page.getByLabel("Email", { exact: true }).fill("student@example.test");
  await page.getByLabel("Password", { exact: true }).fill("synthetic-password");
  if (offline) await context.setOffline(true);
  await page.getByRole("button", { name: path === "/sign-up" ? "Create account" : "Sign in", exact: true }).click();
  const alert = page.getByRole("alert");
  await alert.waitFor();
  const text = (await alert.textContent()) ?? "";
  // Still on the form, with the fields kept.
  assert.equal(await page.getByLabel("Email", { exact: true }).inputValue(), "student@example.test");
  await context.close();
  return text;
}

const checks = [];
try {
  const signIn = [
    ["wrong password", json(401, { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }), SIGN_IN_MESSAGES.credentials.text],
    ["unknown email, same reply as a wrong password", json(401, { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }), SIGN_IN_MESSAGES.credentials.text],
    ["rate limited", json(429, { message: "Too many requests. Please try again later." }), SIGN_IN_MESSAGES["rate-limited"].text],
    ["server error", json(500, { message: "Internal Server Error" }), SIGN_IN_MESSAGES.server.text],
    ["service unavailable", json(503, {}), SIGN_IN_MESSAGES.server.text],
    ["gateway timeout", json(504, {}), SIGN_IN_MESSAGES.timeout.text],
    ["offline", abort, SIGN_IN_MESSAGES.offline.text],
  ];
  for (const [name, reply, expected] of signIn) {
    assert.ok((await failure("/sign-in", "sign-in/email", reply)).includes(expected), `sign in, ${name}`);
    checks.push(`sign in ${name}`);
  }
  {
    // Unverified opens the verification notice instead of an error.
    const page = await browser.newPage();
    await page.route("**/api/auth/sign-in/email", json(403, { code: "EMAIL_NOT_VERIFIED", message: "Email not verified" }));
    await page.goto(`${origin}/sign-in`);
    await page.getByLabel("Email", { exact: true }).fill("student@example.test");
    await page.getByLabel("Password", { exact: true }).fill("synthetic-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByText("Check your email", { exact: true }).waitFor();
    assert.equal(await page.getByRole("alert").count(), 0);
    // Resending while the network is down blames the connection, not the email service.
    await page.route("**/api/auth/send-verification-email", abort);
    await page.getByRole("button", { name: "Resend verification email", exact: true }).click();
    await page.getByRole("alert").waitFor();
    const offlineText = (await page.getByRole("alert").textContent()) ?? "";
    assert.ok(offlineText.includes(VERIFICATION_MESSAGES.offline), offlineText);
    assert.doesNotMatch(offlineText, /email service/);
    await page.unroute("**/api/auth/send-verification-email");
    await page.route("**/api/auth/send-verification-email", json(500, {}));
    await page.getByRole("button", { name: "Resend verification email", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: VERIFICATION_MESSAGES.server }).waitFor();
    await page.unroute("**/api/auth/send-verification-email");
    await page.route("**/api/auth/send-verification-email", json(429, {}));
    await page.getByRole("button", { name: "Resend verification email", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: VERIFICATION_MESSAGES["rate-limited"] }).waitFor();
    await page.close();
    checks.push("sign in unverified opens the notice", "verification resend offline, 5xx and 429");
  }
  const signUp = [
    ["rate limited", json(429, { message: "Too many requests. Please try again later." }), {}, SIGN_UP_MESSAGES["rate-limited"].text],
    ["CAPTCHA rejected", json(403, { code: "VERIFICATION_FAILED", message: "Account verification could not be completed. Please try again." }), {}, SIGN_UP_MESSAGES["captcha-blocked"].text],
    ["CAPTCHA did not load", json(200, {}), { captcha: "blocked" }, SIGN_UP_MESSAGES["captcha-unavailable"].text],
    ["CAPTCHA check down on the server", json(500, { code: "CAPTCHA_UNAVAILABLE" }), {}, SIGN_UP_MESSAGES.server.text],
    ["server error", json(503, {}), {}, SIGN_UP_MESSAGES.server.text],
    ["gateway timeout", json(504, {}), {}, SIGN_UP_MESSAGES.timeout.text],
    ["offline", abort, {}, SIGN_UP_MESSAGES.offline.text],
    ["offline before the CAPTCHA loads", json(200, {}), { captcha: "blocked", offline: true }, SIGN_UP_MESSAGES.offline.text],
    ["other refusal", json(400, { code: "INVALID_EMAIL" }), {}, SIGN_UP_MESSAGES.details.text],
  ];
  for (const [name, reply, options, expected] of signUp) {
    const text = await failure("/sign-up", "sign-up/email", reply, options);
    assert.ok(text.includes(expected), `sign up, ${name}: ${text}`);
    checks.push(`sign up ${name}`);
  }
  // Sign out names its cause in words, in an alert. The top bar version must fit the 72px bar between 640 and 1023px.
  const user = { session: { id: "s", userId: "u", expiresAt: "2999-01-01T00:00:00.000Z", token: "t" }, user: { id: "u", name: "Ada", email: "student@example.test", emailVerified: true } };
  const signOut = [
    ["offline", abort, SIGN_OUT_MESSAGES.offline],
    ["rate limited", json(429, {}), SIGN_OUT_MESSAGES["rate-limited"]],
    ["gateway timeout", json(504, {}), SIGN_OUT_MESSAGES.timeout],
    ["server error", json(500, { message: "PRIVATE stack" }), SIGN_OUT_MESSAGES.server],
    ["other refusal", json(403, { code: "INVALID_ORIGIN", message: "Invalid origin" }), SIGN_OUT_MESSAGES.other],
  ];
  for (const width of [640, 768, 1024]) for (const [name, reply, expected] of signOut) {
    const context = await browser.newContext({ viewport: { width, height: 600 } });
    const page = await context.newPage();
    await page.route("**/api/auth/get-session**", json(200, user));
    await page.route("**/api/auth/sign-out", reply);
    await page.goto(`${origin}/account-nav?narrow=1`);
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    const alert = page.getByRole("alert");
    await alert.waitFor();
    const text = (await alert.textContent()) ?? "";
    assert.equal(text, expected, `sign out ${name} at ${width}px`);
    assert.doesNotMatch(text, /Failed to fetch|PRIVATE|Invalid origin|Sign out failed\. Try again\./);
    await page.getByRole("button", { name: "Retry sign out", exact: true }).waitFor();
    const box = await alert.boundingBox();
    assert.ok(box && box.height <= 56, `sign out ${name} at ${width}px is at most three lines: ${box?.height}`);
    const bar = await page.locator("header").boundingBox();
    assert.equal(bar?.height, 72, `the bar keeps its height at ${width}px`);
    await context.close();
    checks.push(`sign out ${name} at ${width}px`);
  }
  console.log(`PASS auth errors: ${checks.length} causes, each with its own words in an alert. ${checks.join(", ")}.`);
} finally {
  await browser.close();
  server.close();
}
