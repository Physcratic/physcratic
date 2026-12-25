import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { practicePointsDatabase, publishAuthored } from "../tests/practice-points-database";
import type { ArchiveGradeRequest } from "./archive-grading-contracts";
import { createAuthoredAttemptApi } from "./authored-attempt-api";
import { createPracticeCheckApi } from "./practice-check-api";
import { practiceCheckCatalog, type PracticeCheckCatalogEntry } from "./practice-check-catalog";
import { addDays, awardPoints, communityRating, localDay } from "./practice-points";
import { createPracticePointsApi } from "./practice-points-api";
import { practicePointsLine, practiceProblemSchema, practiceSummarySchema } from "./practice-points-contracts";
import { practicePointsEnabled } from "./practice-points-flag";
import { createPracticePointsRoute } from "./practice-points-route";
import { getEstimatedProblemElo } from "./problem-archive";

const origin = "https://physcratic.test", path = "/api/practice-points";
const database = process.env.AUTHORING_TEST_DATABASE_URL;

test("points are off by default and need saved checks too", async () => {
  assert.equal(practicePointsEnabled({}), false);
  assert.equal(practicePointsEnabled({ PRACTICE_POINTS_ENABLED: "true" }), false);
  assert.equal(practicePointsEnabled({ PRACTICE_CHECKS_ENABLED: "true" }), false);
  assert.equal(practicePointsEnabled({ PRACTICE_POINTS_ENABLED: "TRUE", PRACTICE_CHECKS_ENABLED: "true" }), false);
  assert.equal(practicePointsEnabled({ PRACTICE_POINTS_ENABLED: "true", PRACTICE_CHECKS_ENABLED: "true" }), true);
  let loads = 0;
  const route = createPracticePointsRoute(() => false, async () => { loads++; throw Error("Private bindings loaded"); });
  for (const method of ["GET", "POST", "PUT"]) {
    const response = await route(new Request(origin + path, { method }));
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }
  assert.equal(loads, 0);
  const failing = createPracticePointsRoute(() => true, async () => { throw Error("Synthetic"); });
  assert.equal((await failing(new Request(origin + path))).status, 503);
});

test("the problem lines say what happened in plain words", () => {
  const award = { points: 96, hintsOpened: 1, solutionOpened: false, authorLimited: false };
  const line = (value: Partial<typeof award> | null, available: number | null = null) => practicePointsLine({ award: value && { ...award, ...value }, available });
  assert.equal(line(null), null);
  assert.equal(line(null, 120), "120 points for a first solve");
  assert.equal(line(null, 0), "No points left for this problem, because the solution was opened first.");
  assert.equal(line({}), "Solved. 96 points, with one hint used.");
  assert.equal(line({ hintsOpened: 0 }), "Solved. 96 points.");
  assert.equal(line({ points: 1, hintsOpened: 3, solutionOpened: true }), "Solved. 1 point, with 3 hints used and the solution opened for some parts.");
  assert.equal(line({ points: 0, solutionOpened: true }), "Solved. No points, because the solution was opened first.");
  assert.equal(line({ hintsOpened: 0, authorLimited: true }), "Solved. 96 points. Points are lower after five problems by the same author in a day.");
});

test("every Arena hint letter belongs to a checked part", () => {
  const arena = practiceCheckCatalog().filter(entry => entry.kind === "arena");
  assert.ok(arena.length > 50);
  for (const { metadata } of arena) for (const part of metadata.parts) assert.match(part.sourcePart, /^[a-z]+(\.[a-z]+)?$/, metadata.problemId);
});

test("awards, notes and settings on disposable PostgreSQL", { skip: !database }, async t => {
  const db = await practicePointsDatabase(database!);
  const { setup, app } = db;
  const versions = new Map<string, string>();
  const entry = (problemId: string, parts: string[]): PracticeCheckCatalogEntry => ({ kind: "arena", title: problemId, metadata: {
    problemId, version: versions.get(problemId) ?? "a".repeat(64),
    parts: [...parts.map(id => ({ id, sourcePart: id, label: id, kind: "numeric" as const, unit: "", symbols: [], symbolConditions: [], help: "" })),
      { id: "why", sourcePart: "z", label: "Explain", kind: "self-review" as const, unit: "", symbols: [], symbolConditions: [], help: "" }],
  } });
  const single = "arena-mind-the-gap", double = "arena-the-bubble-treaty", third = "arena-titans-double-take", fourth = "arena-the-infinite-v";
  const catalog = () => [entry(single, ["a"]), entry(double, ["a.i", "a.ii", "b"]), entry(third, ["a"]), entry(fourth, ["b"]),
    { ...entry("synthetic", ["a"]), kind: "practice" as const }];
  const grade = (input: ArchiveGradeRequest) => {
    const parts = catalog().find(item => item.metadata.problemId === input.problemId)!.metadata.parts;
    return { problemId: input.problemId, version: input.version, results: parts.map(part => {
      const latex = input.answers.find(answer => answer.partId === part.id)?.latex;
      const status = part.kind === "self-review" ? "self-review" as const : latex === undefined ? "unanswered" as const
        : latex === "ok" ? "correct" as const : latex === "?" ? "invalid" as const : "incorrect" as const;
      return { partId: part.id, status, message: "" };
    }) };
  };
  let points = true;
  const user = async (request: Request) => {
    const id = request.headers.get("x-test-session");
    return id ? { id, emailVerified: id !== "unverified" } : null;
  };
  const allowed = (request: Request) => request.headers.get("origin") === origin;
  const checks = createPracticeCheckApi({ pool: app, user, origin: allowed, catalog, grade, points: () => points });
  const attempts = createAuthoredAttemptApi({ pool: app, user, origin: allowed, points: () => points, grade: async (_, __, { answer, ...selection }) => ({
    ...(answer.kind === "numeric" && answer.value === 1 ? { status: "correct", reason: "within-tolerance" } : { status: "incorrect", reason: "outside-tolerance" }),
    engineVersion: "numeric-v1", selection,
  }) });
  const api = createPracticePointsApi({ pool: app, user, origin: allowed, catalog });
  const headers = (id: string) => ({ "x-test-session": id, "x-practice-account": id, "content-type": "application/json", origin });
  const check = async (id: string, problemId: string, answers: Record<string, string>, key = randomUUID(), status = 201) => {
    const response = await checks("submit", new Request(`${origin}/api/practice-checks`, { method: "POST", headers: headers(id), body: JSON.stringify({
      problemId, version: catalog().find(item => item.metadata.problemId === problemId)!.metadata.version, idempotencyKey: key,
      answers: Object.entries(answers).map(([partId, latex]) => ({ partId, latex })) }) }));
    assert.equal(response.status, status, await response.clone().text());
    return response.json();
  };
  const attempt = async (id: string, problem: { problemId: string; revisionId: string; parts: string[] }, part: number, value: number) => {
    const response = await attempts("submit", new Request(`${origin}/api/authored-problems/${problem.problemId}/attempts`, { method: "POST", headers: headers(id),
      body: JSON.stringify({ revisionId: problem.revisionId, partId: problem.parts[part], idempotencyKey: randomUUID(), answer: { kind: "numeric", value, units: "" } }) }), problem.problemId);
    assert.equal(response.status, 201, await response.clone().text());
  };
  const call = (id: string, method: string, body?: unknown, query = "", extra: Record<string, string> = {}) => api(new Request(origin + path + query, {
    method, headers: { ...headers(id), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) }));
  const ok = async (response: Response) => { assert.equal(response.status, 200, await response.clone().text()); return response.json(); };
  const note = async (id: string, body: unknown) => (await ok(await call(id, "POST", body))).recorded as boolean;
  const problem = async (id: string, key: string) => practiceProblemSchema.parse(await ok(await call(id, "GET", undefined, `?key=${key}`)));
  const summary = async (id: string) => practiceSummarySchema.parse(await ok(await call(id, "GET")));
  const awards = async (id: string) => (await setup.query("SELECT * FROM practice_point_award WHERE user_id=$1 ORDER BY awarded_at,problem_key", [id])).rows;
  const people = async (...ids: string[]) => { for (const id of ids) await setup.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") VALUES($1,$1,$1||'@example.invalid',true,now(),now())`, [id]); };
  const full = (problemId: string) => Math.round(getEstimatedProblemElo(problemId) / 10);
  try {
    await people("author", "unverified");

    await t.test("different wrong answers lower the award once each and only the completing save pays", async () => {
      await people("wrong");
      assert.equal((await problem("wrong", `arena:${single}`)).available, full(single));
      await check("wrong", single, { a: "2" });
      await check("wrong", single, { a: " 2 " });
      await check("wrong", single, { a: "?" });
      await check("wrong", single, { a: "3" });
      assert.deepEqual(await awards("wrong"), []);
      const expected = awardPoints({ rating: getEstimatedProblemElo(single), level: null, parts: [{ wrongAnswers: 2 }] });
      assert.equal((await problem("wrong", `arena:${single}`)).available, expected);
      const key = randomUUID();
      const first = await check("wrong", single, { a: "ok" }, key);
      assert.deepEqual(Object.keys(first).sort(), ["attempt", "replayed", "saved"]);
      await check("wrong", single, { a: "ok" }, key, 200);
      await check("wrong", single, { a: "ok" });
      await check("wrong", single, { a: "9" });
      const [award, ...rest] = await awards("wrong");
      assert.equal(rest.length, 0);
      assert.deepEqual([award.points, award.wrong_answers, award.hints_opened, award.solution_opened, award.student_level], [expected, 2, 0, false, null]);
      const state = await problem("wrong", `arena:${single}`);
      assert.deepEqual([state.award?.points, state.available], [expected, null]);
      const total = await summary("wrong");
      assert.deepEqual([total.total, total.streak, total.today.points, total.today.goal], [expected, 1, expected, 30]);
    });

    await t.test("two saves that finish at the same moment pay once", async () => {
      await people("race");
      await Promise.all([check("race", single, { a: "ok" }), check("race", single, { a: "ok" })]);
      assert.equal((await awards("race")).length, 1);
      assert.equal((await setup.query("SELECT parts_solved FROM practice_point_day WHERE user_id='race'")).rows[0].parts_solved, 1);
    });

    await t.test("hints and the solution count for the parts still open", async () => {
      await people("help");
      const key = `arena:${double}`;
      await check("help", double, { "a.i": "ok" });
      assert.equal((await summary("help")).streak, 1);
      // The letter covers a.i and a.ii. a.i is solved, so only a.ii is marked.
      assert.equal(await note("help", { key, opened: "hint", part: "a", count: 1 }), true);
      assert.equal(await note("help", { key, opened: "hint", part: "a", count: 2 }), true);
      assert.equal(await note("help", { key, opened: "hint", part: "a", count: 1 }), true);
      assert.deepEqual((await setup.query("SELECT scope,hints_opened FROM practice_point_assist WHERE user_id='help'")).rows, [{ scope: "a.ii", hints_opened: 2 }]);
      await check("help", double, { "a.i": "ok", "a.ii": "ok" });
      assert.equal(await note("help", { key, opened: "hint", part: "a", count: 3 }), false);
      assert.equal(await note("help", { key, opened: "solution" }), true);
      const opened = (await setup.query("SELECT solution_opened_at FROM practice_point_assist WHERE user_id='help' AND scope='*'")).rows[0].solution_opened_at;
      assert.equal(await note("help", { key, opened: "solution" }), true);
      assert.deepEqual((await setup.query("SELECT solution_opened_at FROM practice_point_assist WHERE user_id='help' AND scope='*'")).rows[0].solution_opened_at, opened);
      const expected = awardPoints({ rating: getEstimatedProblemElo(double), level: null,
        parts: [{ wrongAnswers: 0 }, { wrongAnswers: 0, hintsOpened: 2 }, { wrongAnswers: 0, solutionOpened: true }] });
      assert.equal((await problem("help", key)).available, expected);
      await check("help", double, { b: "ok" });
      const [award] = await awards("help");
      assert.deepEqual([award.points, award.hints_opened, award.solution_opened], [expected, 2, true]);
      // The part solved after the solution was opened is not a streak part.
      assert.equal((await setup.query("SELECT parts_solved FROM practice_point_day WHERE user_id='help'")).rows[0].parts_solved, 2);
      assert.equal(await note("help", { key, opened: "solution" }), false);
    });

    await t.test("a solution opened first gives zero, uses the first solve and is no streak day", async () => {
      await people("spoiled");
      await note("spoiled", { key: `arena:${single}`, opened: "solution" });
      assert.equal((await problem("spoiled", `arena:${single}`)).available, 0);
      await check("spoiled", single, { a: "ok" });
      const [award] = await awards("spoiled");
      assert.deepEqual([award.points, award.solution_opened], [0, true]);
      const state = await summary("spoiled");
      assert.deepEqual([state.total, state.streak, state.today.points], [0, 0, 0]);
      assert.equal((await setup.query("SELECT count(*)::int AS n FROM practice_point_day WHERE user_id='spoiled'")).rows[0].n, 0);
    });

    await t.test("a new version never pays twice and keeps the notes", async () => {
      await people("edited");
      await check("edited", third, { a: "ok" });
      await note("edited", { key: `arena:${fourth}`, opened: "solution" });
      versions.set(third, "b".repeat(64)).set(fourth, "b".repeat(64));
      await check("edited", third, { a: "ok" });
      await check("edited", fourth, { b: "ok" });
      assert.deepEqual((await awards("edited")).map(award => [award.problem_key, award.points > 0]), [[`arena:${third}`, true], [`arena:${fourth}`, false]]);
      versions.clear();
    });

    await t.test("solves saved with points off earn nothing later", async () => {
      await people("early");
      points = false;
      await check("early", single, { a: "ok" });
      await check("early", double, { "a.i": "ok" });
      points = true;
      assert.deepEqual(await awards("early"), []);
      assert.equal((await problem("early", `arena:${single}`)).available, null);
      await check("early", single, { a: "ok" });
      assert.deepEqual(await awards("early"), []);
      // An unfinished problem can still be finished for points.
      await check("early", double, { "a.ii": "ok", b: "ok" });
      assert.equal((await awards("early"))[0].points, full(double));
    });

    await t.test("retired practice problems earn nothing", async () => {
      await people("retired");
      await check("retired", "synthetic", { a: "ok" });
      assert.deepEqual(await awards("retired"), []);
      assert.equal((await call("retired", "GET", undefined, "?key=arena:arena-not-there")).status, 404);
    });

    await t.test("a scoring failure keeps the saved answer", async () => {
      await people("broken");
      const community = await publishAuthored(setup, "author", { rating: "1200" });
      const log = console.error, logged: unknown[][] = [];
      console.error = (...values: unknown[]) => { logged.push(values); };
      await setup.query("ALTER TABLE practice_point_day RENAME TO practice_point_day_away");
      try {
        await check("broken", single, { a: "ok" });
        await attempt("broken", community, 0, 1);
      } finally {
        await setup.query("ALTER TABLE practice_point_day_away RENAME TO practice_point_day");
        console.error = log;
      }
      assert.deepEqual(await awards("broken"), []);
      assert.equal((await setup.query("SELECT count(*)::int AS n FROM practice_check_part WHERE user_id='broken' AND correct")).rows[0].n, 1);
      assert.equal((await setup.query("SELECT count(*)::int AS n FROM authored_attempt WHERE user_id='broken' AND status='correct'")).rows[0].n, 1);
      assert.deepEqual(logged, Array.from({ length: 2 }, () => ["Practice points were not recorded", { code: "42P01" }]));
    });

    await t.test("community problems use the author's rating, capped, and pay part by part", async () => {
      await people("reader");
      const community = await publishAuthored(setup, "author", { rating: "1,200", parts: 2 });
      const key = `authored:${community.problemId}`;
      await attempt("reader", community, 0, 1);
      await attempt("reader", community, 1, 5);
      await attempt("reader", community, 1, 5);
      assert.equal(await note("reader", { key, opened: "hint", part: community.parts[1], count: 2 }), true);
      await attempt("reader", community, 1, 1);
      const rated = await publishAuthored(setup, "author", { rating: "3500" }), unrated = await publishAuthored(setup, "author");
      await attempt("reader", rated, 0, 1);
      await attempt("reader", unrated, 0, 1);
      assert.deepEqual((await awards("reader")).map(award => [award.problem_key.slice(9), award.problem_rating, award.points]), [
        [community.problemId, 1200, 92], [rated.problemId, 1800, 180], [unrated.problemId, communityRating(null), 50]]);
      // A withdrawn problem keeps its points and shows nothing new.
      await setup.query("UPDATE authored_problem SET state='archived',published_revision_id=NULL WHERE id=$1", [community.problemId]);
      assert.equal((await summary("reader")).total, 322);
      assert.equal((await call("reader", "GET", undefined, `?key=${key}`)).status, 404);
      assert.equal((await call("reader", "POST", { key, opened: "solution" })).status, 404);
    });

    await t.test("a solution opened for one part counts for that part only", async () => {
      await people("legacy");
      const community = await publishAuthored(setup, "author", { rating: "1200", parts: 2 });
      await note("legacy", { key: `authored:${community.problemId}`, opened: "solution", part: community.parts[0] });
      await attempt("legacy", community, 0, 1);
      await attempt("legacy", community, 1, 1);
      assert.equal((await awards("legacy"))[0].points, 60);
    });

    await t.test("authors earn nothing on their own problems and a sixth award from one author pays a fifth", async () => {
      await people("fan", "other-author");
      const problems = await Promise.all(Array.from({ length: 6 }, () => publishAuthored(setup, "author", { rating: "1200" })));
      await attempt("author", problems[0], 0, 1);
      assert.deepEqual(await awards("author"), []);
      assert.equal((await summary("author")).streak, 0);
      assert.equal((await problem("author", `authored:${problems[0].problemId}`)).available, null);
      assert.equal(await note("author", { key: `authored:${problems[0].problemId}`, opened: "solution" }), false);
      for (const item of problems) await attempt("fan", item, 0, 1);
      const fan = await awards("fan");
      assert.deepEqual(fan.map(award => [award.points, award.author_limited, award.student_level]), [
        ...Array.from({ length: 5 }, () => [120, false, null]), [24, true, 1200]]);
      const elsewhere = await publishAuthored(setup, "other-author", { rating: "900" });
      await attempt("fan", elsewhere, 0, 1);
      // 300 below the level still pays in full.
      assert.deepEqual((await awards("fan")).slice(-1).map(award => [award.points, award.author_limited]), [[90, false]]);
    });

    await t.test("a new goal starts tomorrow and today keeps its own", async () => {
      await people("goal");
      const before = await summary("goal");
      assert.deepEqual([before.total, before.today.goal, before.nextGoal, before.timeZone, before.week.length], [0, 30, null, "UTC", 7]);
      const after = practiceSummarySchema.parse(await ok(await call("goal", "PUT", { dailyGoal: 120 })));
      assert.deepEqual([after.today.goal, after.nextGoal], [30, 120]);
      await setup.query("UPDATE practice_point_settings SET goal_from=goal_from-1 WHERE user_id='goal'");
      assert.deepEqual([(await summary("goal")).today.goal, (await summary("goal")).nextGoal], [120, null]);
      await check("goal", single, { a: "ok" });
      assert.equal((await setup.query("SELECT daily_goal FROM practice_point_day WHERE user_id='goal'")).rows[0].daily_goal, 120);
      for (const body of [{ dailyGoal: 45 }, { dailyGoal: 30, extra: 1 }, {}, []]) assert.equal((await call("goal", "PUT", body)).status, 400);
    });

    await t.test("the zone moves once in seven days and saved days stay where they were", async () => {
      await people("zone");
      await check("zone", single, { a: "ok" });
      const day = (await setup.query("SELECT local_day::text AS day FROM practice_point_day WHERE user_id='zone'")).rows[0].day;
      const moved = practiceSummarySchema.parse(await ok(await call("zone", "PUT", { timeZone: "Pacific/Kiritimati" })));
      assert.deepEqual([moved.timeZone, moved.zoneMayChange, moved.today.day], ["Pacific/Kiritimati", false, localDay(new Date(), "Pacific/Kiritimati")]);
      assert.equal(moved.streak, 1);
      await ok(await call("zone", "PUT", { timeZone: "Pacific/Kiritimati" }));
      assert.equal((await call("zone", "PUT", { timeZone: "Asia/Jakarta" })).status, 409);
      assert.equal((await call("zone", "PUT", { timeZone: "Mars/Olympus" })).status, 400);
      await setup.query("UPDATE practice_point_settings SET zone_changed_at=zone_changed_at-interval '7 days' WHERE user_id='zone'");
      assert.equal((await ok(await call("zone", "PUT", { timeZone: "Asia/Jakarta" }))).timeZone, "Asia/Jakarta");
      assert.equal((await setup.query("SELECT local_day::text AS day FROM practice_point_day WHERE user_id='zone'")).rows[0].day, day);
    });

    await t.test("the week and streak come from saved days", async () => {
      await people("week");
      const today = (await summary("week")).today.day;
      for (const back of [1, 2, 3]) await setup.query("INSERT INTO practice_point_day VALUES('week',$1,1,40,30)", [addDays(today, -back)]);
      assert.equal((await summary("week")).streak, 3);
      await check("week", single, { a: "ok" });
      assert.equal((await summary("week")).streak, 4);
    });

    await t.test("account, origin, input and rate guards", async () => {
      await people("guard");
      const key = `arena:${single}`, body = { key, opened: "solution" };
      assert.equal((await api(new Request(origin + path))).status, 401);
      assert.equal((await call("guard", "GET", undefined, "", { "x-practice-account": "goal" })).status, 409);
      assert.equal((await call("guard", "POST", body, "", { "x-practice-account": "" })).status, 409);
      assert.equal((await call("unverified", "GET")).status, 200);
      assert.equal((await call("unverified", "POST", body)).status, 403);
      assert.equal((await call("guard", "POST", body, "", { origin: "https://other.test" })).status, 403);
      assert.equal((await call("guard", "POST", body, "", { "content-type": "text/plain" })).status, 415);
      assert.equal((await call("guard", "DELETE")).status, 405);
      for (const query of ["?key=practice:motion", `?key=${key}&key=${key}`, "?other=1"]) assert.equal((await call("guard", "GET", undefined, query)).status, 400, query);
      for (const bad of [{ key, opened: "hint", part: "a" }, { key, opened: "hint", part: "a", count: 0 }, { key, opened: "answer" }, { ...body, answer: "private" }]) {
        assert.equal((await call("guard", "POST", bad)).status, 400, JSON.stringify(bad));
      }
      assert.equal((await call("guard", "POST", { ...body, part: "x".repeat(3000) })).status, 413);
      assert.equal(await note("guard", { key, opened: "hint", part: "q", count: 1 }), false);
      await setup.query("UPDATE practice_point_rate SET requests=60,window_start=date_trunc('minute',clock_timestamp())+interval '1 minute' WHERE user_id='guard'");
      const limited = await call("guard", "POST", body);
      assert.equal(limited.status, 429);
      assert.equal(limited.headers.get("retry-after"), "60");
      assert.equal(limited.headers.get("vary"), "Cookie, X-Practice-Account");
      assert.equal((await call("missing", "POST", body)).status, 401);
      assert.equal((await setup.query("SELECT count(*)::int AS n FROM practice_point_assist WHERE user_id='guard'")).rows[0].n, 0);
    });

    await t.test("ratings are never read into or changed by points", async () => {
      for (const table of ["contest_rating", "individual_rating", "individual_rating_event"]) {
        assert.equal((await setup.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n, 0, table);
      }
    });
  } finally {
    await db.close();
  }
});
