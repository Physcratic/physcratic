// The top bar at tablet widths, and the small UI follow-ups that go with it, in real Chromium against a local production build
// with no database. Session replies are faked with page.route, so each account state is shown: signed out, signed in, and a
// session check that failed ("Account didn't load." and Retry).
// - Top bar: on the home page, the library, the archive and a topic page, at 375, 640, 768, 1023 and 1440, light and dark, in
//   every account state: nothing scrolls sideways, the bar is no wider than the window, the breadcrumb is never under the
//   buttons, no top bar control overlaps another (768), no label is cut short with an ellipsis (also 900 and 1040), every control is
//   at least 44px tall and wide, and a failed check still shows its message and a Retry account button
//   (an icon button with that name between 640 and 1023px, where the breadcrumb steps aside).
// - Arena problem page: no Equation calculator (removed 18 December 2026) and nothing scrolls sideways.
// - A unit written in LaTeX shows its symbol (kΩ, not k\Omega). Typing asinh and asin in an answer box gives one function.
// Run: BROWSER_TEST_ORIGIN=http://127.0.0.1:3100 node tests/header-tablet.browser.mjs   (AUTHORING_BROWSER_TOOLS, CHROMIUM_PATH optional)
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : createRequire(import.meta.url);
const { chromium } = require("playwright");
const origin = process.env.BROWSER_TEST_ORIGIN || "http://127.0.0.1:3000";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(origin).hostname));
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
let checks = 0;
const failures = [];
const ok = (condition, message) => { checks++; if (!condition) failures.push(message); };

const now = new Date().toISOString();
const session = { session: { id: "s", userId: "u", expiresAt: new Date(Date.now() + 864e5).toISOString(), token: "t" }, user: { id: "u", name: "Test Student", email: "student@example.test", emailVerified: true, createdAt: now, updatedAt: now } };
const states = {
  "signed out": (route) => route.fulfill({ json: null }),
  "signed in": (route) => route.fulfill({ json: session }),
  "check failed": (route) => route.fulfill({ status: 503, json: { error: "Synthetic unavailable" } }),
};
const pages = ["/", "/problems", "/problems/archive", "/problems/topics/mechanics"];

async function newPage(width, theme, handler) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme });
  await context.route("**/*", (route) => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
  await context.route("**/api/auth/get-session**", handler);
  await context.addInitScript((t) => addEventListener("DOMContentLoaded", () => document.documentElement.classList.toggle("dark", t === "dark")), theme);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { context, page, errors };
}

function measureHeader() {
  const header = document.querySelector("header");
  const right = header.lastElementChild.getBoundingClientRect();
  const nav = header.querySelector('nav[aria-label="Breadcrumb"]');
  const crumbs = nav && nav.getClientRects().length ? [...nav.querySelectorAll("a, span")].filter((e) => e.getClientRects().length) : [];
  const controls = [...header.querySelectorAll("a, button")].filter((e) => e.getClientRects().length);
  const status = [...header.querySelectorAll('[role="status"]')].find((e) => e.textContent.includes("Account didn’t load."));
  return {
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    header: header.scrollWidth - document.documentElement.clientWidth,
    under: crumbs.length ? Math.max(...crumbs.map((e) => e.getBoundingClientRect().right)) - right.left : -1,
    short: controls.map((e) => ({ name: e.getAttribute("aria-label") || e.textContent.trim(), h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width })).filter((c) => c.h < 44 || c.w < 44),
    cut: [...header.querySelectorAll("a, button, span, p")].filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== "visible").map((e) => e.textContent.trim()),
    overlap: (() => {
      const boxes = controls.map((e) => ({ name: e.getAttribute("aria-label") || e.textContent.trim(), r: e.getBoundingClientRect() }));
      const hit = [];
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].r, b = boxes[j].r;
        if (a.right - b.left > 1 && b.right - a.left > 1 && a.bottom - b.top > 1 && b.bottom - a.top > 1) hit.push(`${boxes[i].name} and ${boxes[j].name}`);
      }
      return hit;
    })(),
    message: status ? { visible: status.getClientRects().length > 0 && !status.classList.contains("sr-only"), lines: Math.round(status.getBoundingClientRect().height / parseFloat(getComputedStyle(status).lineHeight)) } : null,
  };
}

const widest = {};
try {
  // The top bar.
  for (const [state, handler] of Object.entries(states)) {
    for (const width of [375, 640, 768, 900, 1023, 1040, 1440]) {
      for (const theme of ["light", "dark"]) {
        const { context, page, errors } = await newPage(width, theme, handler);
        for (const path of pages) {
          const where = `${state} ${width} ${theme} ${path}`;
          await page.goto(origin + path, { waitUntil: "networkidle" });
          if (state === "check failed" && width >= 640) await page.getByRole("button", { name: "Retry account" }).waitFor();
          const m = await page.evaluate(measureHeader);
          widest[`${state} ${width}`] = Math.max(widest[`${state} ${width}`] ?? 0, width + m.sideways);
          ok(m.sideways <= 0, `${where}: the page scrolls sideways by ${m.sideways}px`);
          ok(m.header <= 0, `${where}: the top bar is ${m.header}px wider than the window`);
          ok(m.under <= 0, `${where}: the breadcrumb runs ${m.under}px under the buttons`);
          ok(m.short.length === 0, `${where}: controls under 44px tall or wide ${JSON.stringify(m.short)}`);
          ok(m.overlap.length === 0, `${where}: top bar controls overlap ${JSON.stringify(m.overlap)}`);
          ok(m.cut.length === 0, `${where}: a label is cut short ${JSON.stringify(m.cut)}`);
          if (state === "check failed" && width >= 640) {
            ok(m.message?.visible, `${where}: the failed check shows its message, not only a button`);
            if (width >= 1024) ok(m.message?.lines === 1, `${where}: on a desktop the message stays on one line`);
            const retry = page.getByRole("button", { name: "Retry account" });
            ok((await retry.count()) === 1 && (await retry.isVisible()), `${where}: one visible Retry account button`);
            const text = (await retry.innerText()).trim();
            const box = await retry.boundingBox();
            if (width >= 1024) ok(text === "Retry account", `${where}: the button reads Retry account (${JSON.stringify(text)})`);
            else ok(text === "" && (await retry.locator("svg").count()) === 1 && box.width >= 44 && box.height >= 44, `${where}: a 44 by 44 icon button named Retry account (${JSON.stringify(text)}, ${box.width} by ${box.height})`);
          }
        }
        ok(errors.length === 0, `${state} ${width} ${theme}: page errors ${errors.join(" | ")}`);
        await context.close();
      }
    }
  }

  // The calculator was removed from every problem page (owner decision, 18 December 2026), and nothing scrolls sideways.
  for (const width of [375, 768, 1440]) {
    for (const theme of ["light", "dark"]) {
      const where = `problem page ${width} ${theme}`;
      const { context, page } = await newPage(width, theme, states["signed out"]);
      await page.goto(`${origin}/dashboard/problems/arena-a-grin-and-a-wiggle`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Check answer", exact: true }).waitFor();
      ok(await page.getByText("Equation calculator", { exact: true }).count() === 0, `${where}: no Equation calculator`);
      ok(await page.getByRole("button", { name: "Calculate", exact: true }).count() === 0, `${where}: no Calculate button`);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      ok(sideways <= 0, `${where}: the page scrolls sideways by ${sideways}px`);
      await context.close();
    }
  }

  // A LaTeX unit shows its symbol.
  {
    const { context, page } = await newPage(1440, "dark", states["signed out"]);
    await page.goto(`${origin}/dashboard/problems/arena-the-loading-voltmeter`, { waitUntil: "networkidle" });
    await page.locator("#step-answer").waitFor();
    const answers = await page.locator("#step-answer").innerText();
    ok(answers.includes("kΩ"), "voltmeter: the unit shows as kΩ");
    ok(!answers.includes("\\Omega"), "voltmeter: no raw \\Omega");
    await context.close();
  }

  // Typing a short inverse name in an answer box gives one function, not a letter times a function.
  for (const [typed, expected] of [["asinh", /^\\operatorname\{(\\mathrm\{)?asinh\}?\}\\left\(x\\right\)$/], ["asin", /^\\arcsin\\left\(x\\right\)$/], ["sinh", /^\\sinh\\left\(x\\right\)$/]]) {
    const { context, page } = await newPage(1440, "light", states["signed out"]);
    await page.goto(`${origin}/dashboard/problems/arena-a-grin-and-a-wiggle`);
    const field = page.locator("#step-answer math-field").first();
    await field.waitFor({ timeout: 30000 });
    await field.scrollIntoViewIfNeeded();
    await field.click();
    await page.waitForTimeout(700);
    await page.keyboard.type(`${typed}(x)`, { delay: 35 });
    await page.waitForTimeout(300);
    const value = await field.evaluate((el) => el.value);
    ok(expected.test(value), `typing ${typed}(x) gives ${value}`);
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(`widest page per state and width: ${JSON.stringify(widest)}`);
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`header and UI follow-ups: ${checks} checks passed`);
