// ARENA_ELO_TEST_DATABASE_URL must point to the disposable authoring test database. Run: node --require ./tests/server-only-register.cjs --import tsx scripts/simulate-contest-elo.ts
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../lib/db/schema";
import { createContestService } from "../lib/contest-server";
import { createRankingsService } from "../lib/rankings-server";
import { testContestDraft } from "../lib/contest-contracts";

async function run() {
  const url = new URL(process.env.ARENA_ELO_TEST_DATABASE_URL ?? "");
  assert.equal(url.host, "127.0.0.1:55434");
  assert.equal(url.pathname, "/physcratic_authoring_test");
  assert.notEqual(process.env.NODE_ENV, "production");
  process.env.ARENA_ELO_ALPHA = "true";
  process.env.PHYSCRATIC_PUBLIC_CONTESTS = "1";
  process.env.PHYSCRATIC_CONTEST_PARTICIPATION = "1";
  const pool = new Pool({connectionString:url.href, max:1, idleTimeoutMillis:0, options:"-c search_path=pg_temp,pg_catalog"});
  try {
    for (const table of ["user","contest","contest_admin","contest_registration","contest_problem","contest_attempt","contest_rating"])
      await pool.query(`create temporary table "${table}" (like public."${table}" including all)`);
    const db = drizzle(pool,{schema});
    const api = createContestService(db);
    const players = Array.from({length:12},(_,i)=>`Sample-${String(i+1).padStart(2,"0")}`);
    for (const id of ["organiser",...players]) await db.insert(schema.user).values({id,name:id,email:id+"@example.invalid",emailVerified:true});
    await db.insert(schema.contestAdmins).values({userId:"organiser"});
    const problems = ["arena-alpha-field-cart","arena-alpha-trolley-spring","arena-alpha-drop-rail"];
    const answers = [[["speed","12"],["distance","24"]],[["energy","5"],["compression","0.5"]],[["speed","2"],["lost-energy","12"],["length","2"]]];
    const draft = await api.createContest("organiser",{...testContestDraft,name:"Sample Mechanics sprint",description:"Local synthetic contest for Elo testing.",rated:true,durationMinutes:5,problemIds:problems});
    await api.publishContest("organiser",draft.id,draft.version);
    // Place the disposable fixture near its deadline, then play and finish on the real database clock.
    await pool.query("update contest set \"startsAt\"=clock_timestamp()-interval '4 minutes 30 seconds' where id=$1",[draft.id]);
    let seed=421;
    const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2**32);
    for(const [i,id] of players.entries()){
      await api.setContestRegistration(id,draft.id,true);
      if(i>=10) continue;
      const room=await api.getContestRoom(draft.id,{id,emailVerified:true});
      for(const [j,problem] of room.problems.entries()){
        const key=answers[problems.indexOf(problem.id)];
        await api.submitContestAnswer(id,draft.id,{problemId:problem.id,version:problem.metadata.version,idempotencyKey:randomUUID(),
          answers:key.map(([partId,value])=>({partId,latex:i===0 || (i!==9 && random()<1-i/11-j/20)?value:"999"}))});
      }
    }
    const {rows:[{remaining}]}=await pool.query('select extract(epoch from ("startsAt"+interval \'5 minutes\'-clock_timestamp()))*1000 as remaining from contest');
    await delay(Math.max(0,Number(remaining))+100);
    await api.finalizeArenaElo(players[0],draft.id);
    // Only these invented handles are public in the sample.
    await pool.query('update contest_rating set "publicHandle"="userId"');
    const ranked=await createRankingsService(db, "local-fixture")({page:1,search:""});
    assert.equal(ranked.pagination.total,10);
    for(const id of players.slice(10)) assert.equal((await api.getArenaElo(id)).rating,null);
    const results=await Promise.all(ranked.rankings.map(async row=>({rank:row.rank,handle:row.handle,elo:row.rating,change:row.change,marks:(await api.getContestRoom(draft.id,{id:row.handle,emailVerified:true})).score})));
    await writeFile("lib/design/contest-elo-sample.json",JSON.stringify({registered:12,noSubmission:2,results},null,2)+"\n");
    console.table(results);
  } finally {await pool.end();}
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
