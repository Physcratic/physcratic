import assert from "node:assert/strict";
import { enableContestParticipation } from "../tests/fixtures/contest-participation";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "./db/schema";
import { arenaEloAlphaEnabled, arenaStandings, calculateArenaElo } from "./arena-elo";
import { createRankingsService } from "./rankings-server";
import { arenaEloLock, reconcileEndedArenaElo } from "./contest-elo-server";
import { createContestService } from "./contest-server";
import { arenaAlphaProblemSnapshot } from "./contest-alpha-catalog";
import { testContestDraft } from "./contest-contracts";

test("Arena Elo uses marks and difficulty and ranks equal scores together", () => {
  assert.equal(arenaEloAlphaEnabled({ NODE_ENV: "production", ARENA_ELO_ALPHA: "true" }), false);
  assert.deepEqual(calculateArenaElo(1200, [{ difficulty: 1200, marks: 1, maxMarks: 2 }]), { rating: 1200, change: 0 });
  assert.equal(calculateArenaElo(1200, [{ difficulty: 1500, marks: 2, maxMarks: 2 }]).change > 32, true);
  assert.deepEqual(arenaStandings([{ userId: "a", marks: 1 }, { userId: "b", marks: 2 }, { userId: "c", marks: 2 }])
    .map(({ rank }) => rank), [1, 1, 3]);
});

// The CI database job discovers suites using AUTHORING_TEST_DATABASE_URL.
// Local runs retain the dedicated contest test target on port 55434.
const ciDatabase = !process.env.ARENA_ELO_TEST_DATABASE_URL && process.env.GITHUB_ACTIONS === "true";
const testUrl = ciDatabase ? process.env.AUTHORING_TEST_DATABASE_URL : process.env.ARENA_ELO_TEST_DATABASE_URL;
test("rated contest snapshots, weighted standings and Elo are replayable on an isolated database", { skip: !testUrl }, async t => {
  enableContestParticipation(t);
  const target = new URL(testUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.port, ciDatabase ? "5432" : "55434");
  assert.equal(target.pathname, "/physcratic_authoring_test");
  const previousFlag = process.env.ARENA_ELO_ALPHA;
  process.env.ARENA_ELO_ALPHA = "true";
  const schemaName = `arena_elo_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: testUrl, max: 1 });
  const pool = new Pool({ connectionString: testUrl, options: `-c search_path=${schemaName},public`, max: 4 });
  try {
    await admin.query(`CREATE SCHEMA ${schemaName}`);
    await pool.query(`CREATE TABLE contest (id text PRIMARY KEY,name text NOT NULL,description text NOT NULL,"startsAt" timestamptz NOT NULL,"durationMinutes" integer NOT NULL,published boolean NOT NULL DEFAULT false,rated boolean NOT NULL DEFAULT false,"registrationOpen" boolean NOT NULL DEFAULT false,"problemIds" jsonb NOT NULL DEFAULT '[]',creators jsonb NOT NULL DEFAULT '[]',"createdAt" timestamptz NOT NULL DEFAULT now());
      CREATE TABLE contest_registration ("userId" text NOT NULL,"contestId" text NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now(),PRIMARY KEY("userId","contestId"));
      CREATE TABLE contest_rating (id uuid PRIMARY KEY,"userId" text NOT NULL,"contestId" text NOT NULL,"publicHandle" text,rating integer NOT NULL,change integer NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now(), UNIQUE ("userId", "contestId"))`);
    await pool.query(await readFile("migrations/0016_contest_participation.up.sql", "utf8"));
    const db = drizzle(pool, { schema });
    const api = createContestService(db);
    await db.insert(schema.contestAdmins).values({ userId: "operator" });
    const draft = { ...testContestDraft, name: "Local rating integration", durationMinutes: 5, rated: true };
    await assert.rejects(api.createContest("operator", draft), /fresh alpha/);
    const first = await api.createContest("operator", { ...draft, problemIds: ["arena-alpha-field-cart"] });
    const duplicate = await api.createContest("operator", { ...draft, problemIds: ["arena-alpha-field-cart"] });
    process.env.PHYSCRATIC_CONTEST_PARTICIPATION = "0";
    await assert.rejects(api.publishContest("operator", first.id, first.version), /participation is paused/);
    process.env.PHYSCRATIC_CONTEST_PARTICIPATION = "1";
    process.env.PHYSCRATIC_PUBLIC_CONTESTS = "0";
    await assert.rejects(api.publishContest("operator", first.id, first.version), /participation is paused/);
    process.env.PHYSCRATIC_PUBLIC_CONTESTS = "1";
    const live = await api.publishContest("operator", first.id, first.version);
    process.env.PHYSCRATIC_CONTEST_PARTICIPATION = "0";
    assert.deepEqual(await api.publishContest("operator", first.id, first.version), live);
    process.env.PHYSCRATIC_CONTEST_PARTICIPATION = "1";
    await assert.rejects(api.publishContest("operator", duplicate.id, duplicate.version), /already published/);
    await api.setContestRegistration("player", live.id, true);
    await api.setContestRegistration("observer", live.id, true);
    const room = await api.getContestRoom(live.id, { id: "player", emailVerified: true });
    assert.equal(room.maxScore, 3);
    assert.deepEqual(room.problems[0].marksByPart, { speed: 1, distance: 2 });
    assert.equal((await api.getContestRoom(live.id)).problems.length, 0);
    assert.equal(JSON.stringify(room).includes('"target"'), false);
    await assert.rejects(api.finalizeArenaElo("player", live.id), /after the round ends/);
    await api.submitContestAnswer("player", live.id, {
      version: room.problems[0].metadata.version, problemId: room.problems[0].id, idempotencyKey: randomUUID(),
      answers: [{ partId: "distance", latex: "24" }],
    });
    await api.setContestRegistration("second", live.id, true);
    await api.submitContestAnswer("second", live.id, {
      version: room.problems[0].metadata.version, problemId: room.problems[0].id, idempotencyKey: randomUUID(),
      answers: [{ partId: "distance", latex: "0" }],
    });
    const finishedStart = new Date(Date.now() - 6 * 60_000);
    await db.update(schema.contests).set({ startsAt: finishedStart }).where(eq(schema.contests.id, live.id));
    await db.update(schema.contestAttempts).set({ createdAt: new Date(finishedStart.getTime() + 1000) })
      .where(eq(schema.contestAttempts.contestId, live.id));
    await assert.rejects(api.finalizeArenaElo("outsider", live.id), /Join this round/);
    await Promise.all([api.finalizeArenaElo("player", live.id), api.finalizeArenaElo("player", live.id)]);
    const result = await api.getContestRoom(live.id, { id: "player" });
    assert.equal(result.score, 2);
    assert.equal(result.arenaStandings?.participants, 2);
    assert.equal(result.arenaStandings?.rank, 1);
    assert.equal(result.arenaRating?.change, -12);
    assert.equal((await api.getArenaElo("player")).ratedContests, 1);
    assert.equal((await api.getArenaElo("observer")).rating, null);
    const [original] = await db.update(schema.contestRatings).set({ publicHandle: "First player" })
      .where(eq(schema.contestRatings.userId, "player")).returning();
    const rankings = createRankingsService(db, "local-fixture");
    async function finishRound(problem: string, submit: boolean) {
      const created = await api.createContest("operator", { ...draft, problemIds: [problem] });
      const next = await api.publishContest("operator", created.id, created.version);
      for (const id of ["second", "private"]) {
        await api.setContestRegistration(id, next.id, true);
        if (!submit) continue;
        const { problems } = await api.getContestRoom(next.id, { id, emailVerified: true });
        await api.submitContestAnswer(id, next.id, { version: problems[0].metadata.version,
          problemId: problem, idempotencyKey: randomUUID(), answers: [{ partId: "energy", latex: "5" }] });
      }
      const startsAt = new Date(finishedStart.getTime() + 1000);
      await db.update(schema.contests).set({ startsAt }).where(eq(schema.contests.id, next.id));
      await db.update(schema.contestAttempts).set({ createdAt: new Date(startsAt.getTime() + 1000) })
        .where(eq(schema.contestAttempts.contestId, next.id));
      return next;
    }
    const second = await finishRound("arena-alpha-trolley-spring", true);
    await db.transaction(async transaction => {
      await arenaEloLock(transaction);
      assert.equal(await reconcileEndedArenaElo(db, { scheduled: true }), "busy");
    });
    // Nobody opens the second result page. The independent runner finalizes the round.
    assert.equal(await reconcileEndedArenaElo(db, { scheduled: true }), "replayed");
    assert.equal((await api.getArenaElo("private")).ratedContests, 1);
    assert.equal(await reconcileEndedArenaElo(db, { scheduled: true }), "up-to-date");
    assert.deepEqual((await rankings({ page: 1, search: "" })).rankings.map(row => row.handle), ["First player"]);
    const [preserved] = await db.select().from(schema.contestRatings).where(eq(schema.contestRatings.id, original.id));
    assert.equal(preserved.publicHandle, "First player");
    await db.update(schema.contestRatings).set({ publicHandle: "Second player" }).where(and(eq(schema.contestRatings.userId, "second"), eq(schema.contestRatings.contestId, second.id)));
    const beforeCorrection = await api.getArenaElo("second");
    const empty = await finishRound("arena-alpha-drop-rail", false);
    // A trigger makes an accidental history rewrite observable even when ratings stay numerically identical.
    await pool.query(`create function reject_rating_write() returns trigger language plpgsql as
      $$begin raise exception 'unexpected replay'; end$$;
      create trigger no_replay before insert or update or delete on contest_rating for each row execute function reject_rating_write()`);
    await Promise.all([api.finalizeArenaElo("private", empty.id), api.finalizeArenaElo("second", empty.id)]);
    assert.equal(await reconcileEndedArenaElo(db, { scheduled: true }), "up-to-date");
    await pool.query("drop trigger no_replay on contest_rating");
    await assert.rejects(api.finalizeArenaElo("player", live.id, true), /administrator/);
    await db.insert(schema.contestAdmins).values({ userId: "another-organizer" });
    await assert.rejects(api.finalizeArenaElo("another-organizer", live.id, true), /not found/);
    assert.deepEqual(await api.getArenaElo("second"), beforeCorrection);
    assert.equal((await api.getContestRoom(live.id)).contest.rated, true);
    await api.finalizeArenaElo("operator", live.id, true);
    await assert.rejects(api.finalizeArenaElo("another-organizer", live.id, true), /not found/);
    assert.deepEqual(await api.finalizeArenaElo("operator", live.id, true), { rated: false });
    assert.equal((await api.getArenaElo("player")).rating, null);
    assert.equal((await api.getContestRoom(live.id, { id: "player" })).alphaEloExcluded, true);
    const corrected = await api.getArenaElo("second");
    assert.equal(corrected.ratedContests, 1);
    assert.notEqual(corrected.rating, beforeCorrection.rating);
    assert.equal(corrected.rating, calculateArenaElo(1200, [{ difficulty: 1200, marks: 2, maxMarks: 5 }]).rating);
    assert.deepEqual((await rankings({ page: 1, search: "" })).rankings.map(row => row.handle), ["Second player"]);
    // Hosted-mode rehearsal inside the disposable schema. Existing demo rounds
    // remain excluded and the scheduled task alone finalizes the fresh contest.
    const env: Record<string, string | undefined> = process.env;
    const keys = ["NODE_ENV", "PHYSCRATIC_RATED_CONTESTS", "PHYSCRATIC_RATED_CATALOG_JSON", "PHYSCRATIC_ELO_SCHEDULER", "CRON_SECRET"];
    const saved = keys.map(key => env[key]);
    try {
      env.NODE_ENV = "production";
      env.PHYSCRATIC_RATED_CONTESTS = "1";
      env.PHYSCRATIC_RATED_CATALOG_JSON = JSON.stringify([{ id: "arena-rated-synthetic", title: "Synthetic reviewed problem",
        statement: "Test fixture only.", topic: "Mechanics", difficulty: 1200, reviewRef: "disposable-review",
        parts: [{ id: "speed", label: "Speed", unit: "m/s", target: 5, absTol: 0.01, relTol: 0.01, points: 4 }] }]);
      await assert.rejects(api.getContestRoom(second.id), /not found/);
      const approved = await api.createContest("operator", { ...draft, problemIds: ["arena-rated-synthetic"] });
      env.PHYSCRATIC_ELO_SCHEDULER = "0";
      await assert.rejects(api.publishContest("operator", approved.id, approved.version), /scoring is unavailable/);
      env.PHYSCRATIC_ELO_SCHEDULER = "1";
      env.CRON_SECRET = "short";
      await assert.rejects(api.publishContest("operator", approved.id, approved.version), /scoring is unavailable/);
      env.CRON_SECRET = randomUUID();
      const reviewed = env.PHYSCRATIC_RATED_CATALOG_JSON;
      delete env.PHYSCRATIC_RATED_CATALOG_JSON;
      await assert.rejects(api.publishContest("operator", approved.id, approved.version), /reviewed problem selection changed/);
      env.PHYSCRATIC_RATED_CATALOG_JSON = reviewed;
      const scheduled = await api.publishContest("operator", approved.id, approved.version);
      await api.setContestRegistration("private", scheduled.id, true);
      const freshRoom = await api.getContestRoom(scheduled.id, { id: "private", emailVerified: true });
      assert.deepEqual(freshRoom.problems[0].marksByPart, { speed: 4 });
      const submission = { version: freshRoom.problems[0].metadata.version,
        problemId: freshRoom.problems[0].id, idempotencyKey: randomUUID(), answers: [{ partId: "speed", latex: "5" }] };
      const savedAttempt = await api.submitContestAnswer("private", scheduled.id, submission);
      assert.equal(await reconcileEndedArenaElo(db, { scheduled: true }), "up-to-date");
      await db.update(schema.contests).set({ startsAt: finishedStart }).where(eq(schema.contests.id, scheduled.id));
      await db.update(schema.contestAttempts).set({ createdAt: new Date(finishedStart.getTime() + 1000) })
        .where(eq(schema.contestAttempts.contestId, scheduled.id));
      await assert.rejects(api.finalizeArenaElo("private", scheduled.id), /automatically/);
      // A lost reply can be recovered while the scheduler is finalizing the round.
      const [job, receipt] = await Promise.all([
        reconcileEndedArenaElo(db, { scheduled: true }),
        api.submitContestAnswer("private", scheduled.id, submission),
      ]);
      assert.equal(job, "replayed");
      assert.equal(receipt.replayed, true);
      assert.equal(receipt.id, savedAttempt.id);
      await assert.rejects(api.submitContestAnswer("private", scheduled.id,
        { ...submission, idempotencyKey: randomUUID() }), /only while the contest is live/);
      const finalRoom = await api.getContestRoom(scheduled.id, { id: "private" });
      assert.equal(finalRoom.submissionCount, 1);
      assert.equal(finalRoom.score, 4);
      assert.equal(finalRoom.arenaRating?.rating, 1232);
      assert.equal((await api.getArenaElo("private")).rating, 1232);
      assert.equal((await api.getArenaElo("private")).ratedContests, 1);
      assert.equal(await reconcileEndedArenaElo(db, { scheduled: true }), "up-to-date");

      await t.test("scheduled scoring advances past 100 rounds and repairs old gaps and exclusions atomically", async () => {
        const [template] = JSON.parse(reviewed);
        const rounds = Array.from({ length: 105 }, (_, i) => {
          // Adjacent rounds close together, including across the first page boundary.
          const startsAt = new Date(finishedStart.getTime() + (1 + Math.floor(i / 2)) * 500);
          const id = "history-" + String(i).padStart(3, "0");
          const problemId = "arena-rated-history-" + String.fromCharCode(97 + Math.floor(i / 26), 97 + i % 26);
          env.PHYSCRATIC_RATED_CATALOG_JSON = JSON.stringify([{ ...template, id: problemId }]);
          const snapshot = arenaAlphaProblemSnapshot(problemId)!;
          return { id, startsAt, snapshot, correct: i % 3 !== 0 };
        });
        env.PHYSCRATIC_RATED_CATALOG_JSON = reviewed;
        await db.insert(schema.contests).values(rounds.map(({ id, startsAt, snapshot }) => ({
          id, startsAt, name: id, description: "Synthetic history", durationMinutes: 5, published: true,
          creatorUserId: "operator", rated: true, problemIds: [snapshot.problemId],
        })));
        await db.insert(schema.contestProblems).values(rounds.map(({ id, snapshot }) => ({
          ...snapshot, contestId: id, position: 0,
        })));
        await db.insert(schema.contestAttempts).values(rounds.map(({ id, startsAt, snapshot, correct }) => ({
          id: randomUUID(), userId: "private", contestId: id, problemId: snapshot.problemId,
          version: snapshot.version, idempotencyKey: randomUUID(), createdAt: startsAt,
          answers: [{ partId: "speed", latex: correct ? "5" : "0" }],
          results: [{ partId: "speed", status: correct ? "correct" as const : "incorrect" as const, message: "Fixture" }],
        })));

        const run = () => reconcileEndedArenaElo(db, { scheduled: true });
        const history = async () => (await pool.query(`select r."contestId" as id, r.rating, r.change
          from contest_rating r join contest c on c.id = r."contestId"
          where c.rated and r."userId"='private' and c.id like 'history-%' order by c.id`)).rows;
        function expected(excluded?: string) {
          let rating = 1232;
          return rounds.filter(round => round.id !== excluded).map(({ id, correct }) => {
            const event = calculateArenaElo(rating, [{ difficulty: 1200, marks: correct ? 4 : 0, maxMarks: 4 }]);
            rating = event.rating;
            return { id, ...event };
          });
        }
        const original = expected();
        for (let page = 1; page <= 4; page++) {
          assert.equal(await run(), "more-pending");
          assert.deepEqual(await history(), original.slice(0, page * 25));
        }
        assert.equal(await run(), "replayed");
        assert.deepEqual(await history(), original);
        assert.equal(await run(), "up-to-date");

        // Simulate a historical gap and a stale downstream rating in this disposable schema.
        await pool.query(`delete from contest_rating where "contestId" = 'history-003';
          update contest_rating set rating = 0 where "contestId" = 'history-099'`);
        assert.equal(await run(), "replayed");
        assert.deepEqual(await history(), original);
        // A failure on a later page must roll back both the earlier writes and
        // the exclusion. The owner can then retry the whole correction.
        await pool.query(`create trigger fail_late_page before insert on contest_rating
          for each row when (new."contestId" = 'history-099') execute function reject_rating_write()`);
        await assert.rejects(api.finalizeArenaElo("operator", rounds[0].id, true),
          (error: Error) => (error.cause as Error)?.message === "unexpected replay");
        assert.deepEqual(await history(), original);
        await pool.query("drop trigger fail_late_page on contest_rating");
        await api.finalizeArenaElo("operator", rounds[0].id, true);
        assert.deepEqual(await history(), expected(rounds[0].id));
        assert.equal((await api.getArenaElo("private")).ratedContests, 105);
        assert.equal(await run(), "up-to-date");
      });
    } finally {
      keys.forEach((key, index) => { if (saved[index] === undefined) delete env[key]; else env[key] = saved[index]; });
    }
  } finally {
    if (previousFlag === undefined) delete process.env.ARENA_ELO_ALPHA;
    else process.env.ARENA_ELO_ALPHA = previousFlag;
    await pool.end();
    await admin.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
    await admin.end();
  }
});
