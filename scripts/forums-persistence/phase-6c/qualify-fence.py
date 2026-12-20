"""Qualify the read-only fence inspector using disposable PostgreSQL 18.7."""
import hashlib
from pathlib import Path
import re
import runpy
import subprocess
import tempfile
import time

KIT = Path(__file__).resolve().parent
ROOT = KIT.parents[2]
FIXTURE = runpy.run_path(str(KIT.parent / "phase-6b" / "qualify-local.py"))
cluster_type = FIXTURE["Cluster"]
docker = FIXTURE["docker"]
SOURCE = "forum6c_source"
TARGET = "forum6c_restore"
OPERATOR = "forum6c_operator"
OWNER_PASSWORD = "synthetic-fence-owner-only"


def prepare_source(cluster):
    cluster.admin(f"""
        CREATE ROLE {OPERATOR} LOGIN NOINHERIT PASSWORD '{OWNER_PASSWORD}';
        CREATE ROLE forum6c_runtime LOGIN PASSWORD 'synthetic-fence-runtime-only';
        CREATE ROLE forum6c_group NOLOGIN;
        GRANT forum6c_group TO forum6c_runtime;
        CREATE DATABASE {SOURCE} OWNER {OPERATOR};
        REVOKE CONNECT ON DATABASE {SOURCE} FROM PUBLIC;
    """)
    bootstrap = subprocess.check_output(
        ["node", "--input-type=module", "-e",
         'import { fixtureDDL } from "./scripts/authoring-release-production/package/test-fixture.mjs"; '
         'console.log(fixtureDDL().join(";\\n") + ";")'],
        cwd=ROOT, text=True)
    source_commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    assert re.fullmatch(r"[a-f0-9]{40}", source_commit)
    sql = [f"SET ROLE {OPERATOR}; SET search_path=public,pg_catalog;", bootstrap, """
        CREATE TABLE public.physcratic_integration_migrations (
            id text PRIMARY KEY, sha256 text NOT NULL, source_commit text NOT NULL,
            applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
            applied_by text NOT NULL DEFAULT current_user, result text NOT NULL CHECK(result='verified')
        );
    """]
    entries = (KIT / "SYNTHETIC_PREDECESSORS_SHA256SUMS").read_text().splitlines()
    assert len(entries) == 29
    for line in entries:
        sha, path = line.split("  ", 1)
        assert re.fullmatch(r"migrations/\d{4}_[a-z0-9_]+\.up\.sql", path)
        raw = (ROOT / path).read_bytes()
        assert hashlib.sha256(raw).hexdigest() == sha
        body = raw.decode()
        if re.search(r"^BEGIN;$", body, re.M):
            assert len(re.findall(r"^BEGIN;$", body, re.M)) == 1
            assert len(re.findall(r"^COMMIT;$", body, re.M)) == 1
            body = re.sub(r"^(BEGIN|COMMIT);$", "", body, flags=re.M)
        migration = Path(path).name.removesuffix(".up.sql")
        sql.extend(["BEGIN;", body, f"""
          INSERT INTO public.physcratic_integration_migrations(id,sha256,source_commit,result)
          VALUES ('{migration}','{sha}','{source_commit}','verified');
        """, "COMMIT;"])
    cluster.admin("\n".join(sql), SOURCE)
    state = cluster.admin(f"""
        SELECT count(*)=29 AND bool_and(applied_by='{OPERATOR}' AND source_commit='{source_commit}')
            AND to_regprocedure('public.account_deletion_execute_exception(uuid,text,text)') IS NOT NULL
            AND to_regnamespace('forum_persistence') IS NULL
        FROM public.physcratic_integration_migrations;
    """, SOURCE)
    assert state == "t"
    print("FORUMS_6C_SYNTHETIC_PREDECESSOR_READY", flush=True)


def qualify(cluster):
    prepare_source(cluster)
    cluster.admin(f"CREATE DATABASE {TARGET} TEMPLATE {SOURCE} OWNER {OPERATOR} ALLOW_CONNECTIONS false;")
    docker("cp", str(KIT.parent), cluster.name + ":/tmp/forums-persistence")
    oid = cluster.admin(f"SELECT oid FROM pg_database WHERE datname='{TARGET}';")

    def inspect(mode, *, target_oid=oid, fenced=False, other_backend=False):
        db, login, password = (
            ("postgres", "postgres", "synthetic-bootstrap-only")
            if mode == "control" else (TARGET, OPERATOR, OWNER_PASSWORD)
        )
        args = dict(inspection_db=db, inspection_login=login, version="180007", mode=mode,
                    target_db=TARGET, target_oid=target_oid, target_owner=OPERATOR)
        sql = r"\i /tmp/forums-persistence/phase-6c/inspect-fence.readonly.sql"
        return cluster.run(login, password, db, sql, args, fenced, other_backend)

    def expect(result, marker, *, failed=False):
        code, output = result
        assert (code != 0) == failed and marker in output, output
        if failed:
            assert "FORUMS_6C_DATABASE_FENCE_VERIFIED" not in output, output

    expect(inspect("control"), "fence or restore CONNECT policy is incomplete", failed=True)
    cluster.admin(f"REVOKE CONNECT ON DATABASE {TARGET} FROM PUBLIC;")
    expect(inspect("control"), "FORUMS_6C_DATABASE_FENCE_VERIFIED")
    expect(inspect("control", target_oid="0"), "fence inspection target differs", failed=True)
    cluster.admin(f"GRANT CONNECT ON DATABASE {TARGET} TO forum6c_group;")
    expect(inspect("control"), '"outside_owner_connect_logins": 1', failed=True)
    cluster.admin(f"REVOKE CONNECT ON DATABASE {TARGET} FROM forum6c_group;")

    def runtime():
        return cluster.run("forum6c_runtime", "synthetic-fence-runtime-only", TARGET, "SELECT 1;")

    expect(runtime(), "not currently accepting connections", failed=True)
    cluster.admin(f"ALTER DATABASE {TARGET} ALLOW_CONNECTIONS true;")
    expect(runtime(), "permission denied for database", failed=True)
    expect(inspect("control"), "fence or restore CONNECT policy is incomplete", failed=True)
    expect(inspect("pinned"), "fence or restore CONNECT policy is incomplete", failed=True)
    expect(inspect("pinned", fenced=True, other_backend=True), '"other_backends": 1', failed=True)
    expect(inspect("pinned", fenced=True), "FORUMS_6C_DATABASE_FENCE_VERIFIED")

    code, output = cluster.run(OPERATOR, OWNER_PASSWORD, TARGET,
                               "BEGIN; SELECT pg_current_xact_id(); PREPARE TRANSACTION 'forums_6c_fixture';")
    assert not code, output
    expect(inspect("pinned", fenced=True), '"prepared_transactions": 1', failed=True)
    cluster.admin("ROLLBACK PREPARED 'forums_6c_fixture';", TARGET)
    expect(inspect("pinned", fenced=True), "FORUMS_6C_DATABASE_FENCE_VERIFIED")
    print("FORUMS_6C_FENCE_QUALIFIED", flush=True)


def main():
    scratch = ROOT / "build"
    scratch.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="forums-6c-fence-", dir=scratch) as path:
        cluster = cluster_type(Path(path))
        docker("run", "-d", "--name", cluster.name, "--network", "none",
               "-e", "POSTGRES_PASSWORD=synthetic-bootstrap-only",
               "postgres:18.7-alpine", "-c", "max_prepared_transactions=4")
        try:
            for _ in range(60):
                try:
                    docker("exec", cluster.name, "pg_isready", "-h", "127.0.0.1")
                    break
                except subprocess.CalledProcessError:
                    time.sleep(.2)
            else:
                raise RuntimeError("Disposable PostgreSQL did not start")
            qualify(cluster)
        finally:
            docker("rm", "-fv", cluster.name)


if __name__ == "__main__":
    main()
