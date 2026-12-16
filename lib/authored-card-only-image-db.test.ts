import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Pool } from "pg";
import { createAuthorMediaApi } from "./author-media-api";
import { createProblemAuthoringApi } from "./problem-authoring-api";
import { isAllowedSubmissionOrigin } from "./submission-security";
import { memoryAuthorStorage, png } from "../tests/author-media-fixtures";
import { newProblem } from "./problem-authoring-editor";
import type { AuthoredDocument, PrivatePart } from "./problem-authoring";

// The picture for the card only against the real save and publish handlers, the real media upload and PostgreSQL.
// A card picture whose file belongs to another problem, to another user, or is a private solution image is refused on
// save, and again on publish when such an id reaches the stored draft some other way. Nothing is written when refused.
const testUrl = process.env.AUTHORING_TEST_DATABASE_URL;

test("a card picture of another problem or another user is refused on save and on publish, on PostgreSQL", { skip: !testUrl && "Run scripts/test-problem-authoring.sh" }, async () => {
  const url = new URL(testUrl!);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/physcratic_authoring_test");
  const schema = `card_only_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: testUrl, max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = new Pool({ connectionString: testUrl, options: `-c search_path=${schema},public`, max: 6 });
  const sessions = new Map<string, { id: string; emailVerified: boolean }>();
  const deps = {
    pool,
    storage: memoryAuthorStorage().storage,
    user: async (r: Request) => sessions.get(r.headers.get("x-test-user") ?? ""),
    origin: (r: Request) => isAllowedSubmissionOrigin(r, ["https://physcratic.test"]),
  };
  const api = createProblemAuthoringApi(deps), media = createAuthorMediaApi(deps);
  const headers = (owner: string) => ({ origin: "https://physcratic.test", "x-test-user": owner });
  const req = (owner: string, body: unknown) => new Request("https://physcratic.test/api", { method: "POST", headers: { ...headers(owner), "content-type": "application/json" }, body: JSON.stringify(body) });
  async function user() {
    const id = randomUUID();
    sessions.set(id, { id, emailVerified: true });
    await pool.query('INSERT INTO "user" VALUES($1)', [id]);
    return id;
  }
  function document(): { content: AuthoredDocument; privateParts: PrivatePart[] } {
    const partId = randomUUID();
    return {
      content: {
        ...newProblem().content, title: "Block on a Ramp", estimatedDifficulty: "1200",
        context: [{ id: randomUUID(), kind: "text", spans: [{ kind: "text", text: "A block slides down a ramp." }] }],
        sections: [{ id: randomUUID(), title: "", blocks: [], parts: [{ id: partId, label: "a", blocks: [], answerMode: "manual" }] }],
        provenance: { kind: "original", source: "", rightsDeclaration: "I wrote this problem." },
      },
      privateParts: [{ partId, key: { kind: "manual" }, hints: [], solution: [] }],
    };
  }
  async function create(owner: string) {
    const body = document(), response = await api("create", req(owner, body));
    assert.equal(response.status, 201, await response.clone().text());
    return { problemId: (await response.json()).problemId as string, ...body };
  }
  async function upload(owner: string, problemId: string, purpose: "statement-image" | "solution-image" = "statement-image") {
    const data = new FormData();
    data.set("purpose", purpose);
    data.set("file", new File([new Uint8Array(png)], "card.png", { type: "image/png" }));
    const response = await media("upload", new Request("https://physcratic.test/api", { method: "POST", headers: headers(owner), body: data }), problemId);
    assert.equal(response.status, 201, await response.clone().text());
    return (await response.json()).id as string;
  }
  const withCard = (content: AuthoredDocument, mediaId: string): AuthoredDocument => ({ ...content, cardImage: { mediaId, alt: "A cart on a hill" }, attachments: [{ id: mediaId, purpose: "statement-image" }] });
  const version = async (problemId: string) => (await pool.query<{ version: number }>("SELECT version FROM authored_draft WHERE problem_id=$1", [problemId])).rows[0].version;
  const save = async (owner: string, p: { problemId: string; privateParts: PrivatePart[] }, content: AuthoredDocument) =>
    api("update", req(owner, { version: await version(p.problemId), content, privateParts: p.privateParts }), p.problemId);
  const publish = async (owner: string, problemId: string) => api("publish", req(owner, { version: await version(problemId) }), problemId);
  const refusal = "A file is unavailable, belongs to another problem, or has the wrong visibility purpose.";
  try {
    await pool.query('CREATE TABLE "user" (id text PRIMARY KEY)');
    for (const name of ["0001_problem_authoring", "0002_authored_write_limit", "0003_author_media"])
      await pool.query(`BEGIN;\n${await readFile(`migrations/${name}.up.sql`, "utf8")}\nCOMMIT;`);
    const a = await user(), b = await user();
    const mine = await create(a), mySecond = await create(a), theirs = await create(b);
    const own = await upload(a, mine.problemId);
    const otherProblem = await upload(a, mySecond.problemId);
    const otherUser = await upload(b, theirs.problemId);
    const privateImage = await upload(a, mine.problemId, "solution-image");

    // Save: each foreign or private file is refused, and the stored draft and its media list do not change.
    const before = (await pool.query("SELECT content,version FROM authored_draft WHERE problem_id=$1", [mine.problemId])).rows[0];
    for (const [name, mediaId] of [["another problem of the same author", otherProblem], ["another user's problem", otherUser], ["a private solution image", privateImage], ["a file that does not exist", randomUUID()]] as const) {
      const response = await save(a, mine, withCard(mine.content, mediaId));
      assert.equal(response.status, 400, `save, ${name}`);
      assert.equal((await response.json()).error, refusal, `save, ${name}: the plain refusal`);
      assert.deepEqual((await pool.query("SELECT content,version FROM authored_draft WHERE problem_id=$1", [mine.problemId])).rows[0], before, `save, ${name}: nothing written`);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM author_draft_media WHERE problem_id=$1 AND media_id=$2", [mine.problemId, mediaId])).rows[0].n, 0, `save, ${name}: no draft media row`);
    }

    // Publish: an id that reached the stored draft without a save (an old row, a manual edit) is refused before any revision.
    for (const [name, mediaId] of [["another problem of the same author", otherProblem], ["another user's problem", otherUser], ["a private solution image", privateImage]] as const) {
      await pool.query("UPDATE authored_draft SET content=$2 WHERE problem_id=$1", [mine.problemId, JSON.stringify(withCard(mine.content, mediaId))]);
      const response = await publish(a, mine.problemId);
      assert.equal(response.status, 400, `publish, ${name}`);
      assert.equal((await response.json()).error, refusal, `publish, ${name}: the plain refusal`);
      const state = (await pool.query("SELECT state,published_revision_id FROM authored_problem WHERE id=$1", [mine.problemId])).rows[0];
      assert.deepEqual(state, { state: "draft", published_revision_id: null }, `publish, ${name}: not published`);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM authored_revision WHERE problem_id=$1", [mine.problemId])).rows[0].n, 0, `publish, ${name}: no revision`);
    }

    // The author's own file saves and publishes, and the revision binds it as a statement image.
    assert.equal((await save(a, mine, withCard(mine.content, own))).status, 200);
    const published = await publish(a, mine.problemId);
    assert.equal(published.status, 200, await published.clone().text());
    const revision = (await published.json()).revision;
    assert.deepEqual(revision.content.cardImage, { mediaId: own, alt: "A cart on a hill" });
    assert.deepEqual((await pool.query("SELECT media_id,purpose FROM author_revision_media WHERE revision_id=$1", [revision.id])).rows, [{ media_id: own, purpose: "statement-image" }]);
    // Another user cannot save someone else's file as their card picture either.
    const stolen = await save(b, theirs, withCard(theirs.content, own));
    assert.equal(stolen.status, 400);
    assert.equal((await stolen.json()).error, refusal);
  } finally {
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`).catch(() => undefined);
    await admin.end();
  }
});
