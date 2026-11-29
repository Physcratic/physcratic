import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { createProblemProgressApi } from "./problem-progress-api";
import { createAuthoredAttemptApi } from "./authored-attempt-api";
import { problemProgressSchema } from "./problem-progress-contracts";
import type { Pool } from "pg";
const request = (sourceStates: string | null = "1") => new Request("https://physcratic.test/api/problem-progress", { headers: { "X-Practice-Account": "A", ...(sourceStates === null ? {} : { "X-Progress-Source-States": sourceStates }) } });
const entry = { kind: "practice", problemId: "incline", version: "a".repeat(64), title: "Inclined Plane", href: "/dashboard/problems/incline", status: "in-progress", correctParts: 0, requiredParts: 1, incorrectParts: 1, lastCheckedAt: "2026-11-11T00:00:00.000Z" };
const practice = { progress: [entry], savedChecks: 2, solvedProblems: 0, inProgressProblems: 1, notGradedProblems: 0, attemptedIds: ["arena-mind-the-gap"] };
const id = randomUUID();
const community = { progress: [{ ...entry, kind: "authored", problemId: id, version: randomUUID(), href: `/dashboard/authored/${id}`, status: "solved", correctParts: 1, incorrectParts: 0 }], savedChecks: 3, attemptedIds: [id] };

test("old dashboard clients retain the strict legacy response shape unless they opt in", async () => {
  const api = createProblemProgressApi(async () => Response.json(practice), async () => Response.json(community));
  const oldSchema = problemProgressSchema.omit({sourceStates:true});
  for (const capability of [null, "", "true", "2"]) {
    const response = await api(request(capability));
    const body = await response.json();
    assert.equal(Object.hasOwn(body,"sourceStates"),false);
    assert.equal(oldSchema.safeParse(body).success,true);
    assert.match(response.headers.get("vary")!,/X-Progress-Source-States/);
    assert.equal(response.headers.get("cache-control"),"private, no-store");
    const updated = problemProgressSchema.parse(body);
    assert.equal(updated.savedChecks,5,"new clients also accept old-server response bodies");
  }
  const response = await api(request());
  const body = await response.json();
  assert.deepEqual(body.sourceStates,{practice:"available",authored:"available"});
  assert.equal(oldSchema.safeParse(body).success,false,"guard really represents the strict old client");
});

test("legacy clients can still read partial history while practice is deliberately off", async () => {
  const api = createProblemProgressApi(
    async () => Response.json({error:"disabled"},{status:503,headers:{"X-Practice-Progress-State":"disabled"}}),
    async () => Response.json(community),
  );
  const oldBody = await (await api(request(null))).json();
  assert.equal(problemProgressSchema.omit({sourceStates:true}).safeParse(oldBody).success,true);
  assert.deepEqual(oldBody.sources,{practice:false,authored:true});
  assert.equal(oldBody.sourceStates,undefined);
  const newBody = await (await api(request())).json();
  assert.deepEqual(newBody.sourceStates,{practice:"disabled",authored:"available"});
  assert.deepEqual(newBody.progress,oldBody.progress);
});
test("dashboard combines saved community and practice results using canonical typed links", async () => {
  const response = await createProblemProgressApi(async () => Response.json(practice), async () => Response.json(community))(request());
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.savedChecks, 5); assert.equal(body.solvedProblems, 1); assert.equal(body.inProgressProblems, 1);
  assert.deepEqual(body.sources, { practice: true, authored: true });
  assert.deepEqual(body.attemptedArenaIds, practice.attemptedIds);
  assert.deepEqual(body.attemptedAuthoredIds, community.attemptedIds);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});
test("disabled practice persistence still permits saved community history with explicit partial availability", async () => {
  const response = await createProblemProgressApi(async () => Response.json({error:"disabled"}, {status:503, headers:{"X-Practice-Progress-State":"disabled"}}), async () => Response.json(community))(request());
  const body = await response.json(); assert.equal(body.solvedProblems, 1);
  assert.deepEqual(body.sources, { practice: false, authored: true });
  assert.deepEqual(body.sourceStates, { practice: "disabled", authored: "available" });
  assert.equal(body.attemptedArenaIds, undefined);
  assert.deepEqual(body.attemptedAuthoredIds, [id]);
});
test("only the explicit disabled response marks practice off, and missing sources never become complete totals", async () => {
  for (const read of [
    async () => Response.json({error:"Saved practice checks are disabled."}, {status:503}),
    async () => Response.json({bad:true}),
    async () => { throw Error("storage unavailable"); },
  ]) {
    const response = await createProblemProgressApi(read, async () => Response.json(community))(request());
    const body = await response.json();
    assert.deepEqual(body.sourceStates, {practice:"unavailable", authored:"available"});
    assert.equal(Boolean(body.sources.practice && body.sources.authored), false);
    assert.equal(body.attemptedArenaIds, undefined);
    assert.equal(body.savedChecks, community.savedChecks);
  }
});
test("disabled practice never masks failed Community data or account rejection", async () => {
  for (const capability of [null,"1"]) for (const status of [401,403,409,503]) {
    const response = await createProblemProgressApi(
      async () => Response.json({error:"disabled"}, {status:503, headers:{"X-Practice-Progress-State":"disabled"}}),
      async () => Response.json({error:"failed"}, {status}),
    )(request(capability));
    assert.equal(response.status,status);
    assert.equal((await response.json()).progress,undefined);
  }
});
test("source failures never claim empty complete progress or expose results across accounts", async () => {
  for (const capability of [null,"1"]) for (const status of [401, 403, 409, 503]) {
    const api = createProblemProgressApi(async () => Response.json({error:"unavailable"}, {status}), async () => status === 503 ? Response.json({bad:true}) : Response.json(community));
    const response = await api(request(capability)); assert.equal(response.status, status);
    const body = await response.json();
    assert.equal(body.progress, undefined);
    assert.equal(body.attemptedAuthoredIds, undefined);
  }
});
test("community progress rejects guests, unverified accounts and stale account headers before SQL", async () => {
  const pool = { query: async () => { throw Error("Must not query"); } } as unknown as Pool;
  for (const [user,status] of [[null,401],[{id:"A",emailVerified:false},403],[{id:"B",emailVerified:true},409]] as const) {
    const response = await createAuthoredAttemptApi({ pool, user: async () => user, origin: () => true })("progress", request());
    assert.equal(response.status,status);
  }
});
