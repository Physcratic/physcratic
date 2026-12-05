// Taps on the tour card on a phone while the mobile menu is open (Radix locks the page with pointer-events none on body).
// Skip tour, Next and Done must act on the card, not on the menu item or overlay behind it. Needs a dev or production server:
//   BROWSER_TEST_ORIGIN=http://127.0.0.1:3100 node tests/tour-phone-tap.browser.mjs
// Welcome tour: Next then Skip tour at 375 and 390, each with the menu open. Done only exists on the last step of the Studio tour,
// which has no menu, so it is not tapped here. tests/studio-tour.browser.mjs walks to it.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
const require = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : createRequire(import.meta.url);
const { chromium } = require("playwright");
const origin = process.env.BROWSER_TEST_ORIGIN || "http://127.0.0.1:3100";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(origin).hostname));
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
let checks = 0;
const ok = (c, m) => { checks++; assert.ok(c, m); };
const centre = (page, name) => page.evaluate((n) => {
  const b = [...document.querySelectorAll("[data-tour-card] button")].find((x) => x.textContent.trim() === n);
  const r = b.getBoundingClientRect();
  const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, onButton: b.contains(hit) };
}, name);
const title = (page) => page.locator("[data-tour-card] p[tabindex]").textContent();

for (const width of [375, 390]) {
  const context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto(`${origin}/dashboard`, { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  await page.getByText("Help", { exact: true }).first().click();
  await page.locator("[data-tour-card]").waitFor({ timeout: 8000 });
  await page.waitForTimeout(600);
  await page.locator('[data-tour="nav-open"]').tap(); // the menu opens over the page while the tour runs
  await page.locator('[role=dialog]:not([data-tour-card])').waitFor();
  await page.waitForTimeout(500);
  const first = await title(page);
  for (const name of ["Next", "Skip tour"]) {
    const where = await centre(page, name);
    ok(where.onButton, `${width}: the point under ${name} is the button, not the menu behind it`);
    await page.touchscreen.tap(where.x, where.y);
    await page.waitForTimeout(900);
    ok(new URL(page.url()).pathname === "/dashboard", `${width}: tapping ${name} did not navigate (${page.url()})`);
    if (name === "Next") {
      ok(await page.locator("[data-tour-card]").count() === 1 && (await title(page)) !== first, `${width}: Next moved to the next step`);
      if (!(await page.locator('[role=dialog]:not([data-tour-card])').count())) await page.locator('[data-tour="nav-open"]').tap().catch(() => {});
      await page.waitForTimeout(500);
    } else ok(await page.locator("[data-tour-card]").count() === 0, `${width}: Skip tour ended the tour`);
  }
  await context.close();
}
await browser.close();
console.log(`tour-phone-tap: ${checks} checks passed`);
