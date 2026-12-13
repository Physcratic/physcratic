import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import type { TestContext } from "node:test";
import type { Pool, PoolClient } from "pg";
import { forumContentReview } from "../lib/forums-moderation-policy";

type Plan = {
  "Node Type": string;
  "Actual Rows": number;
  "Actual Loops": number;
  "Rows Removed by Filter"?: number;
  "Shared Hit Blocks": number;
  "Shared Read Blocks": number;
  Plans?: Plan[];
};

function tuples(plan: Plan): number {
  if (plan.Plans?.length) return plan.Plans.reduce((total, child) => total + tuples(child), 0);
  return (plan["Actual Rows"] + (plan["Rows Removed by Filter"] ?? 0)) * plan["Actual Loops"];
}

async function previousPlan(t: TestContext, db: PoolClient, size: number, name: string, parameters: string, sql: string, args: string) {
  await db.query(`PREPARE forum_scale_previous(${parameters}) AS ${sql}`);
  try {
    const result = await db.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) EXECUTE forum_scale_previous(${args})`);
    const plan = result.rows[0]["QUERY PLAN"][0];
    t.diagnostic(JSON.stringify({ size, name, leafTuples: tuples(plan.Plan),
      hit: plan.Plan["Shared Hit Blocks"], read: plan.Plan["Shared Read Blocks"], explainedMs: plan["Execution Time"] }));
  } finally {
    await db.query("DEALLOCATE forum_scale_previous");
  }
}

async function measure(t: TestContext, db: PoolClient, size: number, name: string, sql: string, values: unknown[]) {
  const series: number[] = [];
  let bytes = 0;
  for (let n = 0; n <= 7; n++) {
    const started = performance.now();
    const result = await db.query(sql, values);
    if (n) series.push(performance.now() - started);
    bytes = Buffer.byteLength(JSON.stringify(result.rows));
  }
  series.sort((a, b) => a - b);
  const result = await db.query("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) " + sql, values);
  const plan = result.rows[0]["QUERY PLAN"][0];
  t.diagnostic(JSON.stringify({ size, name, medianMs: Number(series[3].toFixed(3)), maxMs: Number(series[6].toFixed(3)),
    explainedMs: plan["Execution Time"], hit: plan.Plan["Shared Hit Blocks"], read: plan.Plan["Shared Read Blocks"],
    bytes }));
  if (process.env.FORUM_NESTED_EXPLAIN === "true") {
    const role = (await db.query("SELECT current_user AS name")).rows[0].name;
    const internal: Plan[] = [];
    const capture = ({ message = "" }: { message?: string }) => {
      const json = message.slice(message.indexOf("\n") + 1);
      if (!json.startsWith("{")) return;
      const entry = JSON.parse(json);
      const statement = entry["Query Text"];
      if (statement !== sql && !statement?.startsWith("SELECT set_config")) internal.push(entry.Plan);
    };
    db.on("notice", capture);
    try {
      await db.query("SET LOCAL ROLE NONE; SET LOCAL auto_explain.log_min_duration='0ms'");
      await db.query("SELECT set_config('role',$1,true)", [role]);
      await db.query(sql, values);
    } finally {
      db.off("notice", capture);
      await db.query("SET LOCAL ROLE NONE; SET LOCAL auto_explain.log_min_duration='-1'");
      await db.query("SELECT set_config('role',$1,true)", [role]);
    }
    // The most expensive nested SQL statement by shared blocks, excluding the outer call.
    const nested = internal.sort((a, b) => b["Shared Hit Blocks"] + b["Shared Read Blocks"] - a["Shared Hit Blocks"] - a["Shared Read Blocks"])[0];
    if (nested) t.diagnostic(JSON.stringify({ size, name: name + " nested", leafTuples: tuples(nested),
      hit: nested["Shared Hit Blocks"], read: nested["Shared Read Blocks"] }));
  }
}

export async function qualifyForumScale(t: TestContext, source: Pool, owner: string, reader: string, staff: string) {
  const client = await source.connect();
  const body = "Synthetic scale fixture";
  const title = "Forum scale fixture";
  const digest = forumContentReview(title, body);
  const replyReview = forumContentReview(null, body);
  const query = <T>(sql: string, values: unknown[]) => client.query<{ value: T }>(sql, values).then(result => result.rows[0].value);
  try {
    if (process.env.FORUM_NESTED_EXPLAIN === "true") {
      const role = await query<string>("SELECT current_user AS value", []);
      await client.query("SET ROLE NONE; LOAD 'auto_explain'; SET auto_explain.log_nested_statements=on; SET auto_explain.log_analyze=on; SET auto_explain.log_buffers=on; SET auto_explain.log_format=json; SET auto_explain.log_level=notice");
      await client.query("SELECT set_config('role',$1,false)", [role]);
    }
    for (const size of [250, 2500, 10000]) {
      await client.query("BEGIN");
      try {
        // Finish measuring over-budget work on slower CI hosts. Runtime deadlines stay at five seconds.
        await client.query("SET LOCAL statement_timeout='20s'");
        const posts = (await client.query<{ id: string }>(`INSERT INTO forum_fixture.post
          (author_id,request_id,original_digest,category,title,body,created_at,policy,visibility,score)
          SELECT $1,gen_random_uuid(),sha256('synthetic'::bytea),CASE WHEN i%100=0 THEN 'general' ELSE 'physics' END,$2,$3,
            timestamptz '2020-01-01' + i * interval '1 second',$4,'visible',(i % 11)::int
          FROM generate_series(1,$5::int + 2) i RETURNING id`, [owner, title, body, digest, size])).rows;
        const [dense, wide] = posts.slice(-2).map(row => row.id);
        await client.query(`UPDATE forum_fixture.post SET deleted=true,title=NULL,body=NULL,policy=NULL,version=2 WHERE id=$1`, [wide]);
        await client.query(`INSERT INTO forum_fixture.reply
          (post_id,depth,author_id,request_id,original_digest,body,created_at,policy,visibility,deleted)
          SELECT root.id,1,$3,gen_random_uuid(),sha256('synthetic'::bytea),
            CASE WHEN root.hidden THEN NULL ELSE $4 END,timestamptz '2020-01-01' + i * interval '1 second',
            CASE WHEN root.hidden THEN NULL ELSE $5::jsonb END,'visible',root.hidden
          FROM (VALUES ($1::uuid,false),($2::uuid,true)) root(id,hidden) CROSS JOIN generate_series(1,$6::int) i`,
        [dense, wide, owner, body, replyReview, size]);
        let parent: string | null = null;
        let hidden: string | null = null;
        const chain: string[] = [];
        for (let depth = 1; depth <= 4; depth++) {
          const value: string = await query(`INSERT INTO forum_fixture.reply(post_id,parent_id,depth,author_id,request_id,original_digest,body,policy,visibility)
            VALUES ($1,$2,$3,$4,gen_random_uuid(),sha256('synthetic'::bytea),$5,$6,$7) RETURNING id AS value`,
          [dense, parent, depth, reader, body, replyReview, depth === 3 ? "hidden" : "visible"]);
          if (depth === 3) hidden = value;
          chain.push(value);
          parent = value;
        }
        await client.query(`INSERT INTO forum_fixture.moderation_case
          (kind,post_id,actor_id,request_id,request_digest,content_version,review_version,reason,state)
          SELECT 'report',id,$1,gen_random_uuid(),sha256('synthetic'::bytea),1,1,'Synthetic report',
            CASE WHEN ord % 500 = 0 THEN 'open' ELSE 'dismissed' END
          FROM unnest($2::uuid[]) WITH ORDINALITY AS rows(id,ord)`, [reader, posts.slice(0, -2).map(row => row.id)]);
        await client.query(`INSERT INTO forum_fixture.moderation_evidence(post_id,content_version,title,body)
          SELECT post_id,1,$1,$2 FROM forum_fixture.moderation_case WHERE state='open'`, [title, body]);
        await client.query("ANALYZE forum_fixture.post; ANALYZE forum_fixture.reply; ANALYZE forum_fixture.moderation_case; ANALYZE forum_fixture.moderation_evidence");

        const thread = "SELECT forum_fixture.thread($1) AS value";
        const replies = "SELECT forum_fixture.replies($1,$2,25,NULL,NULL) AS value";
        assert.equal((await query<unknown[]>(replies, [dense, null])).length, 25);
        assert.equal(await query(thread, [wide]), null);
        assert.equal(await query(replies, [dense, hidden]), null);
        assert.equal(await query(replies, [dense, chain[3]]), null);
        assert.equal((await query<unknown[]>(replies, [dense, chain[0]])).length, 1);
        await measure(t, client, size, "dense reply page", replies, [dense, null]);
        const page = await query<{positionCreatedAt: string; id: string}[]>(replies, [dense, null]);
        await measure(t, client, size, "dense reply continuation", "SELECT forum_fixture.replies($1,NULL,25,$2,$3) AS value",
          [dense, page.at(-1)!.positionCreatedAt, page.at(-1)!.id]);
        await measure(t, client, size, "empty tombstone thread", thread, [wide]);
        await measure(t, client, size, "deep hidden path", replies, [dense, chain[3]]);
        await measure(t, client, size, "sparse staff queue", "SELECT forum_fixture.moderation_read($1,true,NULL,NULL,NULL) AS value", [staff]);
        const referenceInventory = "SELECT forum_fixture.erasure_inventory_reference($1) AS value";
        const revisedInventory = "SELECT forum_fixture.erasure_inventory($1) AS value";
        const referenceBytes = await query<string>("SELECT forum_fixture.erasure_inventory_reference($1)::text AS value", [owner]);
        const revisedBytes = await query<string>("SELECT forum_fixture.erasure_inventory($1)::text AS value", [owner]);
        assert.ok(referenceBytes === revisedBytes, `full serialized inventory changed at scale ${size}`);
        t.diagnostic(`Equal ordered inventory at scale ${size}, ${Buffer.byteLength(referenceBytes)} PostgreSQL text bytes`);
        await measure(t, client, size, "reference fenced erasure inventory", referenceInventory, [owner]);
        await measure(t, client, size, "revised fenced erasure inventory", revisedInventory, [owner]);
        if (size === 10000 && process.env.FORUM_NESTED_EXPLAIN === "true") {
          await client.query("SAVEPOINT disposal_probe");
          try {
            // Exact synthetic approval on a separate hold-free view of the fixture.
            await client.query("UPDATE forum_fixture.moderation_case SET state='dismissed' WHERE state='open'");
            const scope = await query<string>("SELECT forum_fixture.erasure_inventory_reference($1)::text AS value", [owner]);
            assert.ok(!/"action": "(?:held|conflicting)-evidence"/.test(scope));
            await client.query("SET LOCAL statement_timeout='5s'");
            const started = performance.now();
            try {
              await client.query(`SELECT forum_fixture.erase_reviewed_rows($1,$2::jsonb,
                coalesce((SELECT jsonb_agg(entry ORDER BY ordinal) FROM jsonb_array_elements($2::jsonb)
                  WITH ORDINALITY AS rows(entry,ordinal) WHERE entry->>'action' LIKE 'review-%'),'[]'))`, [owner,scope]);
              t.diagnostic(`Largest hold-free Forum disposition body completed in ${(performance.now() - started).toFixed(1)} ms`);
              assert.equal(await query<boolean>("SELECT EXISTS(SELECT FROM forum_fixture.post WHERE author_id=$1) AS value", [owner]), false);
            } catch (failure) {
              if ((failure as {code?: string})?.code !== "57014") throw failure;
              t.diagnostic("Largest hold-free Forum disposition exceeded the existing five-second statement budget and was rolled back");
            }
          } finally {
            await client.query("ROLLBACK TO SAVEPOINT disposal_probe");
          }
          assert.ok(revisedBytes === await query<string>("SELECT forum_fixture.erasure_inventory($1)::text AS value", [owner]));
        }
        const category = "SELECT forum_fixture.feed('general','top',25,NULL,NULL,NULL) AS value";
        const categoryRows = await query<{id: string}[]>(category, []);
        assert.deepEqual(categoryRows.map(row => row.id), (await client.query(`SELECT id FROM forum_fixture.post
          WHERE category='general' AND visibility='visible' AND NOT deleted ORDER BY score DESC,created_at DESC,id DESC LIMIT 25`)).rows.map(row => row.id));
        await measure(t, client, size, "sparse category page", category, []);
        await client.query("SET LOCAL plan_cache_mode=force_generic_plan");
        await previousPlan(t, client, size, "previous category candidate query", "text", `SELECT id FROM forum_fixture.post
          WHERE visibility='visible' AND NOT deleted AND ($1='all' OR category=$1)
          ORDER BY score DESC,created_at DESC,id DESC LIMIT 25`, "'general'");

        const feed = "SELECT forum_fixture.feed('all','top',25,$1,$2,$3) AS value";
        const before = await query<Array<{ id: string; score: number; createdAt: string }>>(feed, [null, null, null]);
        const last = before.at(-1)!;
        const next = await query<typeof before>(feed, [last.score, last.createdAt, last.id]);
        assert.equal(new Set([...before, ...next].map(row => row.id)).size, 50);
        // A live vote can move a row across an already emitted cursor.
        await client.query("UPDATE forum_fixture.post SET score=score+100 WHERE id=$1", [next[0].id]);
        assert.equal((await query<typeof before>(feed, [null, null, null]))[0].id, next[0].id);
        assert.ok(!(await query<typeof before>(feed, [last.score, last.createdAt, last.id])).some(row => row.id === next[0].id));
        await client.query("SET LOCAL plan_cache_mode=force_generic_plan");
        await measure(t, client, size, "generic Top keyset continuation", feed, [last.score, last.createdAt, last.id]);

        // Use an equivalent direct plan to expose the rows examined under the opaque PL/pgSQL plan.
        await client.query(`PREPARE forum_scale_top(text,integer,timestamptz,uuid) AS
          SELECT id FROM forum_fixture.post WHERE visibility='visible' AND NOT deleted
          AND (CASE WHEN $1='top' THEN score ELSE 0 END,created_at,id)<($2,$3,$4)
          ORDER BY CASE WHEN $1='top' THEN score ELSE 0 END DESC,created_at DESC,id DESC LIMIT 25`);
        const prepared = await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
          EXECUTE forum_scale_top('top',${last.score},'${new Date(last.createdAt).toISOString()}','${last.id}')`);
        const actual = prepared.rows[0]["QUERY PLAN"][0];
        t.diagnostic(JSON.stringify({ size, name: "generic Top previous query plan", leafTuples: tuples(actual.Plan),
          hit: actual.Plan["Shared Hit Blocks"], read: actual.Plan["Shared Read Blocks"], explainedMs: actual["Execution Time"],
          nodes: actual.Plan.Plans?.map((node: Plan) => node["Node Type"]) }));
        await client.query("DEALLOCATE forum_scale_top");
        await client.query(`PREPARE forum_scale_seek(integer,timestamptz,uuid) AS
          SELECT id FROM forum_fixture.post WHERE visibility='visible' AND NOT deleted
          AND (score,created_at,id)<($1,$2,$3) ORDER BY score DESC,created_at DESC,id DESC LIMIT 25`);
        const seek = (await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
          EXECUTE forum_scale_seek(${last.score},'${new Date(last.createdAt).toISOString()}','${last.id}')`)).rows[0]["QUERY PLAN"][0];
        assert.equal(tuples(seek.Plan), 25);
        t.diagnostic(JSON.stringify({ size, name: "generic Top seek plan", leafTuples: tuples(seek.Plan),
          hit: seek.Plan["Shared Hit Blocks"], read: seek.Plan["Shared Read Blocks"], explainedMs: seek["Execution Time"] }));
        await client.query("DEALLOCATE forum_scale_seek");

        await client.query(`INSERT INTO forum_fixture.post(author_id,request_id,original_digest,category,title,body,policy,visibility)
          SELECT CASE WHEN i%100=0 THEN $1 ELSE $2 END,gen_random_uuid(),sha256('restricted scale fixture'),
           'physics',$3,$4,$5,'held' FROM generate_series(1,$6::int) i`, [reader, owner, title, body, digest, size]);
        await client.query("ANALYZE forum_fixture.post");
        const queue = "SELECT forum_fixture.moderation_read($1,false,NULL,NULL,NULL) AS value";
        const ownedQueue = await query<{held: {postId: string; replyId: string | null}[]}>(queue, [reader]);
        assert.deepEqual(ownedQueue.held.map(({postId,replyId}) => ({postId,replyId})), (await client.query(`
          SELECT id AS "postId",NULL::uuid AS "replyId" FROM forum_fixture.post WHERE author_id=$1 AND visibility IN ('held','hidden') AND NOT deleted
          UNION ALL SELECT post_id,id FROM forum_fixture.reply WHERE author_id=$1 AND visibility IN ('held','hidden') AND NOT deleted
          ORDER BY "postId","replyId" NULLS FIRST LIMIT 25`, [reader])).rows);
        await measure(t, client, size, "sparse owner queue", queue, [reader]);
        await previousPlan(t, client, size, "previous owner post queue query", "boolean,text", `SELECT id FROM forum_fixture.post
          WHERE ($1 OR author_id=$2) AND visibility IN ('held','hidden') AND NOT deleted ORDER BY id LIMIT 25`, `false,'${reader}'`);
      } finally {
        await client.query("ROLLBACK");
      }
    }
  } finally {
    client.release();
  }
}
