# Controlled persistence on the existing integration Preview

Use this procedure with the [prelaunch policy](PRACTICE_PROGRESS.md#controlled-prelaunch-testing-1-december-2026). Reuse the accepted local qualification. Keep account deletion OFF, leave the Production project and database untouched, and coordinate with the holder of the Integration writer fence. The owner must separately approve opening that fence, editing Preview environment variables, manual deployments and any SQL changes.

## 1. Verify the target while the firewall is closed

- In Vercel, open **neuterions-projects → physcratic-integration → Settings → Environment Variables**, then filter **Preview** and the exact proposed Git branch. The existing `DATABASE_URL` is scoped to `codex/integrate-auth-authoring-v1`. The candidate review branch does not inherit that entry. Privately compare the effective binding and role against the approved integration credential. If the candidate needs a branch override, prepare a separately approved copy of the existing integration secret to that one Preview branch. Never paste it in the PR, a transcript, a command argument or logs. Use an independent integration auth secret and the approved Preview auth origin. Do not bind Production mail, Blob or other third-party secrets.
- In Neon, open **neon-indigo-dog → Branches → physcratic-integration → Compute**. Verify branch `br-solitary-thunder-b7h5q79t`, endpoint `ep-green-waterfall-b7qaw260`, database `neondb`, and a restricted actual serving LOGIN. Metadata shows a schema-only origin and no Production parent in the current record. This is useful provenance. It does not establish what was written afterward. The archived branch wakes on its first query. Confirm included usage and owner approval for that wake before connecting.
- The last recorded Integration inventory verified 0001–0003 against its own ledger. Current completeness is unknown. Establish the actual schema and grant state. Reuse Production evidence as the SQL and least-privilege contract, and verify the integration LOGIN independently. Do not assume 0017, 0018 or 0025 landed here. The useful schema deltas for these features are 0017 and 0025, together with any missing reviewed prerequisites. Record 0018 status separately. Operational deletion qualification is outside this test. If audited schema prerequisites are missing, stop for review of the exact Integration-only delta. Do not skip dependencies.

Use the existing approved CA and an integration-only protected password file. Run this catalogue block with the approved integration inspector. It emits row counts and migration metadata, with no account or record values. Keep results in the private release record.

```powershell
& {
    $ErrorActionPreference = 'Stop'
    foreach ($name in 'PGSERVICE','PGSERVICEFILE','PGHOSTADDR','PGOPTIONS','PGPASSWORD','PGSSLNEGOTIATION') {
        if (Test-Path -LiteralPath "Env:$name") { throw "Clear $name in this shell." }
    }
    foreach ($name in 'PGSSLROOTCERT','PGPASSFILE') {
        $path = [Environment]::GetEnvironmentVariable($name, 'Process')
        if (-not $path -or -not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Use the approved $name file." }
    }
    $login = (Read-Host 'Approved Integration-only inspection LOGIN').Trim()
    if ($login -cnotmatch '^[A-Za-z0-9_][A-Za-z0-9_-]{0,62}$') { throw 'Invalid LOGIN.' }
    $conn = "host=ep-green-waterfall-b7qaw260.c-13.us-east-1.aws.neon.tech port=5432 dbname=neondb user=$login sslmode=verify-full gssencmode=disable connect_timeout=5"
    $audit = @'
BEGIN READ ONLY;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='20s';
SET LOCAL search_path=pg_catalog,public,pg_temp;
SELECT current_database()='neondb' AND current_user=session_user AND session_user=:'expected_login'
       AND NOT pg_is_in_recovery() AS target_ok \gset
\if :target_ok
SELECT current_database(),session_user,current_setting('server_version_num');
SELECT format('SELECT %L AS ledger, id, sha256, result FROM %I.%I ORDER BY id;', c.relname,n.nspname,c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN ('physcratic_integration_migrations','physcratic_production_migrations')
  AND c.relkind='r' \gexec
SELECT relname,pg_get_userbyid(relowner) AS owner
FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN
 ('practice_check_attempt','practice_check_part','practice_check_rate','personal_problem_completion','personal_completion_write_limit')
 ORDER BY relname;
SELECT format('SELECT %L AS relation, count(*) AS rows FROM %I.%I;',n.nspname||'.'||c.relname,n.nspname,c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('public','neon_auth') AND c.relkind IN ('r','p')
  AND c.relname NOT LIKE 'physcratic%_migrations' ORDER BY n.nspname,c.relname \gexec
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected inspection target'; END $$;
\endif
ROLLBACK;
'@
    $audit | & psql.exe -X --no-password --set=ON_ERROR_STOP=1 "--set=expected_login=$login" "--dbname=$conn" '--command=\conninfo' --file=-
    if ($LASTEXITCODE -ne 0) { throw 'Integration inventory failed. Keep the firewall closed.' }
}
```

Expect same-connection verified TLS and a read-only rollback. Reconcile every nonempty data table against known fixture provenance. The owner can compare existing accounts against the private approved fixture roster on the same target, recording only match and unexpected counts. Counts and a schema-only branch name do not establish synthetic contents. Stop on an unapproved record or an unaccounted binding.

Through the actual restricted Preview LOGIN, verify direct and effective permissions on the five persistence tables. Use the [completion delta](../../scripts/personal-completions/runtime-delta.readonly.sql) with the Integration role and owner variables. The [practice v2 package](https://github.com/Physcratic/physcratic/tree/988fc39b01cf459b70056402eaa2b931be248da0) pins the Production role and target. Use its contract for a scoped Integration review. Expected ordinary practice rights are attempt SELECT/INSERT and part and limiter SELECT/INSERT/UPDATE. For completions, expect mark SELECT/DELETE and INSERT only on `user_id, problem_key`, and limiter SELECT/INSERT and UPDATE only on `window_start, requests`. Check direct and effective table and column rights, grant options, PUBLIC, ownership and role inheritance. Ordinary access must not include an eraser routine or account DELETE. Stop if a prerequisite, grant or binding is missing. Review and authorize only the discovered Integration delta.

## 2. Stage and open only the tested Preview

1. **Vercel → physcratic-integration → Settings → Deployment Protection.** Retain **Vercel Authentication → All Deployments**. Review project/team access, existing share links, exceptions and automation bypasses without exposing their values. The access roster must match approved testers. Keep the existing `B6 integration maintenance hold` Deny rule unchanged during staging.
2. **Settings → Environment Variables.** After separate approval, use the approved candidate's **Preview branch only**. Reuse the verified binding from Step 1. Leave `ACCOUNT_DELETION_ENABLED` unset. Select an existing compatible OFF Preview if independently verified. If none exists, use the full firewall deny as immediate rollback and arrange a separately approved OFF build for functional rollback verification. Then set `PERSONAL_COMPLETIONS_ENABLED=true` and `PRACTICE_CHECKS_ENABLED=true` for one ON build. Observe completions first, then practice. These are deploy-time settings. Completion needs matching build and runtime values.
3. **Deployments → … → Create Deployment.** Select the approved non-Production Git branch at the reviewed head SHA and the Preview target. Confirm the branch-scoped variables apply. If the dashboard cannot create a Preview with the requested binding and without automatic promotion, stop. Record the actual Git SHA, deployment ID, build/runtime flags and generated immutable hostname. Leave `integration.physcratic.com`, stable aliases and Production mappings on their existing configurations.
4. **Firewall → Configure → B6 integration maintenance hold.** After separate authorization, keep **Deny**, **Request Path starts with /**, and add an **AND Hostname does not equal** condition for the exact new immutable Preview hostname. No wildcard, bypass, or authentication exception. Review, publish and record the rule version. Other aliases and old generated hosts stay denied. Coordinate this project-only change with the separate writer-fence holder.
5. From a network that reaches Vercel, use a clean browser session without cookies or protection tokens, probe the new hostname, both custom and default aliases, branch aliases and every Ready historical immutable host. Use `curl.exe -q -sS -o NUL -w '%{http_code}' 'https://HOST/PATH'` without following redirects. Check `/`, `/api/personal-completions`, `/api/arena/collection`, `/api/practice-progress` and an empty `POST /api/practice-checks` and `PUT /api/personal-completions` using `--request`. Expect Vercel authentication or the WAF denial before the app. A redirect must lead to Vercel authentication and a 403 must correlate with the edge control. A route-level 401/404/503 or an egress-proxy error is insufficient. Also test a signed-in Vercel account outside the approved roster where available. For the allowed hostname, use approved Vercel authentication and confirm that the app loads. On any failure, immediately restore the original all-path deny.

## 3. Accept, measure and roll back

| Order | Owner acceptance on the approved Preview |
| --- | --- |
| 1. Personal completions | With approved verified A/B and a separate guest app session, mark and unmark an Arena original and an available published test problem. Repeat a mark, reload and use a fresh session for A. Confirm same timestamp, owner-only Settings count and linked history, and history pagination beyond 24 using approved fixtures. Check filtered unfinished-first ordering across pages, deterministic rating order within groups, exact-title search, no duplication, and a stale-cursor reset after a mark changes. B and guests must never receive A marks or history. |
| 2. Saved practice checks | Save correct and incorrect synthetic checks and exercise multipart and same-key retry. Confirm dashboard/history and reload in another session for A, and failure under stale B identity, signed-out or unverified writes. Verify the unsaved guest checker still works and a practice save neither marks completion nor reorders Arena. Check private/no-store and absence of private wire fields on public responses and logs. |
| 3. Hosted latency | Agree on a test budget before opening. Record the first cold request separately, then median and p95 for a small bounded sample of warm Arena first/next pages, private completion history and own practice progress. Record statuses and durations only. Compare with the existing local baseline without assuming the same network or scale. Stop on isolation, durability or material performance failures. |
| 4. Flag OFF | Restore the original all-path Deny first. Remove the two Preview-branch opt-ins with approval. An environment edit alone leaves old deployments ON. Use the reviewed exact-code OFF Preview, manually building it only if needed and approved. On that hostname under protection, check both private routes fail closed, ordinary Arena and guest checking still work, and prior rows remain. Finish with the full Integration hold unless the owner separately approves further testing. Keep schemas, grants and saved records intact. |

Record the deployment and alias IDs, role and read-only evidence references, flags, test times, result summaries, per-feature acceptance decision and rollback result privately. Unrestricted public persistence retains its separate erasure and recovery requirements.
