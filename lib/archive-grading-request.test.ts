import assert from "node:assert/strict";
import net from "node:net";
import test, { mock } from "node:test";
import { readFileSync } from "node:fs";
import { handleArchiveGrade } from "./archive-grading-request";
import { gradeArchiveAnswers } from "./archive-grading";
import { getArchiveDefinition, archiveVersion } from "./archive-grading/catalog";

const origins = ["https://physcratic.example"];
const definition = getArchiveDefinition("incline")!;
const body = { problemId: "incline", version: archiveVersion(definition), answers: [{ partId: "answer", latex: String.raw`\frac{49}{10}` }] };
function request(payload: unknown = body, headers: Record<string, string> = {}) {
  return new Request("https://physcratic.example/api/archive-grade", { method: "POST", headers: { Origin: origins[0], "Content-Type": "application/json", ...headers }, body: typeof payload === "string" ? payload : JSON.stringify(payload) });
}
test("anonymous and cookie-bearing requests have identical stateless outcomes", async () => {
  for (const headers of [{}, { Cookie: "better-auth.session_token=unused" }] as Record<string, string>[]) {
    const response = await handleArchiveGrade(request(body, headers), origins);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(response.headers.get("Set-Cookie"), null);
    const result = await response.json();
    assert.equal(result.results[0].status, "correct");
    assert.equal(result.version, body.version);
  }
});
test("origin, content type, stale versions, malformed JSON and bounded bodies", async () => {
  assert.equal((await handleArchiveGrade(request(body, { Origin: "https://evil.example" }), origins)).status, 403);
  assert.equal((await handleArchiveGrade(request(body, { Origin: "null" }), origins)).status, 403);
  assert.equal((await handleArchiveGrade(request(body, { "Sec-Fetch-Site": "cross-site" }), origins)).status, 403);
  assert.equal((await handleArchiveGrade(request(body, { "Content-Type": "text/plain" }), origins)).status, 415);
  assert.equal((await handleArchiveGrade(request({ ...body, version: "0".repeat(64) }), origins)).status, 409);
  assert.equal((await handleArchiveGrade(request("{"), origins)).status, 400);
  assert.equal((await handleArchiveGrade(request(" ".repeat(65537)), origins)).status, 413);
  assert.equal((await handleArchiveGrade(request(body, { "Content-Length": "65537" }), origins)).status, 413);
  assert.equal((await handleArchiveGrade(request({ ...body, problemId: "contest" }), origins)).status, 404);
  assert.equal((await handleArchiveGrade(request({ ...body, expected: 4.9 }), origins)).status, 400);
  assert.equal((await handleArchiveGrade(request({ ...body, answers: Array(65).fill(body.answers[0]) }), origins)).status, 400);
});
test("grading dependency graph has no auth, database, storage, progress or submission writes", () => {
  const checked = new Set<string>();
  function inspect(path: string) {
    if (checked.has(path)) return;
    checked.add(path);
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    assert.doesNotMatch(source, /from ["'](?:@\/lib\/|\.\/|\.\.\/)*(?:db|auth|blob|progress-store|submission-store)(?:[\/"'])|console\.(?:log|info)|recordResult|writeFile/);
    for (const match of source.matchAll(/(?:import|export)[\s\S]*?from\s*["'](\.[^"']+)["']/g)) {
      const target = new URL(`${match[1]}.ts`, new URL(path, import.meta.url));
      if (target.pathname.includes("/lib/")) inspect(target.href);
    }
  }
  inspect("./archive-grading-request.ts");
  const reader = readFileSync(new URL("../components/physics/problem-reader.tsx", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../components/physics/archive-answer-panel.tsx", import.meta.url), "utf8");
  const form = readFileSync(new URL("../components/physics/answer-check-form.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(form, /fetch\(|journal|PracticeCheck/, "the form only draws, the panel sends and keeps checks");
  assert.doesNotMatch(reader + panel + form, /useProblemHistory|recordResult|\/api\/progress|\/api\/submissions|localStorage|sessionStorage/);
  assert.match(panel, /JSON\.stringify\(\{ problemId, version: data\.version, answers:/);
  assert.doesNotMatch(panel, /JSON\.stringify\([^\n]*working/);
});

test("grading makes no network call of any kind while it runs", async () => {
  // Behaviour: every way out of the process is stubbed to record a call, then a correct, a wrong and an unreadable answer are graded.
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: unknown) => { calls.push(`fetch ${String(input)}`); throw new Error("network is off"); }) as typeof fetch;
  const connect = mock.method(net.Socket.prototype, "connect", function () { calls.push("socket connect"); throw new Error("network is off"); });
  try {
    for (const latex of [String.raw`\frac{49}{10}`, "1", String.raw`\frac{`]) {
      const response = await handleArchiveGrade(request({ ...body, answers: [{ partId: "answer", latex }] }), origins);
      assert.equal(response.status, 200, latex);
    }
  } finally {
    globalThis.fetch = realFetch;
    connect.mock.restore();
  }
  assert.deepEqual(calls, [], "grading touched the network");
});

test("no file in the grading graph can reach the network", () => {
  // Source: the request handler and everything it imports from lib/ may not name any network primitive.
  const network = /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|from\s*["'](?:node:)?(?:https?|net|tls|dns|http2|dgram)["']|require\(["'](?:node:)?(?:https?|net|tls|dns)["']\)|import\(\s*["']https?:/;
  const seen = new Set<string>();
  function walk(path: string) {
    if (seen.has(path)) return;
    seen.add(path);
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    assert.doesNotMatch(source, network, `${path} names a network primitive`);
    for (const match of source.matchAll(/(?:import|export)[\s\S]*?from\s*["'](\.[^"']+)["']/g)) {
      const target = new URL(`${match[1]}.ts`, new URL(path, import.meta.url));
      if (target.pathname.includes("/lib/")) walk(target.href);
    }
  }
  walk("./archive-grading-request.ts");
  assert.ok(seen.size > 3, "the walk reached the grading code");
});

test("each refused check says what to do in plain words, with no semicolons", async (t) => {
  const said = async (req: Request) => { const response = await handleArchiveGrade(req, origins); return [response.status, (await response.json()).error]; };
  const reload = "Reload the page and try again.";
  assert.deepEqual(await said(request(body, { Origin: "https://evil.example" })), [403, reload]);
  assert.deepEqual(await said(request(body, { "Content-Type": "text/plain" })), [415, reload]);
  assert.deepEqual(await said(request("{")), [400, reload]);
  assert.deepEqual(await said(request(" ".repeat(65537))), [413, "That's too much to check at once. Shorten your answers."]);
  assert.deepEqual(await said(request(body, { "Content-Length": "65537" })), [413, "That's too much to check at once. Shorten your answers."]);
  const unreadable = "We couldn't read this check. Reload the page and try again.";
  assert.deepEqual(await said(request({ ...body, expected: 4.9 })), [400, unreadable]);
  assert.deepEqual(await said(request({ ...body, answers: [{ partId: "nope", latex: "1" }] })), [400, unreadable]);
  assert.deepEqual(await said(request({ ...body, answers: [body.answers[0], body.answers[0]] })), [400, unreadable]);
  assert.deepEqual(await said(request({ ...body, problemId: "contest" })), [404, "This problem has no automatic checks. Compare your answer with the worked solution."]);
  assert.deepEqual(await said(request({ ...body, version: "0".repeat(64) })), [409, "This problem was updated since you opened it. Press Refresh answer fields, then check again."]);
  // A body that never finishes arrives after the 15 second read limit.
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const stalled = new Request("https://physcratic.example/api/archive-grade", { method: "POST", headers: { Origin: origins[0], "Content-Type": "application/json" }, body: new ReadableStream({ pull() { return new Promise(() => {}); } }), duplex: "half" } as RequestInit);
  const pending = said(stalled);
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(15_000);
  assert.deepEqual(await pending, [408, "That took too long to send. Check again."]);
  t.mock.timers.reset();
  const source = readFileSync(new URL("./archive-grading-request.ts", import.meta.url), "utf8") + readFileSync(new URL("./archive-grading.ts", import.meta.url), "utf8");
  assert.match(source, /\{ error: "The checker isn't working right now\. Your answers are still here\. Try again in a minute\." \}, 503\);/);
  for (const text of source.matchAll(/(?:error: |ArchiveGradeRequestError\(|message: )"([^"]+)"/g)) assert.doesNotMatch(text[1], /[;–—]/, text[1]);
});

test("a check that runs past its time limit asks for a simpler form of the same answer", (t) => {
  let calls = 0;
  t.mock.method(performance, "now", () => (calls++ === 0 ? 0 : 10_000));
  const result = gradeArchiveAnswers(body);
  assert.deepEqual(result.results[0], { partId: "answer", status: "inconclusive", message: "This one took too long to check. Try a simpler form of the same answer." });
});
