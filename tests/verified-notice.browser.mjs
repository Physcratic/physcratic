// The sign-in page after a verification link, in real Chromium at 375, 768 and 1440, light and dark, in every colour theme:
// (links inside a sentence are left to the sweep) the green notice has an icon, its text and role=status, text contrast is at least 4.5:1, it sits on the form's left edge
// with 24px below it, nothing scrolls sideways, axe is clean, and the sign-in form still submits. A failed link shows its
// own message and its button opens the verification email form. Auth replies are faked with page.route. No database or provider.
// Run: node --import tsx tests/verified-notice.browser.mjs   (AUTHORING_BROWSER_TOOLS and CHROMIUM_PATH optional)
import axeSettle from "./axe-settle.cjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFile, mkdtemp } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, basename } from "node:path";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const tools = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : require;
const { chromium } = tools("playwright");
const { default: AxeBuilder } = tools("@axe-core/playwright");
axeSettle.settleAxeBuilder(AxeBuilder);
const { build } = createRequire(require.resolve("tsx"))("esbuild");
const temp = await mkdtemp(join(tmpdir(), "physcratic-verified-notice-"));
await build({ entryPoints: ["tests/auth-spacing-harness.tsx"], outfile: join(temp, "bundle.js"), bundle: true, platform: "browser", jsx: "automatic", alias: { "@": process.cwd() }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "silent" });
execFileSync("node_modules/.bin/tailwindcss", ["-i", "app/globals.css", "-o", join(temp, "style.css")], { stdio: "pipe" });
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  if (path === "/bundle.js" || path === "/style.css") { res.setHeader("Content-Type", path.endsWith("js") ? "application/javascript" : "text/css"); return res.end(await readFile(join(temp, basename(path)))); }
  if (path.startsWith("/api/")) { res.setHeader("Content-Type", "application/json"); return res.end("null"); }
  res.setHeader("Content-Type", "text/html");
  res.end('<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Verified notice</title><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), headless: true, args: ["--no-sandbox"] });
const SUCCESS = "Email verified. You can now sign in with your credentials.";

async function open(path, { width, theme, colour = "ink" }) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme });
  await context.addInitScript(([t, c]) => addEventListener("DOMContentLoaded", () => { document.documentElement.classList.toggle("dark", t === "dark"); document.documentElement.dataset.colour = c; }), [theme, colour]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin + path);
  await page.locator("form#account-form").waitFor();
  return { context, page, errors };
}

/** Contrast of an element's text colour and its icon colour against the notice's own background, from computed styles. */
function measure() {
  const parse = (c) => { const ctx = document.createElement("canvas").getContext("2d"); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(parse(a)), lum(parse(b))].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const box = document.querySelector("[data-verified-notice]");
  const icon = box.querySelector("svg"), text = box.querySelector("p");
  const bg = getComputedStyle(box).backgroundColor;
  const form = document.getElementById("account-form").getBoundingClientRect(), r = box.getBoundingClientRect();
  const firstField = document.querySelector('#account-form [data-slot="field"]').getBoundingClientRect();
  const style = getComputedStyle(box);
  return {
    text: ratio(getComputedStyle(text).color, bg), icon: ratio(getComputedStyle(icon).color, bg),
    leftEdge: r.left - form.left, rightEdge: form.right - r.right, below: firstField.top - r.bottom,
    padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(parseFloat), radius: parseFloat(style.borderTopLeftRadius),
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    inputFont: parseFloat(getComputedStyle(document.getElementById("account-email")).fontSize),
    // The icon sits 4px down (mt-1, on the 4px scale), so its centre is within 1px of the first line's centre.
    iconTop: icon.getBoundingClientRect().top - text.getBoundingClientRect().top,
    iconOffset: (icon.getBoundingClientRect().top + icon.getBoundingClientRect().height / 2) - (text.getBoundingClientRect().top + parseFloat(getComputedStyle(text).lineHeight) / 2),
    targets: [...document.querySelectorAll("main a, main button, main input")].filter((e) => e.offsetParent && !e.closest("p")).map((e) => ({ name: e.textContent.trim() || e.id, h: e.getBoundingClientRect().height })),
  };
}
const rows = [];
try {
  for (const width of [375, 768, 1440]) for (const theme of ["light", "dark"]) {
    const tag = `${width} ${theme}`;
    // The parameter is the only thing that shows the notice.
    { const { context, page } = await open("/sign-in", { width, theme }); assert.equal(await page.locator("[data-verified-notice]").count(), 0, `${tag}: no notice without verified=1`); await context.close(); }
    const { context, page, errors } = await open("/sign-in-verified", { width, theme });
    const notice = page.getByRole("status").filter({ hasText: SUCCESS });
    assert.equal(await notice.count(), 1, `${tag}: one status with the exact text`);
    assert.equal((await notice.innerText()).trim(), SUCCESS);
    assert.equal(await notice.locator("svg[aria-hidden='true']").count(), 1, `${tag}: the notice has an icon`);
    const m = await page.evaluate(measure);
    assert.ok(m.text >= 4.5, `${tag}: text contrast ${m.text.toFixed(2)}`);
    assert.ok(m.icon >= 3, `${tag}: icon contrast ${m.icon.toFixed(2)}`);
    assert.ok(Math.abs(m.leftEdge) <= 0.5 && Math.abs(m.rightEdge) <= 0.5, `${tag}: notice on the form's edges`);
    assert.ok(Math.abs(m.below - 24) <= 1, `${tag}: 24px below the notice, got ${m.below}`);
    assert.ok(m.padding.every((p) => p === 16), `${tag}: 16px padding`);
    assert.equal(m.iconTop, 4, `${tag}: the icon is 4px below the top of the text`);
    assert.ok(Math.abs(m.iconOffset) <= 1, `${tag}: the icon is centred on the first line (${m.iconOffset.toFixed(2)}px off)`);
    assert.equal(m.radius, 0, `${tag}: card radius 12 minus padding 24 is below 0, so 0`);
    assert.equal(m.sideways, 0, `${tag}: nothing scrolls sideways`);
    assert.equal(m.inputFont, 16, `${tag}: inputs stay 16px`);
    for (const t of m.targets) assert.ok(t.h >= 44, `${tag}: ${t.name} is ${t.h}px tall`);
    const violations = (await new AxeBuilder({ page }).analyze()).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }));
    assert.deepEqual(violations, [], `${tag}: axe`);
    // The form still works: it posts the typed credentials and the verified callback.
    let sent = null;
    await page.route("**/api/auth/sign-in/email", async (route) => { sent = route.request().postDataJSON(); await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ redirect: false, token: "t", user: { id: "u" } }) }); });
    await page.getByLabel("Email").fill("student@example.test");
    await page.getByLabel("Password").fill("correct horse battery");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForTimeout(300);
    assert.ok(sent, `${tag}: the form sent a sign-in request`);
    assert.equal(sent.email, "student@example.test");
    assert.equal(sent.password, "correct horse battery");
    assert.equal(sent.callbackURL, "/sign-in?verified=1&returnTo=%2Fdashboard");
    assert.deepEqual(errors, []);
    rows.push(`${tag}: text ${m.text.toFixed(2)}:1 icon ${m.icon.toFixed(2)}:1 below ${m.below} padding ${m.padding.join("/")} radius ${m.radius} sideways ${m.sideways} icon top ${m.iconTop} off centre ${m.iconOffset.toFixed(2)}`);
    await context.close();

    // A failed link: its own words in an alert with an icon, no success notice, and the button opens the resend form.
    for (const [code, title] of [["TOKEN_EXPIRED", "Verification link expired"], ["INVALID_TOKEN", "Verification link not valid"], ["USER_NOT_FOUND", "No account for this link"]]) {
      const failed = await open(`/sign-in-error/${code}`, { width, theme });
      const alert = failed.page.getByRole("alert").filter({ hasText: title });
      assert.equal(await alert.count(), 1, `${tag} ${code}: the alert`);
      assert.equal(await alert.locator("svg[aria-hidden='true']").count(), 1, `${tag} ${code}: an icon`);
      assert.equal(await failed.page.locator("[data-verified-notice]").count(), 0, `${tag} ${code}: no success notice`);
      assert.equal(await failed.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `${tag} ${code}: nothing scrolls sideways`);
      const action = alert.getByRole(code === "USER_NOT_FOUND" ? "link" : "button");
      assert.ok((await action.boundingBox()).height >= 44, `${tag} ${code}: the action is 44px tall`);
      const v = (await new AxeBuilder({ page: failed.page }).analyze()).violations.map((x) => ({ id: x.id, nodes: x.nodes.map((n) => n.target) }));
      assert.deepEqual(v, [], `${tag} ${code}: axe`);
      if (code === "USER_NOT_FOUND") assert.equal(await action.getAttribute("href"), "/sign-up?returnTo=%2Fdashboard");
      else { await action.click(); await failed.page.locator("form#resend-verification").waitFor(); }
      assert.deepEqual(failed.errors, []);
      await failed.context.close();
    }
  }
  // Text contrast in every colour theme, light and dark.
  for (const colour of ["ink", "paper", "sky", "dusk", "ocean", "sand", "christmas"]) for (const theme of ["light", "dark"]) {
    const { context, page } = await open("/sign-in-verified", { width: 375, theme, colour });
    const m = await page.evaluate(measure);
    assert.ok(m.text >= 4.5, `${colour} ${theme}: text contrast ${m.text.toFixed(2)}`);
    assert.ok(m.icon >= 3, `${colour} ${theme}: icon contrast ${m.icon.toFixed(2)}`);
    rows.push(`${colour} ${theme}: text ${m.text.toFixed(2)}:1 icon ${m.icon.toFixed(2)}:1`);
    await context.close();
  }
  console.log(rows.join("\n"));
  console.log("PASS verified notice: exact text with an icon and role=status, 4.5:1 text in every theme, 24px below, form edge, no sideways scroll, 44px targets, 16px inputs, axe clean, the form still submits, each failed link has its own message and next step, the icon 4px down and centred on the first line, at 375, 768 and 1440 in light and dark.");
} finally {
  await browser.close();
  server.close();
}
