"""Exercise the staged synthetic package with real LOGINs in network-none Docker."""
import hashlib
import json
from pathlib import Path
import re
import runpy
import subprocess
import sys
import tempfile
import time
import zipfile

KIT = Path(__file__).resolve().parent
ROOT = KIT.parents[3]
FIXTURE = runpy.run_path(str(KIT.parents[1] / "phase-6b" / "qualify-local.py"))
Cluster = FIXTURE["Cluster"]
docker = FIXTURE["docker"]
DATABASE = "forums_qualification"
OWNER = "neondb_owner"
PASSWORD = "synthetic-qualification-only"
LANES = ("auth", "read", "member", "staff", "issuer", "admit", "erase", "maint")


def signed_approvals(package):
    """Exercise the extracted kit CLI with a separate synthetic reviewer key."""
    custody = package.parent / "review-custody"
    custody.mkdir(mode=0o700)
    reviewer = subprocess.check_output(["node", "--input-type=module", "-e", """
      import { generateKeyPairSync, createHash } from 'node:crypto';
      import { writeFileSync } from 'node:fs';
      const {publicKey, privateKey} = generateKeyPairSync('ed25519');
      writeFileSync('reviewer.pem',publicKey.export({type:'spki',format:'pem'}),{mode:0o600});
      writeFileSync('private.pem',privateKey.export({type:'pkcs8',format:'pem'}),{mode:0o600});
      console.log(createHash('sha256').update(publicKey.export({type:'spki',format:'der'})).digest('hex'));
    """], cwd=custody, text=True).strip()

    def verified(review, *, expect_failure=False, corrupt_signature=False, wrong_reviewer=False):
        raw = json.dumps(review, separators=(",", ":")).encode()
        (custody / "approval.json").write_bytes(raw)
        pins = {key: review[key] for key in ("phase", "source", "target", "checkpointSha256")}
        pins["reviewerSha256"] = "0"*64 if wrong_reviewer else reviewer
        (custody / "pins.json").write_text(json.dumps(pins), encoding="utf8")
        subprocess.run(["node", "--input-type=module", "-e", """
          import { sign } from 'node:crypto';
          import { readFileSync, writeFileSync } from 'node:fs';
          writeFileSync('approval.sig',sign(null,readFileSync('approval.json'),readFileSync('private.pem')));
        """], cwd=custody, check=True)
        if corrupt_signature:
            signature_path = custody / "approval.sig"
            signature = bytearray(signature_path.read_bytes())
            signature[0] ^= 1
            signature_path.write_bytes(signature)
        result = subprocess.run(["node", str(package / "verify-approval.mjs"), "approval.json", "approval.sig",
                                 "reviewer.pem", "pins.json"], cwd=custody, capture_output=True, text=True)
        if expect_failure:
            assert result.returncode != 0 and not result.stdout, result
            assert "Keep the copy fenced" in result.stderr, result
            return None
        digest = hashlib.sha256(raw).hexdigest()
        assert result.returncode == 0 and result.stdout.strip() == f"FORUMS_SYNTHETIC_APPROVAL_VERIFIED {digest}", result
        return raw.decode(), digest

    return verified


def qualify(cluster, package):
    cluster.admin(f"""
      CREATE ROLE {OWNER} LOGIN CREATEROLE PASSWORD '{PASSWORD}';
      CREATE DATABASE {DATABASE} OWNER {OWNER};
    """)
    docker("cp", str(package), cluster.name + ":/tmp/qualification")
    baseline = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    assert re.fullmatch("[a-f0-9]{40}", baseline)
    variables = dict(baseline_source=baseline, source_commit=baseline, plan_sha="2"*64, recovery_sha="3"*64,
                     migration_sha=hashlib.sha256((package/"0036_forums_persistence.up.sql").read_bytes()).hexdigest(),
                     number_approval="synthetic-only", window_starts="2020-01-01 UTC", window_ends="2099-01-01 UTC",
                     database_oid=cluster.admin(f"SELECT oid FROM pg_database WHERE datname='{DATABASE}';"))

    def owner(sql, fenced=False, db=DATABASE, overrides=None):
        return cluster.run(OWNER, PASSWORD, db, sql, variables | (overrides or {}), fenced)

    def entry(name, fenced=False, db=DATABASE, overrides=None):
        return owner(r"\i /tmp/qualification/" + name + ".sql", fenced, db, overrides)

    def expect(result, text, *, failed=False):
        code, output = result
        assert (code != 0) == failed and text in output, output
        print(text, flush=True)
        return output

    expect(entry("Bootstrap"), "verified exclusive database fence", failed=True)
    expect(entry("Bootstrap", True), "FORUMS_SYNTHETIC_BOOTSTRAP_COMMITTED")
    expect(entry("Bootstrap", True), "public schema is not empty", failed=True)
    capture = expect(entry("Capture"), "FORUMS_SYNTHETIC_PREDECESSOR_VERIFIED")
    variables["predecessor_sha"] = re.search(r"^([a-f0-9]{64})\|", capture, re.M)[1]
    ledger = "public.physcratic_forums_qualification_migrations"
    for predecessor in ("0034_authored_discovery_fingerprint", "0035_practice_points"):
        expected_sha = cluster.admin(f"SELECT sha256 FROM {ledger} WHERE id='{predecessor}';", DATABASE)
        assert re.fullmatch("[a-f0-9]{64}", expected_sha)
        cluster.admin(f"UPDATE {ledger} SET sha256=repeat('0',64) WHERE id='{predecessor}';", DATABASE)
        expect(entry("Capture"), "predecessor is incomplete", failed=True)
        cluster.admin(f"UPDATE {ledger} SET sha256='{expected_sha}' WHERE id='{predecessor}';", DATABASE)
    cluster.admin("ALTER FUNCTION public.authored_statement_v1(jsonb,integer) STABLE;", DATABASE)
    expect(entry("Capture"), "0034 or 0035 predecessor catalogue differs", failed=True)
    cluster.admin("ALTER FUNCTION public.authored_statement_v1(jsonb,integer) IMMUTABLE;", DATABASE)
    cluster.admin("GRANT SELECT ON public.practice_point_award TO PUBLIC;", DATABASE)
    expect(entry("Install", True), "0034 or 0035 predecessor catalogue differs", failed=True)
    cluster.admin("REVOKE SELECT ON public.practice_point_award FROM PUBLIC;", DATABASE)
    conflict = f"""INSERT INTO {ledger}(id,sha256,source_commit,result)
      VALUES ('0036_conflicting_receipt',repeat('a',64),'{baseline}','verified');"""
    remove_conflict = f"DELETE FROM {ledger} WHERE id='0036_conflicting_receipt';"
    cluster.admin(conflict, DATABASE)
    expect(entry("Capture"), "0036 already exists", failed=True)
    expect(entry("Install", True), "approval window, checksum, ledger or namespace differs", failed=True)
    cluster.admin(remove_conflict, DATABASE)
    expect(entry("Install", True, overrides={"predecessor_sha": "0"*64}), "predecessor ledger", failed=True)
    expect(entry("Install", True), "FORUMS_0036_SCHEMA_ONLY_COMMITTED")
    expect(entry("Verify"), "FORUMS_0036_SCHEMA_ONLY_VERIFIED")
    cluster.admin(conflict, DATABASE)
    expect(entry("Verify"), "installation receipt differs or conflicts", failed=True)
    cluster.admin(remove_conflict, DATABASE)
    expect(entry("Grant", True), 'role "forums_qualification_auth" does not exist', failed=True)
    expect(entry("Verify"), "FORUMS_0036_SCHEMA_ONLY_VERIFIED")

    fixture_path = package.parent / "private-fixtures.json"
    subprocess.run(["node", str(KIT / "fixtures.mjs"), str(fixture_path)], cwd=ROOT, check=True)
    fixture_accounts = json.loads(fixture_path.read_text())["accounts"]
    for fixture in fixture_accounts:
        fixture.pop("password")
    seed_vars = {"fixtures": json.dumps(fixture_accounts), "synthetic_terms": "synthetic-only"}
    expect(entry("Seed", True, overrides=seed_vars), "FORUMS_SYNTHETIC_FIXTURES_COMMITTED")
    expect(entry("Seed", True, overrides=seed_vars), "fixture roster", failed=True)

    roles = [f"CREATE ROLE {DATABASE}_{lane} LOGIN NOINHERIT PASSWORD '{PASSWORD}';" for lane in LANES]
    expect(owner("\n".join(roles)), "PINNED_OWNER_READY")
    expect(entry("Grant", True), "FORUMS_SYNTHETIC_GRANTS_COMMITTED")
    expect(entry("VerifyGrants"), "FORUMS_SYNTHETIC_GRANTS_VERIFIED")
    expect(entry("Verify"), "role membership or access differs", failed=True)

    def run(lane, sql):
        return cluster.run(f"{DATABASE}_{lane}", PASSWORD, DATABASE, sql)

    for lane, timeout in [("read","5s"),("member","5s"),("staff","5s"),("issuer","350ms"),("admit","200ms")]:
        expect(run(lane, "SHOW statement_timeout;"), timeout)
        expect(run(lane, "SELECT * FROM forum_persistence.authorization_proof;"), "permission denied", failed=True)
        expect(run(lane, "SELECT forum_canonical_bridge.schema_only_exposure_off();"), "permission denied", failed=True)
    expect(run("read", "SELECT forum_persistence.feed('all','new',1,NULL,NULL,NULL);"), "[]")
    expect(run("read", 'SELECT token FROM public."session";'), "permission denied", failed=True)
    expect(run("read", "SELECT * FROM public.practice_point_award;"), "permission denied", failed=True)
    expect(run("auth", 'SELECT count(*) FROM public."session";'), "\n0")
    expect(run("auth", "SELECT forum_persistence.thread(NULL);"), "permission denied", failed=True)
    expect(run("admit", "SELECT forum_admission.reserve_network('public','unknown');"), "\n0")
    expect(run("member", "SELECT forum_persistence.forum_proof_context('moderation_read','[true,null,null,null]');"),
           "Forum executor required", failed=True)
    expect(run("maint", "SELECT forum_persistence.erase_forum_maintenance('{}',NULL,NULL,NULL);"),
           "Forum maintenance authority required", failed=True)

    cluster.admin('ALTER FUNCTION forum_persistence.thread(uuid) SET statement_timeout=4900;', DATABASE)
    expect(entry("VerifyGrants"), "post-grant catalogue differs", failed=True)
    cluster.admin('ALTER FUNCTION forum_persistence.thread(uuid) RESET statement_timeout;', DATABASE)
    cluster.admin("GRANT SELECT ON forum_persistence.post TO forums_qualification_read;", DATABASE)
    expect(entry("VerifyGrants"), "restricted privilege contract differs", failed=True)
    cluster.admin("REVOKE SELECT ON forum_persistence.post FROM forums_qualification_read;", DATABASE)
    expect(entry("VerifyGrants"), "FORUMS_SYNTHETIC_GRANTS_VERIFIED")

    cluster.admin("""
      INSERT INTO public.account_deletion_policy VALUES(true,true,'Synthetic erasure','Synthetic basis','Synthetic operator',
        'Synthetic access','Synthetic review','Synthetic disposal',interval '1 day',interval '1 day',
        interval '1 hour',interval '1 day','TEST-ONLY',clock_timestamp());
      INSERT INTO public.account_deletion_pending_upload(provider,pathname) VALUES('author','qualification/held');
      INSERT INTO public."user"(id,name,email,"emailVerified","createdAt","updatedAt")
        VALUES ('qa-recovery-subject','Synthetic subject','qa-subject@example.invalid',true,now(),now());
      INSERT INTO public.account(id,"accountId","providerId","userId",password,"createdAt","updatedAt")
        VALUES ('qa-credential','qa-recovery-subject','credential','qa-recovery-subject','synthetic-proof',now(),now());
      INSERT INTO public.session(id,"userId",token,"createdAt","updatedAt","expiresAt")
        VALUES ('qa-session','qa-recovery-subject','synthetic-bearer',now(),now(),now()+interval '1 hour');
      INSERT INTO public.practice_point_award
        (user_id,problem_key,version,problem_rating,points,wrong_answers,hints_opened,solution_opened,local_day)
        SELECT id,'arena:arena-fixture',repeat('a',64),1200,30,0,0,false,current_date
        FROM (VALUES ('qa-recovery-subject'),('forum-qa-b')) AS fixtures(id);
      INSERT INTO public.practice_point_day SELECT user_id,local_day,1,points,30 FROM public.practice_point_award;
      INSERT INTO public.practice_point_assist (user_id,problem_key,scope,hints_opened)
        SELECT user_id,problem_key,'a',1 FROM public.practice_point_award;
      INSERT INTO public.practice_point_settings(user_id) SELECT user_id FROM public.practice_point_award;
      INSERT INTO public.practice_point_rate
        SELECT user_id,clock_timestamp(),1 FROM public.practice_point_award;
      INSERT INTO public.solution_evidence(id,"userId",pathname,filename,"mediaType",bytes,sha256,"createdAt")
        VALUES (gen_random_uuid(),'qa-recovery-subject','solution-evidence/qa-held','qa.txt','text/plain',1,repeat('a',64),now());
      BEGIN;
      SELECT set_config('physcratic.private_upload_token',repeat('7',64),true);
      INSERT INTO public.solution_evidence(id,"userId",pathname,filename,"mediaType",bytes,sha256,"createdAt")
        VALUES (gen_random_uuid(),'qa-recovery-subject','solution-evidence/qa-restored','qa.txt','text/plain',1,repeat('b',64),now());
      SELECT public.account_deletion_upload_finished('author','solution-evidence/qa-restored',repeat('7',64));
      COMMIT;
      WITH review AS (SELECT jsonb_build_object('state','visible','policyVersion','community-text-v3','codes','[]'::jsonb,
        'digest',repeat(encode(sha256(convert_to('fixture','UTF8')),'hex'),2)) AS value)
      SELECT forum_persistence.create_post('qa-recovery-subject',gen_random_uuid(),'physics','fixture','fixture',value,'local')
      FROM review;
    """, DATABASE)
    nonce = "5"*64
    case = cluster.admin(f"""
      SELECT public.account_deletion_open_request('qa-recovery-subject','synthetic-bearer','synthetic-proof','{nonce}');
    """, DATABASE)
    assert re.fullmatch("[a-f0-9-]{36}", case)
    scope_sql = "SELECT public.account_deletion_scope('qa-recovery-subject');"
    custody = "6"*64

    def approved_plan(db):
        text = cluster.admin(f"""
          SELECT jsonb_build_object('kind','ordinary','caseId','{case}','subject','qa-recovery-subject',
            'custodySha256','{custody}','canonicalScope',public.account_deletion_arm_scope('{case}')->>'scopeSha256',
            'inventory',forum_persistence.erasure_inventory('qa-recovery-subject'),'reviewedRows','[]'::jsonb)::text;
        """, db)
        return text, hashlib.sha256(text.encode()).hexdigest()

    def arm(db, plan, intent):
        scope = json.loads(plan)["canonicalScope"]
        assert re.fullmatch("[a-f0-9]{64}", scope)
        cluster.admin(f"""
          SELECT public.account_deletion_arm('{case}','qa-recovery-subject','{scope}','{intent}',now()+interval '5 minutes');
        """, db)

    epochs = """SELECT p.permit_epoch,g.generation FROM public.account_deletion_policy p
      CROSS JOIN forum_persistence.proof_generation g;"""
    permit, proof = cluster.admin(epochs, DATABASE).split("|")
    restored = DATABASE + "_restore"
    cluster.admin(f"""
      CREATE DATABASE {restored} TEMPLATE {DATABASE} OWNER {OWNER} ALLOW_CONNECTIONS false;
      REVOKE CONNECT,TEMPORARY ON DATABASE {restored} FROM PUBLIC;
    """)
    restored_oid = cluster.admin(f"SELECT oid FROM pg_database WHERE datname='{restored}';")
    inspection_sql = r"\i /tmp/qualification/inspect-fence.readonly.sql"
    inspection = dict(mode="control", inspection_db="postgres", inspection_login=OWNER,
                      version="180007", target_db=restored, target_oid=restored_oid, target_owner=OWNER)
    expect(cluster.run(OWNER, PASSWORD, "postgres", inspection_sql, inspection), "FORUMS_6C_DATABASE_FENCE_VERIFIED")
    cluster.admin(f"ALTER DATABASE {restored} ALLOW_CONNECTIONS true;")
    expect(cluster.run(OWNER, PASSWORD, restored, inspection_sql,
                       inspection | dict(mode="pinned", inspection_db=restored), fenced=True),
           "FORUMS_6C_DATABASE_FENCE_VERIFIED")
    cluster.admin("""
      BEGIN;
      SELECT set_config('physcratic.private_upload_token',repeat('8',64),true);
      INSERT INTO public.solution_evidence(id,"userId",pathname,filename,"mediaType",bytes,sha256,"createdAt")
        VALUES (gen_random_uuid(),'qa-recovery-subject','solution-evidence/qa-late','qa.txt','text/plain',1,repeat('c',64),now());
      SELECT public.account_deletion_upload_finished('author','solution-evidence/qa-late',repeat('8',64));
      COMMIT;
    """, DATABASE)
    source_scope = json.loads(cluster.admin(scope_sql, DATABASE))
    source_plan, source_intent = approved_plan(DATABASE)
    arm(DATABASE, source_plan, source_intent)
    code, receipt_output = run("erase", f"""
      SELECT forum_persistence.erase_forum_standard('{source_plan}','synthetic-bearer','synthetic-proof','{nonce}');
    """)
    assert not code, receipt_output
    receipt = json.loads(receipt_output.splitlines()[-1])
    assert receipt["deletionId"] == case and receipt["pendingObjects"] == 3
    assert cluster.admin(f"SELECT arm_intent_sha256 FROM public.account_deletion_receipt_store WHERE id='{case}';", DATABASE) == source_intent
    expect(cluster.run(DATABASE + "_read", PASSWORD, restored, "SELECT 1;"),
           "permission denied for database", failed=True)
    source_identity = dict(oid=variables["database_oid"], database=DATABASE, project="synthetic-source",
                           branch="br-synthetic-source", host="ep-synthetic-source.c-13.aws.neon.tech")
    target_identity = dict(oid=restored_oid, database=restored, project="synthetic-recovery",
                           branch="br-synthetic-recovery", host="ep-synthetic-recovery.c-13.aws.neon.tech")
    approval = dict(version=1, phase="rotate", target=target_identity, source=source_identity,
                    permitEpoch=permit, proofGeneration=proof, checkpointSha256=variables["recovery_sha"],
                    expiresAt="2099-01-01T00:00:00Z")
    independently_verify = signed_approvals(package)
    independently_verify(approval, expect_failure=True, corrupt_signature=True)
    independently_verify(approval, expect_failure=True, wrong_reviewer=True)
    rotate, rotation_sha = independently_verify(approval)
    restore = dict(database_oid=restored_oid, source_database_oid=variables["database_oid"],
                   independent_approval_sha=rotation_sha, rotation_approval=rotate,
                   previous_permit_epoch=permit, previous_proof_generation=proof)
    expect(entry("Recover", db=restored, overrides=restore), "verified exclusive database fence", failed=True)
    cluster.admin(f"GRANT CONNECT ON DATABASE {restored} TO {DATABASE}_read;")
    expect(entry("Recover", True, restored, restore), "Synthetic restore must deny runtime CONNECT", failed=True)
    cluster.admin(f"REVOKE CONNECT ON DATABASE {restored} FROM {DATABASE}_read;")
    cluster.admin("ALTER FUNCTION forum_persistence.thread(uuid) SET statement_timeout=4900;", restored)
    expect(entry("Recover", True, restored, restore), "post-grant catalogue differs", failed=True)
    cluster.admin("ALTER FUNCTION forum_persistence.thread(uuid) RESET statement_timeout;", restored)
    expect(entry("Recover", True, restored, restore | {"independent_approval_sha": "0"*64}),
           "rotation approval differs", failed=True)
    expect(entry("Recover", True, restored, restore), "FORUMS_SYNTHETIC_RESTORE_FENCED")
    expect(entry("Recover", True, restored, restore), "permit epoch differs", failed=True)
    next_permit, next_proof = cluster.admin(epochs, restored).split("|")
    assert next_permit != permit and next_proof != proof
    assert cluster.admin(epochs, DATABASE) == f"{permit}|{proof}"

    plan, successor_intent = approved_plan(restored)
    arm(restored, plan, successor_intent)
    rollback_scope = json.loads(cluster.admin(scope_sql, restored))
    restored_paths = {path["pathname"] for path in rollback_scope["paths"]}
    dispositions = [{**path, "reference": "synthetic-custody-" + path["pathname"].split("/")[-1],
                     "disposition": "held" if path["held"] else (
                         "restore-outbox" if path["pathname"] in restored_paths else "external-pending")}
                    for path in source_scope["paths"]]
    assert {path["disposition"] for path in dispositions} == {"held", "restore-outbox", "external-pending"}
    approval.update(phase="reconcile", permitEpoch=next_permit, proofGeneration=next_proof,
                    deletionId=case, sourceIntentSha256=source_intent, successorIntentSha256=successor_intent,
                    successorScopeSha256=json.loads(plan)["canonicalScope"], custodySha256=custody,
                    sourceScope=source_scope, restoredScope=rollback_scope, sourceReceipt=receipt, paths=dispositions)
    independently_verify(approval, expect_failure=True, corrupt_signature=True)
    independently_verify(approval | {"paths": [path for path in dispositions if path["disposition"] != "external-pending"]},
                         expect_failure=True)
    replay, replay_sha = independently_verify(approval)
    read_vars = restore | dict(replay_approval=replay, independent_approval_sha=replay_sha, successor_plan=plan)
    replay_vars = read_vars | dict(fresh_session="synthetic-bearer", fresh_credential="synthetic-proof", capability=nonce)
    expect(entry("VerifyReplay", True, restored, read_vars), "outcome remains uncertain", failed=True)
    expect(entry("Reconcile", True, restored, replay_vars | {"replay_approval": replay+" "}),
           "replay scope differs", failed=True)
    expect(entry("Reconcile", True, restored, replay_vars | {"fresh_credential": "wrong"}),
           "Credential changed", failed=True)
    assert cluster.admin("SELECT count(*) FROM forum_persistence.post WHERE NOT deleted;", restored) == "1"
    # Deliberately discard both client exit status and acknowledgement. The
    # independent, fresh read-only backend must discover whether it committed.
    entry("Reconcile", True, restored, replay_vars)
    expect(entry("VerifyReplay", True, restored, read_vars), "FORUMS_SYNTHETIC_REPLAY_RECEIPT_VERIFIED")
    expect(entry("VerifyReplay", True, restored, read_vars), "FORUMS_SYNTHETIC_REPLAY_RECEIPT_VERIFIED")
    queued = cluster.admin(f"SELECT pathname FROM public.account_deletion_outbox WHERE deletion_id='{case}' ORDER BY pathname;", restored)
    assert queued.splitlines() == ["solution-evidence/qa-held", "solution-evidence/qa-restored"]
    held_sha = cluster.admin("""SELECT encode(sha256(convert_to(to_jsonb(h)::text,'UTF8')),'hex')
      FROM public.account_deletion_pending_upload h WHERE pathname='solution-evidence/qa-held';""", restored)
    assert held_sha == next(path["hold_sha256"] for path in dispositions if path["held"])
    assert cluster.admin("SELECT count(*) FROM forum_persistence.post WHERE deleted AND body IS NULL;", restored) == "1"
    assert cluster.admin("SELECT count(*) FROM public.account_deletion_pending_upload WHERE pathname='qualification/held';", restored) == "1"
    for db in (DATABASE, restored):
        for name in ("award", "day", "assist", "settings", "rate"):
            owners = cluster.admin(f"SELECT user_id FROM public.practice_point_{name} ORDER BY user_id;", db)
            assert owners == "forum-qa-b", (db, name, owners)
    print("FORUMS_0036_PRACTICE_POINTS_ERASURE_AND_REPLAY_VERIFIED", flush=True)
    print("FORUMS_PROTECTED_QUALIFICATION_DISPOSABLE_PASSED", flush=True)


def main():
    assert len(sys.argv) <= 2, "Supply at most one review ZIP to qualify."
    with tempfile.TemporaryDirectory(prefix="forum-hosted-kit-") as temporary:
        scratch = Path(temporary)
        if len(sys.argv) == 2:
            archive = Path(sys.argv[1]).resolve()
        else:
            rendered = scratch / "rendered"
            archive = scratch / "review.zip"
            subprocess.run(["node", str(KIT / "materialize.mjs"), str(rendered)], check=True, cwd=ROOT)
            with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as output:
                for entry in sorted(rendered.iterdir()):
                    output.write(entry, entry.name)
        package = scratch / "extracted"
        with zipfile.ZipFile(archive) as supplied:
            names = supplied.namelist()
            assert len(set(names)) == len(names) and all(re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]+", name) for name in names)
            supplied.extractall(package)
        checksums = dict(line.split("  ", 1)[::-1] for line in (package / "SHA256SUMS").read_text().splitlines())
        assert set(checksums) == set(names) - {"SHA256SUMS"}
        for name, sha in checksums.items():
            assert hashlib.sha256((package / name).read_bytes()).hexdigest() == sha, name
        cluster = Cluster(scratch)
        docker("run", "-d", "--name", cluster.name, "--network", "none", "--cpus", "1", "--memory", "512m",
               "-e", "POSTGRES_PASSWORD=synthetic-bootstrap-only", "postgres:18.7-alpine")
        try:
            for _ in range(60):
                try:
                    docker("exec", cluster.name, "pg_isready", "-h", "127.0.0.1")
                    break
                except subprocess.CalledProcessError:
                    time.sleep(.2)
            else:
                raise RuntimeError("Disposable PostgreSQL did not start")
            qualify(cluster, package)
        finally:
            docker("rm", "-fv", cluster.name)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        print(error.stderr, flush=True)
        raise
