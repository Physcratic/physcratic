import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const browserTools = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(resolve(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : require;
// Use the package whose CLI installed Chromium. The axe dependency can
// bring a different playwright-core revision to the top-level tools folder.
const { chromium } = browserTools("playwright");
const bundle = await createRequire(require.resolve("tsx"))("esbuild").build({
  entryPoints: ["tests/competition-publication-harness.tsx"], bundle: true, write: false, outfile: "bundle.js", format: "esm",
  platform: "browser", jsx: "automatic", alias: { "@": process.cwd() },
  define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" },
});
const css = execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "app/globals.css"], { maxBuffer: 8_000_000 });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const origin = "http://127.0.0.1:41839";
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 893 } });
    page.setDefaultTimeout(30000);
    const errors = [], changes = [], cancellations = [];
    page.on("pageerror", error => errors.push(error.message));
    let handle = null;
    const round = {
      id:"fixture", name:"Practice round", description:"Synthetic upcoming round.",
      startsAt:new Date(Date.now() + 86_400_000).toISOString(), durationMinutes:30, launchOnPublish:false,
      published:true, rated:false, version:4, problemIds:["synthetic-problem"], cancellationAvailable:true, cancelledAt:null,
    };
    await page.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url()), path = url.pathname;
      const json = data => route.fulfill({ json:data });
      if (url.origin !== origin) { errors.push("Unexpected origin " + url.origin); return route.abort(); }
      if (path === "/bundle.js") return route.fulfill({ contentType:"text/javascript",body:bundle.outputFiles[0].text });
      if (path === "/style.css") return route.fulfill({ contentType:"text/css",body:css });
      if (path === "/api/auth/get-session") return json({session:{id:"session",userId:"test-user"}, user:{id:"test-user",emailVerified:true}});
      if (path === "/api/rankings/preference") {
        if (req.headers()["x-rankings-account"] !== "test-user") errors.push("Preference request missing account guard.");
        if (req.method() === "POST") {
          const change = req.postDataJSON();
          changes.push(change);
          handle = change.action === "withdraw" ? null : change.handle;
        }
        return json({ handle });
      }
      if (path === "/api/rankings") return json({
        rankings:handle ? [{handle,rank:1,rating:1240,change:40,contests:1,updatedAt:"2026-12-01T12:00:00Z"}] : [],
        pagination:{page:1,pageSize:25,total:handle ? 1 : 0,totalPages:1},
      });
      if (path === "/api/contests/admin" && req.method() === "GET") return json({contests:[round], problems:[]});
      if (path === "/api/contests/admin/fixture/cancel" && req.method() === "POST") {
        cancellations.push(req.postDataJSON());
        round.cancelledAt = new Date().toISOString();
        round.version++;
        return json({contest:round});
      }
      if (req.isNavigationRequest() && ["/rankings","/manage"].includes(path)) return route.fulfill({
        contentType:"text/html", body:'<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><main id="root"></main><script type="module" src="/bundle.js"></script></html>',
      });
      errors.push("Unexpected request " + req.method() + " " + path);
      return route.abort();
    });
    await page.goto(origin + "/rankings");
    await page.getByText("No rated results yet.", {exact:true}).waitFor();
    const summary = page.getByText("My ranking visibility", {exact:true});
    await summary.waitFor();
    await page.keyboard.press("Tab");
    assert.equal(await summary.evaluate(el => document.activeElement === el), true, "Tab reaches disclosure");
    await page.keyboard.press("Enter");
    const input = page.getByRole("textbox", {name:"Public ranking handle"});
    await input.waitFor();
    await page.keyboard.press("Tab");
    assert.equal(await input.evaluate(el => document.activeElement === el), true, "Tab reaches handle");
    await page.keyboard.type("physics_test");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.getByRole("cell", {name:/physics_test/}).waitFor();
    await input.fill("renamed_test");
    await input.press("Enter");
    await page.getByRole("cell", {name:/renamed_test/}).waitFor();
    assert.equal(await page.getByRole("cell", {name:/physics_test/}).count(),0);
    await page.getByRole("button",{name:"Make my ranking private"}).press("Enter");
    await page.getByText("No rated results yet.", {exact:true}).waitFor();
    assert.deepEqual(changes,[{action:"publish",handle:"physics_test",consentVersion:1},{action:"publish",handle:"renamed_test",consentVersion:1},{action:"withdraw"}]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    await page.reload();
    await summary.press("Enter");
    await input.waitFor();
    assert.equal(await input.inputValue(),"");

    await page.goto(origin + "/manage");
    const cancel = page.getByRole("button",{name:"Cancel contest",exact:true});
    await cancel.waitFor().catch(async error => { throw new Error(`${error.message}\n${await page.locator("body").innerText()}\n${errors.join("\n")}`); });
    await cancel.press("Enter");
    const dialog = page.getByRole("alertdialog", {name:"Cancel Practice round?"});
    await dialog.waitFor();
    const keep = dialog.getByRole("button",{name:"Keep scheduled"});
    assert.equal(await keep.evaluate(el => document.activeElement === el), true, "Dialog defaults to keeping the round");
    await page.keyboard.press("Enter");
    await dialog.waitFor({state:"hidden"});
    assert.equal(cancellations.length,0);
    await cancel.press("Enter");
    await dialog.waitFor();
    await page.keyboard.press("Tab");
    const confirm = dialog.getByRole("button",{name:"Confirm cancellation"});
    assert.equal(await confirm.evaluate(el => document.activeElement === el), true, "Tab reaches confirmation");
    await page.keyboard.press("Enter");
    await dialog.waitFor({state:"hidden"});
    await page.getByText("Contest cancelled. Registration is closed.",{exact:true}).waitFor();
    assert.equal(await cancel.count(),0);
    assert.deepEqual(cancellations,[{version:4,confirmed:true}]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    await page.reload();
    await page.getByText("Cancelled",{exact:true}).waitFor();
    assert.equal(await cancel.count(),0);
    assert.deepEqual(errors,[]);
    console.log(width + "px passed: keyboard publish, rename and withdraw, live rankings refresh, private after reload, keep scheduled and confirm cancellation, cancelled after reload, no horizontal overflow.");
    await page.close();
  }
} finally {
  await browser.close();
}
