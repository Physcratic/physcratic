"""Reproduce the private Phase 6A capture and qualify 0035 in network-none Docker.

Usage: python3 scripts/forums-persistence/phase-6b/qualify-local.py <private JSONL>
Requires the repository's installed Node dependencies and postgres:18.7-alpine.
The private ledger stays in memory or in the disposable database.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import uuid

KIT = Path(__file__).resolve().parent
ROOT = KIT.parents[2]
DOCKER = ["docker", "--host=unix:///var/run/docker.sock"]
DOCKER_ENV = {k: v for k, v in os.environ.items() if k not in ("DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_TLS", "DOCKER_TLS_VERIFY", "DOCKER_CERT_PATH")}
CAPTURE_SHA = "d4a79572b30bb41d53a26657c88506ce683db0993748dbf9393972cc8fdb6590"
SQL_SHA = hashlib.sha256((KIT / "0035_forums_persistence.up.sql").read_bytes()).hexdigest()


def docker(*args, **options):
    return subprocess.run(DOCKER + list(args), env=DOCKER_ENV, check=True, text=True,
                          capture_output=True, timeout=90, **options).stdout


def quote(value):
    return "'" + value.replace("'", "''") + "'"


class Cluster:
    def __init__(self, scratch):
        self.name = "forums-6b-" + uuid.uuid4().hex[:12]
        self.scratch = scratch

    def admin(self, sql, db="postgres"):
        return docker("exec", "-i", "-u", "postgres", self.name, "psql", "-XqAtv", "ON_ERROR_STOP=1",
                      "-d", db, "-f", "-", input=sql).strip()

    def run(self, login, password, db, sql, variables=None, fenced=False, other_backend=False):
        # Keep the same psql backend through the control-lane connection fence.
        # No waiting connections may be smuggled in after the readiness marker.
        cmd = DOCKER + ["exec", "-i", "-e", "PGPASSWORD=" + password, self.name, "psql", "-XqAtwv",
                        "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-U", login, "-d", db]
        for key, value in (variables or {}).items():
            cmd.extend(["-v", f"{key}={value}"])
        output = self.scratch / (uuid.uuid4().hex + ".log")
        peer = None
        try:
            if other_backend:
                peer = subprocess.Popen(cmd + ["-c", "SELECT pg_sleep(90)"], env=DOCKER_ENV,
                                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            with output.open("w", encoding="utf8") as log, subprocess.Popen(
                cmd + ["-f", "-"], stdin=subprocess.PIPE, stdout=log, stderr=subprocess.STDOUT,
                env=DOCKER_ENV, text=True
            ) as process:
                try:
                    process.stdin.write("\\echo PINNED_OWNER_READY\n")
                    process.stdin.flush()
                    for _ in range(100):
                        if "PINNED_OWNER_READY" in output.read_text():
                            break
                        if process.poll() is not None:
                            return process.returncode, output.read_text()
                        time.sleep(.05)
                    else:
                        raise RuntimeError("The disposable database backend did not become ready")
                    if other_backend:
                        for _ in range(100):
                            if self.admin(f"SELECT count(*) FROM pg_stat_activity WHERE datname={quote(db)}") == "2":
                                break
                            time.sleep(.05)
                        else:
                            raise RuntimeError("The second disposable database backend did not appear")
                    if fenced:
                        self.admin(f'ALTER DATABASE "{db}" ALLOW_CONNECTIONS false;')
                    process.stdin.write(sql + "\n")
                    process.stdin.close()
                    code = process.wait(timeout=45)
                    return code, output.read_text()
                finally:
                    if process.poll() is None:
                        process.kill()
        finally:
            if peer:
                self.admin(f"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname={quote(db)} AND query LIKE 'SELECT pg_sleep(90)%';")
                peer.wait(timeout=10)
            if fenced:
                self.admin(f'ALTER DATABASE "{db}" ALLOW_CONNECTIONS true;')


def reproducible_predecessor(capture, cluster):
    ledger, _, _ = capture
    bootstrap = subprocess.check_output(
        ["node", "--input-type=module", "-e",
         'import { fixtureDDL } from "./scripts/authoring-release-production/package/test-fixture.mjs"; '
         'console.log(fixtureDDL().join(";\\n") + ";")'],
        cwd=ROOT, text=True)
    sql = ["SET ROLE neondb_owner; SET search_path=public,pg_catalog;", bootstrap]
    for row in ledger["rows"]:
        assert re.fullmatch(r"\d{4}_[a-z0-9_]+", row["id"])
        migration = (ROOT / "migrations" / (row["id"] + ".up.sql")).read_bytes()
        assert hashlib.sha256(migration).hexdigest() == row["sha256"], row["id"]
        source = migration.decode()
        sql.append(source if re.search(r"^BEGIN;$", source, re.M) else "BEGIN;\n" + source + "\nCOMMIT;")
    sql.append("CREATE TABLE public.physcratic_production_migrations(id text PRIMARY KEY,sha256 text,source_commit text,applied_by text,applied_at timestamptz,result text);")
    for row in ledger["rows"]:
        columns = ("id", "sha256", "source_commit", "applied_by", "applied_at", "result")
        sql.append("INSERT INTO public.physcratic_production_migrations VALUES (" +
                   ",".join(quote(row[k]) for k in columns) + ");")
    sql.append("GRANT EXECUTE ON FUNCTION public.account_deletion_execute(text,text,text,text) TO physcratic_account_eraser;")
    cluster.admin("\n".join(sql), "neondb")
    status, result = cluster.run("neondb_owner", "synthetic-owner-only", "neondb",
                                 (KIT.parent / "phase-6a" / "phase-6-ledger-readonly.sql").read_text(),
                                 {"database": "neondb", "login": "neondb_owner", "version": "180007",
                                  "ledger": "physcratic_production_migrations"})
    assert not status
    assert list(map(json.loads, result.splitlines()[1:])) == capture
    print("29 LEDGER ROWS, 7 ROUTINES AND CANONICAL TRIGGER REPRODUCED", flush=True)


def lifecycle(cluster):
    variables = dict(database_oid=cluster.admin("SELECT oid FROM pg_database WHERE datname='neondb';"),
                     migration_sha=SQL_SHA, source_commit="1"*40, plan_sha="2"*64, recovery_sha="3"*64,
                     number_approval="synthetic-only", window_starts="2020-01-01 UTC", window_ends="2099-01-01 UTC")
    install = r"\i /tmp/forums-6b/Install.sql"
    verify = r"\i /tmp/forums-6b/Verify.sql"

    def owner(sql, fenced=False, other_backend=False):
        return cluster.run("neondb_owner", "synthetic-owner-only", "neondb",
                           sql, variables, fenced, other_backend)

    def expect(outcome, expected, *, failed=False):
        code, output = outcome
        assert (code != 0) == failed and expected in output, output
        if failed:
            assert "FORUMS_0035_SCHEMA_ONLY_VERIFIED" not in output, output
        print(expected, flush=True)

    expect(owner("BEGIN;\n" + install), "idle psql connection", failed=True)
    expect(owner(install), "verified exclusive database fence", failed=True)
    expect(owner(install, True, True), "verified exclusive database fence", failed=True)
    expect(owner(r"\i /tmp/forums-6b-failing/Install.sql", True), "catalogue digest differs", failed=True)
    assert cluster.admin("""SELECT to_regnamespace('forum_persistence') IS NULL AND
       to_regrole('physcratic_forums_owner') IS NULL AND
       (SELECT count(*)=29 FROM public.physcratic_production_migrations);""", "neondb") == "t"
    expect(owner(install, True), "FORUMS_0035_SCHEMA_ONLY_COMMITTED")
    expect(owner(verify), "FORUMS_0035_SCHEMA_ONLY_VERIFIED")
    ledger = "public.physcratic_production_migrations"
    pk = "physcratic_production_migrations_pkey"
    current = "0035_forums_persistence"
    conflict = "0035_conflicting_receipt"

    def admin(sql):
        return cluster.admin(sql, "neondb")

    admin(f"""INSERT INTO {ledger}
       SELECT '{conflict}',repeat('d',64),source_commit,applied_by,applied_at,result
       FROM {ledger} WHERE id='{current}';""")
    expect(owner(verify), "installation receipt differs or conflicts", failed=True)
    admin(f"DELETE FROM {ledger} WHERE id='{conflict}';")
    admin(f"UPDATE {ledger} SET sha256=repeat('d',64) WHERE id='{current}';")
    expect(owner(verify), "installation receipt differs or conflicts", failed=True)
    admin(f"UPDATE {ledger} SET sha256='{SQL_SHA}' WHERE id='{current}';")
    admin(f"ALTER TABLE {ledger} DROP CONSTRAINT {pk}; CREATE UNIQUE INDEX ledger_index_only ON {ledger}(id);")
    expect(owner(verify), "migration ledger uniqueness differs", failed=True)
    admin(f"""DROP INDEX public.ledger_index_only;
       INSERT INTO {ledger}
       SELECT id,repeat('d',64),source_commit,applied_by,applied_at,result FROM {ledger} WHERE id='{current}';""")
    expect(owner(verify), "migration ledger uniqueness differs", failed=True)
    admin(f"""DELETE FROM {ledger} WHERE id='{current}' AND sha256=repeat('d',64);
       ALTER TABLE {ledger} ADD PRIMARY KEY(id,sha256);""")
    expect(owner(verify), "migration ledger uniqueness differs", failed=True)
    admin(f"ALTER TABLE {ledger} DROP CONSTRAINT {pk}, ADD PRIMARY KEY(id) DEFERRABLE;")
    expect(owner(verify), "migration ledger uniqueness differs", failed=True)
    admin(f"ALTER TABLE {ledger} DROP CONSTRAINT {pk}, ADD PRIMARY KEY(id);")
    admin(f"CREATE TABLE public.ledger_child () INHERITS ({ledger});")
    expect(owner(verify), "migration ledger uniqueness differs", failed=True)
    admin("DROP TABLE public.ledger_child;")
    expect(owner(verify), "FORUMS_0035_SCHEMA_ONLY_VERIFIED")

    for flag in ("internal_enabled", "external_enabled"):
        admin(f"UPDATE forum_persistence.medal_publication SET {flag}=true;")
        expect(owner(verify), "schema-only exposure is not off", failed=True)
        admin(f"UPDATE forum_persistence.medal_publication SET {flag}=false;")
    for singleton in ("medal_publication", "proof_generation"):
        admin(f"DELETE FROM forum_persistence.{singleton};")
        expect(owner(verify), "schema-only exposure is not off", failed=True)
        admin(f"INSERT INTO forum_persistence.{singleton} DEFAULT VALUES;")
    admin("""INSERT INTO forum_persistence.authorization_proof
      SELECT decode(repeat('1',64),'hex'),'__physcratic_deleted_principal_v1__','synthetic',
        decode(repeat('2',64),'hex'),'synthetic',decode(repeat('3',64),'hex'),'physcratic_runtime_app',
        (SELECT oid FROM pg_database WHERE datname=current_database()),pg_backend_pid(),
        pg_current_xact_id(),generation,now()+interval '1 minute'
      FROM forum_persistence.proof_generation;""")
    expect(owner(verify), "schema-only exposure is not off", failed=True)
    admin("DELETE FROM forum_persistence.authorization_proof;")
    expect(owner(verify), "FORUMS_0035_SCHEMA_ONLY_VERIFIED")

    expect(owner("SELECT * FROM forum_persistence.medal_publication;"), "permission denied", failed=True)
    expect(owner("SET ROLE physcratic_forums_owner;"), "permission denied", failed=True)
    audit = "forum_canonical_bridge.schema_only_exposure_off()"
    expect(cluster.run("physcratic_runtime_app", "synthetic-runtime-only", "neondb", f"SELECT {audit};"),
           "permission denied", failed=True)
    admin(f"""GRANT USAGE ON SCHEMA forum_canonical_bridge TO physcratic_runtime_app;
       GRANT EXECUTE ON FUNCTION {audit} TO physcratic_runtime_app;""")
    code, output = cluster.run("physcratic_runtime_app", "synthetic-runtime-only", "neondb", f"SELECT {audit};")
    assert not code and output.splitlines()[-1] == "f", output
    expect(owner(verify), "role membership or access differs", failed=True)
    admin(f"""REVOKE EXECUTE ON FUNCTION {audit} FROM physcratic_runtime_app;
       REVOKE USAGE ON SCHEMA forum_canonical_bridge FROM physcratic_runtime_app;""")

    cluster.admin("ALTER TABLE forum_persistence.quota ADD COLUMN unexpected_drift text;", "neondb")
    expect(owner(verify), "installed catalogue differs", failed=True)
    cluster.admin("ALTER TABLE forum_persistence.quota DROP COLUMN unexpected_drift;", "neondb")
    expect(owner(install, True), "predecessor ledger, canonical routine or user-delete trigger differs", failed=True)
    cluster.admin("GRANT EXECUTE ON FUNCTION forum_persistence.feed(text,text,integer,integer,timestamptz,uuid) TO physcratic_runtime_app;", "neondb")
    expect(owner(verify), "role membership or access differs", failed=True)
    cluster.admin("REVOKE EXECUTE ON FUNCTION forum_persistence.feed(text,text,integer,integer,timestamptz,uuid) FROM physcratic_runtime_app;", "neondb")
    expect(owner(verify), "FORUMS_0035_SCHEMA_ONLY_VERIFIED")
    expect(cluster.run("physcratic_runtime_app", "synthetic-runtime-only", "neondb",
                       "SELECT * FROM forum_persistence.post;"), "permission denied", failed=True)
    assert "FORUMS_0035_INSTALLED_ERASURE_VERIFIED" in cluster.admin((KIT / "qualify-erasure.sql").read_text(), "neondb")
    print("FORUMS_0035_INSTALLED_ERASURE_VERIFIED", flush=True)


def verify_quarantined_copy(cluster):
    cluster.admin("""
     INSERT INTO public.account_deletion_policy VALUES(true,true,'Synthetic erasure','Synthetic basis','Synthetic operator',
      'Synthetic access','Synthetic review','Synthetic disposal',interval '1 day',interval '1 day',
      interval '1 hour',interval '1 day','TEST-ONLY',clock_timestamp());
     INSERT INTO public.account_deletion_pending_upload(provider,pathname) VALUES ('author','restored/hold');
     INSERT INTO public.account_deletion_receipt_store(nonce,actor_tag,expires_at)
      VALUES (repeat('1',64),'synthetic',now()+interval '1 day');
     INSERT INTO public.account_deletion_outbox(deletion_id,provider,pathname)
      SELECT id,'author','restored/pending' FROM public.account_deletion_receipt_store;
     INSERT INTO public."user"(id,name,email,"emailVerified","createdAt","updatedAt")
      VALUES ('forum-recovery-retained','Synthetic retained','retained@example.invalid',true,now(),now());
     WITH review AS (SELECT jsonb_build_object('state','visible','policyVersion','community-text-v3','codes','[]'::jsonb,
       'digest',repeat(encode(sha256(convert_to('retained','UTF8')),'hex'),2)) AS r)
      SELECT forum_persistence.create_post('forum-recovery-retained',gen_random_uuid(),'physics','retained','retained',r,'local') FROM review;
     WITH review AS (SELECT jsonb_build_object('state','visible','policyVersion','community-text-v3','codes','[]'::jsonb,
       'digest',encode(sha256(convert_to('retained','UTF8')),'hex')) AS r)
      SELECT forum_persistence.create_reply('forum-recovery-retained',gen_random_uuid(),p.id,NULL,'retained',r,'local')
      FROM review CROSS JOIN forum_persistence.post p;
     """, "neondb")
    state = """
      SELECT p.permit_epoch,g.generation,
       (SELECT count(*) FROM public.account_deletion_pending_upload),
       (SELECT count(*) FROM public.account_deletion_outbox WHERE state='pending')
      FROM public.account_deletion_policy p CROSS JOIN forum_persistence.proof_generation g;
    """
    before = cluster.admin(state, "neondb").split("|")
    target = "forum_6b_isolated_restore"
    cluster.admin(f"""
     CREATE DATABASE {target} WITH TEMPLATE neondb OWNER neondb_owner ALLOW_CONNECTIONS false;
     REVOKE CONNECT ON DATABASE {target} FROM PUBLIC;
     GRANT CONNECT ON DATABASE {target} TO neondb_owner;
     ALTER DATABASE {target} ALLOW_CONNECTIONS true;
     GRANT physcratic_forums_owner TO neondb_owner WITH INHERIT FALSE, SET TRUE;
    """)
    status, output = cluster.run("physcratic_runtime_app", "synthetic-runtime-only", target, "SELECT 1;")
    assert status and "permission denied for database" in output
    assert cluster.admin("SELECT public_children FROM forum_persistence.post;", target) == "1"
    cluster.admin("UPDATE forum_persistence.post SET public_children=0;", target)
    assert cluster.admin("SELECT forum_persistence.verify_forum_visibility();", target) == "f"
    fenced_commands = """
     BEGIN;
     SET LOCAL ROLE physcratic_forums_owner;
     SELECT forum_persistence.fence_restored_forums();
     SELECT forum_persistence.repair_forum_visibility();
     SELECT forum_persistence.verify_forum_visibility();
     COMMIT;
    """
    status, output = cluster.run("neondb_owner", "synthetic-owner-only", target, fenced_commands)
    assert status and "Exclusive Forum database fence required" in output
    assert cluster.admin(state, target).split("|") == before
    status, output = cluster.run("neondb_owner", "synthetic-owner-only", target, fenced_commands, fenced=True)
    assert not status and output.splitlines()[-1] == "t", output
    after = cluster.admin(state, target).split("|")
    assert after[0] != before[0] and after[1] != before[1] and after[2:] == before[2:] == ["1", "1"]
    assert cluster.admin(state, "neondb").split("|") == before
    assert cluster.admin("SELECT public_children FROM forum_persistence.post;", target) == "1"
    print("ISOLATED RECOVERY COPY ROTATED BOTH EPOCHS, REPAIRED VISIBILITY AND PRESERVED OBLIGATIONS", flush=True)


def main():
    raw = Path(sys.argv[1]).read_bytes()
    assert hashlib.sha256(raw).hexdigest() == CAPTURE_SHA
    capture = list(map(json.loads, raw.splitlines()))
    build = ROOT / "build"
    build.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="forums-6b-", dir=build) as directory:
        cluster = Cluster(Path(directory))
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
            cluster.admin("""
             CREATE ROLE neondb_owner LOGIN CREATEROLE PASSWORD 'synthetic-owner-only';
             CREATE ROLE physcratic_runtime_app LOGIN NOINHERIT PASSWORD 'synthetic-runtime-only';
             CREATE ROLE physcratic_account_eraser LOGIN NOINHERIT;
             CREATE DATABASE neondb OWNER neondb_owner;
            """)
            docker("cp", str(KIT), cluster.name + ":/tmp/forums-6b")
            docker("exec", cluster.name, "cp", "-r", "/tmp/forums-6b", "/tmp/forums-6b-failing")
            docker("exec", cluster.name, "sed", "-i", r"s/^\\set schema_sha .*/\\set schema_sha invalid-pin/",
                   "/tmp/forums-6b-failing/pins.sql")
            reproducible_predecessor(capture, cluster)
            lifecycle(cluster)
            verify_quarantined_copy(cluster)
        finally:
            docker("rm", "-fv", cluster.name)


if __name__ == "__main__":
    main()
