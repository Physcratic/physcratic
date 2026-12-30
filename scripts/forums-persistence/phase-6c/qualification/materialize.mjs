import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fixtureDDL } from "../../../authoring-release-production/package/test-fixture.mjs";

const root = new URL("../../../../", import.meta.url);
const phase6b = new URL("../../phase-6b/", import.meta.url);
const source = (base, name) => readFile(new URL(name, base), "utf8");
const hash = value => createHash("sha256").update(value).digest("hex");
const ledger = "physcratic_forums_qualification_migrations";
const archivedPayload = "0035_forums_persistence.up.sql";
const payload = "0036_forums_persistence.up.sql";
const kit = new Map();
const output = process.argv[2];
assert.ok(output && process.argv.length === 3, "Choose a new offline output directory.");
const read = name => source(import.meta.url, name);
const armWindow = await read("check-window.sql");
for (const line of (await source(phase6b, "SHA256SUMS")).trim().split("\n")) {
  const match = /^([a-f0-9]{64})  ([a-zA-Z0-9_.-]+)$/.exec(line);
  assert.ok(match);
  const [, sha, name] = match;
  assert.equal(hash(await readFile(new URL(name, phase6b))), sha, name);
}

const manifest = (await source(root, "scripts/forums-persistence/phase-6c/SYNTHETIC_PREDECESSORS_SHA256SUMS")).trim().split("\n");
assert.equal(manifest.length, 31);
manifest.push("1ff0d0ba1ab40a60264a2cd60661cd7cf51a22c9610c8dff1761bbba34a999c0  migrations/20261031_auth_rate_limit.sql");
const entries = [];
for (const line of manifest) {
  const match = /^([a-f0-9]{64})  (migrations\/(\d{4}_[a-z0-9_]+|20261031_auth_rate_limit)(?:\.up)?\.sql)$/.exec(line);
  assert.ok(match, "Unexpected manifest entry.");
  const [, sha, path, id] = match;
  const bytes = await readFile(new URL(path, root));
  assert.equal(hash(bytes), sha, path);
  const body = bytes.toString("utf8");
  const starts = body.match(/^BEGIN;$/gm) ?? [];
  const ends = body.match(/^COMMIT;$/gm) ?? [];
  assert.ok(starts.length <= 1 && starts.length === ends.length, path);
  entries.push({ id, sha, body: body.replace(/^(BEGIN|COMMIT);$/gm, "") });
}
assert.equal(new Set(entries.map(({ id }) => id.split("_", 1)[0])).size, entries.length);
assert.deepEqual(entries.slice(-3).map(({ id }) => id), [
  "0034_authored_discovery_fingerprint", "0035_practice_points", "20261031_auth_rate_limit",
]);

for (const name of [payload, "idle.sql", "fence.sql", "pins.sql", "check-attribution.sql", "check-owner.sql",
  "catalogue.sql", "check-exposure-off.sql", "check-receipt.sql", "target.sql", "Install.sql", "Verify.sql",
  "check-predecessor.sql"]) {
  let file = await source(phase6b, name === payload ? archivedPayload : name);
  if (["Install.sql", "Verify.sql", "check-receipt.sql"].includes(name)) file = file.replaceAll("0035", "0036");
  if (name === "target.sql") file = file.replace("current_database()='neondb'", "current_database()='forums_qualification'");
  file = file.replaceAll("physcratic_production_migrations", ledger);
  if (name === "check-predecessor.sql") {
    const at = file.indexOf("-- Install requires an empty 0035 prefix.");
    const end = file.indexOf("WITH anchors", at);
    assert.ok(at >= 0 && end > at);
    file = file.slice(0, at) + `\\ir qualification-ledger.sql
\\ir check-upstream.sql
SELECT :'ledger_contents_ok'::boolean AND :'captured_predecessor_sha'=:'predecessor_sha' AS predecessor_ok \\gset

` + file.slice(end);
  }
  kit.set(name, file);
}
assert.equal(hash(kit.get(payload)), "06713f3cdabdd400e70eb3a2c4b90b7d3aba2183ea11295ac05edee9f3316bd4");
const ownerCheck = kit.get("check-owner.sql");
const runtimeSelection = "WHERE rolcanlogin AND NOT rolsuper AND rolname<>'neondb_owner'";
assert.equal(ownerCheck.split(runtimeSelection).length, 2);
// Restored roles keep object ACLs for catalogue comparison, with effective CONNECT denied separately.
kit.set("check-restore-owner.sql", ownerCheck.replace(runtimeSelection,
  runtimeSelection + " AND has_database_privilege(oid,current_database(),'CONNECT')"));
kit.set("qualification-ledger.sql", `WITH expected(id,sha) AS (VALUES
 ${entries.map(({id,sha})=>`('${id}','${sha}')`).join(",\n ") }
), actual AS (
 SELECT * FROM public.${ledger} WHERE id !~ '^0036(_|$)'
)
SELECT count(*)=${entries.length}
 AND bool_and(e.id IS NOT NULL AND a.sha256=e.sha AND a.source_commit=:'baseline_source'
   AND a.applied_by='neondb_owner' AND a.applied_at IS NOT NULL AND a.result='verified')
 AS ledger_contents_ok,
 encode(sha256(convert_to(jsonb_agg(to_jsonb(a) ORDER BY a.id COLLATE "C")::text,'UTF8')),'hex') AS captured_predecessor_sha
FROM actual a LEFT JOIN expected e USING(id) \\gset
`);
kit.set("Bootstrap.sql", `\\set ON_ERROR_STOP on
\\ir idle.sql
BEGIN;
SET LOCAL search_path=pg_catalog,public,pg_temp;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='30s';
SET LOCAL transaction_timeout='120s';
\\ir target.sql
\\ir fence.sql
${armWindow}
SELECT NOT EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace) AS fresh \\gset
\\if :fresh
\\else
DO $$ BEGIN RAISE EXCEPTION 'Synthetic target public schema is not empty'; END $$;
\\endif
REVOKE CONNECT,TEMPORARY ON DATABASE forums_qualification FROM PUBLIC;
REVOKE CREATE,USAGE ON SCHEMA public FROM PUBLIC;
SET LOCAL search_path=public,pg_catalog,pg_temp;
${fixtureDDL().join(";\n")};
CREATE TABLE public.${ledger} (
 id text PRIMARY KEY, sha256 text NOT NULL, source_commit text NOT NULL, applied_by text NOT NULL DEFAULT current_user,
 applied_at timestamptz NOT NULL DEFAULT clock_timestamp(), result text NOT NULL CHECK (result='verified')
);
${entries.map(({id,sha,body})=>`${body.trim()}
INSERT INTO public.${ledger}(id,sha256,source_commit,result) VALUES ('${id}','${sha}',:'baseline_source','verified');`).join("\n\n")}
\\ir qualification-ledger.sql
\\if :ledger_contents_ok
\\else
DO $$ BEGIN RAISE EXCEPTION 'Synthetic bootstrap ledger differs'; END $$;
\\endif
\\ir fence.sql
\\ir check-window.sql
COMMIT;
\\echo FORUMS_SYNTHETIC_BOOTSTRAP_COMMITTED
`);
kit.set("Capture.sql", `\\set ON_ERROR_STOP on
\\ir idle.sql
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path=pg_catalog,public,pg_temp;
SET LOCAL timezone='UTC';
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';
\\ir target.sql
\\ir qualification-ledger.sql
SELECT :'ledger_contents_ok'::boolean AND NOT EXISTS(
 SELECT FROM public.${ledger} WHERE id ~ '^0036(_|$)'
) AS fresh \\gset
\\if :fresh
\\else
DO $$ BEGIN RAISE EXCEPTION 'Synthetic predecessor is incomplete or 0036 already exists'; END $$;
\\endif
-- Apply the same independent key and routine checks without changing this snapshot.
\\set applied false
\\set predecessor_sha :captured_predecessor_sha
\\ir check-predecessor.sql
\\ir check-attribution.sql
SELECT :'captured_predecessor_sha' AS synthetic_predecessor_sha256, :'database_oid' AS database_oid;
ROLLBACK;
\\echo FORUMS_SYNTHETIC_PREDECESSOR_VERIFIED
`);
for (const name of ["check-upstream.sql", "check-window.sql", "Grant.sql", "VerifyGrants.sql", "role-contract.sql", "check-granted-catalogue.sql", "check-restore.sql", "Recover.sql", "Reconcile.sql", "Seed.sql", "VerifyReplay.sql", "check-replay-approval.sql", "check-replay-receipt.sql", "verify-approval.mjs"]) kit.set(name, await read(name));
kit.set("OWNER_PLAN.example.json", await read("OWNER_PLAN.example.json"));
kit.set("OWNER_PLAN.md", await source(root, "docs/engineering/FORUMS_PHASE_6C_OWNER_PLAN.md"));
const fenceInspector = await source(import.meta.url, "../inspect-fence.readonly.sql");
assert.equal(fenceInspector.split("\\ir ../phase-6b/idle.sql").length, 2);
kit.set("inspect-fence.readonly.sql", fenceInspector.replace("\\ir ../phase-6b/idle.sql", "\\ir idle.sql"));
kit.set("FENCE_INSPECTION_PLAN.example.json", await source(import.meta.url, "../FENCE_INSPECTION_PLAN.example.json"));
for (const [name, body] of kit) {
  if (!name.endsWith(".sql")) continue;
  for (const include of body.matchAll(/^\\ir\s+(\S+)$/gm)) assert.ok(kit.has(include[1]), `${name}: ${include[1]}`);
}

await mkdir(resolve(output));
for (const [name, body] of kit) await writeFile(resolve(output, name), body, { flag: "wx" });
const checksums = [...kit].sort(([a], [b]) => a.localeCompare(b, "en")).map(([name, body]) => `${hash(body)}  ${name}\n`).join("");
await writeFile(resolve(output, "SHA256SUMS"), checksums, { flag: "wx" });
