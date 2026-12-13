import "server-only";
import { Pool } from "pg";
import { forumAdmission, withForumWork } from "./forums-admission";
import { createForumPersistenceApi, forumRuntimeRoutines } from "./forums-persistence-api";
import type { forumsLocalConfig } from "./forums-gate";

type Config = NonNullable<ReturnType<typeof forumsLocalConfig>>;
const routines = Object.entries(forumRuntimeRoutines).map(([name, args]) => `forum_fixture.${name}(${args})`);

async function attest(pool: Pool, database: string, role: string, schema: string, entryPoints: string[]) {
  const { rows: [result] } = await pool.query<{ qualified: boolean }>(`
    WITH allowed AS (SELECT to_regprocedure(signature) AS oid FROM unnest($3::text[]) AS signature)
    SELECT r.rolname = $1 AND current_user = session_user AND current_database() = $2
      AND inet_server_addr() IS NOT NULL
      AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolinherit OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)
      AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid OR roleid = r.oid)
      AND n.nspowner <> r.oid AND NOT owner.rolcanlogin
      AND NOT has_schema_privilege(r.oid, n.oid, 'CREATE')
      AND NOT has_schema_privilege(r.oid, 'public', 'CREATE')
      AND NOT has_database_privilege(r.oid, current_database(), 'CREATE,TEMP')
      AND NOT EXISTS (
        SELECT FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
        WHERE s.nspname IN ('forum_fixture', 'forum_admission', 'public') AND CASE
          WHEN c.relkind = 'S' THEN has_sequence_privilege(r.oid, c.oid, 'USAGE,SELECT,UPDATE')
          WHEN c.relkind IN ('r','p','v','m','f') THEN
            has_table_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
            OR has_any_column_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
          ELSE false END)
      AND NOT EXISTS (
        SELECT FROM allowed a LEFT JOIN pg_proc p ON p.oid = a.oid
        WHERE p.oid IS NULL OR p.proowner <> n.nspowner OR NOT p.prosecdef
          OR NOT coalesce(p.proconfig @> ARRAY['search_path=pg_catalog, ' || $4::text || ', pg_temp'], false)
          OR NOT has_function_privilege(r.oid, p.oid, 'EXECUTE'))
      AND NOT has_schema_privilege(r.oid, CASE WHEN $4='forum_fixture' THEN 'forum_admission' ELSE 'forum_fixture' END, 'USAGE')
      AND NOT EXISTS (
        SELECT FROM pg_proc p WHERE p.pronamespace = n.oid AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
          AND NOT EXISTS (SELECT FROM allowed a WHERE a.oid = p.oid)) AS qualified
    FROM pg_roles r JOIN pg_namespace n ON n.nspname = $4
    JOIN pg_roles owner ON owner.oid = n.nspowner
    WHERE r.rolname = session_user`, [role, database, entryPoints, schema]);
  if (!result?.qualified) throw new Error("Forum LOGIN unavailable.");
}

async function qualify(config: Config) {
  const pool = new Pool({ connectionString: config.connectionString, max: 5,
    connectionTimeoutMillis: 3000, statement_timeout: 5000,
    idle_in_transaction_session_timeout: 5000, query_timeout: 6000 });
  const admission = new Pool({ connectionString: config.admissionConnectionString, max: 4,
    connectionTimeoutMillis: 250, statement_timeout: 200, lock_timeout: 150, query_timeout: 250 });
  // Socket failures surface as unavailable requests without recording connection details.
  pool.on("error", () => {});
  admission.on("error", () => {});
  try {
    await attest(pool, config.database, config.role, "forum_fixture", routines);
    await attest(admission, config.database, config.admissionRole, "forum_admission", ["forum_admission.reserve(text,text,text)"]);
    return createForumPersistenceApi({ pool, origin: config.origin, cursorSecret: config.secret, writes: config.writes,
      ip: () => "local",
      admit: forumAdmission(admission),
      work: (kind, query) => withForumWork(pool, kind, query),
      user: async request => {
        const { auth } = await import("./auth");
        const session = await auth.api.getSession({ headers: request.headers, query: { disableCookieCache: true, disableRefresh: true } });
        return session && { id: session.user.id, emailVerified: session.user.emailVerified, sessionId: session.session.id };
      },
    });
  } catch (error) {
    await Promise.all([pool.end(), admission.end()]);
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
