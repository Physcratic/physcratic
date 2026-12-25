// The What's new pop up, its dot and /changelog, in real Chromium against a local production build with no database.
//   BROWSER_TEST_ORIGIN=http://127.0.0.1:3100 node --import tsx tests/changelog.browser.mjs   (AUTHORING_BROWSER_TOOLS, CHROMIUM_PATH optional)
// - Who sees it: not on a first visit (nor on its second page), a returning visitor once, a signed-in visitor, nobody with storage blocked.
// - Where: the Lobby, Learn and the problem lists. Not on a problem, in Studio or on an auth page.
// - Phone sheet and desktop panel: place, focus in and back, Esc, Close, Got it, 44px targets, all text at 4.5 to 1 in seven themes,
//   light and dark, with axe. - The snow falls, then ends, and is off with reduced motion or Effects Off, and never runs with the Christmas theme's page snow. - The dot, and every release on /changelog.
// BROWSER_SCREENSHOTS=<folder> saves the sheet and the panel in each theme.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import changelog from "../lib/changelog.ts";
import text from "../lib/changelog-text.ts";

const { releases } = changelog, { plainNote } = text;
const require = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : createRequire(import.meta.url);
const { chromium } = require("playwright");
let Axe;
try { const mod = require("@axe-core/playwright"); Axe = mod.default ?? mod.AxeBuilder; } catch { Axe = null; }
const origin = process.env.BROWSER_TEST_ORIGIN || "http://127.0.0.1:3100";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(origin).hostname));
const shots = process.env.BROWSER_SCREENSHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
let checks = 0;
const failures = [];
const ok = (condition, message) => { checks++; if (!condition) failures.push(message); };
const latest = releases[0];
const SEEN = "physcratic.changelog.seen";
const phone = { width: 390, height: 844 }, desktop = { width: 1280, height: 900 };
const returning = { theme: "light", "physcratic.tour.welcome.v1": "seen" };
const now = new Date().toISOString();
const session = { session: { id: "s", userId: "u", expiresAt: new Date(Date.now() + 864e5).toISOString(), token: "t" }, user: { id: "u", name: "Test Student", email: "student@example.test", emailVerified: false, createdAt: now, updatedAt: now } };

/** A fresh browser. `keys` are in its storage before its first page, once, so what the site writes later is kept. */
async function open({ viewport = desktop, keys = {}, signedIn = false, blocked = false, automated = false, ...options } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion: "reduce", ...options });
  await context.route("**/*", (route) => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
  await context.route("**/api/auth/get-session**", (route) => route.fulfill({ json: signedIn ? session : null }));
  if (!automated) await context.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  if (blocked) await context.addInitScript(() => Object.defineProperty(window, "localStorage", { get() { throw new DOMException("denied", "SecurityError"); } }));
  const page = await context.newPage();
  page.on("pageerror", (error) => failures.push(`page error on ${page.url()}: ${error.message.slice(0, 120)}`));
  if (Object.keys(keys).length) {
    await page.goto(`${origin}/icon-32.png`);
    await page.evaluate((entries) => { for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value); }, keys);
  }
  return { context, page };
}
const panel = (page) => page.locator("[data-changelog-panel]");
const shows = (page) => panel(page).waitFor({ timeout: 6000 }).then(() => true, () => false);
/** It opens 0.9 seconds after the page loads, so two and a half seconds of nothing is a no. */
async function quiet(page, path) {
  await page.goto(origin + path, { waitUntil: "load" });
  await page.waitForTimeout(2500);
  return (await panel(page).count()) === 0;
}
const seen = (page) => page.evaluate((key) => localStorage.getItem(key), SEEN);
const focusInTitle = (page) => page.evaluate(() => document.activeElement?.matches("[data-changelog-panel] h2") ?? false);

/** Focus moves back a moment after the panel has left the page. */
const focusReaches = (page, selector) => page.waitForFunction((wanted) => document.activeElement?.matches(wanted), selector, { timeout: 3000 }).then(() => true, () => false);

/** The lowest text contrast and the smallest control inside `selector`. */
function measure(selector) {
  const parse = (value) => { const m = value.match(/[\d.]+/g).map(Number); return { c: m.slice(0, 3), a: m[3] ?? 1 }; };
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const root = document.querySelector(selector);
  const behind = (el) => { for (let n = el; n; n = n.parentElement) { const bg = parse(getComputedStyle(n).backgroundColor); if (bg.a === 1) return bg.c; } return [255, 255, 255]; };
  let text = 99, words = "";
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim()) continue;
    const value = ratio(parse(getComputedStyle(node.parentElement).color).c, behind(node.parentElement));
    if (value < text) { text = value; words = node.textContent.slice(0, 30); }
  }
  const small = [...root.querySelectorAll("a, button")].filter((el) => getComputedStyle(el).display !== "inline").map((el) => ({ name: el.getAttribute("aria-label") || el.textContent.trim(), box: el.getBoundingClientRect() })).filter(({ box }) => box.width < 44 || box.height < 44).map(({ name }) => name);
  return { text, words, small };
}

const scenarios = {
  async "first visit"() {
    const { context, page } = await open();
    ok(await quiet(page, "/"), "first visit: nothing on the Lobby");
    ok(await quiet(page, "/problems"), "first visit: nothing on its second page");
    // The Welcome tour starts here and writes its own key. With the tour over, the visit is still the first one.
    ok(await quiet(page, "/dashboard"), "first visit: nothing while the Welcome tour runs");
    ok(await page.locator("[data-tour-card]").count() === 1, "first visit: the Welcome tour runs");
    await page.keyboard.press("Escape");
    ok(await quiet(page, "/dashboard"), "first visit: nothing after the tour");
    ok(await seen(page) === null, "first visit: the release is not marked as seen");
    await page.close();
    const later = await context.newPage();
    await later.goto(`${origin}/learn`);
    ok(await shows(later), "the visit after the first one shows it");
    await context.close();
  },
  async "first visit with a full session store"() {
    const { context, page } = await open();
    await context.addInitScript(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (this === sessionStorage && key === "physcratic.first-visit") throw new DOMException("full", "QuotaExceededError");
        return write.call(this, key, value);
      };
    });
    ok(await quiet(page, "/learn"), "full tab storage: quiet on arrival");
    ok(await quiet(page, "/problems"), "full tab storage: quiet on page two");
    ok(await seen(page) === null, "full tab storage: still unseen");
    await context.close();
  },
  async "signed in without keys, and blocked storage"() {
    const member = await open({ signedIn: true });
    await member.page.goto(`${origin}/learn`);
    ok(await shows(member.page), "signed in on a new browser: shows");
    await member.context.close();
    const shut = await open({ signedIn: true, blocked: true });
    ok(await quiet(shut.page, "/learn"), "blocked storage: stays closed");
    ok(await shut.page.locator("[data-changelog-dot]").count() === 0, "blocked storage: no dot");
    await shut.context.close();
  },
  async "where it stays away"() {
    const { context } = await open({ keys: returning });
    await Promise.all(["/dashboard/problems/arena-a-lamp-under-a-raft", "/dashboard/author", "/sign-in", "/sign-up", "/settings", "/guides", "/dashboard?view=contests"].map(async (path) => {
      const page = await context.newPage();
      ok(await quiet(page, path), `${path}: stays away`);
      ok(await seen(page) === null, `${path}: still unseen`);
      await page.close();
    }));
    await context.close();
    const robot = await open({ keys: returning, automated: true });
    ok(await quiet(robot.page, "/learn"), "browser automation: does not open by itself");
    await robot.context.close();
  },
  async "where it shows, once"() {
    await Promise.all(["/", "/dashboard", "/dashboard?view=problems", "/learn", "/problems", "/problems/archive", "/problems/topics/mechanics"].map(async (path) => {
      const { context, page } = await open({ keys: returning });
      await page.goto(origin + path);
      ok(await shows(page), `${path}: shows`);
      ok(await seen(page) === latest.id, `${path}: remembered as soon as it shows`);
      ok(await quiet(page, path), `${path}: not again after a reload`);
      await context.close();
    }));
    const older = await open({ keys: { [SEEN]: "2020-01-01" } });
    await older.page.goto(`${origin}/learn`);
    ok(await shows(older.page), "someone who saw an older release sees this one");
    await older.context.close();
  },
  async "desktop panel"() {
    const { context, page } = await open({ keys: returning });
    await page.goto(`${origin}/`);
    ok(await shows(page), "panel: shows");
    ok(await focusInTitle(page), "panel: focus moves to its title");
    const box = await panel(page).boundingBox();
    const header = await page.locator("header").first().boundingBox();
    const gap = box.y - (header.y + header.height);
    ok(gap >= 0 && gap <= 24 && 1280 - (box.x + box.width) <= 32 && box.width <= 460, `panel: under the header on the right (${JSON.stringify(box)})`);
    ok(box.y + box.height <= 900, "panel: inside the screen");
    ok(await page.locator("[data-changelog-panel] .bg-primary").count() === 1, "panel: one accent button");
    ok((await panel(page).innerText()).includes("Got it"), "panel: Got it");
    const words = (await panel(page).innerText()).replace(/\s+/g, " ");
    for (const part of [latest.date, latest.title, latest.intro, ...latest.items, latest.outro]) ok(words.includes(plainNote(part)), `panel: has "${plainNote(part).slice(0, 40)}"`);
    await page.locator("h1").first().click();
    ok(await panel(page).count() === 1, "panel: a click on the page does not close it");
    await page.keyboard.press("Escape");
    await panel(page).waitFor({ state: "detached" });
    ok(true, "panel: Esc closes");
    await context.close();
    for (const name of ["Got it", "Close"]) {
      const next = await open({ keys: returning });
      await next.page.goto(`${origin}/learn`);
      await next.page.locator('header a[href="/learn"]').first().focus();
      ok(await shows(next.page) && await focusInTitle(next.page), `${name}: opens and takes focus`);
      await panel(next.page).getByRole("button", { name, exact: true }).click();
      await panel(next.page).waitFor({ state: "detached" });
      ok(await focusReaches(next.page, 'header a[href="/learn"]'), `${name}: focus goes back to the link that had it`);
      await next.context.close();
    }
  },
  async "phone sheet"() {
    const { context, page } = await open({ viewport: phone, hasTouch: true, isMobile: true, keys: returning });
    await page.goto(`${origin}/problems`);
    ok(await shows(page), "sheet: shows");
    ok(await focusInTitle(page), "sheet: focus moves to its title");
    const box = await panel(page).boundingBox();
    ok(box.x === 0 && box.width === 390 && Math.abs(box.y + box.height - 844) < 1 && box.y > 60, `sheet: full width at the bottom (${JSON.stringify(box)})`);
    ok(await panel(page).getByRole("button", { name: "Got it" }).isVisible(), "sheet: Got it is on screen without scrolling");
    let inside = true;
    for (let i = 0; i < 6; i++) { await page.keyboard.press("Tab"); inside &&= await page.evaluate(() => Boolean(document.activeElement?.closest("[data-changelog-panel]"))); }
    ok(inside, "sheet: Tab stays inside");
    await page.keyboard.press("Escape");
    await panel(page).waitFor({ state: "detached" });
    ok(await focusReaches(page, "#main-content"), "sheet: focus goes to the page content when nothing had it");
    ok(await page.evaluate(() => getComputedStyle(document.body).pointerEvents) !== "none", "sheet: the page takes taps again");
    await context.close();
    const link = await open({ viewport: phone, keys: returning });
    await link.page.goto(`${origin}/problems`);
    await shows(link.page);
    await panel(link.page).getByRole("link", { name: "physcratic.com/learn" }).click();
    await link.page.waitForURL(`${origin}/learn`);
    ok(await panel(link.page).count() === 0, "sheet: the Learn link closes it and opens Learn");
    await link.context.close();
  },
  async "Settings link"() {
    const at = latest.items.findIndex((item) => item.includes("New Christmas theme!"));
    if (at < 0) return;
    for (const viewport of [phone, desktop]) {
      const { context, page } = await open({ viewport, keys: returning });
      await page.goto(`${origin}/learn`);
      await shows(page);
      const item = panel(page).locator("ol > li").nth(at);
      ok(await item.locator("svg[aria-hidden=true]").count() === 1, "Christmas item: one small tree, hidden from screen readers");
      await item.getByRole("link", { name: "Settings" }).click();
      await page.waitForURL(`${origin}/settings#appearance-settings`);
      await page.locator("#appearance-settings").waitFor();
      await page.waitForTimeout(1500);
      ok(await panel(page).count() === 0, "Christmas item: the link closes the pop up");
      const box = await page.locator("#appearance-settings").boundingBox();
      ok(box.y > -10 && box.y < viewport.height / 2, `Christmas item: the link lands on Appearance at ${viewport.width}px (y ${box.y})`);
      await context.close();
    }
  },
  async "dot and /changelog"() {
    const { context, page } = await open({ keys: returning, automated: true });
    await page.goto(`${origin}/`);
    const link = page.locator("aside").getByRole("link", { name: /^What's new/ });
    await link.locator("[data-changelog-dot]").waitFor();
    ok(await link.locator("[data-changelog-dot]").isVisible(), "dot: in the sidebar while unseen");
    ok((await link.getAttribute("aria-label")) === null && (await link.innerText()).includes("not read yet"), "dot: has words for a screen reader");
    ok((await link.boundingBox()).height >= 44, "dot: the link is 44px tall");
    await link.click();
    await page.waitForURL(`${origin}/changelog`);
    ok(await page.getByRole("heading", { level: 1, name: "Changelog" }).isVisible(), "/changelog: heading");
    ok(await page.locator("main article").count() === releases.length, "/changelog: every release");
    const words = (await page.locator("main").innerText()).replace(/\s+/g, " ");
    for (const release of releases) for (const part of [release.date, release.title, release.intro, ...release.items, release.outro]) ok(words.includes(plainNote(part)), `/changelog: has "${plainNote(part).slice(0, 40)}"`);
    await page.waitForFunction(() => !document.querySelector("[data-changelog-dot]"));
    ok(await seen(page) === latest.id, "/changelog: marks the release as seen");
    await page.goto(`${origin}/`);
    await page.waitForTimeout(500);
    ok(await page.locator("[data-changelog-dot]").count() === 0, "dot: gone after /changelog");
    await context.close();
    const small = await open({ viewport: phone, keys: returning, automated: true });
    for (const path of ["/", "/learn"]) {
      await small.page.goto(origin + path);
      await small.page.getByRole("button", { name: "Menu" }).click();
      ok(await small.page.getByRole("dialog").getByRole("link", { name: /^What's new/ }).locator("[data-changelog-dot]").isVisible(), `dot: in the phone menu on ${path}`);
    }
    await small.context.close();
    for (const width of [640, 768, 1024]) {
      const mid = await open({ viewport: { width, height: 800 }, keys: returning, automated: true });
      for (const path of ["/learn", "/changelog"]) {
        await mid.page.goto(origin + path);
        ok(await mid.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector("header nav").getBoundingClientRect().right <= innerWidth), `${path} at ${width}: the header fits`);
      }
      await mid.context.close();
    }
  },
  async snow() {
    const flakes = (page) => page.locator("[data-changelog-snow]");
    const { context, page } = await open({ keys: returning, reducedMotion: "no-preference" });
    await page.goto(`${origin}/learn`);
    await shows(page);
    ok(await flakes(page).isVisible() === (latest.accent === "snow"), "snow: only for a release that asks for it");
    if (latest.accent === "snow") {
      ok(await flakes(page).evaluate((el) => el.getAnimations({ subtree: true }).some((a) => a.playState === "running")), "snow: falls");
      await page.waitForTimeout(7500);
      ok(await flakes(page).evaluate((el) => el.getAnimations({ subtree: true }).every((a) => a.playState === "finished")), "snow: ends by itself");
    }
    await context.close();
    for (const [name, options] of [["reduced motion", { keys: returning }], ["Effects Off", { keys: { ...returning, "physcratic-effects": "off" }, reducedMotion: "no-preference" }]]) {
      const calm = await open(options);
      await calm.page.goto(`${origin}/learn`);
      ok(await shows(calm.page) && !(await flakes(calm.page).isVisible()), `snow: off with ${name}`);
      if (name === "reduced motion") ok(await panel(calm.page).evaluate((el) => getComputedStyle(el).animationName) === "none", "reduced motion: the panel does not slide");
      await calm.context.close();
    }
  },
  async "one snow layer"() {
    for (const [name, viewport] of [["sheet", phone], ["panel", desktop]]) for (const path of ["/", "/dashboard", "/learn"]) {
      const { context, page } = await open({ viewport, keys: { ...returning, "physcratic-colour": "christmas" }, reducedMotion: "no-preference" });
      // Counts the layers on screen in every frame, from before the pop up opens until after it has closed.
      await page.addInitScript(() => {
        window.__snow = { most: 0, page: false, heading: false };
        const look = () => {
          const on = [...document.querySelectorAll("[data-snow-layer], .christmas-snow, .changelog-snow")].filter((el) => getComputedStyle(el).display !== "none");
          window.__snow.most = Math.max(window.__snow.most, on.length);
          for (const el of on) window.__snow[el.dataset.snowLayer] = true;
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      const layers = () => page.evaluate(() => [...document.querySelectorAll("[data-snow-layer]")].map((el) => el.dataset.snowLayer).join());
      await page.goto(origin + path);
      ok(await shows(page), `one snow layer: ${path} ${name} shows`);
      const open_ = latest.accent === "snow" ? "heading" : "page";
      ok(await layers() === open_, `one snow layer: ${path} ${name} open has only the ${open_} snow, not ${await layers()}`);
      await page.waitForTimeout(400);
      await page.keyboard.press("Escape");
      await panel(page).waitFor({ state: "detached" });
      await page.waitForTimeout(200);
      ok(await layers() === "page", `one snow layer: ${path} ${name} closed gives the page its snow back`);
      const saw = await page.evaluate(() => window.__snow);
      ok(saw.page && saw.heading === (latest.accent === "snow"), `one snow layer: ${path} ${name} both kinds were seen, one after the other`);
      ok(saw.most === 1, `one snow layer: ${path} ${name} never two in one frame, saw ${saw.most}`);
      await context.close();
    }
  },
};
for (const colour of ["paper", "ink", "sky", "dusk", "ocean", "sand", "christmas"]) scenarios[`${colour} theme`] = async () => {
  for (const theme of ["light", "dark"]) for (const [kind, viewport] of [["sheet", phone], ["panel", desktop]]) {
    const tag = `${colour} ${theme} ${kind}`;
    const { context, page } = await open({ viewport, deviceScaleFactor: shots ? 2 : 1, reducedMotion: shots ? "no-preference" : "reduce", keys: { ...returning, theme, "physcratic-colour": colour } });
    await page.goto(`${origin}/`);
    ok(await shows(page), `${tag}: shows`);
    if (shots) await page.waitForTimeout(1600); // the panel has settled and the snow is falling
    const result = await page.evaluate(measure, "[data-changelog-panel]");
    ok(result.text >= 4.5, `${tag}: "${result.words}" is ${result.text.toFixed(2)} to 1`);
    ok(result.small.length === 0, `${tag}: under 44px: ${result.small.join(", ")}`);
    if (Axe) {
      const { violations } = await new Axe({ page }).include("[data-changelog-panel]").analyze();
      ok(violations.length === 0, `${tag}: axe ${violations.map((v) => v.id).join(", ")}`);
    }
    if (shots) await page.screenshot({ path: join(shots, `${colour}-${theme}-${kind}.png`) });
    if (kind === "panel") {
      await page.goto(`${origin}/changelog`);
      const notes = await page.evaluate(measure, "main");
      ok(notes.text >= 4.5, `${tag}: /changelog "${notes.words}" is ${notes.text.toFixed(2)} to 1`);
    }
    await context.close();
  }
};
// Four at a time. Each has its own browser context, so they share nothing.
const queue = Object.entries(scenarios);
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    try { await next[1](); } catch (error) { failures.push(`${next[0]}: ${String(error.message).split("\n")[0]}`); }
  }
}));
await browser.close();
for (const failure of failures) console.error(`FAIL ${failure}`);
console.log(`changelog: ${checks} checks, ${failures.length} failed${Axe ? "" : ", axe not available"}`);
process.exitCode = failures.length ? 1 : 0;
