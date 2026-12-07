import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { installAchievementFixtures, achievementFixtures, achievementRequest as req, achievementParsed as parsed } from "../tests/community-achievement-fixtures";
import { createPublicAuthoredSolutionApi } from "./authored-public-solution-api";
import { createPublicSolutionRoute } from "./authored-public-solution-route";
import { publicSolutionPath, publicSolutionSchema } from "./authored-public-solution-contracts";
import { publicSolutionPolicy } from "./authored-solution-policy";
import { createAuthorMediaApi } from "./author-media-api";
import { authorMediaPath } from "./author-media";
import { memoryAuthorStorage, pdf, png } from "../tests/author-media-fixtures";

// One uploaded solution PDF for a whole problem. It is served only by the public worked solution read, under the same
// flag, policy and published current revision checks as the typed worked solution.

const problem = randomUUID(), revision = randomUUID(), file = randomUUID();
const reply = (media: unknown[]) => ({ problemId: problem, revisionId: revision, policy: publicSolutionPolicy, parts: [{ partId: randomUUID(), label: "a", hints: [], solution: [] }], media });
const pdfEntry = { id: file, purpose: "solution-pdf", mediaType: "application/pdf", url: publicSolutionPath(problem, revision, file) };

test("the public worked solution reply parses with and without a solution PDF", () => {
  assert.equal(publicSolutionSchema.parse(reply([pdfEntry])).media[0].purpose, "solution-pdf");
  // A reply from an older server, or a problem without a PDF, has no PDF entry and still parses.
  assert.deepEqual(publicSolutionSchema.parse(reply([])).media, []);
  const image = { id: randomUUID(), purpose: "solution-image", mediaType: "image/png", url: publicSolutionPath(problem, revision, file) };
  assert.equal(publicSolutionSchema.parse(reply([image])).media.length, 1);
});

test("the public worked solution reply stays strict: no extra fields, no storage details, no other purposes", () => {
  for (const extra of [{ pathname: "author-media/x.pdf" }, { filename: "solution.pdf" }, { bytes: 10 }, { key: { kind: "manual" } }])
    assert.equal(publicSolutionSchema.safeParse(reply([{ ...pdfEntry, ...extra }])).success, false, JSON.stringify(extra));
  for (const extra of [{ key: null }, { attachments: [] }, { absTol: 0 }])
    assert.equal(publicSolutionSchema.safeParse({ ...reply([pdfEntry]), ...extra }).success, false, JSON.stringify(extra));
  assert.equal(publicSolutionSchema.safeParse(reply([{ ...pdfEntry, purpose: "statement-pdf" }])).success, false);
  assert.equal(publicSolutionSchema.safeParse(reply([{ ...pdfEntry, mediaType: "text/html" }])).success, false);
});

const url = process.env.AUTHORING_TEST_DATABASE_URL;
test("the solution PDF file route refuses everything the typed worked solution refuses", { skip: !url }, async () => {
  const target = new URL(url!); assert.equal(target.hostname, "127.0.0.1"); assert.equal(target.pathname, "/physcratic_authoring_test");
  const schema = `solution_pdf_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: url }); await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = new Pool({ connectionString: url, options: `-c search_path=${schema},public`, max: 5 });
  const previous = process.env.AUTHORED_PUBLIC_SOLUTIONS_ENABLED;
  const flag = (on: boolean) => { if (on) process.env.AUTHORED_PUBLIC_SOLUTIONS_ENABLED = "true"; else delete process.env.AUTHORED_PUBLIC_SOLUTIONS_ENABLED; };
  try {
    await installAchievementFixtures(pool);
    await pool.query(`BEGIN; ${await readFile("migrations/0020_authored_public_solutions.up.sql", "utf8")} COMMIT`);
    const f = achievementFixtures(pool), author = await f.user(), stranger = await f.user();
    const store = memoryAuthorStorage(), api = createPublicAuthoredSolutionApi({ pool, storage: store.storage });
    const mediaApi = createAuthorMediaApi({ ...f.deps, storage: store.storage });
    // The real route wrapper with the flag passed in, so flag off is tested on the same path the page uses.
    const route = (on: boolean) => createPublicSolutionRoute(() => on, async () => ({ publicAuthoredSolutionApi: api }) as never);
    async function upload(problemId: string, purpose = "solution-pdf") {
      const image = purpose.endsWith("image");
      const form = new FormData(); form.set("purpose", purpose); form.set("file", new File([new Uint8Array(image ? png : pdf)], image ? "figure.png" : "official.pdf", { type: image ? "image/png" : "application/pdf" }));
      return (await parsed(await mediaApi("upload", new Request("https://physcratic.test/api", { method: "POST", headers: { origin: "https://physcratic.test", "x-test-user": author }, body: form }), problemId), 201)).id as string;
    }
    type Fixture = Awaited<ReturnType<typeof f.problem>> & { pdf: string; others: Record<string, string> };
    async function publish(p: Awaited<ReturnType<typeof f.problem>>, pub: boolean) {
      flag(pub);
      try {
        const out = await parsed(await f.author("publish", req(author, pub ? { version: p.version, solutionPolicy: publicSolutionPolicy } : { version: p.version }), p.id));
        p.version = out.version; p.revision = out.revision;
      } finally { flag(false); }
    }
    async function withPdf(pub: boolean): Promise<Fixture> {
      const p = await f.problem(author, ["numeric"], false), id = await upload(p.id);
      p.content.attachments.push({ id, purpose: "solution-pdf" });
      // Other files of the same problem: a statement PDF and a statement image published in the same revision, and a
      // solution image that is uploaded but not used by the worked solution.
      const others = { "statement PDF": await upload(p.id, "statement-pdf"), "statement image": await upload(p.id, "statement-image"), "unused solution image": await upload(p.id, "solution-image") };
      p.content.attachments.push({ id: others["statement PDF"], purpose: "statement-pdf" }, { id: others["statement image"], purpose: "statement-image" });
      p.version = (await parsed(await f.author("update", req(author, { version: p.version, content: p.content, privateParts: p.privateParts }), p.id))).version;
      await publish(p, pub);
      return Object.assign(p, { pdf: id, others });
    }
    const call = (on: boolean, p: { id: string }, rev: string, media?: string) => route(on)(new Request(`https://physcratic.test${publicSolutionPath(p.id, rev, media)}`), p.id, media);
    const body = async (r: Response) => ({ status: r.status, body: await r.json() });

    const open = await withPdf(true), closed = await withPdf(false), neighbour = await withPdf(true);

    // The gate passes: the reply lists the PDF by its public route only, and the file is served as a download.
    const listed = publicSolutionSchema.parse(await parsed(await call(true, open, open.revision.id)));
    assert.deepEqual(listed.media.map(m => [m.id, m.purpose, m.url]), [[open.pdf, "solution-pdf", publicSolutionPath(open.id, open.revision.id, open.pdf)]]);
    const served = await call(true, open, open.revision.id, open.pdf);
    assert.equal(served.status, 200); assert.equal(served.headers.get("content-type"), "application/pdf");
    assert.match(served.headers.get("content-disposition")!, /^attachment;/); assert.match(served.headers.get("content-security-policy")!, /sandbox/);
    assert.equal(served.headers.get("cache-control"), "private, no-store");
    const text = JSON.stringify(listed);
    for (const secret of ["pathname", "filename", "sha256", "absTol", "relTol", '"key"', "official.pdf"]) assert.ok(!text.includes(secret), secret);

    // Flag off: the same refusal as the typed solution, and the file is never read.
    const flagRead = await body(await call(false, open, open.revision.id)), flagFile = await body(await call(false, open, open.revision.id, open.pdf));
    assert.equal(flagRead.status, 503); assert.deepEqual(flagFile, flagRead);

    // Policy not public: published without public solutions, so neither the typed solution nor the PDF is served.
    const privateRead = await body(await call(true, closed, closed.revision.id)), privateFile = await body(await call(true, closed, closed.revision.id, closed.pdf));
    assert.equal(privateRead.status, 404); assert.deepEqual(privateFile, privateRead);

    // Another file of the same problem and revision is never served by the worked solution file route.
    const inRevision = (await pool.query("SELECT media_id,purpose FROM author_revision_media WHERE revision_id=$1", [open.revision.id])).rows.map(r => r.purpose).sort();
    assert.deepEqual(inRevision, ["solution-pdf", "statement-image", "statement-pdf"], "the statement files are published in the same revision");
    for (const [what, other] of Object.entries(open.others)) assert.equal((await call(true, open, open.revision.id, other)).status, 404, what);

    // A guessed file id: another problem's PDF, a public neighbour's PDF, or a random id, on this problem's route.
    for (const guess of [closed.pdf, neighbour.pdf, randomUUID()]) assert.equal((await call(true, open, open.revision.id, guess)).status, 404, guess);
    // And this problem's PDF on a neighbour's route, with either revision.
    for (const rev of [neighbour.revision.id, open.revision.id]) assert.notEqual((await call(true, neighbour, rev, open.pdf)).status, 200);
    // The author's private media route never gives the solution PDF to anyone but the author.
    for (const who of [undefined, stranger]) for (const rev of [undefined, open.revision.id])
      assert.equal((await mediaApi("read", req(who, undefined, "GET", authorMediaPath(open.id, open.pdf, rev)), open.id, open.pdf)).status, 404);

    // Not the published current revision: the author replaces the PDF and publishes again.
    const older = { revision: open.revision.id, pdf: open.pdf };
    const replacement = await upload(open.id);
    open.content.attachments = open.content.attachments.filter(a => a.purpose !== "solution-pdf").concat({ id: replacement, purpose: "solution-pdf" });
    open.version = (await parsed(await f.author("update", req(author, { version: open.version, content: open.content, privateParts: open.privateParts }), open.id))).version;
    await publish(open, true);
    const staleRead = await body(await call(true, open, older.revision)), staleFile = await body(await call(true, open, older.revision, older.pdf));
    assert.equal(staleRead.status, 409); assert.deepEqual(staleFile, staleRead);
    assert.equal((await call(true, open, open.revision.id, older.pdf)).status, 404, "the old PDF is not served for the new revision");
    assert.equal((await call(true, open, open.revision.id, replacement)).status, 200);
    // Typed worked solutions are untouched by adding and replacing the PDF.
    assert.equal((await parsed(await call(true, open, open.revision.id))).parts[0].solution[0].spans[0].text, "A private explanation");

    // Withdrawn: the same 404 for the read and the file.
    await parsed(await f.author("unpublish", req(author, { version: open.version }), open.id));
    const goneRead = await body(await call(true, open, open.revision.id)), goneFile = await body(await call(true, open, open.revision.id, replacement));
    assert.equal(goneRead.status, 404); assert.deepEqual(goneFile, goneRead);
  } finally {
    if (previous === undefined) delete process.env.AUTHORED_PUBLIC_SOLUTIONS_ENABLED; else process.env.AUTHORED_PUBLIC_SOLUTIONS_ENABLED = previous;
    await pool.end(); await admin.query(`DROP SCHEMA ${schema} CASCADE`); await admin.end();
  }
});
