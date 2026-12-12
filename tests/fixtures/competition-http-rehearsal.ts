import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { hashPassword } from "better-auth/crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../../lib/db/schema";
import { testContestDraft, type ContestRoomData } from "../../lib/contest-contracts";
import { createContestService } from "../../lib/contest-server";

async function rehearse() {
  const url = new URL(process.env.ARENA_ELO_TEST_DATABASE_URL ?? "");
  assert.ok(url.protocol === "postgresql:" && url.hostname === "127.0.0.1" && url.port === "55434" &&
    url.pathname === "/physcratic_authoring_test" && !url.search && !url.hash);
  const owner = new Pool({connectionString: url.href});
  const submitters = 50;
  const people = Array.from({length: submitters + 1}, (_, i) => ({
    id: "http-player-" + i, email: "http-player-" + i + "@example.invalid",
    password: randomBytes(24).toString("hex"), cookie: "",
  }));
  const role = "http_player_" + randomBytes(5).toString("hex");
  const login = new URL(url);
  login.username = role;
  login.password = randomBytes(24).toString("hex");
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const address = socket.address();
  assert.ok(address && typeof address === "object");
  const port = address.port;
  await new Promise<void>(resolve => socket.close(() => resolve()));
  const origin = "http://127.0.0.1:" + port;
  async function request(path: string, cookie = "", body?: unknown, status = 200) {
    const response = await fetch(origin + path, {method: body === undefined ? "GET" : "POST", redirect: "error",
      headers: {origin, cookie, "content-type":"application/json"},
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000)});
    assert.equal(response.status, status, path + " returned " + response.status + ", expected " + status);
    return response;
  }
  let app: ReturnType<typeof spawn> | undefined;
  let closed: Promise<unknown> | undefined;
  try {
    assert.equal((await owner.query("select count(*)::int as n from contest where id='ci-upcoming'")).rows[0].n, 1);
    for (const p of people) {
      await owner.query('insert into "user"(id,name,email,"emailVerified","createdAt","updatedAt") values($1,$1,$2,true,now(),now())', [p.id,p.email]);
      await owner.query('insert into account(id,"accountId","providerId","userId",password,"createdAt","updatedAt") values($1,$2,\'credential\',$2,$3,now(),now())', [randomUUID(),p.id,await hashPassword(p.password)]);
    }
    await owner.query("insert into contest_admin (\"userId\") values ('ci-public-player')");
    const service = createContestService(drizzle(owner,{schema}));
    // This role exists only in the disposable service. Credentials never leave the runner.
    await owner.query(`CREATE ROLE ${role} LOGIN PASSWORD '${login.password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`);
    await owner.query(`GRANT SELECT ON "user",account,contest,contest_problem,contest_attempt,contest_admin,contest_registration,contest_rating,contest_ranking_publication TO ${role};
      GRANT SELECT,INSERT,UPDATE,DELETE ON session,"rateLimit" TO ${role};
      GRANT INSERT ON contest_attempt,contest_registration TO ${role};
      GRANT UPDATE ("registrationOpen") ON contest TO ${role}; GRANT UPDATE ("createdAt") ON contest_registration TO ${role}`);
    const env: Record<string,string> = {};
    for (const key of ["PATH","SystemRoot","WINDIR","ComSpec","PATHEXT","USERPROFILE","APPDATA","LOCALAPPDATA","HOME","TMP","TEMP","TMPDIR"]) {
      if (process.env[key]) env[key] = process.env[key]!;
    }
    const require = createRequire(import.meta.url);
    app = spawn(process.execPath,[require.resolve("next/dist/bin/next"),"start","--hostname","127.0.0.1","--port",String(port)],{
      stdio:"inherit",windowsHide:true,env:{...env,DATABASE_URL:login.href,NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",
        BETTER_AUTH_URL:origin,BETTER_AUTH_SECRET:randomBytes(32).toString("hex"),
        PHYSCRATIC_PUBLIC_CONTESTS:"1",PHYSCRATIC_CONTEST_PARTICIPATION:"1",PHYSCRATIC_PUBLIC_RANKINGS:"1",PHYSCRATIC_RATED_CONTESTS:"0",PHYSCRATIC_ELO_SCHEDULER:"0"}});
    closed = once(app,"close");
    let ready = false;
    for (let i=0; i<80 && app.exitCode===null; i++) {
      try { const health = await request("/api/health"); await health.body?.cancel(); ready=true; break; } catch { await delay(250); }
    }
    assert.ok(ready, "Built app must start");
    for (const p of people) {
      const index = people.indexOf(p);
      if (index > 0 && index % 5 === 0) await delay(61_000);
      const signed = await request("/api/auth/sign-in/email","",{email:p.email,password:p.password});
      p.cookie = signed.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
      assert.ok(p.cookie.includes("session_token"));
      await signed.body?.cancel();
      assert.equal((await (await request("/api/auth/get-session",p.cookie)).json()).user.id,p.id);
    }
    const draft = await service.createContest("ci-public-player",{...testContestDraft, durationMinutes:5, problemIds:["incline"]});
    const round = await service.publishContest("ci-public-player", draft.id, draft.version);
    assert.equal(round.rated, false);
    const path = "/api/contests/" + round.id;
    const finish = async (p: typeof people[number]):Promise<ContestRoomData> => (await request(path,p.cookie)).json();
    const join = {contestId:round.id,registered:true};
    await (await request("/api/contests/registration","",join,401)).body?.cancel();
    await Promise.all(people.map(async p => assert.deepEqual(await (await request("/api/contests/registration",p.cookie,join)).json(),{registered:true})));
    const live = await Promise.all(people.map(finish));
    assert.ok(live.every(r => r.phase === "live" && r.signedIn && r.emailVerified && r.registered && r.attempts.length===0));
    const submissions=people.slice(0,submitters).map((p,i) => ({problemId:"incline",version:live[i].problems[0].metadata.version,
      idempotencyKey:randomUUID(),answers:[{partId:"answer",latex:i%2===1?"0":"4.9"}]}));
    async function submit(i:number, body:typeof submissions[number], status=200) {
      return (await request(path + "/submissions",people[i].cookie,body,status)).json();
    }
    // Place the fixture near the deadline once. Actual expiry and acceptance use the server's database clock.
    await owner.query(`update contest set "startsAt"=clock_timestamp()-interval '4 minutes 40 seconds' where id=$1`,[round.id]);
    const latencies:number[]=[];
    const receipts=await Promise.all(submissions.map(async (body,i) => {
      const start=performance.now(); const {attempt} = await submit(i,body); latencies.push(Math.round(performance.now()-start));
      assert.ok(attempt.id && !attempt.replayed); return attempt.id as string;
    }));
    assert.equal(new Set(receipts).size,submitters);
    const before=await Promise.all(people.map(finish));
    for (const [i,r] of before.entries()) {
      assert.deepEqual(r.attempts.map(a=>a.id),i<submitters?[receipts[i]]:[]);
      assert.equal(r.score,i<submitters && i%2===0?1:0);
    }
    const left=Date.parse(before[0].endsAt)-Date.parse(before[0].serverNow);
    assert.ok(left>=0 && left<=20100,"deadline should still be in this test window");
    await delay(left+250);
    await Promise.all(submissions.map(async (body,i) => {
      const retry = await submit(i,body);
      assert.equal(retry.attempt.id,receipts[i]); assert.equal(retry.attempt.replayed,true);
    }));
    await submit(0,{...submissions[0],answers:[{partId:"answer",latex:"0"}]},409);
    await submit(0,{...submissions[0],idempotencyKey:randomUUID()},409);
    const ended=await Promise.all(people.map(finish));
    for (const [i,r] of ended.entries()) {
      assert.equal(r.phase,"ended"); assert.equal(r.submissionCount,i<submitters?1:0);
      assert.deepEqual(r.attempts.map(a=>a.id),i<submitters?[receipts[i]]:[]);
      assert.equal(r.score,before[i].score); assert.ok(!r.arenaRating);
    }
    assert.equal((await owner.query('select count(*)::int as n from contest_attempt where "contestId"=$1',[round.id])).rows[0].n,submitters);
    assert.equal((await owner.query('select count(*)::int as n from contest_rating where "contestId"=$1',[round.id])).rows[0].n,0);
    const ranking=(await (await request("/api/rankings")).json()).rankings;
    assert.deepEqual(ranking.map((r:{handle:string})=>r.handle),["ci_public"]);
    console.log("HTTP_REHEARSAL",JSON.stringify({completedAt:new Date().toISOString(),signedIn:people.length,registered:people.length,concurrentSubmissions:submitters,absent:1,receipts:receipts.length,
      scores:ended.map(r=>r.score),postCloseReplay:submitters,postCloseConflicts:2,ratingRows:0,submitLatencyMs:{p50:latencies.sort((a,b)=>a-b)[24],p95:latencies[47],max:latencies[49]}}));
  } finally {
    if (app && app.exitCode===null) app.kill();
    if (closed) await closed;
    await owner.end();
  }
}
rehearse().catch(error=>{console.error(error);process.exitCode=1;});
