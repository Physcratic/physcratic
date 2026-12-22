import "server-only";
import { Client, Pool } from "pg";
import { forumAccountAdmission, forumAdmission, withForumWork } from "./forums-admission";
import { forumAuthorization } from "./forums-authority";
import { createForumPersistenceApi, forumRuntimeRoutines } from "./forums-persistence-api";
import { trustedCommentIp } from "./community/comments-ip";
import type { forumsPersistentConfig } from "./forums-gate";

type Config = NonNullable<ReturnType<typeof forumsPersistentConfig>>;

export async function attestForumLogin(connectionString: string, database: string, role: string, schema: string, entryPoints: string[],
  databaseOid?: string, statementBudget?: number) {
  // Startup uses a short-lived backend and a bounded read-only snapshot. The
  // connection never enters the admission or proof pools.
  const startup = new Client({ connectionString, connectionTimeoutMillis: 2000, query_timeout: 3000 });
  startup.on("error", () => {});
  try {
    await startup.connect();
    await startup.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    if (statementBudget !== undefined) {
      const { rows: [budget] } = await startup.query<{ milliseconds: number }>(
        "SELECT setting::int AS milliseconds FROM pg_settings WHERE name='statement_timeout' AND unit='ms'",
      );
      if (!budget || budget.milliseconds < 1 || budget.milliseconds > statementBudget)
        throw new Error("Forum LOGIN execution budget differs.");
    }
    await startup.query("SET LOCAL statement_timeout='2s'; SET LOCAL lock_timeout='150ms'; SET LOCAL search_path=pg_catalog,pg_temp");
    const { rows: [result] } = await startup.query<{ qualified: boolean }>(`
    WITH allowed AS MATERIALIZED (SELECT to_regprocedure(signature) AS oid FROM unnest($3::text[]) AS signature),
    zones AS MATERIALIZED (
      SELECT oid,nspname FROM pg_namespace
      WHERE nspname IN ('forum_fixture','forum_persistence','forum_admission','forum_canonical_bridge','public')
    ), protected_relations AS MATERIALIZED (
      SELECT c.oid,c.relkind FROM zones z JOIN pg_class c ON c.relnamespace=z.oid
      WHERE c.relkind IN ('S','r','p','v','m','f')
    ), protected_routines AS MATERIALIZED (
      SELECT p.oid FROM zones z JOIN pg_proc p ON p.pronamespace=z.oid
      WHERE z.nspname<>'public' OR p.proname IN ('account_deletion_execute','account_deletion_execute_exception',
        'account_deletion_execute_core','account_deletion_fence_restored_permits')
    )
    SELECT r.rolname = $1 AND current_user = session_user AND current_database() = $2
      AND r.rolname = session_user
      AND inet_server_addr() IS NOT NULL
      AND ($5::text IS NULL OR (SELECT oid::text FROM pg_database WHERE datname=current_database())=$5)
      AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolinherit OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)
      AND NOT EXISTS (SELECT FROM pg_auth_members m WHERE m.member = r.oid OR
        (m.roleid = r.oid AND NOT ($5::text IS NOT NULL AND m.member=to_regrole('neondb_owner')
          AND m.grantor=10 AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option)))
      AND n.nspowner <> r.oid AND NOT owner.rolcanlogin
      AND NOT has_schema_privilege(r.oid, n.oid, 'CREATE')
      AND NOT has_schema_privilege(r.oid, 'public', 'CREATE')
      AND NOT has_database_privilege(r.oid, current_database(), 'CREATE,TEMP')
      AND NOT EXISTS (
        SELECT FROM protected_relations c WHERE CASE
          WHEN c.relkind = 'S' THEN has_sequence_privilege(r.oid, c.oid, 'USAGE,SELECT,UPDATE')
          ELSE
            has_table_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
            OR has_any_column_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES') END)
      AND NOT EXISTS (
        SELECT FROM allowed a LEFT JOIN pg_proc p ON p.oid = a.oid
        WHERE p.oid IS NULL OR p.proowner <> n.nspowner OR NOT p.prosecdef
          OR NOT coalesce(p.proconfig @> ARRAY['search_path=pg_catalog, ' || $4::text || ', pg_temp'], false)
          OR NOT has_function_privilege(r.oid, p.oid, 'EXECUTE'))
      AND NOT EXISTS (
        SELECT FROM pg_namespace s WHERE s.oid<>n.oid
          AND s.nspname IN ('forum_fixture','forum_persistence','forum_admission','forum_canonical_bridge')
          AND has_schema_privilege(r.oid,s.oid,'USAGE,CREATE'))
      AND NOT EXISTS (
        SELECT FROM protected_routines p WHERE has_function_privilege(r.oid,p.oid,'EXECUTE')
          AND NOT EXISTS (SELECT FROM allowed a WHERE a.oid = p.oid)) AS qualified
    FROM pg_roles r JOIN pg_namespace n ON n.nspname = $4
    JOIN pg_roles owner ON owner.oid = n.nspowner
    WHERE r.rolname = $1`, [role, database, entryPoints, schema, databaseOid ?? null]);
    if (!result?.qualified) throw new Error("Forum LOGIN unavailable.");
    await startup.query("ROLLBACK");
  } finally {
    // Closing also rolls back after refusal, cancellation or connection loss.
    await startup.end();
  }
}

async function qualify(config: Config) {
  const schema = config.schema;
  const hosted = Boolean(config.databaseOid);
  const runtimePool = (url: string, max: number) => new Pool({ connectionString: url, max,
    connectionTimeoutMillis: 3000, query_timeout: 6000,
    ...(hosted ? {} : { statement_timeout: 5000, idle_in_transaction_session_timeout: 5000 }) });
  const pool = runtimePool(config.reader.url, 3);
  const member = runtimePool(config.member.url, 2);
  const staff = runtimePool(config.staff.url, 2);
  const issuer = new Pool({ connectionString: config.issuer.url, max: 3,
    connectionTimeoutMillis: 250, query_timeout: 500, ...(hosted ? {} : { statement_timeout: 350, lock_timeout: 150 }) });
  const admission = new Pool({ connectionString: config.admission.url, max: 4,
    connectionTimeoutMillis: 250, query_timeout: 250, ...(hosted ? {} : { statement_timeout: 200, lock_timeout: 150 }) });
  const reads = (["feed", "thread", "replies"] as const).map(name => `${schema}.${name}(${forumRuntimeRoutines[name]})`);
  const consume = [`${schema}.use_forum_proof(bytea,text,jsonb)`, `${schema}.forum_proof_context(text,jsonb)`];
  const pools = [pool, member, staff, issuer, admission];
  // Socket failures surface as unavailable requests without recording connection details.
  for (const entry of pools) entry.on("error", () => {});
  try {
    const attest = (binding: Config["reader"], routeSchema: string, routines: string[], budget: number) =>
      attestForumLogin(binding.url, config.database, binding.role, routeSchema, routines, config.databaseOid, hosted ? budget : undefined);
    // A cold process opens one qualifier at a time even when many requests arrive.
    await attest(config.reader, schema, reads, 5000);
    await attest(config.member, schema, consume, 5000);
    await attest(config.staff, schema, consume, 5000);
    await attest(config.issuer, schema, [`${schema}.issue_forum_proof(text,bytea,bytea,integer,xid8,text,jsonb)`], 350);
    await attest(config.admission, "forum_admission",
      ["forum_admission.reserve_network(text,text)", "forum_admission.reserve_account(text,text,bytea)"], 200);
    if (hosted) {
      const { pool: authPool } = await import("./db");
      const { rows: [identity] } = await authPool.query<{ qualified: boolean }>(`
        SELECT session_user=$1 AND current_user=session_user AND current_database()=$2
          AND (SELECT oid::text FROM pg_database WHERE datname=current_database())=$3
          AND extract(epoch FROM current_setting('statement_timeout')::interval)*1000 BETWEEN 1 AND 5000
          AND NOT EXISTS(SELECT FROM pg_namespace n WHERE n.nspname IN ('forum_persistence','forum_admission','forum_canonical_bridge')
            AND has_schema_privilege(n.oid,'USAGE,CREATE')) AS qualified
      `, [config.auth.role, config.database, config.databaseOid]);
      if (!identity?.qualified) throw new Error("Forum authentication LOGIN unavailable.");
    }
    return createForumPersistenceApi({ pool, schema, origin: config.origin, cursorSecret: config.secret, writes: config.writes,
      ip: hosted ? trustedCommentIp : () => "local",
      admit: forumAdmission(admission, true), admitAccount: forumAccountAdmission(admission),
      work: (kind, query) => withForumWork(pool, kind, query),
      authorize: forumAuthorization(issuer, member, staff, schema),
      user: async request => {
        const { auth } = await import("./auth");
        const session = await auth.api.getSession({ headers: request.headers, query: { disableCookieCache: true, disableRefresh: true } });
        return session && { id: session.user.id, emailVerified: session.user.emailVerified, sessionId: session.session.id, sessionToken: session.session.token };
      },
    });
  } catch (error) {
    await Promise.all(pools.map(entry => entry.end()));
    throw error;
  }
}

let api: ReturnType<typeof qualify> | undefined;
let inFlight = 0;

export async function serveLocalForum(config: Config, request: Request) {
  if (inFlight >= 12) return Response.json({ error: "Too many forum requests. Try again shortly." }, {
    status: 429, headers: { "Cache-Control": "private, no-store", Vary: "Cookie", "Retry-After": "1" },
  });
  inFlight++;
  const pending = api ??= qualify(config);
  try {
    return await (await pending)(request);
  } catch {
    if (api === pending) api = undefined;
    return Response.json({ error: "Forums are unavailable. Try again." }, {
      status: 503, headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
    });
  } finally {
    inFlight--;
  }
}
