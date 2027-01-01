// Real Next production routes and collection API. All identities and account data are disposable fixtures.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { allProblemPages, topicsWithProblems } from "../lib/seo/problem-pages.ts";
import { corpusProblems } from "../lib/corpus-pilot.ts";
import { catalogProblems } from "../lib/corpus-catalog.ts";
import { retiredPracticeIds } from "../lib/legacy-practice.ts";
const require = createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json"));
const { chromium } = require("playwright");
const { default: AxeBuilder } = await import(require.resolve("@axe-core/playwright"));
const origin = process.env.BROWSER_TEST_ORIGIN;
assert.ok(["127.0.0.1", "localhost"].includes(new URL(origin).hostname));
const evidence = process.env.LIBRARY_SCREENSHOTS ?? "/tmp/physcratic-p3-screenshots";
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ["--no-sandbox"] });
let checks = 0;
const ok = (condition, message) => { assert.ok(condition, message); checks++; };
const errors = [];
async function contextFor(width = 1440, theme = "light", javaScriptEnabled = true) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, colorScheme: theme, javaScriptEnabled, reducedMotion: "reduce" });
  await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  if (javaScriptEnabled) await context.addInitScript(theme => { localStorage.setItem("theme", theme); localStorage.setItem("physcratic:tours:v1", JSON.stringify({ welcome: true })); }, theme);
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  return { context, page };
}
try {
  for (const theme of ["light", "dark"]) for (const width of [375, 768, 1440]) {
    const { context, page } = await contextFor(width, theme);
    await page.goto(`${origin}/problems`);
    await page.locator('[data-problem-card^="arena:"]').first().waitFor();
    ok(await page.locator('h1').count() === 1, "one page heading");
    // Under 640px the filters are in a bottom sheet behind one Filters button, so the list starts near the top.
    const narrow = width < 640;
    if (narrow) {
      ok(await page.locator('[data-problem-card^="arena:"]').first().evaluate((el) => el.getBoundingClientRect().top + scrollY) < 900, `${width}/${theme} the first problem is near the top`);
      await page.getByRole("button", { name: /^Filters/ }).click();
      await page.getByRole("dialog", { name: "Filters" }).waitFor();
    }
    const ratingHelp = page.getByRole("button", { name: "What do the ratings mean?" });
    ok(await ratingHelp.count() === 1 && await ratingHelp.isVisible(), `${width}/${theme} the ratings help is on the public library, under the rating filter`);
    // Next to the filter: directly under it (within 60px), and in the same filter card, not just somewhere on the page.
    const nextTo = await page.locator("#difficulty-filter").evaluate((filter) => {
      const help = [...document.querySelectorAll("button")].find((el) => el.textContent?.includes("What do the ratings mean?"));
      if (!help) return { ok: false, why: "no button" };
      const gap = help.getBoundingClientRect().top - filter.getBoundingClientRect().bottom;
      let shared = filter.parentElement;
      while (shared && !shared.contains(help)) shared = shared.parentElement;
      const height = shared ? shared.getBoundingClientRect().height : Infinity;
      return { ok: gap >= 0 && gap <= 60 && height < 700, gap: Math.round(gap), height: Math.round(height) };
    });
    ok(nextTo.ok, `${width}/${theme} the ratings help sits with the rating filter (${JSON.stringify(nextTo)})`);
    if (narrow) {
      await page.keyboard.press("Escape");
      await page.getByRole("dialog", { name: "Filters" }).waitFor({ state: "detached" });
      ok(await page.getByRole("button", { name: /^Filters/ }).evaluate((el) => el === document.activeElement), `${width}/${theme} closing the sheet returns focus to Filters`);
      // Start the keyboard checks below from a fresh page, so Tab begins at the skip link.
      await page.reload();
      await page.locator('[data-problem-card^="arena:"]').first().waitFor();
    }
    ok(await page.locator('h1').textContent() === "Problem library", "library heading");
    ok(await page.locator('[data-problem-card^="arena:"]').count() === 24, "a full first page of the 29 Arena entries");
    ok(await page.getByText("Community problems could not be loaded, so this list is incomplete.", { exact: true }).count() === 0, "actual community collection query succeeds");
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}/${theme} fits viewport`);
    ok((await page.locator('link[rel="canonical"]').getAttribute("href")) === "https://physcratic.com/problems", "unchanged canonical");
    const axe = await new AxeBuilder({ page }).analyze();
    ok(axe.violations.filter(v => ["serious", "critical"].includes(v.impact)).length === 0, JSON.stringify(axe.violations));
    await page.keyboard.press("Tab");
    ok(await page.evaluate(() => document.activeElement?.textContent?.includes("Skip to content")), "skip link first");
    await page.keyboard.press("Enter");
    ok(await page.evaluate(() => document.activeElement?.id === "main-content"), "skip link focuses main");
    const robots = page.locator('meta[name="robots"]');
    const policy = await robots.count() ? await robots.getAttribute("content") : "";
    ok(!/noindex|none/i.test(policy), "public library remains indexable (default index/follow when the tag is absent)");
    await page.screenshot({ path: `${evidence}/library-${width}-${theme}.png`, fullPage: false });
    await context.close();
  }

  // The archive and Guided tabs keep their page in the URL, like Arena. The header's Search puts the cursor in the box.
  for (const width of [375, 1440]) {
    const entry = "/problems";
    const { context, page } = await contextFor(width);
    const at = `${width} ${entry}`;
    const param = name => new URL(page.url()).searchParams.get(name);
    const ids = () => page.locator("#catalog-results [data-problem-card]").evaluateAll(cards => cards.map(card => card.dataset.problemCard).join());
    const top = name => page.getByRole("navigation", { name: "Catalog pages (top)", exact: true }).getByRole("button", { name, exact: true });
    const onPage = number => page.locator("#catalog-results").getByText(new RegExp(`^Page ${number} of `)).first().waitFor();
    await page.goto(origin + entry);
    await page.getByRole("tab", { name: /Olympiad archive/ }).click();
    await onPage(1);
    ok(param("page") === null, `${at}: archive page 1 has a clean URL`);
    await top("Next").click();
    await onPage(2);
    await top("Next").click();
    await onPage(3);
    ok(param("page") === "3", `${at}: the archive page is in the URL`);
    const third = await ids();
    await page.reload();
    await onPage(3);
    ok(await ids() === third, `${at}: reload keeps the archive page`);
    await page.goBack();
    await onPage(2);
    await page.goForward();
    await onPage(3);
    ok(await ids() === third, `${at}: browser back and forward move between archive pages`);
    await page.locator('#catalog-results a[href^="/dashboard/problems/"]').first().click();
    await page.waitForURL(/\/dashboard\/problems\//);
    await page.goBack();
    await onPage(3);
    ok(await ids() === third, `${at}: browser back from an archive problem returns to page 3`);
    await page.getByLabel("Find a problem", { exact: true }).fill("a");
    await onPage(1);
    ok(param("page") === null, `${at}: a filter change starts at page 1`);
    await page.goto(`${origin}${entry}?collection=catalog&page=999`);
    await page.locator("#catalog-results").waitFor();
    const last = (await page.locator("#catalog-results").getByText(/^Page \d+ of \d+$/).first().textContent()).match(/\d+/g);
    ok(last[0] === last[1], `${at}: a page past the end shows the last page`);
    await page.waitForFunction(value => new URL(location.href).searchParams.get("page") === value, last[1]);
    // The Guided tab stays mounted behind the others. It must not correct their page.
    await page.waitForTimeout(300);
    ok(param("page") === last[1], `${at}: the hidden Guided tab leaves the page alone`);

    const box = page.getByLabel("Find a problem", { exact: true });
    const focused = () => page.waitForFunction(() => document.activeElement?.id === "problem-search");
    const search = async () => {
      if (width === 375) {
        await page.getByRole("button", { name: "Menu", exact: true }).click();
        await page.getByRole("link", { name: "Search problems", exact: true }).click();
        await page.getByRole("dialog").waitFor({ state: "detached" });
      } else await page.getByRole("button", { name: "Search problems", exact: true }).click();
    };
    await page.goto(origin + "/");
    await search();
    await box.waitFor();
    await focused();
    // Focus must still be in the box after the menu has closed and the page has settled.
    await page.waitForTimeout(600);
    await focused();
    ok(await box.evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), `${at}: the focused box is on screen`);
    ok(param("search") === null, `${at}: the search request leaves the URL`);
    await page.goto(`${origin}${entry}?collection=catalog&tag=Waves`);
    await box.waitFor();
    await search();
    await focused();
    ok(param("tag") === "Waves" && param("collection") === "catalog", `${at}: Search on the library keeps its filters`);
    if (width !== 375) {
      await page.locator("body").click({ position: { x: 5, y: 5 } });
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press("Control+k");
      await focused();
      ok(param("tag") === "Waves", `${at}: the keyboard shortcut does the same`);
    }
    await context.close();
  }

  // One address per page. The old dashboard views open it with every parameter kept, and nothing links to the old address any more.
  {
    const { context, page } = await contextFor(1440);
    for (const [from, to] of [
      ["/dashboard", "/"],
      ["/dashboard?utm_source=x#problem-history", "/?utm_source=x#problem-history"],
      ["/dashboard?view=problems", "/problems"],
      ["/dashboard?view=problems&collection=catalog&page=3", "/problems?collection=catalog&page=3"],
      ["/dashboard?view=problems&topic=Modern%20physics&q=clock#results", "/problems?topic=Modern+physics&q=clock#results"],
      ["/dashboard?view=problems&collection=pilot&exercise=ipho-2025-t1", "/problems?collection=pilot&exercise=ipho-2025-t1"],
      ["/dashboard?view=contests", "/contests"],
      ["/dashboard?utm_source=x&view=rankings", "/rankings?utm_source=x"],
      ["/dashboard?view=guide", "/learn/how-to-use-physcratic"],
      ["/dashboard/problems/incline", "/problems?collection=arena"],
    ]) {
      await page.goto(origin + from);
      ok(page.url() === origin + to, `${from} opens ${to} (${page.url()})`);
      ok(await page.locator("h1").count() === 1, `${to}: one h1`);
    }
    for (const view of ["overview", "problems", "contests", "rankings", "guide"]) {
      const old = await context.request.get(`${origin}/dashboard?view=${view}`, { maxRedirects: 0 });
      ok(old.status() === 307, `the old ${view} address answers with 307 (${old.status()})`);
    }
    for (const path of ["/", "/problems", "/terms", "/sign-in", "/contests", "/rankings", "/dashboard/problems/arena-cat-on-a-plank", "/no-such-page", "/learn/how-to-use-physcratic"]) {
      await page.goto(origin + path);
      ok(await page.locator('a[href="/dashboard"], a[href^="/dashboard?"], a[href^="/dashboard#"]').count() === 0, `${path}: no link to an old address`);
    }
    const main = page.getByRole("navigation", { name: "Main navigation" });
    await page.goto(origin + "/problems");
    for (const name of ["Rankings", "Contests"]) {
      await main.getByRole("link", { name, exact: true }).click();
      await page.waitForURL(`${origin}/${name.toLowerCase()}`);
      await page.getByRole("heading", { level: 1, name, exact: true }).waitFor();
      ok(await main.locator('[aria-current="page"]').innerText() === name, `the menu marks only ${name} as the current page`);
      ok(await page.locator('meta[name="robots"]').getAttribute("content") === "noindex, follow", `${name} is not indexed`);
      ok(await page.locator('link[rel="canonical"]').getAttribute("href") === `https://physcratic.com/${name.toLowerCase()}`, `${name}: canonical`);
    }
    await main.getByRole("link", { name: "Problems", exact: true }).click();
    await page.waitForURL(origin + "/problems");
    ok(await main.getByRole("link", { name: "Problems", exact: true }).getAttribute("aria-current") === "page", "the menu marks Problems as the current page");
    await main.getByRole("link", { name: "Waves", exact: true }).click();
    await page.waitForURL(origin + "/problems?topic=Waves");
    await page.getByText("Showing problems tagged Waves.").waitFor();
    ok(true, "a menu topic opens the one list with its filter");
    await context.close();
  }

  // The old dashboard address with filters lands on the same URL-driven library.
  for (const entry of ["/problems", "/dashboard?view=problems&topic=Mechanics&q=clock"]) {
    const { context, page } = await contextFor();
    await page.goto(origin + entry);
    await page.getByLabel("Find a problem", { exact: true }).waitFor();
    if (entry.startsWith("/dashboard")) {
      await page.getByRole("button", { name: "Clear tag filter", exact: true }).click();
      ok(await page.getByLabel("Tag", { exact: true }).inputValue() === "", "initial dashboard topic clears");
      await page.getByLabel("Find a problem", { exact: true }).fill("");
    }
    await page.getByRole("tab", { name: /Olympiad archive/ }).click();
    await page.locator('#catalog-results').waitFor();
    if (entry === "/problems") {
      const retained = new Set();
      while (true) {
        for (const id of await page.locator('#catalog-results [data-problem-card]').evaluateAll(cards => cards.map(card => card.dataset.problemCard))) retained.add(id);
        const next = page.getByRole("navigation", { name: "Catalog pages (top)", exact: true }).getByRole("button", { name: "Next", exact: true });
        if (await next.isDisabled()) break;
        await next.click();
      }
      ok(retained.size === catalogProblems.length, `all ${catalogProblems.length} imported archive problems remain reachable through pagination`);
      await page.getByRole("tab", { name: /Physcratic Arena/ }).click();
      await page.getByRole("tab", { name: /Olympiad archive/ }).click();
    }
    await page.getByLabel("Find a problem", { exact: true }).fill("Cox");
    await page.getByLabel("Competition", { exact: true }).fill("IPhO 2025");
    ok(await page.locator('#catalog-results [data-problem-card]').count() === 1, "search and competition apply together");
    if (entry === "/problems") {
      const link = page.locator('#catalog-results a[href="/dashboard/problems/ipho-2025-t2"]');
      await link.click();
      await page.waitForURL(`${origin}/dashboard/problems/ipho-2025-t2`);
      await page.goBack();
      await page.getByLabel("Find a problem", { exact: true }).waitFor();
      ok(await page.getByLabel("Find a problem", { exact: true }).inputValue() === "Cox", "reader back restores library filters");
    }
    await page.getByLabel("Rating band", { exact: true }).click();
    await page.getByRole("option", { name: /^Advanced/ }).click();
    ok(new URL(page.url()).searchParams.get("difficulty") === "advanced", "rating band has a shareable URL");
    await page.goBack();
    await page.waitForFunction(() => document.querySelector("#difficulty-filter")?.textContent === "All ratings");
    ok(await page.getByLabel("Rating band", { exact: true }).textContent() === "All ratings", "back restores previous rating");
    await page.goForward();
    await page.waitForFunction(() => document.querySelector("#difficulty-filter")?.textContent.includes("Advanced"));
    ok((await page.getByLabel("Rating band", { exact: true }).textContent()).includes("Advanced"), "forward restores rating");
    await page.reload();
    ok(await page.getByLabel("Find a problem", { exact: true }).inputValue() === "Cox", "reload restores query");
    ok(await page.getByLabel("Competition", { exact: true }).inputValue() === "IPhO 2025", "reload restores competition");
    await page.getByLabel("Find a problem", { exact: true }).fill("no-such-physics-problem");
    await page.getByRole("button", { name: "Clear filters", exact: true }).click();
    ok(await page.getByLabel("Find a problem", { exact: true }).inputValue() === "", "clear removes query including initial dashboard prop");
    ok(await page.getByLabel("Competition", { exact: true }).inputValue() === "", "clear removes competition");
    await page.getByLabel("Tag", { exact: true }).fill("Modern physics");
    await page.reload();
    ok(await page.getByLabel("Tag", { exact: true }).inputValue() === "Modern physics", "multiword topic survives typing and reload");
    await page.getByRole("button", { name: "Clear tag filter", exact: true }).click();
    await page.getByRole("tab", { name: /Guided exercises/ }).click();
    ok(await page.locator('#guided-results [data-problem-card]').count() === corpusProblems.length, "all existing Guided exercises retained");
    await page.locator('#guided-results').getByRole("button", { name: /^Open problem/ }).first().click();
    ok(new URL(page.url()).searchParams.has("exercise"), "guided reader is in URL");
    await page.goBack();
    await page.locator('#guided-results').waitFor();
    await page.goForward();
    await page.locator('#corpus-title').waitFor();
    await page.reload();
    await page.locator('#corpus-title').waitFor();
    ok(await page.locator('h1').count() === 1, "guided reader retains one h1");
    await context.close();
  }

  {
    const { context, page } = await contextFor();
    let fail = true;
    await context.route("**/api/arena/collection?*", route => {
      if (fail) { fail = false; return route.fulfill({ status: 503, json: { error: "Synthetic transient failure" } }); }
      return route.continue();
    });
    await page.goto(`${origin}/problems`);
    await page.getByRole("button", { name: "Retry collection", exact: true }).click();
    await page.locator('[data-problem-card^="arena:"]').first().waitFor();
    ok(await page.locator('[data-problem-card^="arena:"]').count() === 24, "collection retry restores actual results");
    await page.getByRole("group", { name: "Topic", exact: true }).getByRole("button", { name: "Waves", exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('[data-problem-card^="arena:"]').length > 0 && document.querySelectorAll('[data-problem-card^="arena:"]').length < 18);
    ok(new URL(page.url()).searchParams.get("tag") === "Waves", "topic chips filter the real collection");
    await context.close();
  }

  {
    const { context, page } = await contextFor(375);
    const id = "00000000-0000-4000-8000-000000000001";
    await context.route("**/api/arena/collection?*", route => route.fulfill({ json: {
      nextCursor: null, authoredUnavailable: false, attributionUnavailable: false,
      problems: [{ key: `authored:${id}`, kind: "authored", id, title: "Retained synthetic problem",
        tags: [], summary: "Published community problem", estimatedDifficulty: "1200", author: null, authorDeleted: true }],
    } }));
    await page.goto(`${origin}/problems`);
    const card = page.locator(`[data-problem-card="authored:${id}"]`);
    const deleted = card.getByRole("button", { name: "[deleted]", exact: true });
    await deleted.click();
    const explanation = page.getByRole("dialog", { name: "Deleted author" });
    await explanation.getByText("This account has been deleted.", { exact: true }).waitFor();
    ok(new URL(page.url()).pathname === "/problems", "deleted author disclosure does not open the card");
    ok(await card.locator('a[href^="/u/"]').count() === 0, "deleted author has no public profile");
    await page.keyboard.press("Escape");
    await explanation.waitFor({ state: "hidden" });
    ok(await deleted.evaluate(button => document.activeElement === button), "Escape returns focus to the byline");
    await page.keyboard.press("Enter");
    await explanation.waitFor();
    await context.close();
  }

  if (process.env.LIBRARY_SESSION_A && process.env.LIBRARY_SESSION_B) {
    const { context, page } = await contextFor();
    await context.addCookies([{ name: "better-auth.session_token", value: process.env.LIBRARY_SESSION_A, url: origin }]);
    await page.goto(`${origin}/problems?collection=pilot&exercise=${corpusProblems[0].id}`);
    await page.waitForFunction(() => document.querySelector("#corpus-working")?.value === "P3 synthetic private note A");
    await page.locator("#corpus-working").fill("P3 unsaved private draft A");
    await context.clearCookies();
    await context.addCookies([{ name: "better-auth.session_token", value: process.env.LIBRARY_SESSION_B, url: origin }]);
    // Same-origin tab notification follows Better Auth's real cross-tab session refresh path.
    const otherTab = await context.newPage();
    await otherTab.goto(`${origin}/learn`);
    await otherTab.evaluate(() => localStorage.setItem("better-auth.message", JSON.stringify({ event: "session", data: { trigger: "sign-in" }, timestamp: Date.now() })));
    await page.waitForFunction(() => document.querySelector("#corpus-working")?.value === "P3 synthetic private note B");
    ok(!(await page.content()).includes("P3 unsaved private draft A"), "mounted account switch clears prior account drafts");
    await context.clearCookies();
    await otherTab.evaluate(() => localStorage.setItem("better-auth.message", JSON.stringify({ event: "session", data: { trigger: "sign-out" }, timestamp: Date.now() })));
    await page.locator("#corpus-working").waitFor({ state: "detached" });
    ok(!(await page.content()).includes("P3 synthetic private note B"), "guest receives no previous member progress");
    await context.close();
  }

  // No JavaScript: expandable directory, full retained coverage, real reader navigation, no retired links.
  const { context, page } = await contextFor(375, "light", false);
  await page.goto(`${origin}/problems`);
  for (const problem of allProblemPages()) ok(await page.locator(`main a[href="${problem.path}"]`).count() > 0, `SSR reader ${problem.id}`);
  for (const topic of topicsWithProblems()) ok(await page.locator(`main a[href="/problems/topics/${topic.slug}"]`).count() === 1, `SSR topic ${topic.slug}`);
  for (const id of retiredPracticeIds) ok(await page.locator(`a[href="/dashboard/problems/${id}"]`).count() === 0, `retired ${id} excluded`);
  await page.getByText(`All ${allProblemPages().length} Arena and archive problems`, { exact: true }).click();
  const reader = page.locator('main a[href="/dashboard/problems/arena-mind-the-gap"]');
  ok(await reader.isVisible(), "directory expands without JavaScript");
  await reader.click();
  await page.waitForURL(`${origin}/dashboard/problems/arena-mind-the-gap`);
  ok((await page.locator('main').textContent()).includes("Mind the Gap"), "reader works without JavaScript");
  await context.close();
  ok(errors.length === 0, `browser errors: ${errors.join("; ")}`);
  console.log(`public-library.browser: ${checks} checks passed; screenshots: ${evidence}`);
} finally { await browser.close(); }
