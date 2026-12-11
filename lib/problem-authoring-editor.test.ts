import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  DraftEditorSession,
  DraftRequestError,
  draftRequest,
  editorDraftSchema,
  errorHeading,
  moveItem,
  newBlock,
  newProblem,
  draftInvalidMessage,
  unpublishedMessage,
  type EditorDraft,
} from "./problem-authoring-editor";
import { authoredDraftSchema } from "./problem-authoring";
import { RequestFailure, requestFailureText } from "./request-failure";
function fixture(): EditorDraft {
  return {
    problemId: randomUUID(),
    version: 1,
    state: "draft",
    slug: "test",
    ...newProblem(),
  };
}
function storage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const saved = async (d: EditorDraft) => ({ ...d, version: d.version + 1 });
test("native block factories and reordering preserve stable IDs and exact content", () => {
  const a = newBlock("text"),
    b = newBlock("math"),
    c = newBlock("text");
  const list = [a, b, c];
  assert.deepEqual(moveItem(list, 1, -1), [b, a, c]);
  assert.equal(moveItem(list, 0, -1), list);
  assert.deepEqual(moveItem(moveItem(list, 1, -1), 0, 1), list);
});
test("debounced edits coalesce and clear recovery only after success", async () => {
  const local = storage();
  const calls: EditorDraft[] = [];
  const session = new DraftEditorSession(
    fixture(),
    async (d) => {
      calls.push(d);
      return saved(d);
    },
    local,
    "author:draft",
    10,
  );
  session.edit((d) => {
    d.content.title = "First";
  });
  session.edit((d) => {
    d.content.title = "Latest";
  });
  assert.ok(local.getItem("author:draft"));
  await wait(60);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].content.title, "Latest");
  assert.equal(session.snapshot().draft.version, 2);
  assert.equal(session.snapshot().phase, "saved");
  assert.equal(local.getItem("author:draft"), null);
  session.dispose();
});
test("edits during a save are preserved and serialized against the returned version", async () => {
  const calls: EditorDraft[] = [];
  let release!: (d: EditorDraft) => void;
  const session = new DraftEditorSession(
    fixture(),
    (d) => {
      calls.push(structuredClone(d));
      return calls.length === 1
        ? new Promise((r) => {
            release = r;
          })
        : saved(d);
    },
    undefined,
    "",
    10000,
  );
  session.edit((d) => {
    d.content.title = "A";
  });
  const flight = session.flush();
  session.edit((d) => {
    d.content.title = "B";
  });
  release({ ...calls[0], version: 2 });
  assert.equal(await flight, true);
  assert.deepEqual(
    calls.map((d) => [d.content.title, d.version]),
    [
      ["A", 1],
      ["B", 2],
    ],
  );
  assert.equal(session.snapshot().draft.content.title, "B");
  assert.equal(session.snapshot().draft.version, 3);
  session.dispose();
});
test("failed autosave pauses, retains newer work, and explicit retry uses it", async () => {
  const local = storage();
  let fail = true;
  const session = new DraftEditorSession(
    fixture(),
    async (d) => {
      if (fail) throw new DraftRequestError(503, "Service unavailable");
      return saved(d);
    },
    local,
    "u:d",
    10000,
  );
  session.edit((d) => {
    d.content.title = "Local";
  });
  assert.equal(await session.flush(), false);
  assert.equal(session.snapshot().phase, "error");
  session.edit((d) => {
    d.content.title = "Newer local";
  });
  assert.equal(session.snapshot().phase, "error");
  assert.ok(local.getItem("u:d")?.includes("Newer local"));
  fail = false;
  assert.equal(await session.flush(), true);
  assert.equal(session.snapshot().draft.version, 2);
  session.dispose();
});
test("409 never retries or discards local work until explicit conflict decision", async () => {
  const local = storage();
  let calls = 0;
  const session = new DraftEditorSession(
    fixture(),
    async () => {
      calls++;
      throw new DraftRequestError(409, "stale");
    },
    local,
    "u:d",
    5,
  );
  session.edit((d) => {
    d.content.title = "Keep me";
  });
  assert.equal(await session.flush(), false);
  session.edit((d) => {
    d.content.title = "Keep newest";
  });
  await wait(30);
  assert.equal(await session.flush(), false);
  assert.equal(calls, 1);
  const latest = {
    ...fixture(),
    problemId: session.snapshot().draft.problemId,
    version: 5,
  };
  session.keepLocal(latest);
  assert.equal(session.snapshot().draft.content.title, "Keep newest");
  assert.equal(session.snapshot().draft.version, 5);
  assert.equal(session.snapshot().phase, "editing");
  assert.ok(local.getItem("u:d"));
  session.dispose();
});
test("private partial-number and expression buffers recover explicitly across reloads", () => {
  const local = storage(),
    initial = fixture(),
    id = randomUUID();
  initial.content.sections = [
    {
      id: randomUUID(),
      title: "",
      blocks: [],
      parts: [{ id, label: "a", blocks: [], answerMode: "numeric" }],
    },
  ];
  initial.privateParts = [
    {
      partId: id,
      key: { kind: "numeric", value: 0, units: "m", absTol: 0.1, relTol: 0 },
      hints: [],
      solution: [],
    },
  ];
  const first = new DraftEditorSession(
    initial,
    saved,
    local,
    "owner:id",
    10000,
  );
  first.edit((d) => {
    d.privateParts[0].key = {
      kind: "numeric",
      value: null,
      units: "m",
      absTol: null,
      relTol: 0,
    };
    d.privateParts[0].solution = [
      { id: randomUUID(), kind: "math", latex: "PRIVATE" },
    ];
  });
  first.dispose();
  const second = new DraftEditorSession(initial, saved, local, "owner:id");
  assert.equal(second.snapshot().dirty, false);
  assert.ok(second.snapshot().recovery);
  second.restoreRecovery();
  assert.equal(second.snapshot().phase, "editing");
  assert.equal(second.snapshot().draft.privateParts[0].key?.kind, "numeric");
  assert.equal(
    authoredDraftSchema.safeParse(second.snapshot().draft).success,
    false,
  );
  assert.equal(
    editorDraftSchema.safeParse(second.snapshot().draft).success,
    true,
  );
  second.dispose();
  const another = new DraftEditorSession(
    initial,
    saved,
    local,
    "different-owner:id",
  );
  assert.equal(another.snapshot().recovery, null);
  another.dispose();
});
test("older recovery is conflicted; choosing server is explicit and clears backup", () => {
  const local = storage(),
    initial = fixture();
  local.setItem(
    "key",
    JSON.stringify({
      ...initial,
      content: { ...initial.content, title: "Unsaved" },
    }),
  );
  const session = new DraftEditorSession(
    { ...initial, version: 3 },
    saved,
    local,
    "key",
  );
  session.restoreRecovery();
  assert.equal(session.snapshot().phase, "conflict");
  assert.equal(session.snapshot().draft.content.title, "Unsaved");
  session.useServer({ ...initial, version: 3 });
  assert.equal(session.snapshot().draft.version, 3);
  assert.equal(local.getItem("key"), null);
  session.dispose();
});
test("publication flushes latest edits, locks editing, and consumes returned version", async () => {
  const session = new DraftEditorSession(
    fixture(),
    saved,
    undefined,
    "",
    10000,
  );
  session.edit((d) => {
    d.content.title = "Ready";
  });
  assert.equal(
    await session.publish("publish", async (d) => {
      assert.equal(d.version, 2);
      session.edit((next) => {
        next.content.title = "must not apply";
      });
      return { version: 3 };
    }),
    true,
  );
  assert.equal(session.snapshot().draft.content.title, "Ready");
  assert.equal(session.snapshot().draft.state, "published");
  assert.equal(session.snapshot().draft.version, 3);
  assert.equal(session.snapshot().busy, false);
  session.dispose();
});
test("incomplete numeric save never reaches the API or publishing callback", async () => {
  let calls = 0;
  const initial = fixture(),
    id = randomUUID();
  initial.content.sections = [
    {
      id: randomUUID(),
      title: "",
      blocks: [],
      parts: [{ id, label: "a", blocks: [], answerMode: "numeric" }],
    },
  ];
  initial.privateParts = [
    {
      partId: id,
      key: { kind: "numeric", value: 1, units: "", absTol: 0.1, relTol: 0 },
      hints: [],
      solution: [],
    },
  ];
  const session = new DraftEditorSession(
    initial,
    async (d) => {
      calls++;
      return saved(d);
    },
    undefined,
    "",
    10000,
  );
  session.edit((d) => {
    d.privateParts[0].key = {
      kind: "numeric",
      value: null,
      units: "",
      absTol: 0.1,
      relTol: 0,
    };
  });
  assert.equal(
    await session.publish("publish", async () => {
      calls++;
      return { version: 2 };
    }),
    false,
  );
  assert.equal(calls, 0);
  assert.equal(session.snapshot().dirty, true);
  session.dispose();
});
test("unavailable storage is reported without stopping saves; Strict Mode reactivation works", async () => {
  const denied = {
    getItem: () => {
      throw Error("denied");
    },
    setItem: () => {
      throw Error("denied");
    },
    removeItem: () => {
      throw Error("denied");
    },
  };
  const session = new DraftEditorSession(
    fixture(),
    saved,
    denied,
    "key",
    10000,
  );
  assert.equal(session.snapshot().storageWarning, true);
  session.dispose();
  session.activate();
  session.edit((d) => {
    d.content.title = "Still works";
  });
  assert.equal(await session.flush(), true);
  session.dispose();
});
test("HTTP adapter sends JSON/version with same-origin credentials and exposes status for conflicts", async () => {
  const fetcher: typeof fetch = async (_url, options) => {
    assert.equal(options?.credentials, "same-origin");
    assert.equal(options?.cache, "no-store");
    assert.deepEqual(JSON.parse(options?.body as string), { version: 4 });
    return Response.json({ error: "Changed" }, { status: 409 });
  };
  await assert.rejects(
    draftRequest("/draft", "PUT", { version: 4 }, fetcher),
    (error) => error instanceof DraftRequestError && error.status === 409,
  );
});
test("undo to old baseline during an in-flight save still protects recovery and unload", async () => {
  const local = storage(),
    initial = fixture();
  initial.content.title = "B";
  let release!: (d: EditorDraft) => void;
  const session = new DraftEditorSession(
    initial,
    () =>
      new Promise((r) => {
        release = r;
      }),
    local,
    "key",
    10000,
  );
  session.edit((d) => {
    d.content.title = "A";
  });
  const pending = session.flush();
  session.edit((d) => {
    d.content.title = "B";
  });
  assert.equal(session.snapshot().dirty, true);
  assert.ok(local.getItem("key"));
  session.dispose();
  release({
    ...initial,
    content: { ...initial.content, title: "A" },
    version: 2,
  });
  await pending;
  const reloaded = new DraftEditorSession(initial, saved, local, "key", 10000);
  assert.ok(
    reloaded.snapshot().recovery,
    "even an equal-value server read must not discard a pending-write recovery copy",
  );
  reloaded.restoreRecovery();
  assert.equal(reloaded.snapshot().draft.content.title, "B");
  assert.equal(await reloaded.flush(), true);
  reloaded.dispose();
});
test("unrecognized local recovery is preserved for explicit download/discard", () => {
  const local = storage();
  local.setItem("key", '{"unrecognized":"PRIVATE ORIGINAL"}');
  const session = new DraftEditorSession(fixture(), saved, local, "key");
  assert.ok(session.snapshot().recoveryRaw?.includes("PRIVATE ORIGINAL"));
  assert.ok(local.getItem("key"));
  session.discardRecovery();
  assert.equal(local.getItem("key"), null);
  session.dispose();
});
test("restoring pending-write uncertainty protects an equal-value copy through a second reload", () => {
  const local = storage(),
    initial = fixture();
  local.setItem("key", JSON.stringify({ draft: initial, pendingSave: true }));
  const first = new DraftEditorSession(initial, saved, local, "key");
  first.restoreRecovery();
  first.dispose();
  const second = new DraftEditorSession(initial, saved, local, "key");
  assert.ok(second.snapshot().recovery);
  second.dispose();
});
test("raw numeric/expression input remains recoverable while server validation stays strict", () => {
  const d = fixture(),
    id = randomUUID();
  d.content.sections = [
    {
      id: randomUUID(),
      title: "",
      blocks: [],
      parts: [{ id, label: "a", blocks: [], answerMode: "expression" }],
    },
  ];
  d.privateParts = [
    {
      partId: id,
      key: {
        kind: "expression",
        expected: "",
        variables: [{ name: "", domain: "real", min: "-", assumptions: [] }],
        angleUnit: "radians",
        exclusions: Array(21).fill("x != 0"),
      },
      hints: [],
      solution: [],
    },
  ];
  assert.equal(editorDraftSchema.safeParse(d).success, true);
  const local = storage();
  local.setItem("key", JSON.stringify({ draft: d, pendingSave: false }));
  const session = new DraftEditorSession(
    { ...d, privateParts: [] },
    saved,
    local,
    "key",
  );
  assert.ok(session.snapshot().recovery);
  session.restoreRecovery();
  assert.equal(
    session.snapshot().draft.privateParts[0].key?.kind,
    "expression",
  );
  session.dispose();
});

test("recovery and conflict decisions retain current publication policy without discarding local work", () => {
  for (const publishedSolutionPolicy of [undefined, "public-solutions-v1"] as const) {
    const initial = fixture(), local = storage();
    const recovery = { ...initial, publishedSolutionPolicy: publishedSolutionPolicy ? undefined : "public-solutions-v1", content: { ...initial.content, title: "Retained local work" } };
    local.setItem("policy-recovery", JSON.stringify(recovery));
    const current: EditorDraft = { ...initial, version: 2, state: "published", publishedSolutionPolicy };
    const session = new DraftEditorSession(current, saved, local, "policy-recovery");
    session.restoreRecovery();
    assert.equal(session.snapshot().draft.content.title, "Retained local work");
    assert.equal(session.snapshot().draft.publishedSolutionPolicy, publishedSolutionPolicy);
    const next: EditorDraft = { ...current, version: 3, publishedSolutionPolicy: publishedSolutionPolicy ? undefined : "public-solutions-v1" };
    session.keepLocal(next);
    assert.equal(session.snapshot().draft.content.title, "Retained local work");
    assert.equal(session.snapshot().draft.publishedSolutionPolicy, next.publishedSolutionPolicy);
    session.dispose();
  }
});

// Plain messages by cause, for the request adapter, autosave and publish. The raw browser text never reaches the student.
const causeFetchers: Record<string, { fetcher: typeof fetch; text: string; uncertain: boolean }> = {
  offline: { fetcher: async () => { throw new TypeError("Failed to fetch"); }, text: requestFailureText.offline, uncertain: true },
  timeout: { fetcher: async () => { throw new DOMException("signal timed out", "TimeoutError"); }, text: requestFailureText.timeout, uncertain: true },
  unreadable: { fetcher: async () => new Response("<html>Unexpected token</html>", { status: 200 }), text: requestFailureText.unreadable, uncertain: true },
  server: { fetcher: async () => Response.json({ error: "PRIVATE_STACK" }, { status: 500 }), text: requestFailureText.server, uncertain: true },
  "rate-limit": { fetcher: async () => new Response("slow down", { status: 429 }), text: requestFailureText["rate-limit"], uncertain: false },
};
const leaks = /Failed to fetch|signal timed out|Unexpected token|PRIVATE|SyntaxError|TimeoutError/;
for (const [cause, { fetcher, text, uncertain }] of Object.entries(causeFetchers)) {
  test(`Studio autosave, ${cause}: a plain message, work kept in this tab, autosave paused for Retry saving`, async () => {
    const local = storage();
    const session = new DraftEditorSession(fixture(), (d) => draftRequest("/draft", "PUT", d, fetcher), local, "u:d", 10000);
    session.edit((d) => {
      d.content.title = "Kept";
    });
    assert.equal(await session.flush(), false);
    const { phase, message } = session.snapshot();
    assert.equal(phase, "error");
    assert.doesNotMatch(message, leaks);
    assert.equal(
      message,
      `${uncertain ? "Saving wasn't confirmed." : "Not saved."} ${text} Your changes are kept in this tab. Use Retry saving when you're ready.`,
    );
    assert.ok(local.getItem("u:d")?.includes("Kept"));
    session.dispose();
  });
  test(`Studio publish, ${cause}: a plain message that says whether it may have gone through`, async () => {
    const session = new DraftEditorSession(fixture(), saved, storage(), "u:d", 10000);
    assert.equal(await session.publish("publish", (d) => draftRequest("/publish", "POST", { version: d.version }, fetcher)), false);
    const { message } = session.snapshot();
    assert.doesNotMatch(message, leaks);
    assert.equal(
      message,
      uncertain
        ? `Publishing wasn't confirmed. ${text} Your draft is kept in this tab. Reload Studio to see whether it went through before publishing again.`
        : `Couldn't publish. ${text} Your draft is kept in this tab.`,
    );
    session.dispose();
  });
}
test("Studio publish keeps the server's own 4xx words", async () => {
  const session = new DraftEditorSession(fixture(), saved, storage(), "u:d", 10000);
  await session.publish("publish", (d) =>
    draftRequest("/publish", "POST", { version: d.version }, async () => Response.json({ error: "Add a title before publishing." }, { status: 400 })),
  );
  assert.equal(session.snapshot().message, "Couldn't publish. Add a title before publishing. Your draft is kept in this tab.");
  session.dispose();
});
test("draftRequest turns a non-JSON success into an unreadable failure and keeps the status of a bare error", async () => {
  await assert.rejects(draftRequest("/d", "GET", undefined, async () => new Response("<html>", { status: 200 })), (e) => e instanceof RequestFailure && e.kind === "unreadable");
  await assert.rejects(
    draftRequest("/d", "GET", undefined, async () => new Response("<html>", { status: 409 })),
    (e) => e instanceof DraftRequestError && e.status === 409 && !e.readable,
  );
  assert.equal(await draftRequest("/d", "DELETE", undefined, async () => new Response(null, { status: 204 })), null);
});

test("the error heading says publishing or unpublishing did not finish, and keeps the lost save heading for saves", async () => {
  const failing = async () => Response.json({ error: "PRIVATE" }, { status: 503 });
  const publish = new DraftEditorSession(fixture(), saved, storage(), "u:p", 10000);
  await publish.publish("publish", (d) => draftRequest("/publish", "POST", { version: d.version }, failing));
  assert.equal(errorHeading(publish.snapshot().phase, publish.snapshot().failed), "Publishing did not finish");
  const unpublish = new DraftEditorSession(fixture(), saved, storage(), "u:u", 10000);
  await unpublish.publish("unpublish", (d) => draftRequest("/unpublish", "POST", { version: d.version }, failing));
  assert.equal(errorHeading(unpublish.snapshot().phase, unpublish.snapshot().failed), "Unpublishing did not finish");
  const save = new DraftEditorSession(fixture(), (d) => draftRequest("/draft", "PUT", d, failing), storage(), "u:s", 10000);
  save.edit((d) => { d.content.title = "Kept"; });
  await save.flush();
  assert.equal(errorHeading(save.snapshot().phase, save.snapshot().failed), "Your work has not been saved");
  // A save that fails after a failed publish goes back to the lost save heading.
  let saveFails = false;
  const both = new DraftEditorSession(fixture(), async (d) => (saveFails ? draftRequest("/draft", "PUT", d, failing) : saved(d)), storage(), "u:b", 10000);
  await both.publish("publish", (d) => draftRequest("/publish", "POST", { version: d.version }, failing));
  assert.equal(errorHeading(both.snapshot().phase, both.snapshot().failed), "Publishing did not finish");
  saveFails = true;
  both.edit((d) => { d.content.title = "Later"; });
  await both.flush();
  assert.equal(errorHeading(both.snapshot().phase, both.snapshot().failed), "Your work has not been saved");
  assert.equal(errorHeading("conflict", "publish"), "Resolve a version conflict");
  for (const s of [publish, unpublish, save, both]) s.dispose();
});

test("an invalid draft says to fix the boxes and use Retry saving, because autosave stays paused once fixed", async () => {
  let saves = 0;
  const session = new DraftEditorSession(fixture(), async (d) => { saves++; return saved(d); }, storage(), "u:v", 5);
  session.edit((d) => {
    d.content.title = "x".repeat(201);
  });
  assert.equal(await session.flush(), false);
  assert.deepEqual([session.snapshot().phase, session.snapshot().message], ["error", draftInvalidMessage]);
  assert.equal(draftInvalidMessage, "Fix the highlighted boxes, then use Retry saving. Your work stays in this tab.");
  // Fixing the box does not start autosave again, which is why the message names Retry saving.
  session.edit((d) => {
    d.content.title = "Fixed";
  });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(saves, 0);
  assert.equal(session.snapshot().phase, "error");
  assert.equal(await session.flush(), true);
  assert.equal(saves, 1);
  session.dispose();
});

test("unpublishing says earlier versions are kept", async () => {
  const session = new DraftEditorSession(fixture(), saved, storage(), "u:a", 10000);
  assert.equal(await session.publish("unpublish", async (d) => ({ version: d.version + 1 })), true);
  assert.deepEqual([session.snapshot().draft.state, session.snapshot().message], ["archived", "Unpublished. Earlier versions are kept."]);
  assert.equal(unpublishedMessage, "Unpublished. Earlier versions are kept.");
  session.dispose();
});
