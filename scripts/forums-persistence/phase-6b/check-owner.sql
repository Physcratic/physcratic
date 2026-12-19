-- The ordinary PostgreSQL creator grant is allowed to the trusted canonical
-- operator from the bootstrap role only. It permits administration, not SET
-- ROLE or automatic inheritance. Bootstrap owner authority is already trusted.
WITH owner_role AS (
 SELECT * FROM pg_roles WHERE rolname='physcratic_forums_owner'
), zones AS (
 SELECT oid FROM pg_namespace WHERE nspname IN ('forum_persistence','forum_admission','forum_canonical_bridge')
), runtime AS (
 SELECT oid FROM pg_roles WHERE rolcanlogin AND NOT rolsuper AND rolname<>'neondb_owner'
)
SELECT (SELECT count(*)=1 AND bool_and(NOT(rolcanlogin OR rolsuper OR rolinherit OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls))
 FROM owner_role)
 AND NOT has_schema_privilege('physcratic_forums_owner','public','CREATE')
 AND NOT has_column_privilege('physcratic_forums_owner','public.account','password','SELECT')
 AND NOT has_any_column_privilege('physcratic_forums_owner','public.community_medal_claim','SELECT')
 AND NOT has_table_privilege('physcratic_forums_owner','public.account_deletion_request','SELECT,INSERT,UPDATE,DELETE')
 AND NOT has_table_privilege('physcratic_forums_owner','public.account_deletion_receipt_store','SELECT,INSERT,UPDATE,DELETE')
 AND NOT has_function_privilege('physcratic_forums_owner','public.account_deletion_execute_core(text,text,text,text,text)','EXECUTE')
 AND NOT EXISTS(
  SELECT FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
  WHERE c.relnamespace NOT IN (SELECT oid FROM zones) AND a.grantee='physcratic_forums_owner'::regrole
 )
 AND NOT EXISTS(
  SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
  WHERE p.pronamespace NOT IN (SELECT oid FROM zones) AND a.grantee='physcratic_forums_owner'::regrole
 )
 AND NOT EXISTS(SELECT FROM pg_auth_members m,owner_role o WHERE m.member=o.oid OR
   (m.roleid=o.oid AND NOT(m.member='neondb_owner'::regrole AND m.grantor=10
     AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option)))
 AND NOT EXISTS(SELECT FROM runtime r,zones z WHERE has_schema_privilege(r.oid,z.oid,'USAGE,CREATE')
   OR EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace=z.oid AND has_function_privilege(r.oid,p.oid,'EXECUTE'))
   OR EXISTS(SELECT FROM pg_class c WHERE c.relnamespace=z.oid AND
     CASE WHEN c.relkind='S' THEN has_sequence_privilege(r.oid,c.oid,'USAGE,SELECT,UPDATE')
          WHEN c.relkind='r' THEN has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
            OR has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
          ELSE false END))
 AND NOT EXISTS(SELECT FROM zones z JOIN pg_namespace n ON n.oid=z.oid
   CROSS JOIN LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a WHERE a.grantee=0)
 AND NOT EXISTS(SELECT FROM zones z JOIN pg_proc p ON p.pronamespace=z.oid
   CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0)
 AND NOT EXISTS(SELECT FROM zones z JOIN pg_class c ON c.relnamespace=z.oid AND c.relkind IN ('r','S')
   CROSS JOIN LATERAL aclexplode(c.relacl) a WHERE a.grantee=0) AS owner_verified \gset
\if :owner_verified
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums ownership, role membership or access differs'; END $$;
\endif
