// Run after a frozen install and Next build. The same local artifact is started
// with disabled, Production and Preview runtime settings. No database is used.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import settleAxe from "./axe-settle.cjs";

const require = process.env.AUTHORING_BROWSER_TOOLS
  ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json"))
  : createRequire(import.meta.url);
const { chromium } = require("playwright");
const { AxeBuilder } = require("@axe-core/playwright");
settleAxe.settleAxeBuilder(AxeBuilder);

const port = Number(process.env.FORUM_TEST_PORT ?? 3191);
const origin = `http://127.0.0.1:${port}`;
const screenshots = process.env.FORUM_SCREENSHOTS;
const postPath = "/forums/pendulum-amplitude";
const postTitle = /When does the period of a pendulum/;
const forbidden = /accountId|privateEmail|moderationEvidence|hidden-marker|held-marker|restricted-descendant|deleted-marker|fifth-level/i;
if (screenshots) await mkdir(screenshots, { recursive: true });

async function withServer(environment, enabled, run) {
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      VERCEL_ENV: environment,
      ...(enabled && { FORUMS_ENABLED: "true" }),
      BETTER_AUTH_SECRET: "ci-build-only-physcratic-synthetic-secret-0000000000000000",
      BETTER_AUTH_URL: origin,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const result = once(child, "exit");
  let log = "";
  child.stdout.on("data", buffer => { log += buffer.toString(); });
  child.stderr.on("data", buffer => { log += buffer.toString(); });
  try {
    for (let attempt = 0; ; attempt++) {
      if (child.exitCode !== null || attempt === 100) throw Error("Next did not start.\n" + log);
      if (log.includes("Ready in")) break;
      await delay(100);
    }
    await run();
  } finally {
    if (child.exitCode === null) child.kill();
    await result;
  }
}

async function document(path, status) {
  const response = await fetch(origin + path);
  assert.equal(response.status, status, path);
  if (path.startsWith("/forums")) {
    assert.ok(response.headers.get("content-security-policy-report-only"), path);
    assert.equal(response.headers.get("content-security-policy"), null, path);
  }
  return response.text();
}

for (const [environment, enabled] of [["preview", false], ["production", true]]) {
  await withServer(environment, enabled, async () => {
    for (const path of ["/forums", postPath]) {
      const html = await document(path, 404);
      assert.doesNotMatch(html, /Mira Chen|pendulum start to depend|Try the composer/);
    }
    const dashboard = await document("/dashboard", 200);
    assert.doesNotMatch(dashboard, /href="\/forums"/);
    assert.match(dashboard, /Workspace|Problem Studio/);
    console.log(`Passed ${environment} ${enabled ? "all-on" : "flag absent"} denial and dashboard navigation`);
  });
}

await withServer("preview", true, async () => {
  const feed = await document("/forums", 200);
  assert.match(feed, /name="robots" content="noindex, nofollow"/);
  const thread = await document(postPath, 200);
  assert.match(thread, /name="robots" content="noindex, nofollow"/);
  assert.doesNotMatch(feed + thread, forbidden);
  for (const path of ["/forums", postPath]) {
    const rsc = await fetch(origin + path, { headers: { RSC: "1" } });
    assert.equal(rsc.status, 200, path);
    assert.match(rsc.headers.get("content-type") ?? "", /text\/x-component/);
    assert.match(rsc.headers.get("cache-control") ?? "", /no-store/);
    assert.doesNotMatch(await rsc.text(), forbidden);
  }
  assert.doesNotMatch(await document("/sitemap.xml", 200), /\/forums(?:[</?]|$)/);
  for (const id of ["missing", "held-experiment", "hidden-experiment", "deleted-experiment"]) {
    assert.doesNotMatch(await document("/forums/" + id, 404), forbidden);
  }
  assert.equal((await fetch(origin + "/api/forums")).status, 404);
  assert.equal((await fetch(origin + "/api/forums/moderation?scope=staff")).status, 404);
  assert.equal((await fetch(origin + "/forums/moderation")).status, 404);
  assert.equal((await fetch(origin + "/api/forums", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: "{}",
  })).status, 404);

  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }),
  });
  try {
    for (const theme of ["light", "dark"]) {
      for (const width of [375, 390, 768, 1440]) {
        const context = await browser.newContext({ viewport: { width, height: width === 1440 ? 1000 : 900 }, colorScheme: theme });
        try {
          await context.route("**/*", route => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort());
          await context.addInitScript(value => {
            localStorage.setItem("theme", value);
          }, theme);
          const page = await context.newPage();
          const mutations = [];
          page.on("request", request => {
            const method = request.method();
            // Report-only CSP sends its existing diagnostics independently of Forums.
            if (method === "POST" && request.url() === origin + "/api/csp-report") return;
            if (!["GET", "HEAD", "OPTIONS"].includes(method)) mutations.push(method + " " + request.url());
          });
          const nav = page.getByRole("navigation", { name: "Main navigation", exact: true });
          const main = page.getByRole("main");
          const forumLink = nav.getByRole("link", { name: "Forums", exact: true });
          const menu = page.getByRole("button", { name: "Menu", exact: true });

          async function audit(stage) {
            await page.waitForFunction(value => document.documentElement.classList.contains(value), theme);
            assert.equal(await main.getByRole("heading", { level: 1 }).count(), 1, stage);
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, stage);
            const undersized = await main.locator("a, button, summary, input, select, textarea").evaluateAll(controls =>
              controls.flatMap(control => {
                const box = control.getBoundingClientRect();
                if (!box.width || !box.height || (box.width >= 44 && box.height >= 44)) return [];
                return [control.textContent?.trim() || control.id];
              }),
            );
            assert.deepEqual(undersized, [], stage);
            if (stage === "composer") {
              const contrasts = await main.locator("#forum-title, #forum-category, #forum-body").evaluateAll(fields => {
                const rgba = value => value.match(/[0-9.]+/g).map(Number);
                const over = ([r, g, b, alpha = 1], under) =>
                  [r, g, b].map((channel, index) => channel * alpha + under[index] * (1 - alpha));
                const luminance = rgb => rgb.map(channel => {
                  const value = channel / 255;
                  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
                }).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);

                return fields.map(field => {
                  const ancestors = [];
                  for (let node = field.parentElement; node; node = node.parentElement) ancestors.push(node);
                  const backdrop = ancestors.reverse().reduce((color, node) =>
                    over(rgba(getComputedStyle(node).backgroundColor), color), [255, 255, 255]);
                  const border = over(rgba(getComputedStyle(field).borderTopColor), backdrop);
                  const light = Math.max(luminance(backdrop), luminance(border));
                  const dark = Math.min(luminance(backdrop), luminance(border));
                  return { id: field.id, ratio: (light + 0.05) / (dark + 0.05) };
                });
              });
              assert.equal(contrasts.length, 3);
              for (const { id, ratio } of contrasts) assert.ok(ratio >= 3, `${theme} ${id}: ${ratio.toFixed(2)}:1`);
            }
            const { violations } = await new AxeBuilder({ page }).include("main").analyze();
            assert.deepEqual(violations.map(issue => [issue.id, issue.nodes.map(node => node.target)]), [], stage);
            if (screenshots && [375, 1440].includes(width)) {
              await page.screenshot({ path: join(screenshots, `${stage}-${width}-${theme}.png`), fullPage: true, animations: "disabled" });
            }
          }

          await page.goto(origin + "/dashboard?view=guide");
          if (width < 1024) await menu.click();
          await forumLink.waitFor();
          assert.equal(await forumLink.getAttribute("aria-current"), null);
          assert.match(await nav.getByRole("link", { name: "Problems", exact: true }).getAttribute("href"), /^\/dashboard\?view=problems$/);
          await forumLink.click();
          await main.getByRole("heading", { name: "Forums", exact: true }).waitFor();
          if (width < 1024) await menu.click();
          assert.equal(await forumLink.getAttribute("aria-current"), "page");
          assert.equal(await nav.getByRole("link", { name: "Lobby" }).getAttribute("aria-current"), null);
          if (width < 1024) await page.keyboard.press("Escape");
          await main.getByRole("link", { name: postTitle }).waitFor();
          const medal = main.getByLabel("Gold IPhO 2025: medal details");
          await medal.focus();
          await page.keyboard.press("Enter");
          await main.getByText(/Certificate reviewed privately/).waitFor();
          await page.keyboard.press("Enter");
          await audit("feed");

          const sort = main.getByRole("navigation", { name: "Sort posts" });
          await sort.getByRole("link", { name: "Top" }).click();
          await page.waitForURL("**/forums?sort=top");
          await page.waitForFunction(() => document.querySelector("article h2")?.textContent?.includes("Drawing better constraint diagrams"));
          const categories = main.getByRole("navigation", { name: "Forum categories" });
          await categories.getByRole("link", { name: "Physics", exact: true }).click();
          await page.waitForURL("**/forums?category=physics&sort=top");
          await page.waitForFunction(() => document.querySelectorAll("article h2").length === 2);
          assert.match(page.url(), /category=physics&sort=top/);
          await main.getByRole("link", { name: postTitle }).click();
          await main.getByRole("heading", { name: postTitle, level: 1 }).waitFor();
          await page.waitForURL("**" + postPath);
          if (width < 1024) await menu.click();
          assert.equal(await forumLink.getAttribute("aria-current"), "page");
          if (width < 1024) await page.keyboard.press("Escape");
          await page.reload();
          await main.getByRole("heading", { name: postTitle, level: 1 }).waitFor();
          assert.ok(await main.locator(".katex").count() >= 2);
          assert.ok(await main.locator('[data-reply-depth="4"]').count());
          assert.equal(await main.locator('[data-reply-depth="5"]').count(), 0);
          await main.getByText("This reply was deleted.", { exact: true }).waitFor();
          await main.getByText(/release the bob from rest/).waitFor();
          assert.doesNotMatch(await page.content(), forbidden);
          await audit("thread");

          await main.getByRole("link", { name: "Back to Forums" }).click();
          const composer = main.getByText("Try the composer", { exact: true });
          await composer.waitFor();
          await composer.focus();
          await page.keyboard.press("Enter");
          const title = main.getByRole("textbox", { name: "Title" });
          await title.waitFor();
          await page.keyboard.press("Tab");
          assert.equal(await title.evaluate(element => element === document.activeElement), true);
          assert.equal(await title.getAttribute("maxlength"), "160");
          const body = main.getByRole("textbox", { name: "Body" });
          await title.fill("How do air resistance and the release angle change the period of a pendulum?");
          await main.getByLabel("Category", { exact: true }).selectOption("olympiad");
          const sample = String.raw`Suppose the initial angle is small. I would compare this estimate with ten timed swings.
$$T = 2\pi\sqrt{\frac{L}{g}}$$`;
          await body.fill(sample);
          const preview = main.getByRole("region", { name: "Preview" });
          await preview.locator(".katex").waitFor();
          await preview.getByText(/only shown here/).waitFor();
          await audit("composer");

          const longTitle = "Electromagnetic".repeat(10);
          await title.fill(longTitle);
          await preview.getByText(longTitle, { exact: true }).waitFor();
          const long = "x+".repeat(105) + "x";
          await body.fill(`<img src=x onerror=alert(1)> $$${long}$$ $$\\href{https://example.invalid}{x}$$ $$\\frac{1}$$`);
          await preview.getByText("<img src=x onerror=alert(1)>", { exact: true }).waitFor();
          assert.equal(await preview.locator("img, a").count(), 0);
          assert.equal(await preview.getByText("Equation could not be rendered.", { exact: true }).count(), 2);
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
          await body.fill("$$".repeat(2000));
          await preview.getByText("Equation could not be rendered.", { exact: true }).first().waitFor();
          assert.ok(await preview.getByText("Equation could not be rendered.", { exact: true }).count() <= 7);
          await title.press("Enter");
          assert.equal(await main.getByRole("button", { name: /submit|save|post|vote|reply/i }).count(), 0);
          await page.reload();
          await composer.waitFor();
          if (!(await title.isVisible())) await composer.click();
          assert.equal(await title.inputValue(), "");
          assert.equal(await body.inputValue(), "");
          assert.deepEqual(mutations, []);
          console.log(`Passed Forums feed, thread and composer at ${width}px in ${theme}`);
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
});
