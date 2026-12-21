import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createRequire } from "node:module";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const port = Number(process.env.FORUM_APP_TEST_PORT ?? 3199);
const origin = `http://127.0.0.1:${port}`;

async function withNext({ authUrl, forumUrl, admissionUrl, issuerUrl, memberUrl, staffUrl }, overrides, test, listenPort = port) {
  const listenOrigin = `http://127.0.0.1:${listenPort}`;
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(listenPort)], {
    env: {
      PATH: process.env.PATH, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1",
      FORUMS_ENABLED: "true", FORUMS_PERSISTENT_READS: "true", FORUMS_PERSISTENT_WRITES: "true",
      FORUMS_LOCAL_ORIGIN: listenOrigin, FORUMS_LOCAL_DATABASE_URL: forumUrl, FORUMS_LOCAL_ADMISSION_URL: admissionUrl,
      FORUMS_LOCAL_ISSUER_URL: issuerUrl, FORUMS_LOCAL_MEMBER_URL: memberUrl, FORUMS_LOCAL_STAFF_URL: staffUrl,
      DATABASE_URL: authUrl, BETTER_AUTH_URL: listenOrigin,
      BETTER_AUTH_SECRET: "ci-runtime-only-physcratic-synthetic-secret-0000000000000000000000",
      ...overrides,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exit = once(child, "exit");
  let log = "";
  child.stdout.on("data", bytes => { log += bytes; });
  child.stderr.on("data", bytes => { log += bytes; });
  try {
    for (let attempt = 0; !log.includes("Ready in"); attempt++) {
      if (child.exitCode !== null || attempt === 150) throw new Error("Local Next did not start.");
      await delay(100);
    }
    await test();
  } catch (error) {
    if (process.env.FORUM_APP_DEBUG === "1") console.error(log);
    throw error;
  } finally {
    if (child.exitCode === null) child.kill();
    await exit;
  }
}

async function api(client, route, status, { method = "GET", account, from = origin, data, extra } = {}) {
  const response = await client.fetch(origin + "/api/forums" + route, { method, data, headers: {
    ...(data !== undefined && { "Content-Type": "application/json" }), Origin: from, Connection: "close",
    ...(account && { "X-Community-Account": account }), ...extra,
  } });
  const body = await response.json();
  assert.equal(response.status(), status, `${method} ${route} returned ${JSON.stringify(body)}`);
  assert.match(response.headers()["cache-control"], /private, no-store/);
  assert.match(response.headers().vary, /Cookie/i);
  return body;
}

async function signIn(client, id, password, status = 200) {
  const email = id.includes("@") ? id : id + "@example.invalid";
  const result = await client.post(origin + "/api/auth/sign-in/email", {
    data: { email, password }, headers: { Origin: origin },
  });
  assert.equal(result.status(), status, `Real Better Auth sign-in returned ${await result.text()}`);
  if (status !== 200) return;
  const current = await client.get(origin + "/api/auth/get-session");
  assert.equal(current.status(), 200);
  const { session } = await current.json();
  const account = await api(client, "/session", 200, { extra: { "X-Forum-Session": session.id } });
  assert.deepEqual(Object.keys(account), ["accountMatch"]);
  assert.match(account.accountMatch, /^[\w-]{43}$/);
  return { token: account.accountMatch, session: session.id };
}

export async function verifyBuiltForums(options) {
  const { password, alice, bob, carol } = options;
  const require = createRequire(join(process.env.FORUM_APP_BROWSER_TOOLS, "package.json"));
  const { chromium, request } = require("playwright");
  const client = await request.newContext();
  let postId;
  async function signOut(client) {
    assert.equal((await client.post(origin + "/api/auth/sign-out", { headers: { Origin: origin }, data: {} })).status(), 200);
  }
  try {
    for (const env of [
      { FORUMS_ENABLED: "", FORUMS_PERSISTENT_READS: "" },
      { FORUMS_PERSISTENT_READS: "" },
      { VERCEL_ENV: "production" },
      { VERCEL_TARGET_ENV: "production" },
      { VERCEL_ENV: "preview" },
      { VERCEL: "1" },
    ]) await withNext(options, env.VERCEL || env.VERCEL_ENV || env.VERCEL_TARGET_ENV ? env : {
      ...env, DATABASE_URL: undefined, FORUMS_LOCAL_DATABASE_URL: "unusable",
    }, async () => {
      for (const endpoint of ["", "/session", "/moderation?scope=staff"]) await api(client, endpoint, 404);
      await api(client, "/moderation", 404, { method: "POST", data: {} });
      assert.equal((await client.get(origin + "/forums/moderation")).status(), 404);
    });
    await withNext(options, {}, async () => {
      await options.rawEvidenceGrant(true);
      try { await api(client, "", 503); }
      finally { await options.rawEvidenceGrant(false); }
      await api(client, "", 200);
      const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }) });
      try {
        const a = await browser.newContext({ viewport: { width: 375, height: 900 }, colorScheme: "dark" });
        const b = await browser.newContext();
        const c = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: "light" });
        for (const context of [a, b, c]) await context.route("**/*", route => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort());
        const owner = await signIn(a.request, alice, password);
        const reporter = await signIn(b.request, bob, password);
        const staff = await signIn(c.request, carol, password);
        await options.verify("unverified", true);
        const losingEligibility = await signIn(client, "unverified", password);
        await options.verify("unverified", false);
        assert.equal((await api(client, "/session", 200, { extra: { "X-Forum-Session": losingEligibility.session } })).accountMatch, null);
        await api(client, "/moderation?scope=mine", 403, { account: losingEligibility.token });
        await signOut(client);
        const draft = { title: "Built App Router topic", body: "Built app evidence", category: "general", requestId: randomUUID() };
        await api(client, "/", 401, { method: "POST", data: draft });
        await api(a.request, "", 403, { method: "POST", account: owner.token, from: "https://outside.example.invalid", data: draft });
        await api(b.request, "/session", 409, { extra: { "X-Forum-Session": owner.session } });
        const rejected = await options.mutationCount(alice);
        await api(b.request, "", 409, { method: "POST", account: owner.token, data: draft });
        assert.equal(await options.mutationCount(alice),rejected);
        const privateBefore = await options.privateCount(alice);
        await api(a.request,"/session",200,{extra:{"X-Forum-Session":owner.session}});
        assert.equal(await options.privateCount(alice),privateBefore+1);
        await api(a.request,"",415,{method:"POST",account:owner.token,data:"{",extra:{"Content-Type":"text/plain"}});
        await api(a.request,"",400,{method:"POST",account:owner.token,data:"{"});
        await api(a.request,"",400,{method:"POST",account:owner.token,data:{}});
        assert.equal(await options.mutationCount(alice),rejected+3,"malformed requests charge once before parsing");
        const charged = await options.mutationCount(alice);
        await api(a.request, "", 422, { method: "POST", account: owner.token, data: { ...draft, title: "I will hurt you" } });
        assert.equal(await options.mutationCount(alice), charged + 1, "a rejected domain transaction retains its admission charge");
        const page = await a.newPage();
        await page.goto(origin + "/forums");
        await page.getByText("Write a post", { exact: true }).click();
        await page.getByLabel("Title", { exact: true }).fill(draft.title);
        await page.getByLabel("Body", { exact: true }).fill(draft.body);
        const posted = page.waitForResponse(response => response.url() === origin + "/api/forums" && response.request().method() === "POST");
        await page.getByRole("button", { name: "Post topic" }).click();
        const result = await posted;
        if (result.status() !== 200) assert.fail(`Create returned ${result.status()}: ${await result.text()}`);
        await page.getByRole("heading", { name: draft.title }).waitFor({ timeout: 8000 }).catch(async error => {
          throw new Error(`Thread did not load at ${page.url()}: ${(await page.getByRole("alert").allTextContents()).join(" ")}`, { cause: error });
        });
        assert.equal(await options.mutationCount(alice),charged+2,"execution leaves one account charge for the successful write");
        postId = new URL(page.url()).pathname.split("/").at(-1);
        const thread = "/" + postId;
        assert.equal((await api(client, thread, 200)).body, draft.body);
        const reply = await api(b.request, thread + "/replies", 200, {
          method: "POST", account: reporter.token, data: { body: "An independent reply", requestId: randomUUID() },
        });
        assert.equal((await api(client, thread + "/replies", 200)).items[0].id, reply.id);
        const target = { kind: "post", postId };
        const report = { op: "report", target, revision: 1, requestId: randomUUID(), reason: "Built app private case reason" };
        const submit = { method: "POST", account: reporter.token, data: report };
        const receipt = await api(b.request, "/moderation", 200, submit);
        assert.deepEqual(await api(b.request, "/moderation", 200, submit), receipt);
        await api(b.request, "/moderation?scope=staff", 403, { account: reporter.token });
        const mine = await api(b.request, "/moderation?scope=mine", 200, { account: reporter.token });
        assert.equal(mine.cases.find(row => row.id === receipt.id).evidence, null);
        const queue = await api(c.request, "/moderation?scope=staff", 200, { account: staff.token });
        const row = queue.cases.find(row => row.id === receipt.id);
        assert.equal(row.evidence.body, draft.body);
        const staffPage = await c.newPage();
        const workspace = await staffPage.goto(origin + "/forums/moderation");
        assert.match(workspace.headers()["cache-control"], /no-store/);
        assert.doesNotMatch(await workspace.text(), /Built app private case reason|Built app evidence/);
        const staffQueueUrl = origin + "/api/forums/moderation?scope=staff";
        const delayed = Promise.withResolvers();
        const ready = Promise.withResolvers();
        await staffPage.route(staffQueueUrl, async route => {
          const response = await route.fetch();
          assert.equal(response.status(), 200);
          ready.resolve();
          await delayed.promise;
          await route.fulfill({ response }).catch(() => {});
        }, { times: 1 });
        await staffPage.getByRole("button", { name: "Staff queue" }).click();
        await Promise.race([ready.promise, delay(5000).then(() => { throw new Error("Staff request did not arrive."); })]);
        // Advance only the synthetic fixture's sign-in window. Keep the real auth limiter enabled.
        await options.expireSignInWindow();
        await signOut(c.request);
        const switched = await signIn(c.request, bob, password);
        const rebound = staffPage.waitForResponse(response => response.url() === origin + "/api/forums/session" && response.ok());
        await staffPage.evaluate(() => window.dispatchEvent(new StorageEvent("storage", {
          key: "better-auth.message", newValue: JSON.stringify({ event: "session", data: { trigger: "signout" } }),
        })));
        assert.equal((await (await rebound).json()).accountMatch, switched.token);
        delayed.resolve();
        await staffPage.getByText(report.reason, { exact: true }).waitFor();
        assert.equal(await staffPage.getByText(draft.body, { exact: true }).count(), 0);
        await signOut(c.request);
        const staffAgain = await signIn(c.request, carol, password);
        await api(c.request, "/moderation?scope=staff", 409, { account: staff.token });
        assert.notEqual(staffAgain.token, staff.token);
        await staffPage.reload();
        await staffPage.getByRole("button", { name: "Staff queue" }).click();
        const card = staffPage.getByRole("article").filter({ hasText: report.reason });
        await card.getByText("Hide reported content", { exact: true }).click();
        await card.locator("details[open]").getByLabel("Reason", { exact: true }).fill("Synthetic staff decision");
        await card.getByRole("button", { name: "Submit hide reported content" }).click();
        await staffPage.getByRole("heading", { name: draft.title }).waitFor();
        await api(client, thread, 404);
        await api(client, thread + "/replies", 404);
        const hidden = await client.get(origin + "/forums" + thread, { headers: { RSC: "1" } });
        assert.match(hidden.headers()["cache-control"], /no-store/);
        assert.doesNotMatch(await hidden.text(), /Built app (evidence|private case reason)/);
        await options.restrictOwner();
        await page.goto(origin + "/forums/moderation");
        const held = page.getByRole("article").filter({ hasText: draft.title });
        await held.getByText("Delete my post", { exact: true }).press("Enter");
        await held.getByRole("button", { name: "Confirm deletion" }).click();
        await page.getByText("Your content was deleted.", { exact: true }).waitFor();
        await options.checkRemoval(postId, reply.id);
        await api(a.request, "", 403, { method: "POST", account: owner.token, data: draft });

        // A new session to the same account cannot reuse the old tab's account token.
        await signOut(a.request);
        await api(a.request, "/moderation?scope=mine", 401, { account: owner.token });
        const newOwner = await signIn(a.request, alice, password);
        assert.notEqual(newOwner.token, owner.token);
        await api(a.request, "/moderation?scope=mine", 409, { account: owner.token });
        await api(a.request, "/moderation?scope=mine", 200, { account: newOwner.token });
      } finally {
        await browser.close();
      }
    });
    const second = `http://127.0.0.1:${port + 1}`;
    await withNext(options, {}, async () => {
      await withNext(options, {}, async () => {
        await Promise.all([
          api(client, "", 200),
          fetch(second + "/api/forums").then(response => assert.equal(response.status, 200)),
        ]);
        await options.admissionLimit("nearly-full");
        const attempts = await Promise.all(Array.from({ length: 16 }, (_, i) =>
          fetch((i % 2 ? origin : second) + "/api/forums", {
            headers: { "x-vercel-forwarded-for": `192.0.2.${i + 10}`, Connection: "close" },
          })));
        assert.deepEqual(attempts.map(item => item.status).sort(), [...Array(4).fill(200), ...Array(12).fill(429)]);
        assert.equal(await options.admissionCount(), 3600);
        const owner = await signIn(client,alice,password);
        await options.privateNearLimit(alice);
        const authenticated = await Promise.all(Array.from({length:8},(_,i) =>
          client.get((i%2 ? origin : second)+"/api/forums/session",{
            headers:{"X-Forum-Session":owner.session,Connection:"close"},
          })));
        assert.deepEqual(authenticated.map(response=>response.status()).sort(),[200,200,200,200,429,429,429,429]);
        assert.equal(await options.privateCount(alice),180);
        await signOut(client);
        await options.expirePrivateWindow();
      }, port + 1);
    });
    await withNext(options, {}, async () => {
      await api(client, "", 429);
      await options.admissionLimit("expire");
      await api(client, "", 200);
      assert.equal(await options.admissionCount(), 1);
      await options.reserveAvailable(false);
      try { await api(client, "", 503); }
      finally { await options.reserveAvailable(true); }
      await api(client, "", 200);
    });
    await withNext(options, { FORUMS_PERSISTENT_WRITES: "" }, async () => {
      const owner = await signIn(client, alice, password);
      const charged = await options.mutationCount(alice);
      const thread = "/" + postId;
      const reply = thread + "/replies/" + randomUUID();
      const target = { kind: "post", postId };
      const writes = [
        ["POST", ""], ["POST", thread + "/replies"], ["PATCH", thread], ["PATCH", reply],
        ["DELETE", thread], ["DELETE", reply], ["PUT", thread + "/vote"], ["PUT", reply + "/vote"],
      ].map(([method, route]) => ({ method, route, data: {} }));
      for (const [op, decision] of [
        ["report"], ["appeal"], ["review", "held"], ["review", "hidden"], ["review", "visible"],
        ["resolve-report", "actioned"], ["resolve-report", "dismissed"], ["resolve-appeal", "accepted"],
        ["resolve-appeal", "rejected"], ["close-stale"], ["lock", "locked"], ["lock", "open"],
      ]) writes.push({ method: "POST", route: "/moderation", data: { op, target, decision } });
      for (const { method, route, data } of writes) await api(client, route, 503, { method, account: owner.token, data });
      assert.equal(await options.mutationCount(alice), charged);
      await api(client, "", 200);
      await api(client, "/moderation?scope=mine", 200, { account: owner.token });
    });
  } finally {
    await client.dispose();
  }
}
