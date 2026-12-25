// The Colour and Effects groups of Appearance in real Chromium. Checks the theme is on the page before first paint, an unknown stored value shows Ocean,
// the choice is kept on this device only and survives a reload, it works with Light and Dark, each preview shows its own theme, and axe is clean.
// Christmas is the default until the end of 6 January 2027, checked with a set clock.
// Effects: Subtle is the default, the choice survives a reload, and Off leaves a flat tinted tour card with no gradient and no glow.
// Run: node --import tsx tests/colour-themes.browser.mjs   (AUTHORING_BROWSER_TOOLS and CHROMIUM_PATH optional)
import axeSettle from "./axe-settle.cjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, basename } from "node:path";
import { tmpdir } from "node:os";
import { colourOptions, colourStorageKey } from "../lib/colour-theme.ts";
import { effectsStorageKey } from "../lib/effects-setting.ts";
const themes = colourOptions.map((o) => o.value);
const label = (c) => c[0].toUpperCase() + c.slice(1);
const require = createRequire(import.meta.url);
const browserTools = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : require;
const { chromium } = browserTools("playwright");
const { default: AxeBuilder } = browserTools("@axe-core/playwright");
axeSettle.settleAxeBuilder(AxeBuilder);
const { build } = createRequire(require.resolve("tsx"))("esbuild");
const temp = await mkdtemp(join(tmpdir(), "physcratic-colour-themes-"));
let browser, server;
try {
  await build({
    entryPoints: ["tests/colour-themes-harness.tsx"], outfile: join(temp, "bundle.js"), bundle: true, platform: "browser", jsx: "automatic",
    alias: { "@": process.cwd() }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "silent",
  });
  execFileSync("node_modules/.bin/tailwindcss", ["-i", "app/globals.css", "-o", join(temp, "style.css")], { stdio: "pipe" });
  server = createServer(async (req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    if (path === "/bundle.js" || path === "/style.css") {
      res.setHeader("Content-Type", path.endsWith("js") ? "application/javascript" : "text/css");
      return res.end(await readFile(join(temp, basename(path))));
    }
    if (path === "/colour-theme.js") { res.setHeader("Content-Type", "application/javascript"); return res.end(await readFile("public/colour-theme.js")); }
    if (/^\/christmas\/[\w-]+\.svg$/.test(path)) { res.setHeader("Content-Type", "image/svg+xml"); return res.end(await readFile(join("public", path))); }
    res.setHeader("Content-Type", "text/html");
    // The stylesheet and the colour script are in the head, as in the app. The second script records what the page looked like at that moment.
    res.end(`<!doctype html><html lang="en" class="bg-background"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Colour themes test</title><link rel="stylesheet" href="/style.css"><script src="/colour-theme.js"></script><script>window.__first={colour:document.documentElement.getAttribute("data-colour"),effects:document.documentElement.getAttribute("data-effects"),primary:getComputedStyle(document.documentElement).getPropertyValue("--primary").trim()}</script></head><body class="bg-background text-foreground"><div id="root"></div><script src="/bundle.js"></script></body></html>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ["--no-sandbox"] });
  const errors = [];
  const shots = process.env.COLOUR_SHOTS;
  if (shots) await mkdir(shots, { recursive: true });
  const primaryOf = (page, colour, dark) => page.evaluate(([c, d]) => {
    const probe = document.createElement("div"); probe.setAttribute("data-colour", c);
    if (d) document.documentElement.classList.add("dark");
    document.body.append(probe); const v = getComputedStyle(probe).getPropertyValue("--primary").trim(); probe.remove(); return v;
  }, [colour, dark]);
  // Local times. The usual default is tested after the Christmas default has ended, so the result does not depend on the day it runs.
  const inSeason = new Date(2026, 11, 26, 12), lastMoment = new Date(2027, 0, 6, 23, 59, 59), afterSeason = new Date(2027, 0, 7);
  const open = async (stored, width = 1000, scheme = "light", { effects, reducedMotion, now = afterSeason } = {}) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, reducedMotion: reducedMotion ? "reduce" : "no-preference" });
    if (stored !== undefined) await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [colourStorageKey, stored]);
    if (effects !== undefined) await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [effectsStorageKey, effects]);
    await context.clock.setFixedTime(now);
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin);
    await page.getByRole("heading", { name: "Appearance" }).waitFor();
    return { context, page };
  };

  // First paint: the colour is on the page by the time the head script has run, before any of the app code.
  const expected = {};
  {
    const { context, page } = await open();
    for (const c of themes) expected[c] = await primaryOf(page, c, false);
    assert.equal(new Set(Object.values(expected)).size, themes.length, "every theme has its own main action");
    await context.close();
  }
  for (const [stored, shown] of [[undefined, "ocean"], ["ink", "ink"], ["paper", "paper"], ["sky", "sky"], ["dusk", "dusk"], ["ocean", "ocean"], ["sand", "sand"], ["christmas", "christmas"], ["neon", "ocean"], ["", "ocean"], ["PAPER", "ocean"]]) {
    const { context, page } = await open(stored);
    const first = await page.evaluate(() => window.__first);
    assert.equal(first.colour, shown, `stored ${JSON.stringify(stored)} is on the page before first paint as ${shown}`);
    assert.equal(first.primary, expected[shown], `stored ${JSON.stringify(stored)} already uses the ${shown} main action at that moment`);
    assert.equal(await page.getByRole("radio", { name: new RegExp(`^${shown}$`, "i") }).isChecked(), true, `the ${shown} radio is checked`);
    await context.close();
  }

  // The Christmas default: shown to anyone without a choice until the end of 6 January 2027, never saved by itself, and never over a choice.
  for (const [now, shown] of [[inSeason, "christmas"], [lastMoment, "christmas"], [afterSeason, "ocean"]]) {
    for (const stored of [undefined, "neon", ...themes]) {
      const want = themes.includes(stored) ? stored : shown;
      const { context, page } = await open(stored, 1000, "light", { now });
      assert.equal(await page.evaluate(() => window.__first.colour), want, `${now.toDateString()} stored ${stored}: before first paint`);
      assert.equal(await page.getByRole("radio", { name: label(want), exact: true }).isChecked(), true);
      assert.equal(await page.evaluate((k) => localStorage.getItem(k), colourStorageKey), stored ?? null, "the default is never saved");
      await context.close();
    }
  }
  // Picking the default itself is a choice, so it is still there after the season. So is any other pick.
  for (const pick of ["christmas", "ocean"]) {
    const { context, page } = await open(undefined, 1000, "light", { now: inSeason });
    await page.getByRole("radio", { name: label(pick), exact: true }).click();
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), colourStorageKey), pick);
    await page.clock.setFixedTime(afterSeason);
    await page.reload();
    assert.equal(await page.evaluate(() => window.__first.colour), pick, `${pick} picked in the season is kept after it`);
    await context.close();
  }

  // Choosing a colour applies at once, stays on this device, survives a reload and works with Light and Dark.
  for (const scheme of ["light", "dark"]) {
    const { context, page } = await open(undefined, 1000, scheme);
    if (scheme === "dark") await page.getByRole("radio", { name: "Dark" }).check();
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("dark")), scheme === "dark");
    for (const c of [...themes.filter((t) => t !== "ink"), "ink"]) {
      await page.getByRole("radio", { name: label(c), exact: true }).check();
      assert.equal(await page.evaluate(() => document.documentElement.getAttribute("data-colour")), c);
      assert.equal(await page.evaluate((k) => localStorage.getItem(k), colourStorageKey), c);
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--primary").trim()), await primaryOf(page, c, scheme === "dark"), `${scheme} ${c}: the page uses the ${c} main action`);
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains("dark")), scheme === "dark", "the colour choice does not change Light or Dark");
    }
    await page.getByRole("radio", { name: "Sky", exact: true }).check();
    await page.reload();
    await page.getByRole("heading", { name: "Appearance" }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.getAttribute("data-colour")), "sky", `${scheme}: the choice survives a reload`);
    assert.equal(await page.getByRole("radio", { name: "Sky", exact: true }).isChecked(), true);
    assert.equal(await page.evaluate(() => document.cookie), "", "nothing is saved in a cookie, only on this device");
    await context.close();
  }

  // No description under Effects, and the section's one line is the fact the title does not say.
  {
    const { context, page } = await open("christmas", 390);
    assert.deepEqual(await page.locator("#appearance-settings p").allInnerTexts(), ["Saved on this device only."]);
    assert.equal(await page.locator("#appearance-settings [aria-describedby]").count(), 0);
    await context.close();
  }

  // Each preview shows its own theme's main action, and the radios are 44px tall targets with their names.
  for (const scheme of ["light", "dark"]) {
    const { context, page } = await open(undefined, 390, scheme);
    if (scheme === "dark") await page.getByRole("radio", { name: "Dark" }).check();
    for (const c of themes) {
      const colours = await page.locator(`[data-colour="${c}"][aria-hidden="true"]`).evaluate((el) => {
        const b = el.querySelector("span"), s = getComputedStyle(b); return { button: s.backgroundColor, text: s.color };
      });
      const probe = await page.evaluate(([c2]) => { const p = document.createElement("span"); p.setAttribute("data-colour", c2); p.className = "bg-primary text-primary-foreground"; document.body.append(p); const s = getComputedStyle(p); const r = { button: s.backgroundColor, text: s.color }; p.remove(); return r; }, [c]);
      assert.deepEqual(colours, probe, `${scheme}: the ${c} preview shows the ${c} main action`);
    }
    const heights = await page.getByRole("radio").evaluateAll((els) => els.map((e) => e.closest("label").getBoundingClientRect().height));
    assert.ok(heights.every((h) => h >= 44), "every option is a 44px target");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `${scheme}: no sideways scroll at 390px`);
    if (shots) await page.locator("#appearance-settings").screenshot({ path: join(shots, `appearance-390-ocean-${scheme}.png`) });
    await context.close();
  }

  // Effects. Subtle is on the page before first paint and checked, the tour card is a gradient with a glow in the theme's main action,
  // the target ring and the Solved note glow. Off leaves a flat tint, a plain shadow and no glow, and survives a reload.
  const look = (page) => page.evaluate(() => {
    const css = (sel) => getComputedStyle(document.querySelector(sel));
    const card = css("[data-test-card]"), ring = css("[data-test-ring]"), banner = css("[data-test-banner] [role=status]");
    const probe = document.createElement("span"); probe.className = "bg-primary text-primary-foreground"; document.body.append(probe); const primary = getComputedStyle(probe).backgroundColor; probe.remove();
    return { primary, cardImage: card.backgroundImage, cardShadow: card.boxShadow, ringShadow: ring.boxShadow, bannerShadow: banner.boxShadow, bannerAnimation: banner.animationName, cardTransition: card.transitionDuration };
  });
  const stops = (image) => [...image.matchAll(/(?:rgba?|color)\([^)]*\)/g)].map((m) => m[0]);
  // A glow is a shadow in the main action's colour, at any opacity. The channels of a main button's fill are the colour to look for.
  const glows = (shadow, primary) => { const [r, g, b] = primary.match(/[\d.]+/g); return new RegExp(`rgba\\(${r}, ${g}, ${b}, 0\\.\\d+\\)`).test(shadow); };
  const bare = (shadow) => shadow.replace(/rgba\(0, 0, 0, 0\) 0px 0px 0px 0px/g, "");
  for (const scheme of ["light", "dark"]) for (const c of themes) {
    const { context, page } = await open(c, 1000, scheme);
    if (scheme === "dark") await page.getByRole("radio", { name: "Dark" }).check();
    assert.equal(await page.evaluate(() => window.__first.effects), "subtle", "Subtle is on the page before first paint");
    assert.equal(await page.getByRole("radio", { name: "Subtle" }).isChecked(), true, "Subtle is the default");
    let s = await look(page);
    assert.match(s.cardImage, /^linear-gradient\(160deg/, `${scheme} ${c}: Subtle tour card is a gradient: ${s.cardImage}`);
    assert.notEqual(stops(s.cardImage)[0], stops(s.cardImage)[1], `${scheme} ${c}: the gradient runs from the tint to the card`);
    assert.ok(glows(s.cardShadow, s.primary) && glows(s.ringShadow, s.primary), `${scheme} ${c}: the tour card and the target glow in the main action: ${s.primary} | ${s.cardShadow} | ${s.ringShadow}`);
    assert.match(bare(s.bannerShadow), /rgba?\(/, `${scheme} ${c}: the Solved note glows`);
    await page.getByRole("radio", { name: "Off" }).check();
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), effectsStorageKey), "off");
    // The Solved note's 300 ms fade duration also eases its shadow, so this reads it once that has settled.
    await page.waitForTimeout(400);
    for (const reloaded of [false, true]) {
      if (reloaded) { await page.reload(); await page.getByRole("heading", { name: "Appearance" }).waitFor(); assert.equal(await page.getByRole("radio", { name: "Off" }).isChecked(), true, "Off survives a reload"); }
      s = await look(page);
      const [from, to] = stops(s.cardImage);
      assert.ok(from && from === to, `${scheme} ${c}: Off tour card is one flat colour: ${s.cardImage}`);
      assert.ok(!glows(s.cardShadow, s.primary), `${scheme} ${c}: Off tour card has no glow: ${s.cardShadow}`);
      assert.ok(!glows(s.ringShadow, s.primary.replace("rgb(", "rgba(")) && !/ 18px 2px/.test(s.ringShadow), `${scheme} ${c}: Off target has only its ring: ${s.ringShadow}`);
      assert.equal(bare(s.bannerShadow).replace(/[, ]/g, ""), "", `${scheme} ${c}: Off Solved note has no glow: ${s.bannerShadow}`);
    }
    await context.close();
  }
  // Christmas decorations. The still pieces follow the theme alone. Everything that moves also needs Effects Subtle and no reduced motion.
  {
    const moving = (page) => page.evaluate(() => [...new Set(document.getAnimations().filter((a) => a.playState === "running").map((a) => a.animationName ?? "transition"))].filter((n) => n.startsWith("christmas")).sort());
    const pieces = (page) => page.evaluate(() => {
      const shown = (s) => getComputedStyle(document.querySelector(s)).display !== "none";
      const drawn = (s, p) => { const c = getComputedStyle(document.querySelector(s), p).content; return c !== "none" && c !== "normal"; };
      return { lights: shown("[data-festive=lights]"), snowman: shown("[data-festive=snowman]"), drift: drawn("[data-festive-snow]", "::before"), title: drawn("[data-festive-title]", "::after"),
        place: Math.round(document.querySelector("[data-test-place]").getBoundingClientRect().top + scrollY), height: document.documentElement.scrollHeight,
        clicks: [...document.querySelectorAll("[data-festive], .christmas-snow")].every((e) => getComputedStyle(e).pointerEvents === "none" || getComputedStyle(e).display === "none"),
        hidden: [...document.querySelectorAll("[data-festive], .christmas-snow")].every((e) => e.getAttribute("aria-hidden") === "true") };
    });
    const all = ["christmas-snow-far", "christmas-snow-near", "christmas-twinkle"];
    const places = [];
    for (const scheme of ["light", "dark"]) {
      const { context, page } = await open("christmas", 1000, scheme);
      let p = await pieces(page);
      assert.deepEqual([p.lights, p.snowman, p.drift, p.title, p.clicks, p.hidden], [true, true, true, true, true, true], `${scheme}: decorations show, take no clicks and are hidden from screen readers`);
      places.push([p.place, p.height]);
      assert.deepEqual(await moving(page), all, `${scheme}: snow and twinkle on a calm page`);
      await page.evaluate(() => document.documentElement.setAttribute("data-tab-hidden", ""));
      assert.deepEqual(await moving(page), [], `${scheme}: all of it pauses in a hidden tab`);
      await page.evaluate(() => document.documentElement.removeAttribute("data-tab-hidden"));
      await page.getByRole("radio", { name: "Off" }).check();
      assert.deepEqual(await moving(page), [], `${scheme}: Effects Off stops everything that moves`);
      p = await pieces(page);
      assert.equal(await page.locator(".christmas-snow").isVisible(), false); assert.equal(p.lights && p.snowman, true, "the still decorations stay");
      await context.close();
    }
    {
      const { context, page } = await open("christmas", 1000, "light", { reducedMotion: true });
      assert.deepEqual(await moving(page), [], "reduced motion: nothing moves"); assert.equal(await page.locator(".christmas-snow").isVisible(), false);
      await context.close();
    }
    for (const colour of themes.filter((c) => c !== "christmas")) {
      const { context, page } = await open(colour, 1000, "light");
      const fetched = []; page.on("request", (r) => { if (r.url().includes("/christmas/")) fetched.push(r.url()); });
      await page.reload(); await page.getByRole("radio", { name: "Off" }).waitFor();
      const p = await pieces(page);
      assert.deepEqual([p.lights, p.snowman, p.drift, p.title], [false, false, false, false], `${colour}: no decorations`);
      assert.deepEqual(await moving(page), [], `${colour}: no Christmas movement`); assert.deepEqual(fetched, [], `${colour}: no Christmas picture is fetched`);
      places.push([p.place, p.height]);
      await context.close();
    }
    assert.equal(new Set(places.map(String)).size, 1, `the decorations take no room, so the page is the same in every theme: ${places.join(" / ")}`);

    // A problem page: still, before and while typing. A correct answer the person checked gets one short burst, a wrong or repeated one gets none.
    const celebrate = async (options, colour = "christmas") => {
      const { context, page } = await open(colour, 1000, "light", options);
      await page.goto(`${origin}/?page=problem`); await page.locator("form").waitFor();
      const running = () => moving(page);
      const seen = { before: await running() };
      const boxes = page.locator("form input");
      await boxes.nth(0).fill("7"); seen.typing = await running();
      const check = page.locator("form button[type=submit]");
      await check.click(); await page.waitForTimeout(100); seen.wrong = await running();
      await boxes.nth(0).fill("1"); await check.click(); await page.waitForTimeout(100); seen.correct = await running();
      if (shots && seen.correct.length) { await page.waitForTimeout(500); await page.screenshot({ path: join(shots, "burst.png") }); }
      await page.waitForTimeout(1700); seen.after = await running();
      await check.click(); await page.waitForTimeout(100); seen.again = await running();
      await context.close();
      return seen;
    };
    const none = { before: [], typing: [], wrong: [], correct: [], after: [], again: [] };
    assert.deepEqual(await celebrate({}), { ...none, correct: ["christmas-burst"] }, "one burst, only for a newly correct answer");
    assert.deepEqual(await celebrate({ effects: "off" }), none, "Effects Off: no burst");
    assert.deepEqual(await celebrate({ reducedMotion: true }), none, "reduced motion: no burst");
    assert.deepEqual(await celebrate({}, "ocean"), none, "another theme: no burst");
  }
  {
    // Nothing moves with reduced motion: the Solved note does not fade in and the tour card has no transition.
    const { context, page } = await open("dusk", 375, "light", { reducedMotion: true });
    const s = await look(page);
    assert.equal(s.bannerAnimation, "none", "the Solved note does not fade under reduced motion");
    assert.equal(s.cardTransition, "0s", "the tour card has no transition");
    await context.close();
  }

  // Axe on the section, in every theme, light and dark, at 375 and 1440, with Effects Subtle (and Off at 1440).
  for (const width of [375, 1440]) for (const scheme of ["light", "dark"]) for (const c of themes) for (const effects of ["subtle", "off"]) {
    if (effects === "off" && width === 375) continue;
    const { context, page } = await open(c, width, scheme, { effects });
    if (scheme === "dark") await page.getByRole("radio", { name: "Dark" }).check();
    await page.waitForTimeout(350);
    const violations = (await new AxeBuilder({ page }).analyze()).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }));
    assert.deepEqual(violations, [], `axe: ${c} ${scheme} ${width}px effects ${effects}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `${c} ${scheme}: no sideways scroll at ${width}px`);
    if (shots) await page.screenshot({ path: join(shots, `appearance-${width}-${c}-${scheme}-${effects}.png`), fullPage: true });
    await context.close();
  }
  assert.deepEqual(errors, [], "no page errors");
  console.log(`PASS colour themes: on the page before first paint, unknown stored values show Ocean, choice kept on the device and survives a reload, works with Light and Dark, previews show their own theme, Effects default Subtle and Off flat with no glow, axe clean in all ${themes.length} themes at 375 and 1440.`);
} finally {
  await browser?.close();
  server?.close();
  await rm(temp, { recursive: true, force: true });
}
