/** Run with scripts/test-problem-authoring.sh. This never uses the shared preview database. */
import assert from "node:assert/strict";
import { enableContestParticipation } from "../tests/fixtures/contest-participation";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./db/schema";
import { createContestService, ContestError } from "./contest-server";
import { testContestDraft } from "./contest-contracts";

const url = process.env.AUTHORING_TEST_DATABASE_URL;
test("50 participants at an unrated close retain every accepted receipt and reject late work", { skip: !url, timeout: 90000 }, async t => {
  enableContestParticipation(t);
  const target = new URL(url!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/physcratic_authoring_test");
  assert.notEqual(target.port, "55432");
  assert.notEqual(process.env.NODE_ENV, "production");
  const name = "rehearsal_" + randomUUID().replaceAll("-", "");
  const admin = new Pool({ connectionString: url, max: 2 });
  const opts = { connectionString: url, options: `-c search_path=${name},pg_catalog`, application_name: name,
    connectionTimeoutMillis: 10000, statement_timeout: 15000 };
  const pool = new Pool({ ...opts, max: 12 });
  const observer = new Pool({ ...opts, max: 5 });
  const api = createContestService(drizzle(pool, {schema}));
  const reconnect = createContestService(drizzle(observer, {schema}));
  const late = (error: unknown) => error instanceof ContestError && error.status === 409;
  await admin.query(`CREATE SCHEMA ${name}`);
  try {
    await pool.query(`CREATE TABLE contest (id text PRIMARY KEY,name text NOT NULL,description text NOT NULL,"startsAt" timestamptz NOT NULL,"durationMinutes" integer NOT NULL,published boolean NOT NULL DEFAULT false,rated boolean NOT NULL DEFAULT false,"registrationOpen" boolean NOT NULL DEFAULT false,"problemIds" jsonb NOT NULL DEFAULT '[]',creators jsonb NOT NULL DEFAULT '[]',"createdAt" timestamptz NOT NULL DEFAULT now());
      CREATE TABLE contest_registration ("userId" text NOT NULL,"contestId" text NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now(),PRIMARY KEY("userId","contestId"));
      CREATE TABLE contest_rating (id uuid PRIMARY KEY,"userId" text NOT NULL,"contestId" text NOT NULL,"publicHandle" text,rating integer NOT NULL,change integer NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now(), UNIQUE ("userId", "contestId"))`);
    await pool.query(await readFile("migrations/0016_contest_participation.up.sql","utf8"));
    const owner = "synthetic-organizer";
    await pool.query('insert into contest_admin ("userId") values ($1)', [owner]);
    const scheduledInput = { ...testContestDraft, durationMinutes: 5, launchOnPublish: false,
      startsAt: new Date(Date.now()+86400000).toISOString(), problemIds: ["incline"] };
    const planned = await api.createContest(owner,scheduledInput);
    const announced = await api.publishContest(owner,planned.id,planned.version);
    await assert.rejects(api.cancelScheduledContest(owner,planned.id,announced.version),
      (e: unknown)=>e instanceof ContestError && e.status===503, "pre-0033 reads work but cancellation is unavailable");
    const up = await readFile("migrations/0033_scheduled_contest_cancellation.up.sql","utf8");
    const down = await readFile("migrations/0033_scheduled_contest_cancellation.down.sql","utf8");
    await pool.query(up);
    await pool.query(down);
    await pool.query(up);
    assert.equal((await api.getContestAdminData(owner)).contests.find(r=>r.id===planned.id)?.cancellationAvailable,true);
    await api.setContestRegistration("synthetic-registered",planned.id,true);
    await pool.query('insert into contest_admin ("userId") values ($1)', ["synthetic-other-admin"]);
    await assert.rejects(api.cancelScheduledContest("synthetic-other-admin",planned.id,announced.version),
      (e: unknown)=>e instanceof ContestError && e.status===404);
    await assert.rejects(api.cancelScheduledContest(owner,planned.id,planned.version),late);
    const cancelPair = await Promise.all([api.cancelScheduledContest(owner,planned.id,announced.version),
      api.cancelScheduledContest(owner,planned.id,announced.version)]);
    assert.equal(cancelPair[0].version,announced.version+1);
    assert.equal(cancelPair[1].version,cancelPair[0].version);
    assert.ok(cancelPair[0].cancelledAt);
    await assert.rejects(api.getContestRoom(planned.id), (e: unknown)=>e instanceof ContestError && e.status===410);
    await assert.rejects(api.setContestRegistration("synthetic-late",planned.id,true),late);
    await assert.rejects(api.submitContestAnswer("synthetic-registered",planned.id,{problemId:"incline",version:"f".repeat(64),
      idempotencyKey:randomUUID(),answers:[{partId:"answer",latex:"4.9"}]}), (e: unknown)=>e instanceof ContestError && e.status===410);
    assert.equal((await observer.query('select count(*)::int as n from contest_registration where "contestId"=$1',[planned.id])).rows[0].n,1);
    const migrationClient = await pool.connect();
    try {
      await assert.rejects(migrationClient.query(down), /Retain 0033/);
      await migrationClient.query("rollback");
    } finally { migrationClient.release(); }
    const draft = await api.createContest(owner, { ...testContestDraft, durationMinutes: 5, problemIds: ["incline"] });
    const round = await api.publishContest(owner, draft.id, draft.version);
    await assert.rejects(api.cancelScheduledContest(owner,round.id,round.version),late);
    const people = Array.from({length: 50}, (_,i) => "synthetic-player-" + i);
    await Promise.all(people.map(id => api.setContestRegistration(id, round.id, true)));
    const room = await api.getContestRoom(round.id, { id: people[0] });
    const version = room.problems[0].metadata.version;
    const input = () => ({ problemId: "incline", version, idempotencyKey: randomUUID(),
      answers: [{ partId: "answer", latex: "4.9" }] });

    // Inject one failing write inside the transactional service and reuse its key after recovery.
    const recoveredInput = input();
    await pool.query(`create function fail_save() returns trigger language plpgsql as
      $$begin raise exception 'disposable rehearsal write failure'; end$$;
      create trigger fail_save before insert on contest_attempt for each row execute function fail_save()`);
    await assert.rejects(api.submitContestAnswer(people[0], round.id, recoveredInput));
    assert.equal((await reconnect.getContestRoom(round.id, {id: people[0]})).submissionCount, 0);
    await pool.query("drop trigger fail_save on contest_attempt");
    const recovered = await api.submitContestAnswer(people[0], round.id, recoveredInput);

    // Move the fixture into its final minute before the burst. Real wall-clock expiry is tested below.
    await pool.query('update contest set "startsAt"=clock_timestamp()-interval \'4 minutes 15 seconds\' where id=$1', [round.id]);
    const inputs = people.map(input);
    const elapsed: number[] = [];
    const accepted = await Promise.all(people.map(async (id,i) => {
      const start = performance.now();
      const receipt = await api.submitContestAnswer(id, round.id, inputs[i]);
      elapsed.push(performance.now()-start);
      assert.equal(receipt.results[0].status, "correct");
      return receipt;
    }));
    assert.equal(new Set(accepted.map(r=>r.id)).size,50);
    const replayed = await Promise.all(people.slice(0,10).map((id,i) => reconnect.submitContestAnswer(id, round.id, inputs[i])));
    for (const [i,r] of replayed.entries()) assert.ok(r.replayed && r.id === accepted[i].id);

    // Hold the eight live writes past the database deadline, but release before
    // the 3s participant lock timeout. The lifecycle test covers timeout separately.
    const blocker = await observer.connect();
    let queued: Promise<unknown>[] = [];
    try {
      await observer.query('update contest set "startsAt"=clock_timestamp()-interval \'4 minutes 58 seconds\' where id=$1',[round.id]);
      await blocker.query("begin");
      await blocker.query('select 1 from contest_registration where "contestId"=$1 for update',[round.id]);
      queued = people.slice(0,8).map(id => assert.rejects(api.submitContestAnswer(id, round.id, input()), late));
      let waiting = 0;
      for (let i=0;i<50 && waiting < queued.length;i++) {
        waiting = (await admin.query("select count(*)::int as n from pg_stat_activity where application_name=$1 and wait_event_type='Lock'",[name])).rows[0].n;
        if (waiting < queued.length) await delay(30);
      }
      assert.equal(waiting, queued.length, "all submissions must queue before the cutoff");
      const { rows } = await observer.query('select extract(epoch from ("startsAt"+interval \'5 minutes\'-clock_timestamp()))*1000 as remaining from contest where id=$1',[round.id]);
      assert.ok(Number(rows[0].remaining)>0, "queued writes overlap the real deadline");
      await delay(Number(rows[0].remaining)+100);
    } finally {
      await blocker.query("rollback");
      blocker.release();
      await Promise.all(queued);
    }
    const receiptsAfterClose = await Promise.all(people.map((id,i)=>reconnect.submitContestAnswer(id,round.id,inputs[i])));
    for (const [i,receipt] of receiptsAfterClose.entries()) assert.ok(receipt.replayed && receipt.id === accepted[i].id);
    const state = await Promise.all(people.map(id=>reconnect.getContestRoom(round.id,{id})));
    for (const [i,s] of state.entries()) {
      assert.equal(s.phase,"ended");
      assert.equal(s.score,1);
      assert.equal(s.submissionCount,i===0?2:1);
      assert.ok(s.attempts.some(r=>r.id===accepted[i].id));
    }
    assert.equal((await reconnect.submitContestAnswer(people[0],round.id,recoveredInput)).id,recovered.id);
    await assert.rejects(reconnect.setContestRegistration("synthetic-late",round.id,true), late);
    assert.equal((await observer.query("select count(*)::int as n from contest_attempt")).rows[0].n,51);
    assert.equal((await observer.query("select count(*)::int as n from contest_rating")).rows[0].n,0);
    elapsed.sort((a,b)=>a-b);
    t.diagnostic(`50 concurrent submissions, 51 durable receipts, 8 queued late rejections, 0 Elo events. Burst latency p50 ${elapsed[24].toFixed(0)} ms, p95 ${elapsed[47].toFixed(0)} ms, max ${elapsed[49].toFixed(0)} ms.`);
  } finally {
    await Promise.all([pool.end(), observer.end()]);
    try { await admin.query(`DROP SCHEMA ${name} CASCADE`); } finally { await admin.end(); }
  }
});
