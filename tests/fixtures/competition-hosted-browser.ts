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
import { testContestDraft } from "../../lib/contest-contracts";
import { createContestService } from "../../lib/contest-server";

async function rehearse() {
  const url = new URL(process.env.ARENA_ELO_TEST_DATABASE_URL ?? "");
  assert.ok(url.protocol === "postgresql:" && url.hostname === "127.0.0.1" && url.port === "55434" &&
    url.pathname === "/physcratic_authoring_test" && !url.search && !url.hash);
  const owner = new Pool({connectionString: url.href});
  const people = Array.from({length: 3}, (_, i) => ({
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
    await owner.query('insert into contest_admin ("userId") values ($1)', [people[0].id]);
    const service = createContestService(drizzle(owner,{schema}));
    const draft = await service.createContest(people[0].id,{...testContestDraft, durationMinutes:5, problemIds:["incline"]});
    const round = await service.publishContest(people[0].id, draft.id, draft.version);
    const scheduled = await service.createContest(people[0].id, {...testContestDraft, name:"Organizer browser rehearsal", launchOnPublish:false, startsAt:new Date(Date.now()+3600000).toISOString(), problemIds:["incline"]});
    assert.equal(round.rated, false);
    // This role exists only in the disposable service. Credentials never leave the runner.
    await owner.query(`CREATE ROLE ${role} LOGIN PASSWORD '${login.password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`);
    await owner.query(`GRANT SELECT ON "user",account,contest,contest_problem,contest_attempt,contest_admin,contest_registration,contest_rating,contest_ranking_publication TO ${role};
      GRANT SELECT,INSERT,UPDATE,DELETE ON session,"rateLimit" TO ${role};
      GRANT INSERT ON contest_attempt,contest_registration TO ${role};
      GRANT INSERT,DELETE ON contest_problem TO ${role}; GRANT UPDATE ("createdAt") ON contest_admin TO ${role}; GRANT UPDATE ("published","rated","publishedAt","startsAt","version","cancelledAt","registrationOpen") ON contest TO ${role}; GRANT UPDATE ("createdAt") ON contest_registration TO ${role}`);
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
    const { chromium } = createRequire(process.env.BROWSER_TOOLS!)("playwright");
    const browser = await chromium.launch();
    try {
      const pages = [];
      const errors: string[] = [];
      for (const [i, person] of people.entries()) {
        const context = await browser.newContext({viewport:{width:i === 2 ? 390 : 1440,height:893},hasTouch:i === 2});
        const loginReply = await context.request.post(origin+"/api/auth/sign-in/email",{headers:{origin},data:{email:person.email,password:person.password}});
        assert.equal(loginReply.status(),200);
        assert.equal((await (await context.request.get(origin+"/api/auth/get-session")).json()).user.id,person.id);
        const page = await context.newPage();
        page.on("pageerror",(e:Error)=> errors.push(e.message));
        page.setDefaultTimeout(20000);
        pages.push(page);
      }
      const [organizer, desktop, phone] = pages;
      await organizer.goto(origin+"/dashboard/contests/manage");
      const row = organizer.locator("#contest-"+scheduled.id);
      await row.getByRole("button",{name:"Edit draft"}).press("Enter");
      await organizer.getByRole("button",{name:"Review and publish"}).press("Enter");
      await organizer.getByRole("alertdialog").getByRole("button",{name:"Confirm publication"}).press("Enter");
      await row.getByRole("button",{name:"Cancel contest"}).waitFor();
      assert.equal((await owner.query('select published from contest where id=$1',[scheduled.id])).rows[0].published,true);
      console.log("Organizer published the scheduled round.");
      for (const [i,page] of [desktop,phone].entries()) {
        await page.goto(origin+"/dashboard/contests/"+scheduled.id);
        const join = page.getByRole("button",{name:"Join contest"});
        if (i === 0) {
          await join.waitFor();
          for (let key=0;key<90 && !await join.evaluate((el:Element)=>el===document.activeElement);key++) await page.keyboard.press("Tab");
          assert.ok(await join.evaluate((el:Element)=>el===document.activeElement));
          await page.keyboard.press("Enter");
        } else await join.tap();
        await page.getByText(/You are registered. The problems will appear/).waitFor();
      }
      await row.getByRole("button",{name:"Cancel contest"}).press("Enter");
      await organizer.getByRole("alertdialog").getByRole("button",{name:"Keep scheduled"}).press("Enter");
      await row.getByRole("button",{name:"Cancel contest"}).press("Enter");
      await organizer.getByRole("alertdialog").getByRole("button",{name:"Confirm cancellation"}).press("Enter");
      await row.getByText("Cancelled",{exact:true}).waitFor();
      assert.ok((await owner.query('select "cancelledAt" from contest where id=$1',[scheduled.id])).rows[0].cancelledAt);
      assert.equal((await owner.query('select count(*)::int as n from contest_registration where "contestId"=$1',[scheduled.id])).rows[0].n,2);
      for (const page of [desktop,phone]) {
        await page.reload();
        await page.getByText("Contest cancelled",{exact:true}).waitFor();
      }
      console.log("Registered participants reopened the cancelled room.");
      for (const [i,page] of [desktop,phone].entries()) {
        await page.goto(origin+"/dashboard/contests/"+round.id);
        const join = page.getByRole("button",{name:"Join contest"});
        if (i) await join.tap(); else await join.press("Enter");
        const input=page.locator("#incline-answer");
        await input.waitFor();
        await input.fill(i?"0":"4.9");
        const send=page.getByRole("button",{name:"Submit answers"});
        if(i) await send.tap(); else {
          await input.press("Tab");
          assert.ok(await send.evaluate((el:Element)=>el===document.activeElement));
          await page.keyboard.press("Enter");
        }
        await page.getByText(/Saved submissions \(1\)/).waitFor();
        await page.reload();
        await page.getByText(/Saved submissions \(1\)/).waitFor();
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
        const room = await (await page.request.get(origin+"/api/contests/"+round.id)).json();
        assert.equal(room.attempts.length,1);
        assert.equal(room.score,i ? 0 : 1);
      }
      assert.equal((await owner.query('select count(*)::int as n from contest_attempt where "contestId"=$1',[round.id])).rows[0].n,2);
      assert.equal((await owner.query('select count(*)::int as n from contest_rating where "contestId"=any($1)',[[round.id,scheduled.id]])).rows[0].n,0);
      assert.deepEqual(errors,[]);
      console.log("BROWSER_REHEARSAL",JSON.stringify({signedIn:3,organizerPublishes:1,cancelled:1,preservedRegistrations:2,desktopKeyboard:true,phoneWidth:390,touchEmulated:true,durableSubmissions:2,scores:[1,0],ratingRows:0}));
    } finally {await browser.close();}

  } finally {
    if (app && app.exitCode===null) app.kill();
    if (closed) await closed;
    await owner.end();
  }
}
rehearse().catch(error=>{console.error(error);process.exitCode=1;});
