import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { ApiRequestError } from "./api-client";
import { SolutionRecovery } from "./solution-recovery";
import {
  confirmReply,
  ReadableRequestError,
  RequestFailure,
  readReply,
  requestFailureKind,
  requestFailureMessage,
  requestFailureText,
  type RequestFailureKind,
} from "./request-failure";
import { failureCopy } from "./request-failure-copy";

const caught = async (work: () => unknown) => {
  try {
    await work();
  } catch (error) {
    return error;
  }
  throw new Error("expected a failure");
};
const zodError = () => {
  try {
    z.object({ id: z.uuid() }).parse({ id: "PRIVATE_DUMP" });
  } catch (error) {
    return error;
  }
  throw new Error("expected a ZodError");
};
const htmlReply = (status: number) =>
  new Response("<html>PRIVATE_PAGE Unexpected token</html>", { status, headers: { "content-type": "text/html" } });

/** Real failures as the browser and the server produce them, by cause. Every raw text says PRIVATE or is a browser string. */
const raw: Record<RequestFailureKind, () => Promise<unknown>> = {
  offline: async () => new TypeError("Failed to fetch"),
  timeout: async () => new DOMException("signal timed out", "TimeoutError"),
  unreadable: () => caught(() => readReply(htmlReply(200))),
  server: () => caught(() => readReply(Response.json({ error: "PRIVATE_STACK at db.query" }, { status: 503 }))),
  "rate-limit": () => caught(() => readReply(htmlReply(429))),
};
const rawTexts = ["Failed to fetch", "Load failed", "NetworkError", "signal timed out", "Unexpected token", "PRIVATE", "TimeoutError", "SyntaxError", "ZodError", "invalid_format"];
const assertNoRawText = (message: string) => {
  for (const text of rawTexts) assert.ok(!message.includes(text), `${JSON.stringify(message)} leaks ${text}`);
};
const kinds = Object.keys(raw) as RequestFailureKind[];
const uncertainKinds = new Set<RequestFailureKind>(["offline", "timeout", "unreadable", "server"]);

test("offline: every browser's fetch rejection and an offline navigator say cannot connect", () => {
  for (const message of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource."]) {
    assert.equal(requestFailureKind(new TypeError(message)), "offline");
    assert.equal(requestFailureMessage(new TypeError(message)), requestFailureText.offline);
  }
  assert.equal(requestFailureKind(new Error("PRIVATE"), false), "offline");
  assert.equal(requestFailureKind(new ApiRequestError("x", "network")), "offline");
});

test("timeout: an AbortSignal timeout, a 408 and a 504 say it took too long", async () => {
  assert.equal(requestFailureKind(new DOMException("signal timed out", "TimeoutError")), "timeout");
  assert.equal(requestFailureKind(await caught(() => readReply(htmlReply(408)))), "timeout");
  assert.equal(requestFailureKind(await caught(() => readReply(htmlReply(504)))), "timeout");
  assert.equal(requestFailureKind(new ApiRequestError("x", "timeout")), "timeout");
  assert.equal(requestFailureMessage(new DOMException("signal timed out", "TimeoutError")), requestFailureText.timeout);
});

test("unreadable: a non-JSON success, a JSON parse error and a validation dump say the reply couldn't be read", async () => {
  const html = await caught(() => readReply(htmlReply(200)));
  assert.ok(html instanceof RequestFailure);
  assert.equal(requestFailureKind(html), "unreadable");
  assert.equal(requestFailureKind(new SyntaxError("Unexpected token < in JSON at position 0")), "unreadable");
  assert.equal(requestFailureKind(zodError()), "unreadable");
  assert.equal(requestFailureKind(new ApiRequestError("x", "invalid-response")), "unreadable");
  assertNoRawText(requestFailureMessage(zodError()));
  assert.equal(requestFailureMessage(zodError()), requestFailureText.unreadable);
});

test("server: a 5xx says something went wrong on our side and never shows the server's text", async () => {
  for (const status of [500, 502, 503]) {
    const error = await caught(() => readReply(Response.json({ error: "PRIVATE_STACK" }, { status })));
    assert.equal(requestFailureKind(error), "server");
    assert.equal(requestFailureMessage(error), requestFailureText.server);
  }
  const html = await caught(() => readReply(htmlReply(502)));
  assert.equal(requestFailureMessage(html), requestFailureText.server);
  assert.equal(requestFailureMessage(new ApiRequestError("PRIVATE", "http", 500, true)), requestFailureText.server);
});

test("rate limit: a 429 uses the server's own words when it gave some, else asks to wait", async () => {
  const bare = await caught(() => readReply(htmlReply(429)));
  assert.equal(requestFailureKind(bare), "rate-limit");
  assert.equal(requestFailureMessage(bare), requestFailureText["rate-limit"]);
  const daily = await caught(() => readReply(Response.json({ error: "Daily submission limit reached. Try again tomorrow." }, { status: 429 })));
  assert.equal(requestFailureMessage(daily), "Daily submission limit reached. Try again tomorrow.");
});

test("a 4xx message the server wrote for a person passes through, a bare 4xx uses the fallback", async () => {
  const conflict = await caught(() => readReply(Response.json({ error: "This revision uses public worked solutions." }, { status: 409 })));
  assert.equal(requestFailureKind(conflict), null);
  assert.equal(requestFailureMessage(conflict, { fallback: "Fallback." }), "This revision uses public worked solutions.");
  const bare = await caught(() => readReply(htmlReply(413)));
  assert.equal(requestFailureMessage(bare, { fallback: "Fallback." }), "Fallback.");
  assert.equal(requestFailureMessage(new ApiRequestError("The service is unavailable. Please retry.", "http", 403)), "Something went wrong.");
  assert.equal(requestFailureMessage(new ApiRequestError("Registration closed.", "http", 403, true)), "Registration closed.");
});

test("a server message without a full stop gets one, so it doesn't run into the next sentence", () => {
  assert.equal(requestFailureMessage(new ReadableRequestError("Account changed", 409), { lead: "Not saved.", after: "Kept." }), "Not saved. Account changed. Kept.");
  assert.equal(requestFailureMessage(new ReadableRequestError("Done?", 409)), "Done?");
});

test("an unknown exception never shows its own text", () => {
  for (const error of [new Error("PRIVATE internal"), new RangeError("PRIVATE"), "PRIVATE string", { message: "PRIVATE" }, null, undefined])
    assert.equal(requestFailureMessage(error, {}, true), "Something went wrong.");
});

test("readReply returns JSON on success and an empty body on 204", async () => {
  assert.deepEqual(await readReply(Response.json({ ok: 1 })), { ok: 1 });
  assert.equal(await readReply(new Response(null, { status: 204 })), null);
  const error = await caught(() => readReply(Response.json({ error: "Gone." }, { status: 404 })));
  assert.ok(error instanceof ReadableRequestError);
  assert.equal(error.status, 404);
});

test("lead, uncertain lead, after and ifUncertain compose in that order", async () => {
  const copy = { lead: "Lead.", uncertainLead: "Unsure.", after: "After.", ifUncertain: "Check." };
  assert.equal(requestFailureMessage(new TypeError("Failed to fetch"), copy), `Unsure. ${requestFailureText.offline} After. Check.`);
  assert.equal(requestFailureMessage(await raw["rate-limit"](), copy), `Lead. ${requestFailureText["rate-limit"]} After.`);
  assert.equal(requestFailureMessage(new ReadableRequestError("Title is required.", 400), copy), "Lead. Title is required. After.");
});

// One test per cause per screen. The lead names what did not happen, the cause comes from the helper, the promise
// is the screen's own, and the "may have gone through" words appear only when the request may really have.
for (const [screen, copy] of Object.entries(failureCopy) as [string, (typeof failureCopy)[keyof typeof failureCopy]][])
  for (const kind of kinds)
    test(`${screen}: ${kind}`, async () => {
      const error = await raw[kind]();
      const message = requestFailureMessage(error, copy, true);
      const unsure = uncertainKinds.has(kind);
      assertNoRawText(message);
      const own = "kinds" in copy ? (copy.kinds as Partial<Record<RequestFailureKind, string>>)[kind] : undefined;
      assert.ok(message.includes(own ?? requestFailureText[kind]), message);
      const lead = unsure && "uncertainLead" in copy ? copy.uncertainLead : "lead" in copy ? copy.lead : undefined;
      if (lead) assert.ok(message.startsWith(lead), message);
      if ("after" in copy) assert.ok(message.includes(copy.after), message);
      if ("ifUncertain" in copy) assert.equal(message.includes(copy.ifUncertain), unsure, message);
    });

test("every message follows the copy rules: no dashes or semicolons, sentence case, no promise of an automatic retry", () => {
  const texts = [...Object.values(requestFailureText), ...Object.values(failureCopy).flatMap((copy) => Object.values(copy).flatMap((value) => typeof value === "string" ? [value] : Object.values(value)))];
  for (const text of texts) {
    assert.doesNotMatch(text, /[—–;]|\s-\s/, text);
    assert.match(text, /^[A-Z]/, text);
    assert.doesNotMatch(text, /we('|’)ll (try|retry)|automatically|try again for you/i, text);
    assert.doesNotMatch(text, /\b409\b|\bPUT\b|\bJSON\b/, text);
  }
});

// The written solution's save reply arrives, then the tab journal confirms it. Both ways that confirmation can fail
// read as an unconfirmed save, with Retry original save, because the save may have gone through.
test("written solution: a 2xx reply that is not a receipt, and a receipt the tab could not store, both say the save wasn't confirmed", () => {
  const unconfirmed = `Saving wasn't confirmed. ${requestFailureText.unreadable} Your working is kept in this tab. Use Retry original save to check whether it went through.`;
  const values = new Map<string, string>();
  const store = { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { values.set(k, v); } };
  const attempt = { problemId: "ipho-2025-t1", problemVersion: "a".repeat(64), partId: "A.1", working: "F = ma", finalAnswer: "2", evidence: [] };
  const receipt = { id: "00000000-0000-4000-8000-000000000002", check: null, ratingEvent: null };

  const mismatch = new SolutionRecovery("A", attempt.problemId, attempt.problemVersion, store);
  mismatch.begin(attempt, () => "00000000-0000-4000-8000-000000000001");
  let error: unknown;
  try { confirmReply(() => mismatch.accept({ unexpected: true })); } catch (e) { error = e; }
  assert.equal(requestFailureMessage(error, failureCopy.solutionSave, true), unconfirmed);
  assert.ok(mismatch.book.pending, "the pending save is kept for Retry original save");

  values.clear();
  const unstored = new SolutionRecovery("A", attempt.problemId, attempt.problemVersion, store);
  unstored.begin(attempt, () => "00000000-0000-4000-8000-000000000001");
  store.setItem = () => { throw Error("quota"); };
  error = undefined;
  try { confirmReply(() => unstored.accept(receipt)); } catch (e) { error = e; }
  assert.equal(requestFailureMessage(error, failureCopy.solutionSave, true), unconfirmed);
  assert.ok(unstored.book.pending, "the pending save is kept for Retry original save");
  assert.equal(unstored.book.receipt, null);
});

test("confirmReply passes a successful confirmation through unchanged", () => {
  assert.equal(confirmReply(() => 7), 7);
});

test("written solution version check: each cause has its own plain words", async () => {
  const kept = "Your working is kept in this tab.";
  const expected: Record<RequestFailureKind, string> = {
    offline: `Can't connect. Check your internet and try again. ${kept}`,
    timeout: `The server took too long. Try again. ${kept}`,
    unreadable: `The server sent a reply we couldn't read. Try again in a minute. ${kept}`,
    server: `Something went wrong on our side. Try again in a minute. ${kept}`,
    "rate-limit": `Too many tries. Try again a bit later. ${kept}`,
  };
  for (const kind of kinds) assert.equal(requestFailureMessage(await raw[kind](), failureCopy.solutionSource, true), expected[kind], kind);
  // A refusal the server wrote for a person is shown in its words.
  assert.equal(requestFailureMessage(new ReadableRequestError("This problem isn't available any more.", 404), failureCopy.solutionSource, true), `This problem isn't available any more. ${kept}`);
  // Offline in the navigator with no status is still a connection problem, not a server fault.
  assert.equal(requestFailureMessage(new Error("PRIVATE"), failureCopy.solutionSource, false), expected.offline);
});
