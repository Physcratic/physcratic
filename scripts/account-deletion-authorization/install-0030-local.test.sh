#!/usr/bin/env bash
# Canonical 0030 installer on disposable, networkless PostgreSQL 18.7.
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d)
d=(env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH docker --host=unix:///var/run/docker.sock)
container=
cleanup() {
  if [[ -n "$container" ]]; then "${d[@]}" rm -f "$container" >/dev/null; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
container=$("${d[@]}" run --network none --pull=never --rm -d -e POSTGRES_HOST_AUTH_METHOD=trust postgres:18.7-alpine)
for attempt in {1..30}; do
  if "${d[@]}" exec "$container" pg_isready -U postgres >/dev/null &&
     [[ $("${d[@]}" exec "$container" cat /proc/1/comm) == postgres ]]; then break; fi
  sleep 0.3
done
db() { "${d[@]}" exec -i "$container" psql -XqAtw -v ON_ERROR_STOP=1 -d synthetic_0030 "$@"; }
owner() { db -U neondb_owner "$@"; }
db -d postgres -U postgres <<'SQL'
CREATE ROLE neondb_owner LOGIN;
CREATE ROLE physcratic_runtime_app LOGIN NOINHERIT;
CREATE ROLE physcratic_account_eraser LOGIN NOINHERIT;
CREATE ROLE physcratic_account_operator LOGIN NOINHERIT;
CREATE ROLE synthetic_extra NOLOGIN;
CREATE ROLE physcratic_account_custody LOGIN NOINHERIT;
CREATE ROLE physcratic_account_file_worker LOGIN NOINHERIT;
CREATE DATABASE synthetic_0030 OWNER neondb_owner;
SQL
{
  printf 'SET search_path=public,pg_catalog;\n'
  node --input-type=module -e "import {fixtureDDL} from './scripts/authoring-release-production/package/test-fixture.mjs'; console.log(fixtureDDL().join(';\\n')+';');"
  for migration in migrations/00*.up.sql; do
    [[ $migration < migrations/0030_ ]] || break
    case "$migration" in
      migrations/0016_*|migrations/0018_*|migrations/0026_*|migrations/0027_*|migrations/0028_*|migrations/0029_*) cat "$migration" ;;
      *) printf 'BEGIN;\n'; cat "$migration"; printf '\nCOMMIT;\n' ;;
    esac
  done
} | owner
owner <<'SQL'
GRANT EXECUTE ON FUNCTION account_deletion_open_request(text,text,text,text),
 account_deletion_execute(text,text,text,text),account_deletion_receipt(text) TO physcratic_account_eraser;
GRANT EXECUTE ON FUNCTION account_deletion_evidence_control(text,text,text,text,jsonb),
 account_deletion_cleanup(text,text,text,text,jsonb) TO physcratic_account_operator;
CREATE TABLE physcratic_production_migrations(id text PRIMARY KEY,sha256 text NOT NULL,source_commit text NOT NULL,
 applied_by text NOT NULL,applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),result text NOT NULL);
INSERT INTO physcratic_production_migrations VALUES
 ('0028_account_deletion_custody','82d90f965cdf65ee532c0ec55bee2fd4785e38ec55c4b2c91de24396a0bccea6',
 'f25ec4b0989c2dba32776fe85f35a7965b1fe521',current_user,'2026-11-30T18:30:26.280278+00:00','verified');
INSERT INTO physcratic_production_migrations(id,sha256,source_commit,applied_by,result)
 VALUES('0029_account_deletion_exception','13db7e220daa22d172b7c62f17dba11401853108b6f30a632de26b4f81db56dd',repeat('9',40),current_user,'verified');
INSERT INTO account_deletion_policy VALUES
 (true,true,'Synthetic readiness','Synthetic legal basis','Synthetic operator','Synthetic restricted access',
  'Synthetic review criteria','Synthetic disposal criteria',interval '30 days',interval '90 days',
  interval '7 days',interval '90 days','TEST-ONLY',clock_timestamp());
INSERT INTO account_deletion_pending_upload(provider,pathname)
 SELECT 'author','solution-evidence/synthetic-test/'||i||'.png' FROM generate_series(1,19) i;
SQL
tool=scripts/account-deletion-authorization
migration=migrations/0030_account_deletion_automated_custody.up.sql
migration_sha=$(sha256sum "$migration" | cut -d ' ' -f 1)
ledger=$(owner -c "SET timezone='UTC'; SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(m) ORDER BY id)::text,'UTF8')),'hex') FROM physcratic_production_migrations m")
policy=$(owner -c "SET timezone='UTC'; SELECT encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex') FROM account_deletion_policy p")
holds=$(owner -c "SET timezone='UTC'; SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(h) ORDER BY provider,pathname)::text,'UTF8')),'hex') FROM account_deletion_pending_upload h")
awk -v body="$migration" '
 /-- INSERT VERIFIED 0030 TRANSACTION BODY HERE/ { while ((getline s < body)>0) if (s!="BEGIN;" && s!="COMMIT;") print s; next }
 { print }
' "$tool/install-0030.sql" > "$tmp/installer.sql"
window=$(date -u -d '+5 minutes' +%Y-%m-%dT%H:%M:%SZ)
common=(-v database=synthetic_0030 -v owner=neondb_owner -v window_starts=2026-01-01T00:00:00Z
 -v window_ends="$window" -v migration_sha="$migration_sha" -v source_commit=1111111111111111111111111111111111111111)
run() {
 owner "${common[@]}" -v login=neondb_owner -v version=180007 -v install="$1" -v expected_policy="$policy"   -v expected_holds="${2:-$holds}" -v expected_ledger="$ledger" < "$tmp/installer.sql"
}
grants() {
 owner "${common[@]}" -v apply="$1" -v expect_grants="$2" < "$tool/privileges-0030.sql"
}
reject() {
 local expected=$1
 shift
 if "$@" > "$tmp/refused" 2>&1; then echo 'Expected refusal' >&2; exit 1; fi
 grep -Fq "$expected" "$tmp/refused" || { cat "$tmp/refused" >&2; exit 1; }
}
owner <<'SQL'
CREATE FUNCTION public.synthetic_refuse_ledger() RETURNS trigger LANGUAGE plpgsql AS
 'BEGIN RAISE EXCEPTION ''Synthetic ledger failure''; END';
CREATE TRIGGER synthetic_refuse_ledger BEFORE INSERT ON public.physcratic_production_migrations
 FOR EACH ROW EXECUTE FUNCTION public.synthetic_refuse_ledger();
SQL
reject 'predecessor ledger, retention policy or 19 upload holds differ' run true bad-holds
reject 'Synthetic ledger failure' run true
[[ $(owner -c "SELECT to_regprocedure('public.account_deletion_execute_automatic(text,text,text,text)') IS NULL") == t ]]
owner -c 'DROP TRIGGER synthetic_refuse_ledger ON public.physcratic_production_migrations'
run true > "$tmp/installed"
grep -Fxq AUTOMATION_0030_COMMITTED "$tmp/installed"
run false > "$tmp/verified"
grep -Fxq AUTOMATION_0030_VERIFIED_READ_ONLY "$tmp/verified"
cmp <(head -1 "$tmp/installed") <(head -1 "$tmp/verified")
reject 'already recorded' run true
grants false false | grep -Fxq AUTOMATION_0030_GRANTS_VERIFIED_READ_ONLY
db -U postgres -c 'GRANT physcratic_account_custody TO synthetic_extra'
reject 'Unexpected service LOGIN attribute, role path or table access' grants true true
db -U postgres -c 'REVOKE physcratic_account_custody FROM synthetic_extra'
grants true true | grep -Fxq AUTOMATION_0030_GRANTS_COMMITTED
grants false true | grep -Fxq AUTOMATION_0030_GRANTS_VERIFIED_READ_ONLY
reject 'disabled catalogue, privilege or upload hold verification failed' run false
owner -c 'GRANT EXECUTE ON FUNCTION account_deletion_attest_automatic(uuid,text,text,text) TO physcratic_runtime_app'
reject '0030 EXECUTE allowlist differs' grants false true
printf 'PASS 0030 atomic installation and separate exact privilege verification\n'
