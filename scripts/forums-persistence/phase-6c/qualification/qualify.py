"""Exercise the staged synthetic package with real LOGINs in network-none Docker."""
import hashlib
import json
from pathlib import Path
import re
import runpy
import subprocess
import tempfile
import time

KIT = Path(__file__).resolve().parent
ROOT = KIT.parents[3]
FIXTURE = runpy.run_path(str(KIT.parents[1] / "phase-6b" / "qualify-local.py"))
Cluster = FIXTURE["Cluster"]
docker = FIXTURE["docker"]
DATABASE = "forums_qualification"
OWNER = "neondb_owner"
PASSWORD = "synthetic-qualification-only"
LANES = ("auth", "read", "member", "staff", "issuer", "admit", "erase", "maint")


def qualify(cluster, package):
    cluster.admin(f"""
      CREATE ROLE {OWNER} LOGIN CREATEROLE PASSWORD '{PASSWORD}';
      CREATE DATABASE {DATABASE} OWNER {OWNER};
    """)
    docker("cp", str(package), cluster.name + ":/tmp/qualification")
    baseline = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    assert re.fullmatch("[a-f0-9]{40}", baseline)
    variables = dict(baseline_source=baseline, source_commit=baseline, plan_sha="2"*64, recovery_sha="3"*64,
                     migration_sha=hashlib.sha256((package/"0035_forums_persistence.up.sql").read_bytes()).hexdigest(),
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
    expect(entry("Install", True, overrides={"predecessor_sha": "0"*64}), "predecessor ledger", failed=True)
    expect(entry("Install", True), "FORUMS_0035_SCHEMA_ONLY_COMMITTED")
    expect(entry("Verify"), "FORUMS_0035_SCHEMA_ONLY_VERIFIED")
    expect(entry("Grant", True), 'role "forums_qualification_auth" does not exist', failed=True)
    expect(entry("Verify"), "FORUMS_0035_SCHEMA_ONLY_VERIFIED")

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
    source_scope = json.loads(cluster.admin(scope_sql, DATABASE))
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
    source_plan, source_intent = approved_plan(DATABASE)
    restored = DATABASE + "_restore"
    cluster.admin(f"""
      CREATE DATABASE {restored} TEMPLATE {DATABASE} OWNER {OWNER} ALLOW_CONNECTIONS false;
      REVOKE CONNECT,TEMPORARY ON DATABASE {restored} FROM PUBLIC;
      ALTER DATABASE {restored} ALLOW_CONNECTIONS true;
    """)
    arm(DATABASE, source_plan, source_intent)
    code, receipt_output = run("erase", f"""
      SELECT forum_persistence.erase_forum_standard('{source_plan}','synthetic-bearer','synthetic-proof','{nonce}');
    """)
    assert not code, receipt_output
    receipt = json.loads(receipt_output.splitlines()[-1])
    assert receipt["deletionId"] == case
    expect(cluster.run(DATABASE + "_read", PASSWORD, restored, "SELECT 1;"),
           "permission denied for database", failed=True)
    restored_oid = cluster.admin(f"SELECT oid FROM pg_database WHERE datname='{restored}';")
    source_identity = dict(oid=variables["database_oid"], database=DATABASE, project="synthetic-source",
                           branch="br-synthetic-source", host="ep-synthetic-source.c-13.aws.neon.tech")
    target_identity = dict(oid=restored_oid, database=restored, project="synthetic-recovery",
                           branch="br-synthetic-recovery", host="ep-synthetic-recovery.c-13.aws.neon.tech")
    approval = dict(version=1, phase="rotate", target=target_identity, source=source_identity,
                    permitEpoch=permit, proofGeneration=proof, checkpointSha256=variables["recovery_sha"],
                    expiresAt="2099-01-01T00:00:00Z")
    def encode(review):
        raw = json.dumps(review, separators=(",", ":"))
        return raw, hashlib.sha256(raw.encode()).hexdigest()
    rotate, rotation_sha = encode(approval)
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
    approval.update(phase="reconcile", permitEpoch=next_permit, proofGeneration=next_proof,
                    deletionId=case, sourceIntentSha256=source_intent, successorIntentSha256=successor_intent,
                    successorScopeSha256=json.loads(plan)["canonicalScope"], custodySha256=custody,
                    sourceScope=source_scope, restoredScope=rollback_scope, sourceReceipt=receipt, paths=[])
    replay, replay_sha = encode(approval)
    replay_vars = restore | dict(replay_approval=replay, independent_approval_sha=replay_sha, successor_plan=plan,
                                 fresh_session="synthetic-bearer", fresh_credential="synthetic-proof", capability=nonce)
    expect(entry("VerifyReplay", True, restored, replay_vars), "outcome remains uncertain", failed=True)
    expect(entry("Reconcile", True, restored, replay_vars | {"replay_approval": replay+" "}),
           "replay scope differs", failed=True)
    expect(entry("Reconcile", True, restored, replay_vars | {"fresh_credential": "wrong"}),
           "Credential changed", failed=True)
    assert cluster.admin("SELECT count(*) FROM forum_persistence.post WHERE NOT deleted;", restored) == "1"
    expect(entry("Reconcile", True, restored, replay_vars), "FORUMS_SYNTHETIC_RECEIPT_RECONCILED")
    expect(entry("VerifyReplay", True, restored, replay_vars), "FORUMS_SYNTHETIC_REPLAY_RECEIPT_VERIFIED")
    assert cluster.admin("SELECT count(*) FROM forum_persistence.post WHERE deleted AND body IS NULL;", restored) == "1"
    assert cluster.admin("SELECT count(*) FROM public.account_deletion_pending_upload WHERE pathname='qualification/held';", restored) == "1"
    print("FORUMS_PROTECTED_QUALIFICATION_DISPOSABLE_PASSED", flush=True)


def main():
    build = ROOT / "build"
    build.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="forum-hosted-kit-", dir=build) as temporary:
        scratch = Path(temporary)
        package = scratch / "package"
        subprocess.run(["node", str(KIT / "materialize.mjs"), str(package)], check=True, cwd=ROOT)
        cluster = Cluster(scratch)
        docker("run", "-d", "--name", cluster.name, "--network", "none",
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
