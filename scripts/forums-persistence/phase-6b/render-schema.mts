import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { publicProfileDisplayName, publicProfileEligible } from "../../../lib/community/profile-publication";

const directory = new URL("./", import.meta.url);
const root = new URL("../../../", import.meta.url);
const fixture = (name: string) => readFile(new URL(`tests/fixtures/forums-${name}.sql`, root), "utf8");

function replaceOnce(sql: string, from: string, to: string) {
  const position = sql.indexOf(from);
  assert.ok(position !== -1 && sql.indexOf(from, position + from.length) === -1, from);
  return sql.slice(0, position) + to + sql.slice(position + from.length);
}

function fixtureBody(sql: string) {
  const prefix = /^-- [^\n]+\nBEGIN;\nDO \$\$\nBEGIN\n IF current_database\(\) !~ '\^forum_fixture_\[a-f0-9\]\{32\}\$' THEN\n  RAISE EXCEPTION '[^'\n]+';\n END IF;\nEND \$\$;\n/;
  assert.match(sql, prefix);
  return replaceOnce(sql.replace(prefix, ""), "\nCOMMIT;\n", "\n");
}

const [admission, persistence, moderation, proofs, erasure, repair] =
  await Promise.all(["admission", "persistence", "moderation", "proofs", "erasure", "visibility-repair"].map(fixture));

let erasureBody = replaceOnce(erasure, "fixture_require_erased_forums", "forums_require_erased");
erasureBody = replaceOnce(erasureBody, "CREATE TRIGGER forums_require_erased BEFORE DELETE ON public.\"user\"\n FOR EACH ROW EXECUTE FUNCTION require_erased_forums();", "");
erasureBody = replaceOnce(erasureBody,
  "CREATE FUNCTION require_erased_forums() RETURNS trigger\nLANGUAGE plpgsql SET search_path",
  "CREATE FUNCTION require_erased_forums() RETURNS trigger\nLANGUAGE plpgsql SECURITY DEFINER SET search_path");
erasureBody = replaceOnce(erasureBody, "IF current_database() !~ '^forum_fixture_[a-f0-9]{32}$' OR\n    NOT EXISTS(", "IF NOT EXISTS(");
erasureBody = replaceOnce(erasureBody, "(public.account_deletion_arm_scope(case_id)->>'scopeSha256')", "forum_canonical_bridge.case_scope(case_id)");
erasureBody = replaceOnce(erasureBody, "public.account_deletion_execute_exception(case_id,subject,intent)", "forum_canonical_bridge.execute_exception(case_id,subject,intent)");
erasureBody = replaceOnce(erasureBody, "public.account_deletion_fence_restored_permits()", "forum_canonical_bridge.rotate_permit_epoch()");
erasureBody = replaceOnce(erasureBody, "pending public.account_deletion_request%ROWTYPE;",
  "pending record;");
erasureBody = replaceOnce(erasureBody, "SELECT * INTO pending FROM public.account_deletion_request r",
  "SELECT * INTO pending FROM forum_canonical_bridge.lock_case(case_id,subject);");
erasureBody = replaceOnce(erasureBody, "; WHERE r.id=case_id AND r.user_id=subject FOR UPDATE;", ";");
erasureBody = replaceOnce(erasureBody,
  "ELSIF NOT EXISTS (\n  SELECT FROM public.account_deletion_receipt_store r WHERE r.id=case_id\n   AND r.arm_intent_sha256=intent AND r.exceptional=is_exception AND r.expires_at>clock_timestamp()\n   AND (is_exception OR r.nonce=capability)\n ) THEN",
  "ELSIF NOT forum_canonical_bridge.receipt_matches(case_id,intent,is_exception,capability) THEN");
erasureBody = replaceOnce(erasureBody, "public.account_deletion_execute(subject,session_proof,credential_proof,capability)",
  "forum_canonical_bridge.execute_ordinary(subject,session_proof,credential_proof,capability)");
erasureBody = replaceOnce(erasureBody, "A second, fixture-only guard", "An additional database guard");
erasureBody = replaceOnce(erasureBody, "-- Only loaded inside the disposable Forums fixture transaction.",
  "-- Installed in the guarded Forums schema transaction.");
erasureBody = replaceOnce(erasureBody, "The synthetic custody commitment", "The Forums custody commitment");

const medalPolicy = `CREATE TABLE medal_publication (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 internal_enabled boolean NOT NULL DEFAULT false,
 external_enabled boolean NOT NULL DEFAULT false
);
INSERT INTO medal_publication DEFAULT VALUES;

CREATE FUNCTION selected_public_medals(subject text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
 WITH allowed AS MATERIALIZED (
  SELECT m.id,m.user_id,m.competition,m.award,m.year,m.country,m."competitionName"
  FROM forum_canonical_bridge.approved_internal_medals(subject) m
    WHERE (SELECT internal_enabled FROM medal_publication)
  UNION ALL
  SELECT m.id,m.user_id,m.competition,m.award,m.year,m.country,m."competitionName"
  FROM public.community_external_approved_medal m WHERE m.user_id=subject
    AND (SELECT external_enabled FROM medal_publication)
 )
 SELECT coalesce(jsonb_agg(to_jsonb(selected)-'position' ORDER BY selected.position),'[]'::jsonb)
 FROM (
  SELECT m.id,m.competition,m.award,m.year,m.country,m."competitionName",choice.position
  FROM public.community_badge_selection b
  CROSS JOIN LATERAL unnest(b.badge_ids) WITH ORDINALITY AS choice(id,position)
  JOIN allowed m ON m.id=choice.id AND m.user_id=b.user_id
  WHERE b.user_id=subject ORDER BY choice.position LIMIT 2
 ) selected
$$;
`;

let sql = fixtureBody(persistence);
for (const [from, to] of [
  ["/* FORUM_ADMISSION */", fixtureBody(admission)],
  ["CREATE SCHEMA forum_admission;\n", ""],
  ["CREATE SCHEMA forum_fixture;\n", ""],
  ["/* FORUM_MODERATION */", moderation],
  ["/* FORUM_PROOFS */", proofs],
  ["/* FORUM_ERASURE */", erasureBody + "\n" + repair],
  ["-- The disposable installer supplies the existing public profile predicates.", medalPolicy],
  ["/* PROFILE_ELIGIBLE */ false", publicProfileEligible("cp").replace('FROM "user"', 'FROM public."user"')],
  ["/* PROFILE_NAME */ cp.handle", publicProfileDisplayName("cp")],
  ["/* PUBLIC_MEDALS */ '[]'::jsonb", "selected_public_medals(subject)"],
  [" EXCEPTION WHEN undefined_table OR insufficient_privilege THEN\n  RETURN jsonb_build_object('state','unavailable');\n", "\n"],
]) sql = replaceOnce(sql, from, to);

assert.doesNotMatch(sql, /^\s*(?:BEGIN|COMMIT);\s*$/m);
assert.doesNotMatch(sql, /\/\* (?:FORUM_|PROFILE_|PUBLIC_MEDALS)/);
process.stdout.write("-- Generated by render-schema.ts from the reviewed Forums fixture inputs.\n" +
  await readFile(new URL("owner.sql", directory), "utf8") +
  sql.replaceAll("forum_fixture", "forum_persistence").trimStart() +
  await readFile(new URL("guard.sql", directory), "utf8"));
