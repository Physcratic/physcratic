import assert from "node:assert/strict";
import { enableContestParticipation } from "../tests/fixtures/contest-participation";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./db/schema";
import { createContestService } from "./contest-server";
import { testContestDraft } from "./contest-contracts";

const url = process.env.AUTHORING_TEST_DATABASE_URL;
test("contest score and private history share one snapshot during a concurrent save", { skip: !url, timeout: 15000 }, async t => {
  enableContestParticipation(t);
  const target = new URL(url!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/physcratic_authoring_test");
  const name = `contest_snapshot_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: url, connectionTimeoutMillis: 3000, statement_timeout: 5000 });
  const pool = new Pool({ connectionString: url, options: `-c search_path=${name},public`, connectionTimeoutMillis: 3000, statement_timeout: 5000 });
  const writerPool = new Pool({ connectionString: url, options: `-c search_path=${name},public`, connectionTimeoutMillis: 3000, statement_timeout: 5000 });
  const writer = drizzle(writerPool, { schema });
  let inject: (() => Promise<void>) | undefined;
  try {
    await admin.query(`CREATE SCHEMA ${name}`);
    await pool.query(`CREATE TABLE contest (id text PRIMARY KEY,name text NOT NULL,description text NOT NULL,"startsAt" timestamptz NOT NULL,"durationMinutes" integer NOT NULL,published boolean NOT NULL DEFAULT false,rated boolean NOT NULL DEFAULT false,"registrationOpen" boolean NOT NULL DEFAULT false,"problemIds" jsonb NOT NULL DEFAULT '[]',creators jsonb NOT NULL DEFAULT '[]',"createdAt" timestamptz NOT NULL DEFAULT now()); CREATE TABLE contest_registration ("userId" text NOT NULL,"contestId" text NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now(),PRIMARY KEY("userId","contestId"))`);
    await pool.query(await readFile("migrations/0016_contest_participation.up.sql", "utf8"));
    // Pause the real score query to commit another connection's submission
    // after both history queries. The service and SQL otherwise run unchanged.
    const connect = pool.connect.bind(pool);
    pool.connect = (async () => {
      const client = await connect();
      const query = client.query;
      const release = client.release;
      client.query = ((...args: unknown[]) => {
        const text = typeof args[0] === "string" ? args[0] : (args[0] as { text?: string })?.text;
        if (inject && text?.includes("jsonb_array_elements")) {
          const write = inject;
          inject = undefined;
          return write().then(() => Reflect.apply(query, client, args));
        }
        return Reflect.apply(query, client, args);
      }) as typeof client.query;
      client.release = ((...args: unknown[]) => {
        client.query = query;
        client.release = release;
        return Reflect.apply(release, client, args);
      }) as typeof client.release;
      return client;
    }) as typeof pool.connect;
    const api = createContestService(drizzle(pool, { schema }));
    const organiser = `synthetic-${randomUUID()}`;
    const student = `synthetic-${randomUUID()}`;
    await writer.insert(schema.contestAdmins).values({ userId: organiser });
    const draft = await api.createContest(organiser, { ...testContestDraft, problemIds: ["incline"] });
    await api.publishContest(organiser, draft.id, draft.version);
    await api.setContestRegistration(student, draft.id, true);
    const before = await api.getContestRoom(draft.id, { id: student });
    inject = async () => {
      await writer.insert(schema.contestAttempts).values({ id: randomUUID(), userId: student, contestId: draft.id, problemId: "incline", idempotencyKey: randomUUID(), version: before.problems[0].metadata.version, answers: [{ partId: "answer", latex: "4.9" }], results: [{ partId: "answer", status: "correct", message: "Synthetic correct answer" }] });
    };
    const during = await api.getContestRoom(draft.id, { id: student });
    assert.equal(inject, undefined, "Concurrent write must occur between the history and score queries");
    assert.equal(during.attempts.length, 0);
    assert.equal(during.submissionCount, 0, "Submission count must agree with the history snapshot");
    assert.equal(during.score, 0, "Score must agree with the history snapshot");
    assert.deepEqual(during.earnedParts, []);
    const after = await api.getContestRoom(draft.id, { id: student });
    assert.equal(after.attempts.length, 1);
    assert.equal(after.submissionCount, 1);
    assert.equal(after.score, 1);
    const stranger = await api.getContestRoom(draft.id, { id: `synthetic-${randomUUID()}` });
    assert.equal(stranger.attempts.length, 0);
    assert.equal(stranger.score, 0);
  } finally {
    await pool.end();
    await writerPool.end();
    await admin.query(`DROP SCHEMA IF EXISTS ${name} CASCADE`);
    await admin.end();
  }
});
