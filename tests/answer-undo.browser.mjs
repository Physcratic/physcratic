// A student answer box on an archive problem, in real Chromium at 375 and 1440: type mu, it becomes the Greek letter,
// Backspace right after gives m and u, and the answer that is posted for checking is the letters. Plain Backspace is unchanged.
//   BROWSER_TEST_ORIGIN=http://127.0.0.1:3100 PROBLEM=apho-2012-t1 node tests/answer-undo.browser.mjs
// The check request is answered by the test (no grading, no database): the point is what the box sends.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
const require = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : createRequire(import.meta.url);
const { chromium } = require("playwright");
const origin = process.env.BROWSER_TEST_ORIGIN || "http://127.0.0.1:3100";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(origin).hostname));
const problem = process.env.PROBLEM || "apho-2012-t1";
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
let checks = 0;
const ok = (c, m) => { checks++; assert.ok(c, m); };
for (const width of [375, 1440]) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  const posted = [];
  await page.route("**/api/archive-grade", (route) => { posted.push(route.request().postDataJSON()); route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"test"}' }); });
  await page.route("**/api/practice-checks", (route) => { posted.push(route.request().postDataJSON()); route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"test"}' }); });
  await page.goto(`${origin}/dashboard/problems/${problem}`, { waitUntil: "networkidle" });
  // The editor loads when its answer box comes near the screen, so go to the box first, as a reader would.
  await page.locator("[data-field]").first().scrollIntoViewIfNeeded();
  const field = page.locator("math-field").first();
  await field.waitFor({ timeout: 20000 });
  const value = () => field.evaluate((el) => el.value);
  await field.click();
  await page.keyboard.type("mu");
  await page.waitForTimeout(300);
  ok(/\\mu/.test(await value()), `${width}: mu became the Greek letter (${await value()})`);
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(200);
  ok((await value()) === "mu", `${width}: Backspace gave m and u (${await value()})`);
  await page.waitForTimeout(800);
  ok((await value()) === "mu", `${width}: the spot does not convert again (${await value()})`);
  await page.keyboard.press("Backspace");
  ok((await value()) === "m", `${width}: the second Backspace is an ordinary delete (${await value()})`);
  await page.keyboard.type("u");
  await page.waitForTimeout(200);
  ok(/\\mu/.test(await value()) || (await value()) === "mu", `${width}: typing goes on (${await value()})`);
  // Plain Backspace with nothing converted just before it.
  await field.evaluate((el) => { el.value = "x+1"; });
  await field.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Backspace");
  ok((await value()) === "x+", `${width}: plain Backspace deletes one character (${await value()})`);
  // Convert, undo, then submit: what is checked is the letters.
  await field.evaluate((el) => { el.value = ""; });
  await field.click();
  await page.keyboard.type("mu");
  await page.waitForTimeout(300);
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(300);
  await page.locator("form button[type=submit], button:has-text('Check')").first().click();
  await page.waitForTimeout(1200);
  ok(posted.length > 0, `${width}: a check was sent`);
  const body = JSON.stringify(posted.at(-1));
  ok(/"latex":"mu"/.test(body) && !/mu\\|\\\\mu/.test(body.replace('"latex":"mu"', "")), `${width}: the posted answer is the letters mu (${body.slice(0, 160)})`);
  await context.close();
}
await browser.close();
console.log(`answer-undo: ${checks} checks passed`);
