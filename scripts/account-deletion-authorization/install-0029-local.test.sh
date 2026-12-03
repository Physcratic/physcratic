#!/usr/bin/env bash
# Canonical 0029 installer on disposable, networkless PostgreSQL 18.7.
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
db() { "${d[@]}" exec -i "$container" psql -XqAtw -v ON_ERROR_STOP=1 -d synthetic_0029 "$@"; }
owner() { db -U neondb_owner "$@"; }
db -d postgres -U postgres <<'SQL'
CREATE ROLE neondb_owner LOGIN;
CREATE ROLE physcratic_runtime_app LOGIN NOINHERIT;
CREATE ROLE physcratic_account_eraser LOGIN NOINHERIT;
CREATE ROLE physcratic_account_operator LOGIN NOINHERIT;
CREATE ROLE synthetic_extra NOLOGIN;
CREATE DATABASE synthetic_0029 OWNER neondb_owner;
SQL
{
  printf 'SET search_path=public,pg_catalog;\n'
  node --input-type=module -e "import {fixtureDDL} from './scripts/authoring-release-production/package/test-fixture.mjs'; console.log(fixtureDDL().join(';\\n')+';');"
  for migration in migrations/00*.up.sql; do
    [[ $migration < migrations/0029_ ]] || break
    case "$migration" in
      migrations/0016_*|migrations/0018_*|migrations/0026_*|migrations/0027_*|migrations/0028_*) cat "$migration" ;;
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
INSERT INTO account_deletion_policy VALUES
 (true,true,'Synthetic readiness','Synthetic legal basis','Synthetic operator','Synthetic restricted access',
  'Synthetic review criteria','Synthetic disposal criteria',interval '30 days',interval '90 days',
  interval '7 days',interval '90 days','TEST-ONLY',clock_timestamp());
INSERT INTO account_deletion_pending_upload(provider,pathname)
 SELECT 'author','solution-evidence/synthetic-test/'||i||'.png' FROM generate_series(1,19) i;
SQL
ledger=$(owner -c "SET timezone='UTC'; SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(m) ORDER BY id)::text,'UTF8')),'hex') FROM physcratic_production_migrations m")
policy=$(owner -c "SET timezone='UTC'; SELECT encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex') FROM account_deletion_policy p")
migration=migrations/0029_account_deletion_exception.up.sql
migration_sha=$(sha256sum "$migration" | cut -d ' ' -f 1)
sed "s/50bb4a002542b6f43932d964f4b18ebd27ace73262a304b2df8f730579cf7807/$ledger/" \
 scripts/account-deletion-authorization/install-0029.sql > "$tmp/template.sql"
awk -v body="$migration" '
 /-- INSERT VERIFIED 0029 TRANSACTION BODY HERE/ { while ((getline s < body)>0) if (s!="BEGIN;" && s!="COMMIT;") print s; next }
 { print }
' "$tmp/template.sql" > "$tmp/installer.sql"
window=$(date -u -d '+5 minutes' +%Y-%m-%dT%H:%M:%SZ)
run() {
 owner -v install="$1" -v expected_policy="${2:-$policy}" -v database=synthetic_0029 -v login=neondb_owner -v owner=neondb_owner \
  -v version=180007 -v window_starts=2026-01-01T00:00:00Z -v expected_ledger="$ledger" -v window_ends="$window" -v migration_sha="$migration_sha" \
  -v source_commit=1111111111111111111111111111111111111111 < "$tmp/installer.sql"
}
reject() {
 if run "$1" "${2:-$policy}" >"$tmp/refused" 2>&1; then echo 'Expected refusal' >&2; exit 1; fi
 grep -Eq "$3" "$tmp/refused"
}
# INSERT failure must roll back the transactional DDL too.
owner <<'SQL'
CREATE FUNCTION public.synthetic_refuse_ledger() RETURNS trigger LANGUAGE plpgsql AS
 'BEGIN RAISE EXCEPTION ''Synthetic ledger failure''; END';
CREATE TRIGGER synthetic_refuse_ledger BEFORE INSERT ON public.physcratic_production_migrations
 FOR EACH ROW EXECUTE FUNCTION public.synthetic_refuse_ledger();
SQL
reject true bad-policy 'Unexpected policy'
reject true "$policy" 'Synthetic ledger failure'
[[ $(owner -c "SELECT to_regprocedure('public.account_deletion_execute_exception(uuid,text,text)') IS NULL") == t ]]
owner -c 'DROP TRIGGER synthetic_refuse_ledger ON public.physcratic_production_migrations'
run true > "$tmp/installed"
grep -Eq '^EXCEPTION_0029_COMMITTED$' "$tmp/installed"
run false > "$tmp/verified"
grep -Eq '^EXCEPTION_0029_VERIFIED_READ_ONLY$' "$tmp/verified"
cmp <(head -1 "$tmp/installed") <(head -1 "$tmp/verified")
reject true "$policy" 'already recorded'
db -U postgres -c 'GRANT physcratic_account_eraser TO physcratic_runtime_app' >/dev/null
reject false "$policy" 'Unexpected runtime or service privilege'
db -U postgres -c 'REVOKE physcratic_account_eraser FROM physcratic_runtime_app' >/dev/null
owner -c 'GRANT EXECUTE ON FUNCTION account_deletion_execute_exception(uuid,text,text) TO synthetic_extra' >/dev/null
reject false "$policy" 'catalogue, private execution'
owner -c 'REVOKE EXECUTE ON FUNCTION account_deletion_execute_exception(uuid,text,text) FROM synthetic_extra' >/dev/null
owner -c "UPDATE physcratic_production_migrations SET source_commit=repeat('2',40) WHERE id LIKE '0029_%'" >/dev/null
reject false "$policy" 'Unexpected 0029 ledger row'
printf 'PASS 0029 atomic installer, matched read-only verification and scope refusals\n'
