\set ON_ERROR_STOP on
\if :apply
BEGIN;
\else
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
\endif
SET LOCAL search_path=pg_catalog,public,pg_temp;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';

SELECT current_database()=:'database' AND current_user=:'owner' AND session_user=current_user
 AND current_setting('server_version_num')='180007' AND NOT pg_is_in_recovery()
 AND EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id='0030_account_deletion_automated_custody'
   AND sha256=:'migration_sha' AND source_commit=:'source_commit' AND applied_by=current_user AND result='verified')
 AS target_ok \gset
\if :target_ok
\else
DO $$ BEGIN RAISE EXCEPTION '0030 privileges require the exact verified installation'; END $$;
\endif
WITH service_roles AS (SELECT oid,rolname,rolcanlogin,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls
 FROM pg_roles WHERE rolname IN ('physcratic_runtime_app','physcratic_account_eraser','physcratic_account_operator',
 'physcratic_account_custody','physcratic_account_file_worker'))
SELECT count(*)=5 AND NOT EXISTS (
 SELECT FROM service_roles r WHERE NOT rolcanlogin OR rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls
    OR (r.rolname IN ('physcratic_account_custody','physcratic_account_file_worker') AND rolinherit)
    OR pg_has_role(r.oid,current_user::regrole,'MEMBER') OR has_schema_privilege(r.oid,'public','CREATE')
    OR EXISTS(SELECT FROM service_roles other WHERE other.oid<>r.oid AND pg_has_role(r.oid,other.oid,'MEMBER'))
    OR EXISTS(SELECT FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p','v','m','f')
      AND (r.rolname IN ('physcratic_account_custody','physcratic_account_file_worker')
        OR c.relname LIKE 'account_deletion_%')
      AND (has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
        OR has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
    OR EXISTS(SELECT FROM pg_auth_members e WHERE r.rolname IN ('physcratic_account_custody','physcratic_account_file_worker')
      AND (e.member=r.oid OR e.roleid=r.oid) AND ((e.roleid=r.oid AND e.member=current_user::regrole
        AND e.grantor=(SELECT oid FROM pg_roles WHERE rolname='cloud_admin') AND e.admin_option AND NOT e.inherit_option AND NOT e.set_option) IS NOT TRUE))
 ) AS roles_ok
 FROM service_roles \gset
\if :roles_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected service LOGIN attribute, role path or table access'; END $$;
\endif

\if :apply
SELECT :'expect_grants'::boolean AND clock_timestamp()>=:'window_starts'::timestamptz
 AND clock_timestamp()<:'window_ends'::timestamptz AS window_ok \gset
\if :window_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Outside the approved 0030 grant window'; END $$;
\endif
SELECT pg_advisory_xact_lock(hashtextextended('physcratic:authoring:migrations:v1',0)) AS locked \gset
GRANT USAGE ON SCHEMA public TO physcratic_account_custody,physcratic_account_file_worker;
GRANT EXECUTE ON FUNCTION public.account_deletion_prepare_automatic(text,text,text,text),
 public.account_deletion_execute_automatic(text,text,text,text) TO physcratic_account_eraser;
GRANT EXECUTE ON FUNCTION public.account_deletion_prepare_automatic_exception(text,text,text,jsonb),
 public.account_deletion_execute_automatic_exception(text,text,text,uuid,text) TO physcratic_account_operator;
GRANT EXECUTE ON FUNCTION public.account_deletion_automatic_custody_scope(uuid,text),
 public.account_deletion_attest_automatic(uuid,text,text,text) TO physcratic_account_custody;
GRANT EXECUTE ON FUNCTION public.account_deletion_cleanup_files(text,jsonb) TO physcratic_account_file_worker;
\endif

WITH contracts(sig,allowed) AS (VALUES
 ('account_deletion_prepare_automatic(text,text,text,text)','physcratic_account_eraser'),
 ('account_deletion_execute_automatic(text,text,text,text)','physcratic_account_eraser'),
 ('account_deletion_prepare_automatic_exception(text,text,text,jsonb)','physcratic_account_operator'),
 ('account_deletion_execute_automatic_exception(text,text,text,uuid,text)','physcratic_account_operator'),
 ('account_deletion_automatic_custody_scope(uuid,text)','physcratic_account_custody'),
 ('account_deletion_attest_automatic(uuid,text,text,text)','physcratic_account_custody'),
 ('account_deletion_cleanup_files(text,jsonb)','physcratic_account_file_worker'),
 ('account_deletion_execute_core(text,text,text,text,text,boolean)',NULL),
 ('account_deletion_cleanup_core(text,text,jsonb,boolean)',NULL),
 ('account_deletion_verify_automatic_exception(public.account_deletion_request,text)',NULL),
 ('account_deletion_standing_evidence(text,text,jsonb,jsonb)',NULL),
 ('account_deletion_automatic_inventory(text,boolean)',NULL),
 ('account_deletion_standing_digest(text)',NULL)
), routines AS (
 SELECT c.*,p.* FROM contracts c LEFT JOIN pg_proc p ON p.oid=to_regprocedure('public.'||c.sig)
)
SELECT NOT EXISTS (SELECT FROM routines p WHERE p.oid IS NULL OR p.proowner<>current_user::regrole OR p.proacl IS NULL
 OR EXISTS(SELECT FROM aclexplode(p.proacl) a WHERE a.grantee<>p.proowner AND NOT
   (:'expect_grants'::boolean AND p.allowed IS NOT NULL AND a.grantee=(SELECT oid FROM pg_roles WHERE rolname=p.allowed)
    AND a.grantor=p.proowner AND a.privilege_type='EXECUTE' AND NOT a.is_grantable))
 OR EXISTS(SELECT FROM pg_roles r WHERE r.rolname IN ('physcratic_runtime_app','physcratic_account_eraser','physcratic_account_operator',
   'physcratic_account_custody','physcratic_account_file_worker') AND
   (has_function_privilege(r.oid,p.oid,'EXECUTE') IS DISTINCT FROM (:'expect_grants'::boolean AND r.rolname IS NOT DISTINCT FROM p.allowed)
    OR has_function_privilege(r.oid,p.oid,'EXECUTE WITH GRANT OPTION'))))
 AND NOT EXISTS (SELECT FROM pg_proc p CROSS JOIN pg_roles r
  WHERE p.pronamespace='public'::regnamespace AND p.prosecdef
    AND r.rolname IN ('physcratic_account_custody','physcratic_account_file_worker')
    AND has_function_privilege(r.oid,p.oid,'EXECUTE')
    AND p.oid<>to_regprocedure('public.account_deletion_mutation_allowed(oid,text,jsonb,jsonb)')
    AND NOT EXISTS (SELECT FROM routines wanted WHERE wanted.oid=p.oid AND wanted.allowed=r.rolname))
 AS privileges_ok \gset
\if :privileges_ok
\else
DO $$ BEGIN RAISE EXCEPTION '0030 EXECUTE allowlist differs'; END $$;
\endif
\if :apply
SELECT clock_timestamp()<:'window_ends'::timestamptz AS still_approved \gset
\if :still_approved
COMMIT;
\echo AUTOMATION_0030_GRANTS_COMMITTED
\else
DO $$ BEGIN RAISE EXCEPTION '0030 grant window elapsed'; END $$;
\endif
\else
ROLLBACK;
\echo AUTOMATION_0030_GRANTS_VERIFIED_READ_ONLY
\endif
