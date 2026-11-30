#!/usr/bin/env bash
# Exercise the installer and canonical SQL with pre-existing built-in local roles.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
for command in docker grep node python3 pwsh; do command -v "$command" >/dev/null; done
tmp=$(mktemp -d)
docker_local=(env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH
  docker --host=unix:///var/run/docker.sock)
container=
cleanup() {
  if [[ -n "$container" ]]; then "${docker_local[@]}" rm -f "$container" >/dev/null; fi
  rm -rf "$tmp"
}
trap cleanup EXIT
container=$("${docker_local[@]}" run --pull=never --rm --network none -d \
  -e POSTGRES_HOST_AUTH_METHOD=trust postgres:18.7-alpine -c listen_addresses=)
for attempt in {1..30}; do
  if "${docker_local[@]}" exec "$container" pg_isready -U postgres -q \
    && [[ $("${docker_local[@]}" exec "$container" cat /proc/1/comm) == postgres ]]; then break; fi
  sleep 0.3
done
db() { "${docker_local[@]}" exec -i "$container" psql -XqAtw -U postgres -d synthetic_0027 -v ON_ERROR_STOP=1 "$@"; }
db -d postgres -c 'CREATE DATABASE synthetic_0027 OWNER pg_monitor'
{
  printf 'SET SESSION AUTHORIZATION pg_monitor; SET search_path=public,pg_catalog;\n'
  node --input-type=module -e "import {fixtureDDL} from './scripts/authoring-release-production/package/test-fixture.mjs'; console.log(fixtureDDL().join(';\n')+';');"
  for migration in migrations/00*.up.sql; do
    case "$migration" in
      migrations/0027_*|migrations/0028_*) break ;;
      migrations/0016_*|migrations/0018_*|migrations/0026_*) cat "$migration" ;;
      *) printf 'BEGIN;\n'; cat "$migration"; printf '\nCOMMIT;\n' ;;
    esac
  done
  cat <<'SQL'
CREATE TABLE public.physcratic_production_migrations(id text PRIMARY KEY, sha256 text NOT NULL,
 source_commit text NOT NULL, applied_by text NOT NULL, applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 result text NOT NULL);
INSERT INTO public.physcratic_production_migrations(id,sha256,source_commit,applied_by,result) VALUES
 ('0024_external_medal_verification','d26253767fc8eb9feff4a42a04fc4c3d0f1ff15110e1db002a3742d58e6c87f9',repeat('1',40),current_user,'verified'),
 ('0026_account_deletion_blockers','3b904c1eb01fc75e5446744acc90474cdbe4aba62c6dffc95b9f7c35bfc6c78a','ee236380364a0a0f96145ac1ac753cb5cca11c4f',current_user,'verified');
CREATE FUNCTION fail_synthetic_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Synthetic ledger refusal'; END $$;
CREATE TRIGGER fail_synthetic_ledger BEFORE INSERT ON public.physcratic_production_migrations
 FOR EACH ROW WHEN (NEW.id='0027_account_deletion_authorization') EXECUTE FUNCTION fail_synthetic_ledger();
SQL
} | db > "$tmp/fixture.log"

# The fixture intentionally has no TCP listener. Accept only the loopback test
# conninfo, assert the transport arguments and replay via the container socket.
mkdir "$tmp/bin"
cat > "$tmp/bin/psql" <<'PSQL'
#!/usr/bin/env bash
set -euo pipefail
args=()
connected=false
while [[ $# -gt 0 ]]; do
  if [[ $1 == -d ]]; then
    [[ $2 == 'host=127.0.0.1 port=5432 dbname=synthetic_0027 user=pg_monitor sslmode=verify-full gssencmode=disable connect_timeout=5' ]]
    connected=true
    shift 2
  else
    args+=("$1")
    shift
  fi
done
[[ $connected == true ]]
{ printf 'SET SESSION AUTHORIZATION pg_monitor;\n'; cat; } | \
  env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH \
  docker --host=unix:///var/run/docker.sock exec -i "$SYNTHETIC_0027_CONTAINER" psql -U postgres -d synthetic_0027 "${args[@]}"
PSQL
chmod 700 "$tmp/bin/psql"
export PATH="$tmp/bin:$PATH" SYNTHETIC_0027_CONTAINER="$container"
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS PGPASSWORD PGSSLNEGOTIATION
export PGSSLMODE=verify-full PGSSLROOTCERT="$tmp/unused-local-ca"
touch "$PGSSLROOTCERT"
tool=scripts/account-deletion-authorization
manifest=$(sha256sum "$tool/PACKAGE_SHA256SUMS" | cut -d ' ' -f1)
commit=$(git rev-parse HEAD)
plan="$tmp/approved.json"
python3 - "$plan" <<'PY'
import datetime,json,sys
target=dict(endpoint="127.0.0.1", port=5432, database="synthetic_0027", loginRole="pg_monitor",
  migrationOwner="pg_monitor", serverVersion=180007, endpointEvidence="synthetic", ownerApproval="synthetic",
  recoveryEvidence="synthetic", erasureFenceEvidence="synthetic", legacyCaseReviewEvidence="synthetic",
  completionsOff=True, deletionOff=True, writerFenceEvidence="isolated container",
  windowEndsUtc=(datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(minutes=10)).strftime("%Y-%m-%dT%H:%M:%SZ"))
with open(sys.argv[1],"w") as file:
    json.dump(target,file)
PY
run() {
  local digest
  digest=$(sha256sum "$plan" | cut -d ' ' -f1)
  pwsh -NoProfile -File "$tool/install-0028.ps1" -PackageCommit "$commit" -ManifestSha256 "$manifest" \
    -Plan "$plan" -PlanSha256 "$digest" "$@"
}
reject() {
  local expected=$1
  shift
  if run "$@" > "$tmp/rejected.log" 2>&1 || ! grep -Fq "$expected" "$tmp/rejected.log"; then
    cat "$tmp/rejected.log" >&2
    return 1
  fi
}
run -Migration 0027 -Action Inspect > "$tmp/inspect.log"
grep -Fxq 'AUTHORIZATION_0027_INSPECTED' "$tmp/inspect.log"
python3 - "$plan" "$tmp/inspect.log" <<'PY'
import json,re,sys
plan=json.load(open(sys.argv[1]))
match=re.search(r'^([0-9a-f]{64})\|([0-9a-f]{64})$',open(sys.argv[2]).read(),re.M)
assert match
plan["ledgerSha256"],plan["routineAclSha256"]=match.groups()
with open(sys.argv[1],"w") as file:
    json.dump(plan,file)
PY
db -c "SET ROLE pg_monitor; UPDATE physcratic_production_migrations SET source_commit=repeat('2',40) WHERE id LIKE '0024%'"
reject 'Approved predecessor ledger or routine ACL changed' -Migration 0027 -Action Install
db -c "SET ROLE pg_monitor; UPDATE physcratic_production_migrations SET source_commit=repeat('1',40) WHERE id LIKE '0024%'"
db -c 'SET ROLE pg_monitor; GRANT EXECUTE ON FUNCTION account_deletion_open_request(text,text,text,text) TO pg_read_all_data'
reject 'Approved predecessor ledger or routine ACL changed' -Migration 0027 -Action Install
db -c 'SET ROLE pg_monitor; REVOKE EXECUTE ON FUNCTION account_deletion_open_request(text,text,text,text) FROM pg_read_all_data'
reject 'Synthetic ledger refusal' -Migration 0027 -Action Install
[[ $(db -c "SELECT to_regprocedure('public.account_deletion_arm_scope(uuid)') IS NULL
 AND NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.account_deletion_request'::regclass AND attname='arm_intent_sha256')
 AND NOT EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id LIKE '0027%')") == t ]]
db -c 'SET ROLE pg_monitor; DROP TRIGGER fail_synthetic_ledger ON public.physcratic_production_migrations'
run -Migration 0027 -Action Install > "$tmp/install.log"
grep -Fxq 'AUTHORIZATION_0027_COMMITTED' "$tmp/install.log"
run -Migration 0027 -Action Verify > "$tmp/verify.log"
grep -Fxq 'AUTHORIZATION_0027_VERIFIED' "$tmp/verify.log"
reject '0027 already exists' -Migration 0027 -Action Install
db -c 'SET ROLE pg_monitor; GRANT EXECUTE ON FUNCTION public.account_deletion_arm_scope(uuid) TO PUBLIC'
reject 'Canonical 0027 catalogue or routine ACL verification failed' -Migration 0027 -Action Verify
db -c 'SET ROLE pg_monitor; REVOKE EXECUTE ON FUNCTION public.account_deletion_arm_scope(uuid) FROM PUBLIC'
db -c 'SET ROLE pg_monitor; ALTER TABLE account_deletion_request
 DROP CONSTRAINT account_deletion_arm_fields, ADD CONSTRAINT account_deletion_arm_fields CHECK (true)'
reject 'Canonical 0027 catalogue or routine ACL verification failed' -Migration 0027 -Action Verify
db -c 'SET ROLE pg_monitor; ALTER TABLE account_deletion_request DROP CONSTRAINT account_deletion_arm_fields,
 ADD CONSTRAINT account_deletion_arm_fields CHECK (num_nonnulls(arm_intent_sha256,armed_scope_sha256,armed_until) IN (0,3))'
db -c "SET ROLE pg_monitor; ALTER TABLE account_deletion_request ALTER COLUMN revoked_arm_intents SET DEFAULT '{changed}'::text[]"
reject 'Canonical 0027 catalogue or routine ACL verification failed' -Migration 0027 -Action Verify
db -c 'SET ROLE pg_monitor; ALTER TABLE account_deletion_request ALTER COLUMN revoked_arm_intents DROP DEFAULT'
reject 'Canonical 0027 catalogue or routine ACL verification failed' -Migration 0027 -Action Verify
db -c "SET ROLE pg_monitor; ALTER TABLE account_deletion_request ALTER COLUMN revoked_arm_intents SET DEFAULT '{}'::text[]"
for unique_definition in 'UNIQUE (arm_intent_sha256) DEFERRABLE INITIALLY IMMEDIATE' \
                         'UNIQUE NULLS NOT DISTINCT (arm_intent_sha256)'; do
  db -c "SET ROLE pg_monitor; ALTER TABLE account_deletion_request DROP CONSTRAINT account_deletion_request_arm_intent_sha256_key,
    ADD CONSTRAINT account_deletion_request_arm_intent_sha256_key $unique_definition"
  reject 'Canonical 0027 catalogue or routine ACL verification failed' -Migration 0027 -Action Verify
done
db -c 'SET ROLE pg_monitor; ALTER TABLE account_deletion_request DROP CONSTRAINT account_deletion_request_arm_intent_sha256_key,
 ADD CONSTRAINT account_deletion_request_arm_intent_sha256_key UNIQUE (arm_intent_sha256)'
run -Migration 0027 -Action Verify > "$tmp/verify.log"
python3 - "$plan" "$tmp/verify.log" <<'PY'
import json,re,sys
plan=json.load(open(sys.argv[1]))
match=re.search(r'^([0-9a-f]{64})$',open(sys.argv[2]).read(),re.M)
assert match
plan["ledgerSha256"]=match.group(1)
with open(sys.argv[1],"w") as file:
    json.dump(plan,file)
PY
run -Action Install > "$tmp/install-0028.log"
grep -Fxq 'CUSTODY_0028_COMMITTED' "$tmp/install-0028.log"
run -Action Verify > "$tmp/verify-0028.log"
grep -Fxq 'CUSTODY_0028_VERIFIED' "$tmp/verify-0028.log"
echo 'PASS canonical 0027 inspect, atomic rollback, exact catalogue and ACL verification, replay refusal and 0028 handoff'
