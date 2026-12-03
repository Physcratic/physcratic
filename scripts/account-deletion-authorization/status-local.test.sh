#!/usr/bin/env bash
# Real operator CLI against disposable loopback PostgreSQL and a synthetic TLS certificate.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
for command in docker openssl node psql pwsh; do command -v "$command" >/dev/null; done
tmp=$(mktemp -d)
docker_local=(env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH
  docker --host=unix:///var/run/docker.sock)
container=
cleanup() {
  if [[ -n "$container" ]]; then "${docker_local[@]}" rm -f "$container" >/dev/null; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
container=$("${docker_local[@]}" run --pull=never --rm -d -e POSTGRES_PASSWORD=synthetic-status-only \
  -p 127.0.0.1::5432 postgres:18.7-alpine)
for attempt in {1..30}; do
  if "${docker_local[@]}" exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
db() {
  "${docker_local[@]}" exec -i "$container" psql -XqAt -w -h /var/run/postgresql -U postgres \
    -d synthetic_status -v ON_ERROR_STOP=1 -v with_completions=true "$@"
}
db -d postgres -c "CREATE ROLE restore_owner NOLOGIN; CREATE ROLE status_issuer LOGIN NOINHERIT PASSWORD 'synthetic-status-only';
  GRANT restore_owner TO status_issuer" -c 'CREATE DATABASE synthetic_status OWNER restore_owner' >/dev/null

openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=127.0.0.1' \
  -addext 'subjectAltName=IP:127.0.0.1' -keyout "$tmp/server.key" -out "$tmp/server.crt" >/dev/null 2>&1
for file in server.key server.crt; do
  "${docker_local[@]}" cp "$tmp/$file" "$container:/var/lib/postgresql/$file"
done
"${docker_local[@]}" exec -u root "$container" sh -c 'chown postgres:postgres /var/lib/postgresql/server.*; chmod 600 /var/lib/postgresql/server.key'
db -c "ALTER SYSTEM SET ssl_cert_file='/var/lib/postgresql/server.crt'" \
   -c "ALTER SYSTEM SET ssl_key_file='/var/lib/postgresql/server.key'" \
   -c "ALTER SYSTEM SET ssl='on'" -c 'SELECT pg_reload_conf()' >/dev/null
{
  printf 'SET ROLE restore_owner; SET search_path=public,pg_catalog;\n'
  node --input-type=module -e "import {fixtureDDL} from './scripts/authoring-release-production/package/test-fixture.mjs'; console.log(fixtureDDL().join(';\\n')+';');"
  for migration in migrations/00*.up.sql; do
    # This rehearsal targets the independently reviewed 0028 recovery contract.
    [[ $migration < migrations/0029_ ]] || break
    case "$migration" in
      migrations/0016_*|migrations/0018_*|migrations/0026_*|migrations/0027_*|migrations/0028_*) cat "$migration" ;;
      *) printf 'BEGIN;\n'; cat "$migration"; printf '\nCOMMIT;\n' ;;
    esac
  done
} | db
db < scripts/account-deletion-restore/fixture.sql >/dev/null
db -c "UPDATE session SET \"createdAt\"=now(), \"expiresAt\"=now()+interval '1 hour', token='synthetic-source-only'
  WHERE \"userId\"='synthetic-restore-a'"
case_id=$(db -c "SELECT account_deletion_open_request('synthetic-restore-a','synthetic-source-only','NONFUNCTIONAL-HASH',repeat('d',64))")
port=$("${docker_local[@]}" inspect --format '{{(index (index .NetworkSettings.Ports "5432/tcp") 0).HostPort}}' "$container")
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS PGPASSWORD PGSSLNEGOTIATION
export PGSSLROOTCERT="$tmp/server.crt" PGPASSFILE="$tmp/pgpass"
printf '127.0.0.1:%s:synthetic_status:status_issuer:synthetic-status-only\n' "$port" > "$PGPASSFILE"
openssl rand -out "$tmp/key" 32
expires=$(date -u -d '+5 minutes' '+%Y-%m-%dT%H:%M:%SZ')

record() {
  local snapshot
  snapshot=$(db -c "SELECT account_deletion_arm_scope('$case_id')")
  scope=$(node -e 'console.log(JSON.parse(process.argv[1]).scopeSha256)' "$snapshot")
  digest=$(
    node --input-type=module - "$case_id" "$snapshot" "$port" "$expires" <<'JS' | \
      node scripts/account-deletion-authorization/case-record.mjs seal "$tmp/$1.enc" "$tmp/key"
const [caseId, serialized, port, expiresUtc] = process.argv.slice(2);
const snapshot = JSON.parse(serialized);
const { subjectFingerprint, emailSha256 } = snapshot.scope;
console.log(JSON.stringify({
  kind: 'account-deletion-arm-intent-v2', caseId, ...snapshot, recordedUtc: new Date().toISOString(), expiresUtc,
  endpoint: '127.0.0.1', port: Number(port), database: 'synthetic_status', owner: 'restore_owner', serverVersion: 180007,
  authorizationRef: 'synthetic', dispositionRef: 'synthetic', custodyRef: 'synthetic',
  tallyReview: { subjectFingerprint, emailSha256, reference: 'synthetic', submissions: [] },
}));
JS
  )
  intent="$tmp/$1.enc"
}
arm() {
  db -c "SELECT account_deletion_arm('$case_id','synthetic-restore-a','$scope','$digest','$expires')" >/dev/null
}
status() {
  pwsh -NoLogo -NoProfile -File scripts/account-deletion-authorization/operate.ps1 \
    -Action Status -Endpoint 127.0.0.1 -Port "$port" -Database synthetic_status -Login status_issuer \
    -Owner restore_owner -ServerVersion 180007 -CaseId "$case_id" \
    -IntentFile "$intent" -KeyFile "$tmp/key" -IntentSha256 "$digest"
}
expect_status() {
  local actual
  actual=$(status)
  if [[ "$actual" != "$1" ]]; then printf 'Expected %s, got %s\n' "$1" "$actual" >&2; return 1; fi
  printf 'PASS %s (%s)\n' "$2" "$1"
}
lock_scope() {
  db -c "SET application_name='synthetic-status-lock'; BEGIN;
    LOCK TABLE public.author_media IN ROW EXCLUSIVE MODE; SELECT pg_sleep(30); ROLLBACK" >"$tmp/lock.log" 2>&1 &
  locker=$!
  for attempt in {1..50}; do
    if [[ $(db -c "SELECT EXISTS(SELECT FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid
      WHERE a.application_name='synthetic-status-lock' AND l.relation='public.author_media'::regclass
        AND l.mode='RowExclusiveLock' AND l.granted)") == t ]]; then return; fi
    sleep 0.1
  done
  echo 'Synthetic contention lock did not start' >&2
  return 1
}
unlock_scope() {
  db -c "SELECT pg_terminate_backend(pid,4000) FROM pg_stat_activity WHERE application_name='synthetic-status-lock'" >/dev/null
  wait "$locker" || true
}

record original
expect_status REQUEST_PRESENT_UNARMED 'unarmed request'
arm
expect_status ARM_MATCH 'valid current permit'
lock_scope
if status >"$tmp/contended.out" 2>"$tmp/contended.log"; then echo 'Contended inspection unexpectedly succeeded' >&2; exit 1; fi
grep -Fq 'could not obtain lock on relation "author_media"' "$tmp/contended.log"
grep -Fq 'Database outcome unconfirmed' "$tmp/contended.log"
test ! -s "$tmp/contended.out"
unlock_scope
echo 'PASS lock contention fails without reporting current authorization'

hold_where="WHERE pathname='solution-evidence/synthetic-restore/held.png'"
db -c "UPDATE account_deletion_pending_upload SET recorded_at=recorded_at+interval '1 second' $hold_where"
expect_status ARM_SCOPE_STALE 'upload hold generation drift'
db -c "UPDATE account_deletion_pending_upload SET recorded_at=recorded_at-interval '1 second' $hold_where"
db -c "UPDATE account_deletion_request SET armed_until=now()-interval '1 second' WHERE id='$case_id'"
expect_status ARM_EXPIRED 'expired permit'
db -c "UPDATE account_deletion_request SET armed_until='$expires' WHERE id='$case_id'"
db -c 'SELECT account_deletion_fence_restored_permits()' >/dev/null
expect_status ARM_SCOPE_STALE 'rotated epoch'
db -c "SELECT account_deletion_disarm('$case_id','$digest')" >/dev/null
expect_status ARM_REVOKED 'revoked permit'

record renewed
arm
db -c "SELECT account_deletion_execute('synthetic-restore-a','synthetic-source-only','NONFUNCTIONAL-HASH',repeat('d',64))" >/dev/null
lock_scope
expect_status ERASURE_RECEIPT_PRESENT 'receipt recovery with scope locked and request removed'
db -c "UPDATE account_deletion_receipt_store SET expires_at=now()-interval '1 second' WHERE id='$case_id'"
expect_status RECEIPT_REQUIRES_RECONCILIATION 'expired receipt with scope locked'
unlock_scope

{
  printf 'SET ROLE restore_owner; SET search_path=public,pg_catalog;\n'
  cat migrations/0029_account_deletion_exception.up.sql
} | db
db <<'SQL'
SET ROLE restore_owner;
SET search_path=public,pg_catalog;
INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt")
 SELECT id,id,id||'@example.invalid',true,now(),now()
 FROM (VALUES('exception-subject'),('exception-reviewer-a'),('exception-reviewer-b')) AS i(id);
INSERT INTO community_staff(user_id,role,reason)
 SELECT id,'admin','Synthetic approval' FROM "user" WHERE id LIKE 'exception-reviewer-%';
INSERT INTO "session"(id,"userId",token,"createdAt","updatedAt","expiresAt")
 SELECT id,id,id||'-session',now(),now(),now()+interval '10 minutes' FROM "user" WHERE id LIKE 'exception-reviewer-%';
INSERT INTO account(id,"accountId","providerId","userId",password,"createdAt","updatedAt")
 SELECT id,id,'credential',id,'SYNTHETIC-NOT-A-CREDENTIAL',now(),now()
 FROM "user" WHERE id LIKE 'exception-reviewer-%';
SQL
snapshot=$(db -c "SELECT account_deletion_scope('exception-subject')")
node -e 'const {subjectFingerprint,emailSha256}=JSON.parse(process.argv[1]);
 console.log(JSON.stringify({kind:"account-deletion-exception-authority-v1",subject:"exception-subject",subjectFingerprint,emailSha256,verifiedAtUtc:new Date(Date.now()-1000).toISOString(),
 identityRef:"Synthetic independently checked identity", intentRef:"Synthetic verified request",
 ordinaryRecoveryRef:"Synthetic ordinary recovery unavailable",independentReviewRef:"Synthetic separate approval"}));
 console.error(JSON.stringify({subjectFingerprint,emailSha256,reference:"Synthetic empty Tally match",submissions:[]}));' \
 "$snapshot" >"$tmp/authority.json" 2>"$tmp/tally.json"
base=(pwsh -NoLogo -NoProfile -File scripts/account-deletion-authorization/operate.ps1
 -Endpoint 127.0.0.1 -Port "$port" -Database synthetic_status -Login status_issuer -Owner restore_owner -ServerVersion 180007)
case_id=$(printf '%s\n' 'VERIFIED EXCEPTION AUTHORITY' |
 "${base[@]}" -Action OpenException -ExceptionAuthorityFile "$tmp/authority.json" | tail -1)
[[ $case_id =~ ^[a-f0-9-]{36}$ ]]
intent="$tmp/exception.enc"
expires=$(date -u -d '+5 minutes' '+%Y-%m-%dT%H:%M:%SZ')
record_result=$(printf '%s\n' exception-subject synthetic-authority synthetic-disposition synthetic-custody "$expires" |
 "${base[@]}" -Action RecordIntent -CaseId "$case_id" -IntentFile "$intent" -KeyFile "$tmp/key" \
  -TallyReviewFile "$tmp/tally.json" -ExceptionAuthorityFile "$tmp/authority.json" | tail -1)
digest=${record_result#ARM_INTENT_RECORDED }
[[ $digest =~ ^[a-f0-9]{64}$ ]]
out=$(printf '%s\n' 'VERIFIED ARM INTENT' |
 "${base[@]}" -Action Arm -CaseId "$case_id" -IntentFile "$intent" -KeyFile "$tmp/key" -IntentSha256 "$digest" | tail -1)
[[ $out == ARMED ]]
expect_status ARM_AWAITING_CURRENT_INDEPENDENT_APPROVALS 'armed exceptional case awaiting reviewers'
review() {
  db -c "SELECT account_deletion_evidence_control('exception-reviewer-$1','exception-reviewer-$1-session','SYNTHETIC-NOT-A-CREDENTIAL',
   'approve-exception',jsonb_build_object('id','$case_id','intentSha256','$digest','accessPurpose','Synthetic reviewed case'))" >/dev/null
}
review a
expect_status ARM_AWAITING_CURRENT_INDEPENDENT_APPROVALS 'one reviewer still awaits independent approval'
review b
expect_status ARM_MATCH 'two current independent reviewers'
out=$(printf '%s\n' 'EXECUTE VERIFIED EXCEPTION' |
 "${base[@]}" -Action ExecuteException -CaseId "$case_id" -IntentFile "$intent" -KeyFile "$tmp/key" -IntentSha256 "$digest" | tail -1)
node -e 'const r=JSON.parse(process.argv[1]);if(r.deletionId!==process.argv[2]||r.state!=="complete")process.exit(1)' "$out" "$case_id"
expect_status ERASURE_RECEIPT_PRESENT 'exception receipt confirmed from exact recovered case'
