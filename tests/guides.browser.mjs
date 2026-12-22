// Physcratic Physics Guides on a local production build, no database:
//   PHYSCRATIC_GUIDES_FIXTURE=1 pnpm build && pnpm exec next start -p 3100 -H 127.0.0.1
//   BROWSER_TEST_ORIGIN=http://127.0.0.1:3100 GUIDES_FIXTURE=1 SHOT_DIR=/some/dir node --import tsx tests/guides.browser.mjs
// At 390 and 1280 in light and dark, on the hub, the Learn hub, every volume page (a coming soon volume is a noindex
// preview with no file) and (with GUIDES_FIXTURE=1) the fixture edition page:
// one h1, no sideways scroll, every control at least 44 by 44, links coloured and underlined, keyboard focus visible
// and axe with zero violations. Text contrast of at least 4.5 to 1 on /learn, /guides, one coming soon preview and every
// released volume page, the credit link included, in every colour theme, light and dark. On the 150 page fixture: page jump, chapter jump, arrow keys, chapter links and the
// Open and Download links. The fixture PDF and cover live in tests/fixtures/guides and are served here by request
// routing, because they are never in public/. Without GUIDES_FIXTURE the test checks the build Production serves: the
// editions in lib/guides/editions.ts and no fixture page. Every count and name comes from that data, so publishing an
// edition changes only the data file and the edition's own PDF and cover.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const require = process.env.AUTHORING_BROWSER_TOOLS
  ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json"))
  : createRequire(import.meta.url);
const { chromium } = require("playwright");
const { default: AxeBuilder } = require("@axe-core/playwright");
const origin = process.env.BROWSER_TEST_ORIGIN || "http://127.0.0.1:3000";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(origin).hostname));
const withFixture = process.env.GUIDES_FIXTURE === "1";
const shotDir = process.env.SHOT_DIR;
if (shotDir) mkdirSync(shotDir, { recursive: true });
const fixtureDir = new URL("./fixtures/guides/fixture-edition/", import.meta.url);
const FIXTURE = "/guides/fixture-edition";
const PDF = `${FIXTURE}/fixture-handout-v0.1.pdf`;
const { guideEditions, nextEdition, coverageSentence, editionPageTitle } = await import("../lib/guides/editions.ts");
// The same data the server built with: the real editions, plus the fixture only in a flagged build.
const env = withFixture ? { PHYSCRATIC_GUIDES_FIXTURE: "1" } : {};
const editions = guideEditions(env);
const available = editions.filter((edition) => edition.status === "available");
const comingSoon = editions.filter((edition) => edition.status === "coming-soon");
// Real available editions serve their own files from public/. Only the fixture is routed by this test.
const released = available.filter((edition) => edition.slug !== "fixture-edition");
const upcoming = nextEdition(env);
const firstAvailable = available[0];
const oneLine = (text) => text.replace(/\s+/g, " ");
const { colourOptions, colourStorageKey } = await import("../lib/colour-theme.ts");

let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks++; };

/** Runs in the page. Every visible control in the page, with its size, focus style and link styling. */
function audit() {
  const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none" && !el.closest(".sr-only"); };
  const controls = [...document.querySelectorAll("a[href], button, input:not([type=hidden]), select, summary, [tabindex='0']")].filter(visible);
  // A stretched link's ::after covers its card, so the card is the tap target.
  const target = (el) => (getComputedStyle(el, "::after").position === "absolute" && el.offsetParent ? el.offsetParent : el).getBoundingClientRect();
  const small = controls.filter((el) => { const r = target(el); return r.height < 43.5 || r.width < 43.5; })
    .map((el) => `${el.tagName} "${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}" ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
  const plain = [...document.querySelectorAll("main a[href]")].filter(visible).filter((a) => !a.hasAttribute("data-control"))
    .filter((a) => !getComputedStyle(a).textDecorationLine.includes("underline"))
    .map((a) => a.textContent.trim().slice(0, 30));
  return { small, plain, scroll: document.documentElement.scrollWidth - innerWidth };
}

/**
 * Runs in the page. Every visible text element with the contrast of its colour against the background it sits on,
 * composited through translucent ancestors. Text inside the PDF canvas and screen reader only text is skipped.
 */
function textContrast() {
  const parse = (c) => {
    const m = /rgba?\(([^)]+)\)/.exec(c);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const luminance = ({ r, g, b }) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const background = (el) => {
    const layers = [];
    for (let n = el; n; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0) layers.push(c);
      if (c && c.a === 1) break;
    }
    return layers.reverse().reduce((under, layer) => over(layer, under), { r: 255, g: 255, b: 255, a: 1 });
  };
  const rows = [];
  for (const el of document.body.querySelectorAll("*")) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (r.width <= 1 || r.height <= 1 || s.visibility === "hidden" || s.display === "none" || el.closest(".sr-only,[aria-hidden=true],canvas,.react-pdf__Page")) continue;
    const bg = background(el), fg = parse(s.color);
    if (!fg) continue;
    const [hi, lo] = [luminance(over(fg, bg)), luminance(bg)].sort((x, y) => y - x);
    rows.push({ ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100, text: el.textContent.trim().slice(0, 40), credit: Boolean(el.closest("[data-guides-credit]")) && el.tagName === "A" });
  }
  return rows;
}

async function focusRing(page) {
  // Tab through the page. Each focused element must look different from its unfocused self.
  const missing = [];
  await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const result = await page.evaluate(() => {
      const el = document.activeElement;
      // The end of the page, or the dev build overlay.
      if (!el || el === document.body || el.tagName === "NEXTJS-PORTAL") return null;
      const chain = [el, el.parentElement, el.parentElement?.parentElement, el.closest(".rounded-lg")].filter(Boolean);
      const look = () => chain.map((n) => { const s = getComputedStyle(n); return `${s.outlineStyle} ${s.outlineWidth} ${s.boxShadow}`; }).join("|");
      const focused = look();
      el.blur();
      const blurred = look();
      el.focus({ preventScroll: true });
      return { changed: focused !== blurred, name: `${el.tagName} "${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}"` };
    });
    if (!result) break;
    if (!result.changed) missing.push(result.name);
  }
  return missing;
}

async function axe(page, tag) {
  const result = await new AxeBuilder({ page }).analyze();
  const violations = result.violations.map((v) => `${v.id} (${v.impact}) ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  ok(violations.length === 0, `${tag}: axe violations\n${violations.join("\n")}`);
}

async function credit(page, tag) {
  const block = page.locator("main [data-guides-credit]");
  ok(await block.count() === 1, `${tag}: one series credit`);
  ok((await block.innerText()).includes("Written with contributions from International Physics Olympiad (IPhO) medallists of team Physcratic."), `${tag}: credit text`);
  const link = block.getByRole("link", { name: "Meet the coaches" });
  ok(await link.getAttribute("href") === "/coaching#tutors", `${tag}: credit links to the coaches`);
  const look = await link.evaluate((a) => { const s = getComputedStyle(a); const body = getComputedStyle(a.closest("section").querySelector("p")); const r = a.getBoundingClientRect(); return { underline: s.textDecorationLine.includes("underline"), coloured: s.color !== body.color, w: r.width, h: r.height }; });
  ok(look.underline && look.coloured && look.w >= 44 && look.h >= 44, `${tag}: credit link coloured, underlined and 44 by 44 (${JSON.stringify(look)})`);
}

async function common(page, tag, theme) {
  ok(await page.getByRole("heading", { level: 1 }).count() === 1, `${tag}: one h1`);
  ok(await page.locator("html.dark").count() === (theme === "dark" ? 1 : 0), `${tag}: theme is ${theme}`);
  const { small, plain, scroll } = await page.evaluate(audit);
  ok(scroll <= 0, `${tag}: page scrolls sideways by ${scroll}px`);
  ok(small.length === 0, `${tag}: controls under 44 by 44: ${small.join(", ")}`);
  ok(plain.length === 0, `${tag}: links without underline: ${plain.join(", ")}`);
  const missing = await focusRing(page);
  ok(missing.length === 0, `${tag}: no visible focus on ${missing.join(", ")}`);
  await axe(page, tag);
}

async function rendered(page, number) {
  await page.locator(`.react-pdf__Page[data-page-number="${number}"]`).waitFor();
  await page.locator('[data-pdf-rendered="true"]').waitFor();
  await page.waitForFunction((n) => document.querySelector(`.react-pdf__Page[data-page-number="${n}"] .textLayer`)?.textContent?.includes(`Page ${n} of 150`), number);
  ok(await page.getByText(`Page ${number} of 150`, { exact: true }).first().isVisible(), `status shows page ${number}`);
}

/** One card per volume in order, each a link to its page, with its number, title, topics and status in words. */
async function cards(page, tag, download) {
  const items = page.locator("main [data-volume-list] > li");
  ok(await items.count() === editions.length, `${tag}: one card per volume`);
  for (const [index, edition] of editions.entries()) {
    const card = items.nth(index);
    const text = oneLine(await card.innerText());
    ok(text.includes(`Volume ${edition.number}`) && text.includes(edition.title) && text.includes(edition.topics), `${tag}: card ${index + 1} is Volume ${edition.number}, ${edition.title}`);
    ok(text.includes(edition.status === "available" ? "Available" : "Coming soon"), `${tag}: ${edition.title} status in words`);
    ok(await card.locator(`a[href="/guides/${edition.slug}"]`).count() === 1, `${tag}: ${edition.title} links its page`);
    const links = edition.status === "available" && download ? 2 : 1;
    ok(await card.locator("a").count() === links, `${tag}: ${edition.title} has ${links} link${links > 1 ? "s" : ""}`);
    if (edition.status === "available" && download) ok(await card.getByRole("link", { name: /Download PDF/ }).getAttribute("href") === edition.pdf, `${tag}: ${edition.title} downloads its PDF`);
  }
}

/** The one main action, in the accent colour: read the first available volume. */
async function mainAction(page, tag) {
  const buttons = page.locator("main [data-series-intro] a.bg-primary");
  if (!firstAvailable) { ok(await buttons.count() === 0, `${tag}: no main action before a volume is out`); return; }
  ok(await buttons.count() === 1, `${tag}: one main action`);
  ok(await buttons.getAttribute("href") === `/guides/${firstAvailable.slug}`, `${tag}: main action reads Volume ${firstAvailable.number}`);
  ok(oneLine(await buttons.innerText()).startsWith(`Read Volume ${firstAvailable.number}`), `${tag}: main action label`);
  ok(await page.locator("main .bg-primary").count() === 1, `${tag}: no other solid accent area on the page`);
}

const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
try {
  // The server itself never has the fixture files, with or without the flag.
  for (const path of [PDF, `${FIXTURE}/cover.webp`]) ok((await fetch(`${origin}${path}`)).status === 404, `${path} is not served by the build`);
  ok((await fetch(`${origin}/guides/no-such-edition`)).status === 404, "/guides/no-such-edition is a 404");
  // Every coming soon volume has a preview page, marked noindex in its HTML. Released pages are indexable.
  for (const edition of comingSoon) {
    const answer = await fetch(`${origin}/guides/${edition.slug}`);
    const html = await answer.text();
    ok(answer.status === 200, `/guides/${edition.slug} answers 200`);
    ok(/<meta name="robots" content="noindex, follow"/.test(html), `/guides/${edition.slug} is noindex`);
  }
  for (const edition of released) ok(!/<meta name="robots" content="noindex/.test(await (await fetch(`${origin}/guides/${edition.slug}`)).text()), `/guides/${edition.slug} is indexable`);
  // No coming soon page is in any sitemap the build serves.
  for (const path of ["/sitemap.xml", "/sitemap-static.xml"]) {
    const answer = await fetch(`${origin}${path}`);
    if (answer.status !== 200) continue;
    const xml = await answer.text();
    for (const edition of comingSoon) ok(!xml.includes(`/guides/${edition.slug}<`), `${path} leaves out /guides/${edition.slug}`);
  }
  for (const edition of released) {
    ok((await fetch(`${origin}/guides/${edition.slug}`)).status === 200, `/guides/${edition.slug} answers 200`);
    for (const path of [edition.pdf, edition.cover.src]) ok((await fetch(`${origin}${path}`)).status === 200, `${path} is served`);
  }
  ok((await fetch(`${origin}${FIXTURE}`)).status === (withFixture ? 200 : 404), `fixture page ${withFixture ? "exists in the test build" : "is a 404"}`);

  // The credit link resolves to the coaching page and its tutors section.
  {
    const context = await browser.newContext();
    const page = await context.newPage();
    ok((await page.goto(`${origin}/coaching#tutors`, { waitUntil: "domcontentloaded" })).status() === 200, "/coaching answers 200");
    ok(await page.locator("#tutors").count() === 1, "/coaching has the tutors section");
    await context.close();
  }

  for (const theme of ["light", "dark"]) for (const width of [390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 844 } });
    await context.addInitScript((value) => { try { localStorage.setItem("theme", value); } catch {} }, theme);
    await context.route(`${origin}${FIXTURE}/*`, async (route) => {
      const name = new URL(route.request().url()).pathname.split("/").pop();
      const type = name.endsWith(".pdf") ? "application/pdf" : name.endsWith(".webp") ? "image/webp" : null;
      if (!type || !withFixture) return route.continue();
      await route.fulfill({ status: 200, contentType: type, body: readFileSync(new URL(name, fixtureDir)) });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // The hubs only link to PDFs. Opening them must never fetch one.
    const pdfRequests = [];
    page.on("request", (request) => { if (new URL(request.url()).pathname.endsWith(".pdf")) pdfRequests.push(request.url()); });
    const shot = async (name, full = true) => { if (shotDir) await page.screenshot({ path: join(shotDir, `${name}-${width}-${theme}.png`), fullPage: full }); };

    // Hub.
    let tag = `hub ${width} ${theme}`;
    ok((await page.goto(`${origin}/guides`, { waitUntil: "networkidle" })).status() === 200, `${tag}: status`);
    ok(oneLine(await page.getByRole("heading", { level: 1 }).innerText()) === "Physcratic Physics Guides", `${tag}: h1 is the series name`);
    await cards(page, tag, true);
    ok(await page.locator("main").getByRole("link", { name: /Download PDF/ }).count() === available.length, `${tag}: Download PDF only on an available card`);
    await mainAction(page, tag);
    await credit(page, tag);
    await common(page, tag, theme);
    await shot("guides-hub");

    // Learn hub.
    tag = `learn ${width} ${theme}`;
    ok((await page.goto(`${origin}/learn`, { waitUntil: "networkidle" })).status() === 200, `${tag}: status`);
    const headings = await page.locator("main h2").allInnerTexts();
    ok(headings[0] === "Physcratic Physics Guides" && headings.includes("Olympiad preparation") && headings.includes("Using Physcratic"), `${tag}: series first, then the article groups, found ${headings.join(", ")}`);
    ok(headings.indexOf("Olympiad preparation") < headings.indexOf("Using Physcratic"), `${tag}: group order`);
    const series = page.locator('main section[aria-labelledby="physcratic-physics-guides"]');
    ok(await series.locator('a[href="/guides"]').count() === 1, `${tag}: series links to /guides`);
    ok(await series.locator('a[href="/coaching#tutors"]').count() === 1, `${tag}: series credit links to the coaches`);
    const panel = oneLine(await series.innerText());
    ok(panel.includes("from the basics to IPhO level") && panel.includes(`${editions.length === 8 ? "eight" : ""} numbered volumes`.trim()) && panel.includes("IPhO medallists of team Physcratic"), `${tag}: series explained`);
    if (upcoming) ok(panel.includes(`Volume ${upcoming.number}, ${upcoming.title}, comes next.`), `${tag}: panel names the next volume`);
    else ok(!panel.includes("comes next"), `${tag}: no next volume once all are out`);
    await cards(page, tag, false);
    await mainAction(page, tag);
    ok(!(await page.locator("main").innerText()).includes("Physcratic does not run these olympiads"), `${tag}: no olympiad disclaimer`);
    const product = await page.locator('section[aria-labelledby="using-physcratic"] h3').allInnerTexts();
    ok(product.includes("How to use Physcratic"), `${tag}: product articles under Using Physcratic`);
    ok(!(await page.title()).includes("Physcratic guides"), `${tag}: title no longer says Physcratic guides`);
    await common(page, tag, theme);
    await shot("learn-hub");

    // Header link.
    if (width === 1280) ok(await page.locator('header a[href="/guides"]').isVisible(), `${tag}: Guides in the header`);
    else {
      await page.getByRole("button", { name: "Menu" }).click();
      ok(await page.getByRole("dialog").getByRole("link", { name: "Guides" }).isVisible(), `${tag}: Guides in the menu`);
      await page.keyboard.press("Escape");
    }

    ok(pdfRequests.length === 0, `${tag}: the hubs requested no PDF: ${pdfRequests.join(", ")}`);

    // Each coming soon preview: number, title, topics, what it covers, status in words, the credit and two links. No
    // reader, no file, no form and no sign in.
    for (const edition of comingSoon) {
      tag = `${edition.slug} ${width} ${theme}`;
      const requests = [];
      const listen = (request) => requests.push(new URL(request.url()).pathname);
      page.on("request", listen);
      ok((await page.goto(`${origin}/guides/${edition.slug}`, { waitUntil: "networkidle" })).status() === 200, `${tag}: status`);
      page.off("request", listen);
      ok(await page.getByRole("heading", { level: 1 }).innerText() === edition.title, `${tag}: title`);
      ok(await page.title() === `${editionPageTitle(edition)} | Physcratic`, `${tag}: page title`);
      ok(await page.locator('meta[name="robots"]').getAttribute("content") === "noindex, follow", `${tag}: noindex`);
      const text = oneLine(await page.locator("main").innerText());
      for (const part of [`Physcratic Physics Guides, Volume ${edition.number}`, edition.topics, "What this volume covers", coverageSentence(edition), "Coming soon"]) ok(text.includes(part), `${tag}: shows ${part}`);
      ok(await page.locator('main [data-status="coming-soon"] svg').count() === 1, `${tag}: status has an icon and words, not colour alone`);
      ok(await page.locator('main a[href="/guides"]', { hasText: "See all volumes" }).count() === 1, `${tag}: link to the other volumes`);
      ok(await page.locator('main a[href="/problems"]', { hasText: "Practise on Physcratic" }).count() === 1, `${tag}: practise link`);
      if (firstAvailable) ok(await page.locator(`main a[href="/guides/${firstAvailable.slug}"]`).count() === 1, `${tag}: link to Volume ${firstAvailable.number}`);
      ok(await page.locator("main canvas, main .react-pdf__Document, main form, main input, main select, main textarea").count() === 0, `${tag}: no reader and no form`);
      ok(await page.locator('main a[href$=".pdf"], main a[download], main a[href^="/sign-in"], main a[href^="/sign-up"]').count() === 0, `${tag}: no download and no sign in`);
      ok(!/email|notify|sign in/i.test(text), `${tag}: no email, notify or sign in copy`);
      ok(!requests.some((path) => path.endsWith(".pdf")), `${tag}: no PDF requested`);
      await credit(page, tag);
      await common(page, tag, theme);
      if (edition === comingSoon[0]) await shot("coming-soon");
    }

    // Each released volume page: its record on the page, the credit, the downloads and the audits.
    for (const edition of released) {
      tag = `${edition.slug} ${width} ${theme}`;
      ok((await page.goto(`${origin}/guides/${edition.slug}`, { waitUntil: "domcontentloaded" })).status() === 200, `${tag}: status`);
      ok(await page.getByRole("heading", { level: 1 }).innerText() === edition.title, `${tag}: title`);
      ok(await page.title() === `${editionPageTitle(edition)} | Physcratic`, `${tag}: page title`);
      ok(await page.locator('meta[name="robots"]').count() === 0, `${tag}: indexable`);
      const text = oneLine(await page.locator("main").innerText());
      await page.locator('.react-pdf__Page[data-page-number="1"]').waitFor();
      await page.locator('[data-pdf-rendered="true"]').waitFor();
      ok(await page.locator(".react-pdf__Page .annotationLayer a").filter({ visible: true }).count() === 0, `${tag}: the PDF's own links are not drawn in the reader`);
      for (const part of [`Physcratic Physics Guides, Volume ${edition.number}`, edition.summary, edition.audience, `${edition.pages} pages`, ...edition.chapters.map((c) => c.title)]) ok(text.includes(part), `${tag}: shows ${part}`);
      ok(await page.getByRole("link", { name: "Download PDF", exact: true }).filter({ visible: true }).getAttribute("href") === edition.pdf, `${tag}: Download PDF`);
      await credit(page, tag);
      await common(page, tag, theme);
    }

    if (withFixture) {
      tag = `edition ${width} ${theme}`;
      ok((await page.goto(`${origin}${FIXTURE}`, { waitUntil: "domcontentloaded" })).status() === 200, `${tag}: status`);
      await rendered(page, 1);
      const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
      ok(canonical?.endsWith(FIXTURE), `${tag}: canonical ${canonical}`);
      for (const text of ["v0.1", "21 December 2026", "150 pages, 236 KB", "Who it is for", "Chapters"]) ok((await page.locator("main").innerText()).includes(text), `${tag}: shows ${text}`);
      ok(await page.locator('main a[href="/problems"]', { hasText: "Practise on Physcratic" }).count() === 1, `${tag}: practise link`);
      ok(await page.getByRole("link", { name: /Report an error in this volume/ }).count() === 1, `${tag}: report an error link`);

      // Open and Download answer 200 with application/pdf.
      const open = page.getByRole("link", { name: /^Open PDF/ });
      const download = page.getByRole("link", { name: "Download PDF", exact: true }).filter({ visible: true });
      ok(await open.count() === 1 && await download.count() === 1, `${tag}: one visible Open PDF and one visible Download PDF`);
      ok((await open.getAttribute("href")).startsWith(PDF) && await open.getAttribute("target") === "_blank", `${tag}: Open PDF opens the file`);
      ok(await download.getAttribute("href") === PDF && await download.getAttribute("download") !== null, `${tag}: Download PDF downloads the file`);
      const answer = await page.evaluate(async (href) => { const r = await fetch(href); return { status: r.status, type: r.headers.get("content-type") }; }, PDF);
      ok(answer.status === 200 && answer.type === "application/pdf", `${tag}: PDF answers ${answer.status} ${answer.type}`);

      // Download PDF at the bottom of the screen on a phone, in the toolbar on a desktop.
      const bar = page.locator("nav[data-mobile-bar]");
      const position = await bar.evaluate((el) => ({ position: getComputedStyle(el).position, bottom: el.getBoundingClientRect().bottom, height: innerHeight }));
      if (width === 390) {
        ok(position.position === "fixed" && Math.abs(position.bottom - position.height) < 1, `${tag}: page controls fixed at the bottom`);
        ok(await bar.getByRole("link", { name: "Download PDF" }).isVisible(), `${tag}: Download PDF in the bottom bar`);
      } else ok(position.position === "static", `${tag}: toolbar in the page on a desktop`);

      await credit(page, tag);
      const order = await page.locator("main h2").allInnerTexts();
      ok(order.indexOf("Who it is for") < order.indexOf("Credits") && order.indexOf("Credits") < order.indexOf("Practise and report"), `${tag}: credit after who it is for, before practise`);
      await common(page, tag, theme);
      await shot("edition-page");
      if (width === 390) { await page.locator("nav[data-mobile-bar]").scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollTo(0, 560)); await shot("edition-page-screen", false); }

      if (theme === "light") {
        // Page jump with the keyboard.
        const field = page.getByLabel("Go to page");
        ok(await field.getAttribute("inputmode") === "numeric", `${tag}: numeric keyboard`);
        ok(await field.evaluate((el) => getComputedStyle(el).fontSize) === "16px", `${tag}: 16px field text`);
        await field.fill("137"); await field.press("Enter");
        await rendered(page, 137);
        ok(page.url().endsWith("#page=137"), `${tag}: address keeps the page`);
        await field.fill("999"); await field.press("Enter");
        ok((await page.locator("main").getByRole("alert").innerText()).includes("Enter a page from 1 to 150"), `${tag}: out of range page is explained`);
        // Chapter jump.
        await page.getByLabel("Chapter", { exact: true }).selectOption({ label: "Calculus, page 30" });
        await rendered(page, 30);
        ok((await page.locator('.react-pdf__Page[data-page-number="30"] .textLayer').textContent()).includes("Chapter 3 Calculus"), `${tag}: chapter jump lands on the chapter`);
        // Arrow keys inside the reader.
        await page.locator('[aria-label^="Page 30 of 150"]').focus();
        await page.keyboard.press("ArrowRight");
        await rendered(page, 31);
        await page.keyboard.press("ArrowLeft");
        await rendered(page, 30);
        // Buttons.
        await page.getByRole("button", { name: "Next page" }).click();
        await rendered(page, 31);
        // Chapter list links.
        await page.getByRole("link", { name: "Complex numbers", exact: true }).click();
        await rendered(page, 101);
        ok(await page.getByLabel("Chapter", { exact: true }).inputValue() === "5", `${tag}: chapter jump follows the page`);
        // A reload on #page=N opens that page.
        await page.goto(`${origin}${FIXTURE}#page=78`, { waitUntil: "domcontentloaded" });
        await page.reload({ waitUntil: "domcontentloaded" });
        await rendered(page, 78);
      }
    }
    assert.deepEqual(errors, [], "no page errors");
    await context.close();
  }

  // Text contrast in every colour theme, light and dark, at 4.5 to 1 for all text, the credit link included.
  let lowest = { ratio: Infinity };
  for (const { value: colour } of colourOptions) for (const theme of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addInitScript(([key, c, t]) => { try { localStorage.setItem(key, c); localStorage.setItem("theme", t); } catch {} }, [colourStorageKey, colour, theme]);
    const page = await context.newPage();
    for (const path of ["/learn", "/guides", ...comingSoon.slice(0, 1).map((e) => `/guides/${e.slug}`), ...released.map((e) => `/guides/${e.slug}`)]) {
      const tag = `contrast ${path} ${colour} ${theme}`;
      await page.goto(`${origin}${path}`, { waitUntil: "networkidle" });
      ok(await page.evaluate(([c, t]) => document.documentElement.getAttribute("data-colour") === c && document.documentElement.classList.contains("dark") === (t === "dark"), [colour, theme]), `${tag}: theme applied`);
      const rows = await page.evaluate(textContrast);
      ok(rows.length > 0, `${tag}: text measured`);
      const low = rows.filter((row) => row.ratio < 4.5);
      ok(low.length === 0, `${tag}: text under 4.5 to 1: ${JSON.stringify(low.slice(0, 5))}`);
      if (path.startsWith("/guides")) ok(rows.some((row) => row.credit && row.text === "Meet the coaches" && row.ratio >= 4.5), `${tag}: credit link measured at 4.5 to 1 or better`);
      for (const row of rows) if (row.ratio < lowest.ratio) lowest = { ...row, path, colour, theme };
    }
    await context.close();
  }
  console.log(`guides: lowest text contrast ${lowest.ratio} to 1, "${lowest.text}" on ${lowest.path} in ${lowest.colour} ${lowest.theme}`);
  console.log(`guides: ${checks} checks passed${withFixture ? " with the fixture" : " without the fixture"}`);
} finally {
  await browser.close();
}
