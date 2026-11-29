\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog, public, pg_temp;
SET LOCAL timezone = 'UTC';
SET LOCAL statement_timeout = '8s';
SET LOCAL lock_timeout = '2s';

SELECT current_database() = 'neondb'
  AND session_user = 'neondb_owner' AND current_user = session_user
  AND (SELECT pg_get_userbyid(datdba) = session_user FROM pg_database WHERE datname = current_database())
  AND (SELECT pg_get_userbyid(nspowner) = 'pg_database_owner' FROM pg_namespace WHERE nspname = 'public')
  AND current_setting('server_version_num')::integer BETWEEN 180000 AND 189999
  AND NOT pg_is_in_recovery()
  AND to_regclass('public.physcratic_production_migrations') IS NOT NULL AS target_ok \gset
\if :target_ok
\else
\echo STOP - unexpected identity, database or schema owner, PG major, recovery state, or ledger
SELECT 'unexpected inspection target'::integer;
\endif

\echo TARGET_AND_BACKEND_TLS
SELECT jsonb_build_object('database', current_database(), 'login', session_user,
  'server_version_num', current_setting('server_version_num'),
  'read_only', current_setting('transaction_read_only'),
  'backend_ssl', ssl, 'backend_tls_protocol', version)
FROM pg_stat_ssl WHERE pid = pg_backend_pid();

\echo LEDGER_0024_TO_0028
WITH expected(id, expected_sha256) AS (VALUES
  ('0024_external_medal_verification', 'd26253767fc8eb9feff4a42a04fc4c3d0f1ff15110e1db002a3742d58e6c87f9'),
  ('0025_personal_completions', 'dbbfc49d063affa7fae6373a6bc6ba8d313c211dced6ceaa0cc7aa4748182ac2'),
  ('0026_account_deletion_blockers', '3b904c1eb01fc75e5446744acc90474cdbe4aba62c6dffc95b9f7c35bfc6c78a'),
  ('0027_account_deletion_authorization', 'de7fa4287c32f05c5c636be537ff1b09fa9d8f1df50e0d881d63906479c8f0e4'),
  ('0028_account_deletion_custody', '82d90f965cdf65ee532c0ec55bee2fd4785e38ec55c4b2c91de24396a0bccea6')
), observed AS (
  SELECT id, sha256, source_commit, applied_by, applied_at, result
  FROM public.physcratic_production_migrations WHERE id ~ '^002[4-8]($|_)'
)
SELECT to_jsonb(x) FROM (
  SELECT id, expected_sha256, sha256, source_commit, applied_by, applied_at, result,
  CASE WHEN expected.id IS NULL THEN 'unexpected_id' WHEN observed.id IS NULL THEN 'absent'
    WHEN sha256 IS DISTINCT FROM expected_sha256 OR result IS DISTINCT FROM 'verified' THEN 'mismatch'
    ELSE 'checksum_and_result_match' END AS state
  FROM expected FULL JOIN observed USING (id) ORDER BY id
) x;

\echo SCHEMA_MARKERS_AND_REGISTERED_STORAGE
SELECT jsonb_build_object(
  'personal_completions', to_regclass('public.personal_problem_completion') IS NOT NULL,
  'completion_limiter', to_regclass('public.personal_completion_write_limit') IS NOT NULL,
  'pending_uploads', to_regclass('public.account_deletion_pending_upload') IS NOT NULL,
  'arm_signature', to_regprocedure('public.account_deletion_arm(uuid,text,text,text,timestamptz)') IS NOT NULL,
  'custody_fence_marker', obj_description(to_regprocedure('public.account_deletion_fence_restored_permits()'), 'pg_proc'),
  'author_paths_present', EXISTS (SELECT 1 FROM public.author_media),
  'solution_evidence_paths_present', EXISTS (SELECT 1 FROM public.solution_evidence),
  'profile_paths_present', EXISTS (SELECT 1 FROM public.community_profile_media),
  'internal_medal_paths_present', EXISTS (SELECT 1 FROM public.community_medal_claim));

\echo LOGIN_BOUNDARIES
SELECT to_jsonb(x) FROM (
  SELECT r.rolname AS login, r.rolsuper, r.rolinherit, r.rolcreaterole, r.rolcreatedb, r.rolreplication, r.rolbypassrls,
    has_database_privilege(r.oid, current_database(), 'CONNECT') AS db_connect,
    has_database_privilege(r.oid, current_database(), 'CREATE') AS db_create,
    has_schema_privilege(r.oid, 'public', 'USAGE') AS schema_usage,
    has_schema_privilege(r.oid, 'public', 'CREATE') AS schema_create,
    has_table_privilege(r.oid, 'public."user"', 'DELETE') AS can_delete_user,
    pg_has_role(r.oid, p.proowner, 'USAGE') AS inherits_eraser_owner,
    pg_has_role(r.oid, p.proowner, 'SET') AS can_set_eraser_owner
  FROM pg_roles r
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure('public.account_deletion_execute(text,text,text,text)')
  WHERE r.rolcanlogin AND r.rolname !~ '^(pg_|cloud_)'
  ORDER BY r.rolname
) x;

\echo RUNTIME_ADMINISTRATION_AND_MEMBERSHIP
SELECT to_jsonb(x) FROM (
  SELECT m.rolname AS member, g.rolname AS granted_role, pg_get_userbyid(a.grantor) AS grantor,
    a.admin_option, a.inherit_option, a.set_option
  FROM pg_auth_members a JOIN pg_roles m ON m.oid = a.member JOIN pg_roles g ON g.oid = a.roleid
  WHERE (m.rolcanlogin AND m.rolname !~ '^(pg_|cloud_)')
     OR (g.rolcanlogin AND g.rolname !~ '^(pg_|cloud_)')
  ORDER BY m.rolname, g.rolname, a.grantor
) x;
SELECT to_jsonb(x) FROM (
  SELECT r.rolname AS login_that_trips_0026_incoming_membership_guard
  FROM pg_roles r CROSS JOIN pg_roles runtime
  WHERE runtime.rolname = 'physcratic_runtime_app' AND r.oid <> runtime.oid AND r.rolcanlogin AND NOT r.rolsuper
    AND pg_has_role(r.oid, runtime.oid, 'MEMBER') ORDER BY r.rolname
) x;

\echo ERASURE_FUNCTION_PRIVILEGES
SELECT jsonb_build_object('function', format('%I(%s)', p.proname, oidvectortypes(p.proargtypes)),
  'owner', pg_get_userbyid(p.proowner), 'security_definer', p.prosecdef, 'function_settings', p.proconfig,
  'acl', coalesce((SELECT jsonb_agg(jsonb_build_array(pg_get_userbyid(a.grantor),
        CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END, a.is_grantable)
      ORDER BY a.grantee, a.grantor)
    FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a), '[]'::jsonb),
  'effective_execute', coalesce((SELECT jsonb_agg(jsonb_build_array(r.rolname,
       has_function_privilege(r.oid, p.oid, 'EXECUTE WITH GRANT OPTION')) ORDER BY r.rolname)
    FROM pg_roles r WHERE r.rolcanlogin AND r.rolname !~ '^(pg_|cloud_)'
      AND has_function_privilege(r.oid, p.oid, 'EXECUTE')), '[]'::jsonb))
FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'account\_deletion\_%'
ORDER BY p.proname, p.proargtypes;

\echo PROTECTED_TABLE_AND_COMPLETION_PRIVILEGES
SELECT jsonb_build_object('relation', c.relname, 'owner', pg_get_userbyid(c.relowner),
  'rls', c.relrowsecurity, 'force_rls', c.relforcerowsecurity,
  'table_acl', c.relacl::text,
  'column_acls', coalesce((SELECT jsonb_object_agg(a.attname, a.attacl::text)
    FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attacl IS NOT NULL), '{}'::jsonb),
  'effective_nonowner_access', coalesce((SELECT jsonb_object_agg(r.rolname, jsonb_build_array(
      has_table_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN'),
      has_any_column_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES'),
      pg_has_role(r.oid, c.relowner, 'SET')))
    FROM pg_roles r WHERE r.rolcanlogin AND r.rolname !~ '^(pg_|cloud_)' AND r.oid <> c.relowner), '{}'::jsonb))
FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p','v','m','f')
  AND (c.relname LIKE 'account\_deletion\_%' OR c.relname IN ('personal_problem_completion','personal_completion_write_limit'))
ORDER BY c.relname;

\echo RELEVANT_DEFAULT_ACLS
SELECT jsonb_build_object('owner', pg_get_userbyid(d.defaclrole),
  'schema', CASE WHEN d.defaclnamespace = 0 THEN 'global' ELSE 'public' END,
  'object_type', d.defaclobjtype, 'acl', d.defaclacl::text)
FROM pg_default_acl d WHERE d.defaclnamespace IN (0::oid, 'public'::regnamespace::oid)
  AND (d.defaclrole = session_user::regrole OR d.defaclrole IN
    (SELECT proowner FROM pg_proc WHERE oid = to_regprocedure('public.account_deletion_execute(text,text,text,text)')))
ORDER BY d.defaclrole, d.defaclnamespace, d.defaclobjtype;
ROLLBACK;
