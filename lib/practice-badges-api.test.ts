import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { practicePointsDatabase, publishAuthored } from "../tests/practice-points-database";
import arena from "./arena/index.json";
import type { ArchiveGradeRequest } from "./archive-grading-contracts";
import { createPracticeCheckApi } from "./practice-check-api";
import type { PracticeCheckCatalogEntry } from "./practice-check-catalog";
import { createPracticePointsApi } from "./practice-points-api";
import { practiceBadgesSchema, practiceProblemSchema } from "./practice-points-contracts";
import { addDays } from "./practice-points";

const origin = "https://physcratic.test", path = "/api/practice-points";
const database = process.env.AUTHORING_TEST_DATABASE_URL;

test("practice badges come from saved awards and days, for the signed-in student only", { skip: !database }, async t => {
  const db = await practicePointsDatabase(database!);
  const { setup, app } = db;
  const solveId = "arena-mind-the-gap";
  const catalog = (): PracticeCheckCatalogEntry[] => [{ kind: "arena", title: solveId, metadata: {
    problemId: solveId, version: "a".repeat(64),
    parts: [{ id: "a", sourcePart: "a", label: "a", kind: "numeric", unit: "", symbols: [], symbolConditions: [], help: "" }],
  } }];
  const grade = (input: ArchiveGradeRequest) => ({ problemId: input.problemId, version: input.version,
    results: input.answers.map(answer => ({ partId: answer.partId, status: answer.latex === "ok" ? "correct" as const : "incorrect" as const, message: "" })) });
  const user = async (request: Request) => {
    const id = request.headers.get("x-test-session");
    return id ? { id, emailVerified: true } : null;
  };
  const allowed = (request: Request) => request.headers.get("origin") === origin;
  const api = createPracticePointsApi({ pool: app, user, origin: allowed, catalog });
  const checks = createPracticeCheckApi({ pool: app, user, origin: allowed, catalog, grade, points: () => true });
  const headers = (id: string) => ({ "x-test-session": id, "x-practice-account": id, "content-type": "application/json", origin });
  const get = (id: string, query: string, extra: Record<string, string> = {}) => api(new Request(origin + path + query, { headers: { ...headers(id), ...extra } }));
  const ok = async (response: Response) => { assert.equal(response.status, 200, await response.clone().text()); return response.json(); };
  const badges = async (id: string) => practiceBadgesSchema.parse(await ok(await get(id, "?view=badges")));
  const people = async (...ids: string[]) => { for (const id of ids) await setup.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") VALUES($1,$1,$1||'@example.invalid',true,now(),now())`, [id]); };
  const seed = async (id: string, key: string, version: string, value: { rating?: number; points?: number; solutionOpened?: boolean } = {}) =>
    setup.query(`INSERT INTO practice_point_award(user_id,problem_key,version,problem_rating,points,wrong_answers,hints_opened,solution_opened,local_day)
      VALUES($1,$2,$3,$4,$5,0,0,$6,'2026-12-01')`, [id, key, version, value.rating ?? 1200, value.points ?? 40, value.solutionOpened ?? false]);
  const day = (id: string, localDay: string, parts = 1) => setup.query(
    "INSERT INTO practice_point_day(user_id,local_day,parts_solved,points,daily_goal) VALUES($1,$2,$3,0,30)", [id, localDay, parts]);
  // Arena problems other than the one solved live, grouped by their catalogue topic.
  const others = arena.problems.filter(problem => problem.id !== solveId);
  try {
    await people("author", "student", "stranger");

    await t.test("the badge read needs the signed-in account and refuses other questions", async () => {
      assert.equal((await api(new Request(origin + path + "?view=badges"))).status, 401);
      assert.equal((await get("student", "?view=badges", { "x-practice-account": "stranger" })).status, 409);
      assert.equal((await get("student", "?view=all")).status, 400);
      assert.equal((await get("student", "?view=badges&key=arena:arena-mind-the-gap")).status, 400);
      const response = await get("student", "?view=badges");
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      const empty = practiceBadgesSchema.parse(await response.json());
      assert.ok(empty.badges.every(badge => !badge.earned && badge.value === 0));
    });

    await t.test("arena topics come from the catalogue and community topics from the solved version", async () => {
      // Nine counted Arena solves, rated 2000 or higher, plus one opened solution and one with no points that never count.
      for (const problem of others.slice(0, 9)) await seed("student", `arena:${problem.id}`, "b".repeat(64), { rating: 2100 });
      await seed("student", `arena:${others[9].id}`, "b".repeat(64), { rating: 2500, solutionOpened: true });
      await seed("student", `arena:${others[10].id}`, "b".repeat(64), { rating: 2500, points: 0 });
      const authored = await publishAuthored(setup, "author", { topicTags: ["Optics", "Modern physics"] });
      await seed("student", `authored:${authored.problemId}`, authored.revisionId, { rating: 900 });
      const state = await badges("student");
      const of = (id: string) => state.badges.find(badge => badge.id === id)!;
      assert.deepEqual([of("practice-solved-10").value, of("practice-solved-10").earned], [10, true]);
      assert.deepEqual([of("practice-solved-50").value, of("practice-solved-50").earned], [10, false]);
      assert.deepEqual([of("practice-tough-10").value, of("practice-tough-10").earned], [9, false]);
      const expected = new Map<string, number>();
      for (const problem of others.slice(0, 9)) {
        const id = problem.topic === "Modern physics" ? "modern-physics" : problem.topic.toLowerCase();
        expected.set(id, (expected.get(id) ?? 0) + 1);
      }
      for (const id of ["optics", "modern-physics"]) expected.set(id, (expected.get(id) ?? 0) + 1);
      for (const topic of state.topics) assert.equal(topic.solved, expected.get(topic.id) ?? 0, topic.id);
      // Another student sees none of it.
      assert.ok((await badges("stranger")).badges.every(badge => !badge.earned));
    });

    await t.test("the best streak stays earned after a break, and a part solved with the solution open is not a streak day", async () => {
      for (let index = 0; index < 7; index++) await day("student", addDays("2026-11-02", index));
      await day("student", "2026-11-20", 0);
      await day("student", "2026-12-20");
      const state = await badges("student");
      assert.equal(state.badges.find(badge => badge.id === "practice-streak-7")!.earned, true);
      assert.equal(state.badges.find(badge => badge.id === "practice-streak-30")!.value, 7);
    });

    await t.test("a solve that crosses a threshold shows up in the problem read straight after the save", async () => {
      await people("fresh");
      for (const problem of others.slice(0, 9)) await seed("fresh", `arena:${problem.id}`, "b".repeat(64));
      const read = async () => practiceProblemSchema.parse(await ok(await get("fresh", `?key=arena:${solveId}`)));
      assert.deepEqual((await read()).badges, []);
      const response = await checks("submit", new Request(`${origin}/api/practice-checks`, { method: "POST", headers: headers("fresh"), body: JSON.stringify({
        problemId: solveId, version: "a".repeat(64), idempotencyKey: randomUUID(), answers: [{ partId: "a", latex: "ok" }] }) }));
      assert.equal(response.status, 201, await response.clone().text());
      const after = await read();
      assert.ok(after.award && after.award.points > 0);
      assert.deepEqual(after.badges, ["practice-solved-10"]);
    });

    await t.test("the showcase still refuses practice badge ids", async () => {
      // The check and guard from migrations 0011 and 0024 are unchanged, so the database refuses the id itself.
      await assert.rejects(setup.query("INSERT INTO community_badge_selection(user_id,badge_ids) VALUES('student',ARRAY['practice-solved-10'])"),
        (error: { code?: string }) => error.code === "23514");
    });
  } finally {
    await db.close();
  }
});
