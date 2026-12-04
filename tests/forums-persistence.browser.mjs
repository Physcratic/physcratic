import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";

export async function verifyForumPersistenceBrowser(options) {
  const require = createRequire(import.meta.url);
  const browserTools = createRequire(join(options.browserTools, "package.json"));
  const { chromium } = browserTools("playwright");
  const { default: AxeBuilder } = browserTools("@axe-core/playwright");
  require("./axe-settle.cjs").settleAxeBuilder(AxeBuilder);
  const { build } = createRequire(require.resolve("tsx"))("esbuild");
  const katex = require.resolve("katex/dist/katex.min.css");
  const plex = [400, 500, 600, 700];
  const fontCss = plex.map(weight => `@font-face { font-family: IBM Plex Sans; font-weight: ${weight}; src: url(/plex-${weight}.woff2) format("woff2"); }`).join("");
  const styles = (await readFile(katex, "utf8")) + fontCss
    + ":root { --font-plex-sans: 'IBM Plex Sans', sans-serif; } body { font-family: var(--font-plex-sans); }";
  const directory = await mkdtemp(join(tmpdir(), "physcratic-forum-browser-"));
  const address = new URL(options.origin);
  assert.equal(address.hostname, "127.0.0.1");
  let browser;
  const server = createServer(async (incoming, outgoing) => {
    try {
      const url = new URL(incoming.url ?? "/", options.origin);
      if (url.origin !== options.origin) { outgoing.writeHead(400).end(); return; }
      outgoing.setHeader("Cache-Control", "private, no-store");
      if (url.pathname === "/app.js" || url.pathname === "/app.css") {
        outgoing.setHeader("Content-Type", url.pathname.endsWith(".js") ? "text/javascript" : "text/css");
        outgoing.end(await readFile(join(directory, url.pathname.slice(1))));
        return;
      }
      if (url.pathname === "/fixture-fonts.css") {
        outgoing.setHeader("Content-Type", "text/css");
        outgoing.end(styles);
        return;
      }
      const mathFont = /^\/fonts\/(KaTeX_[\w-]+\.woff2)$/.exec(url.pathname);
      const textFont = /^\/plex-(400|500|600|700)\.woff2$/.exec(url.pathname);
      if (mathFont || textFont) {
        const font = mathFont ? join(dirname(katex), "fonts", mathFont[1])
          : require.resolve(`@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-${textFont[1]}-normal.woff2`);
        outgoing.setHeader("Content-Type", "font/woff2");
        outgoing.end(await readFile(font));
        return;
      }
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) {
        if (typeof value === "string") headers.set(name, value);
      }
      if (url.pathname.startsWith("/api/forums")) {
        if (incoming.url?.split("?")[0] !== url.pathname) { outgoing.writeHead(404).end(); return; }
        const method = incoming.method ?? "GET";
        const response = await options.api(new Request(url, {
          method, headers, ...(method !== "GET" && method !== "HEAD" && {
            body: Readable.toWeb(incoming), duplex: "half",
          }),
        }));
        outgoing.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
        return;
      }
      const profile = /^\/u\/([a-z0-9_]{3,24})$/.exec(url.pathname);
      if (profile) {
        const response = await options.profile(new Request(url, { headers }), profile[1]);
        if (!response.ok) { outgoing.writeHead(response.status).end(); return; }
        const { profile: publicProfile } = await response.json();
        const name = publicProfile.displayName.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
        outgoing.setHeader("Content-Type", "text/html; charset=utf-8");
        outgoing.end(`<!doctype html><html lang="en"><title>Profile</title><main><h1>${name}</h1></main></html>`);
        return;
      }
      if (!/^\/forums(?:\/(?:[0-9a-f-]{36}|moderation))?$/.test(url.pathname)) { outgoing.writeHead(404).end(); return; }
      const accountMatch = await options.accountMatch(headers);
      outgoing.setHeader("Content-Type", "text/html; charset=utf-8");
      outgoing.end(`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Forums</title><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/fixture-fonts.css"></head><body class="bg-background text-foreground"><div id="root" data-account-match="${accountMatch ?? ""}"></div><script type="module" src="/app.js"></script></body></html>`);
    } catch {
      outgoing.writeHead(500).end();
    }
  });
  try {
    await build({
      entryPoints: ["tests/forums-persistence-harness.tsx"], outfile: join(directory, "app.js"),
      bundle: true, platform: "browser", format: "esm", jsx: "automatic",
      alias: { "@": process.cwd() }, define: { "process.env.NODE_ENV": '"production"' },
    });
    execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "app/globals.css",
      "-o", join(directory, "app.css"), "--content", "{tests/forums-persistence-harness.tsx,components/forums/*.tsx,components/ui/*.tsx}"], { stdio: "pipe" });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(Number(address.port), address.hostname, resolve);
    });
    browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }) });
    if (options.staffCookie) {
      const staff = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      try {
        const [name, ...value] = options.staffCookie.split("=");
        await staff.addCookies([{ name, value: value.join("="), url: options.origin }]);
        const page = await staff.newPage();
        await page.goto(options.origin + "/forums/moderation");
        await page.getByRole("button", { name: "Staff queue" }).click();
        const held = page.getByRole("article").filter({ hasText: "Moderation browser evidence" });
        await held.getByText("Hide content", { exact: true }).click();
        await held.getByRole("textbox", { name: "Reason" }).fill("Reviewed in browser fixture");
        if (process.env.FORUM_SCREENSHOTS) await page.screenshot({ path: join(process.env.FORUM_SCREENSHOTS, "forum-moderation-workspace.png"), fullPage: true });
        const confirmation = page.waitForResponse(response => response.url().endsWith("/moderation") && response.request().method() === "POST");
        await held.getByRole("button", { name: "Submit hide content" }).click();
        assert.equal((await confirmation).status(), 200);
        await page.getByText("Moderation browser evidence", { exact: true }).waitFor({ state: "hidden" });
      } finally {
        await staff.close();
      }
    }
    const entries = [{ width: 375, scheme: "dark" }, { width: 1440, scheme: "light" }];
    for (const { width, scheme } of entries) {
      const viewport = { width, height: 900 };
      const writer = await browser.newContext({ viewport, colorScheme: scheme });
      const responder = await browser.newContext({ viewport, colorScheme: scheme });
      const guest = await browser.newContext({ viewport, colorScheme: scheme });
      const errors = [];
      try {
        for (const context of [writer, responder, guest]) {
          await context.route("**/*", route => new URL(route.request().url()).origin === options.origin ? route.continue() : route.abort());
        }
        const login = async (context, cookie) => {
          const split = cookie.indexOf("=");
          await context.addCookies([{ name: cookie.slice(0, split), value: cookie.slice(split + 1), url: options.origin }]);
        };
        await login(writer, options.ownerCookie);
        await login(responder, options.otherCookie);
        const owner = await writer.newPage();
        owner.on("pageerror", error => errors.push(error.message));
        await owner.goto(options.origin + "/forums");
        await owner.getByText("Write a post", { exact: true }).click();
        const title = `Persistent pendulum ${width}`;
        await owner.getByRole("textbox", { name: "Title" }).fill(title);
        await owner.getByRole("textbox", { name: "Body" }).fill("Does $$T = 2$$ follow from the model?");
        if (width === 375) {
          await login(writer, options.otherCookie);
          const switched = owner.waitForResponse(response => response.request().method() === "POST");
          await owner.getByRole("button", { name: "Post topic" }).click();
          assert.equal((await switched).status(), 409);
          await owner.getByRole("alert").filter({ hasText: "Your account changed" }).waitFor();
          await login(writer, options.ownerCookie);

          const creates = [];
          let committed;
          const loseFirstResponse = async route => {
            if (route.request().method() !== "POST") { await route.fallback(); return; }
            creates.push(route.request().postDataJSON());
            const response = await route.fetch();
            assert.equal(response.status(), 200);
            const { id } = await response.json();
            if (creates.length === 1) { committed = id; await route.abort("failed"); }
            else { assert.equal(id, committed); await route.fulfill({ response }); }
          };
          await owner.route(options.origin + "/api/forums", loseFirstResponse);
          await owner.getByRole("button", { name: "Post topic" }).click();
          await owner.getByRole("alert").filter({ hasText: "Posting could not be confirmed" }).waitFor();
          assert.equal(await owner.getByRole("textbox", { name: "Title" }).getAttribute("readonly"), "");
          await owner.getByRole("button", { name: "Retry post" }).click();
          await owner.getByRole("heading", { name: title }).waitFor();
          assert.deepEqual(creates, [creates[0], creates[0]]);
          await owner.unroute(options.origin + "/api/forums", loseFirstResponse);
        } else {
          await owner.getByRole("button", { name: "Post topic" }).click();
        }
        await owner.getByRole("heading", { name: title }).waitFor();
        const threadUrl = owner.url();
        await owner.locator(".katex-mathml math").waitFor({ state: "attached" });
        assert.equal(await owner.locator(".katex-mathml").evaluate(math => getComputedStyle(math).position), "absolute");
        assert.equal(await owner.locator(".katex-html").getAttribute("aria-hidden"), "true");
        assert.deepEqual((await new AxeBuilder({ page: owner }).analyze()).violations.map(v => v.id), []);
        assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        const visitor = await guest.newPage();
        await visitor.goto(threadUrl);
        await visitor.getByRole("heading", { name: title }).waitFor();
        assert.equal(await visitor.getByRole("button", { name: "Upvote", exact: true }).count(), 0);
        assert.equal(await visitor.getByRole("textbox", { name: "Reply body" }).count(), 0);
        await visitor.getByRole("link", { name: "Fixture author" }).click();
        await visitor.getByRole("heading", { name: "Fixture author" }).waitFor();
        await visitor.goto(threadUrl);

        const other = await responder.newPage();
        other.on("pageerror", error => errors.push(error.message));
        await other.goto(threadUrl);
        await other.getByRole("button", { name: "Upvote", exact: true }).click();
        await other.getByRole("button", { name: "Remove upvote", exact: true }).waitFor();
        await other.getByRole("textbox", { name: "Reply body" }).fill("A second author's reply.");
        await other.getByRole("button", { name: "Post reply", exact: true }).click();
        const reply = other.getByRole("article", { name: "Reply" });
        await reply.getByText("A second author's reply.", { exact: true }).waitFor();
        await reply.getByRole("button", { name: "Edit reply", exact: true }).click();
        await reply.getByRole("textbox", { name: "Reply body" }).fill("A revised contribution.");
        await reply.getByRole("button", { name: "Save edit" }).click();
        await reply.getByText("A revised contribution.", { exact: true }).waitFor();
        if (process.env.FORUM_SCREENSHOTS) await other.screenshot({ path: join(process.env.FORUM_SCREENSHOTS, `persistent-thread-${width}-${scheme}.png`), fullPage: true });

        await owner.reload();
        const ownerReply = owner.getByRole("article", { name: "Reply" });
        await ownerReply.getByText("Reply here", { exact: true }).click();
        await ownerReply.getByRole("textbox", { name: "Reply body" }).fill("A nested response.");
        await ownerReply.getByRole("button", { name: "Post reply", exact: true }).click();
        await owner.getByRole("button", { name: "Show replies", exact: true }).click();
        await owner.getByText("A nested response.", { exact: true }).waitFor();
        await owner.getByRole("button", { name: "Edit post" }).click();
        await owner.getByRole("textbox", { name: "Title" }).fill("Stale draft");
        const concurrent = await writer.newPage();
        await concurrent.goto(threadUrl);
        await concurrent.getByRole("button", { name: "Edit post" }).click();
        await concurrent.getByRole("textbox", { name: "Title" }).fill(title + " newer");
        await concurrent.getByRole("button", { name: "Save edit" }).click();
        await concurrent.getByRole("heading", { name: title + " newer" }).waitFor();
        await concurrent.close();
        const refreshed = owner.waitForResponse(response => response.url().endsWith("/viewer") && response.ok());
        await owner.getByRole("textbox", { name: "Reply body" }).first().fill("A refresh from another action.");
        await owner.getByRole("button", { name: "Post reply", exact: true }).first().click();
        await refreshed;
        const stale = owner.waitForResponse(response => response.request().method() === "PATCH");
        await owner.getByRole("button", { name: "Save edit" }).click();
        assert.equal((await stale).status(), 409);
        await owner.getByRole("alert").filter({ hasText: "Forum content changed" }).waitFor();
        await owner.getByRole("button", { name: "Cancel", exact: true }).click();
        await owner.getByRole("heading", { name: title + " newer" }).waitFor();
        await owner.getByRole("button", { name: "Edit post" }).click();
        await owner.getByRole("textbox", { name: "Title" }).fill(title + " revised");
        await owner.getByRole("button", { name: "Save edit" }).click();
        await owner.getByRole("heading", { name: title + " revised" }).waitFor();
        await owner.getByRole("button", { name: "Delete post" }).click();
        await owner.getByRole("button", { name: "Confirm deletion" }).click();
        await owner.getByRole("heading", { name: "This post was deleted." }).waitFor();
        await owner.getByText("A revised contribution.", { exact: true }).waitFor();
        const childRequests = [];
        const observe = request => { if (new URL(request.url()).searchParams.has("parent")) childRequests.push(request.url()); };
        visitor.on("request", observe);
        await visitor.reload();
        await visitor.getByRole("heading", { name: "This post was deleted." }).waitFor();
        await visitor.getByText("A revised contribution.", { exact: true }).waitFor();
        assert.equal(await visitor.getByText("A nested response.", { exact: true }).count(), 0);
        assert.equal(childRequests.length, 0);
        await visitor.getByRole("button", { name: "Show replies", exact: true }).click();
        await visitor.getByText("A nested response.", { exact: true }).waitFor();
        assert.equal(childRequests.length, 1);
        visitor.off("request", observe);
        assert.equal(await visitor.getByText("Does", { exact: false }).count(), 0);
        assert.equal(await visitor.getByRole("article", { name: "This post was deleted." }).getByRole("link", { name: "Fixture author" }).count(), 0);
        await other.reload();
        await other.getByRole("button", { name: "Delete reply" }).click();
        await other.getByRole("button", { name: "Confirm deletion" }).click();
        await other.getByText("This reply was deleted.", { exact: true }).waitFor();
        await visitor.reload();
        await visitor.getByText("This reply was deleted.", { exact: true }).waitFor();
        await visitor.getByRole("button", { name: "Show replies", exact: true }).click();
        await visitor.getByText("A nested response.", { exact: true }).waitFor();
        assert.equal(await visitor.getByText("A revised contribution.", { exact: true }).count(), 0);
        if (process.env.FORUM_SCREENSHOTS) await visitor.screenshot({ path: join(process.env.FORUM_SCREENSHOTS, `persistent-tombstone-${width}-${scheme}.png`), fullPage: true });
        assert.deepEqual(errors, []);
        console.log(`Passed persistent Forums guest and verified journeys at ${width}px in ${scheme}`);
      } catch (error) {
        if (!errors.length) throw error;
        throw new Error(`Persistent Forums browser errors: ${errors.join("; ")}`, { cause: error });
      } finally {
        await Promise.all([writer.close(), responder.close(), guest.close()]);
      }
    }
  } finally {
    await browser?.close();
    if (server.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await rm(directory, { recursive: true, force: true });
  }
}
