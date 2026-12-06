import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { Pool } from "pg";
import { authoringErrorText, createProblemAuthoringApi } from "./problem-authoring-api";
import { RequestBodyTimeoutError } from "./submission-request";

// Studio shows these server sentences word for word (lib/request-failure.ts), so each one is pinned here without a database.
const expected = {
  writeLimit: "Too many changes in a short time. Wait a minute and try again.",
  problemLimit: "You've reached the limit of 100 problems. You can still edit the ones you have.",
  invalid: "Something in this draft can't be saved. Check what you changed last and try again.",
  tooLarge: "This draft is too long to save. Shorten some of the text.",
  timedOut: "Sending this change took too long. Try again.",
  clash: "This change clashed with another one. Reload and try again.",
  restricted: "This problem can't be published. A moderator may have taken it down.",
  denied: "We couldn't save this right now. Try again in a minute.",
};

function draftBody() {
  const part = randomUUID();
  return {
    content: {
      title: "Original physics task", topicTags: ["Mechanics"], methodTags: [], estimatedDifficulty: "1200",
      context: [{ id: randomUUID(), kind: "text", spans: [{ kind: "text", text: "Find the displacement of a body." }] }],
      sections: [{ id: randomUUID(), title: "Motion", blocks: [], parts: [{ id: part, label: "a", answerMode: "numeric", blocks: [] }] }],
      provenance: { kind: "original", source: "", rightsDeclaration: "I own this original content." }, attachments: [],
    },
    privateParts: [{ partId: part, key: { kind: "numeric", value: 1, units: "m", absTol: 0.01, relTol: 0 }, hints: [], solution: [] }],
  };
}

/** A pool whose write-limit count and owned-problem count are set by the test. The count query and the draft lock can throw. */
function api({ requests = 1, total = 0, fail }: { requests?: number; total?: number; fail?: unknown } = {}) {
  const client = {
    query: async (text: string) => {
      if (text.includes("FOR UPDATE") && fail) throw fail;
      if (text.includes("count(*)")) {
        if (fail) throw fail;
        return { rows: [{ total }] };
      }
      return { rows: [] };
    },
    release() {},
  };
  const pool = { query: async () => ({ rows: [{ requests }] }), connect: async () => client } as unknown as Pool;
  return createProblemAuthoringApi({ pool, user: async () => ({ id: "bob", emailVerified: true }), origin: () => true });
}

const create = (body: string, method = "POST") =>
  new Request("https://physcratic.test/api/authored-problems/drafts", { method, headers: { "content-type": "application/json" }, body });

async function said(response: Response) {
  return [response.status, ((await response.json()) as { error: string }).error];
}

test("the server's own Studio sentences are the fixed plain ones", () => {
  assert.deepEqual(authoringErrorText, expected);
});

test("each authoring failure sends its fixed sentence with its status", async () => {
  const valid = JSON.stringify(draftBody());
  assert.deepEqual(await said(await api({ requests: 61 })("create", create(valid))), [429, expected.writeLimit]);
  assert.deepEqual(await said(await api({ total: 100 })("create", create(valid))), [429, expected.problemLimit]);
  assert.deepEqual(await said(await api()("create", create(JSON.stringify({ content: {} })))), [400, expected.invalid]);
  assert.deepEqual(await said(await api()("create", create("{not json"))), [400, expected.invalid]);
  assert.deepEqual(await said(await api()("create", create(JSON.stringify({ huge: "x".repeat(2_000_001) })))), [413, expected.tooLarge]);
  assert.deepEqual(await said(await api({ fail: new RequestBodyTimeoutError() })("create", create(valid))), [408, expected.timedOut]);
  assert.deepEqual(await said(await api({ fail: Object.assign(new Error("duplicate key"), { code: "23505" }) })("create", create(valid))), [409, expected.clash]);
});

// 42501 comes from the moderation guard only on publish. Elsewhere it is a plain permission denied, such as a missing grant.
test("a 403 from PostgreSQL names moderation only on publish", async () => {
  const denied = () => Object.assign(new Error("permission denied for table authored_draft"), { code: "42501" });
  const id = randomUUID();
  assert.deepEqual(await said(await api({ fail: denied() })("publish", create(JSON.stringify({ version: 1 })), id)), [403, expected.restricted]);
  assert.deepEqual(await said(await api({ fail: denied() })("create", create(JSON.stringify(draftBody())))), [403, expected.denied]);
  for (const [action, body, method] of [["update", { ...draftBody(), version: 1 }, "PUT"], ["unpublish", { version: 1 }, "POST"], ["delete", { version: 1 }, "DELETE"]] as const) {
    const [status, message] = await said(await api({ fail: denied() })(action, create(JSON.stringify(body), method), id));
    assert.deepEqual([status, message], [403, expected.denied], action);
    assert.doesNotMatch(String(message), /moderator|published|permission denied/);
  }
});

test("a database error's own text never reaches the author", async () => {
  const leak = Object.assign(new Error("PRIVATE duplicate key value violates authored_problem_slug_key"), { code: "23505" });
  const [, message] = await said(await api({ fail: leak })("create", create(JSON.stringify(draftBody()))));
  assert.doesNotMatch(String(message), /PRIVATE|duplicate|authored_problem/);
});
