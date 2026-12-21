WITH lanes(suffix,namespace,routines,budget) AS (VALUES
 ('auth','public',ARRAY[]::text[],'5000ms'),
 ('read','forum_persistence',ARRAY['feed(text,text,integer,integer,timestamptz,uuid)','thread(uuid)','replies(uuid,uuid,integer,timestamptz,uuid)'],'5000ms'),
 ('member','forum_persistence',ARRAY['forum_proof_context(text,jsonb)','use_forum_proof(bytea,text,jsonb)'],'5000ms'),
 ('staff','forum_persistence',ARRAY['forum_proof_context(text,jsonb)','use_forum_proof(bytea,text,jsonb)'],'5000ms'),
 ('issuer','forum_persistence',ARRAY['issue_forum_proof(text,bytea,bytea,integer,xid8,text,jsonb)'],'350ms'),
 ('admit','forum_admission',ARRAY['reserve_network(text,text)','reserve_account(text,text,bytea)'],'200ms'),
 ('erase','forum_persistence',ARRAY['erase_forum_standard(jsonb,text,text,text)'],'5000ms'),
 ('maint','forum_persistence',ARRAY['erase_forum_maintenance(jsonb,text,text,text)'],'5000ms')
), roles AS (
 SELECT l.*,r.oid,r.rolname,r.rolcanlogin,r.rolsuper,r.rolinherit,r.rolcreaterole,r.rolcreatedb,r.rolreplication,r.rolbypassrls,
        d.setconfig
 FROM lanes l JOIN pg_roles r ON r.rolname='forums_qualification_'||l.suffix
 LEFT JOIN pg_db_role_setting d ON d.setrole=r.oid AND d.setdatabase=(SELECT oid FROM pg_database WHERE datname=current_database())
), calls AS (
 SELECT r.oid AS role_id,p.oid AS procedure
 FROM roles r CROSS JOIN LATERAL unnest(r.routines) signature
 LEFT JOIN pg_namespace n ON n.nspname=r.namespace
 LEFT JOIN pg_proc p ON p.pronamespace=n.oid
   AND p.proname||'('||replace(oidvectortypes(p.proargtypes),', ',',')||')' =
       replace(signature,'timestamptz','timestamp with time zone')
), privileges(privilege) AS (
 VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER'),('MAINTAIN')
)
SELECT (SELECT count(*)=8 FROM roles)
 AND EXISTS (SELECT FROM pg_roles WHERE rolname='physcratic_forums_owner' AND
   NOT (rolcanlogin OR rolsuper OR rolinherit OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls))
 AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member='physcratic_forums_owner'::regrole OR
   (m.roleid='physcratic_forums_owner'::regrole AND NOT
      (m.member='neondb_owner'::regrole AND m.grantor=10 AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option)))
 AND NOT EXISTS (SELECT FROM unnest(ARRAY['public."user"','public.account','public.community_restriction',
   'public.session','public."rateLimit"']) AS auth_relation WHERE to_regclass(auth_relation) IS NULL)
 AND NOT EXISTS (
 SELECT FROM roles r WHERE NOT r.rolcanlogin OR r.rolsuper OR r.rolinherit OR r.rolcreaterole OR r.rolcreatedb
  OR r.rolreplication OR r.rolbypassrls OR NOT has_database_privilege(r.oid,current_database(),'CONNECT')
  OR has_database_privilege(r.oid,current_database(),'CREATE,TEMP,CONNECT WITH GRANT OPTION')
  OR NOT coalesce(r.setconfig @> (ARRAY['statement_timeout='||r.budget,'idle_in_transaction_session_timeout=5s']
    ||CASE WHEN r.suffix IN ('issuer','admit') THEN ARRAY['lock_timeout=150ms'] ELSE ARRAY[]::text[] END),false)
  OR EXISTS (SELECT FROM pg_auth_members m WHERE m.member=r.oid OR
    (m.roleid=r.oid AND NOT(m.member='neondb_owner'::regrole AND m.grantor=10
       AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option)))
 )
 AND NOT EXISTS (SELECT FROM pg_roles r WHERE r.rolcanlogin AND NOT r.rolsuper AND r.rolname<>'neondb_owner'
   AND r.oid NOT IN (SELECT oid FROM roles) AND has_database_privilege(r.oid,current_database(),'CONNECT'))
 AND NOT EXISTS (
 SELECT FROM roles r CROSS JOIN pg_namespace n
 WHERE n.nspname NOT LIKE 'pg\_%' AND n.nspname<>'information_schema'
 AND (has_schema_privilege(r.oid,n.oid,'USAGE') IS DISTINCT FROM (n.nspname=r.namespace)
   OR has_schema_privilege(r.oid,n.oid,'CREATE,USAGE WITH GRANT OPTION'))
 )
 AND NOT EXISTS (
 SELECT FROM calls a LEFT JOIN pg_proc p ON p.oid=a.procedure
 WHERE p.oid IS NULL OR p.proowner<>'physcratic_forums_owner'::regrole OR NOT p.prosecdef
   OR NOT has_function_privilege(a.role_id,p.oid,'EXECUTE')
   OR has_function_privilege(a.role_id,p.oid,'EXECUTE WITH GRANT OPTION')
 )
 AND NOT EXISTS (
 SELECT FROM roles r CROSS JOIN pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE (n.nspname IN ('forum_persistence','forum_admission','forum_canonical_bridge') OR
        (n.nspname='public' AND p.proname LIKE 'account_deletion_%' AND p.proname<>'account_deletion_mutation_allowed'))
   AND has_function_privilege(r.oid,p.oid,'EXECUTE')
   AND NOT EXISTS(SELECT FROM calls a WHERE a.role_id=r.oid AND a.procedure=p.oid)
 )
 AND NOT EXISTS (
 SELECT FROM roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname NOT LIKE 'pg\_%' AND n.nspname<>'information_schema' AND
 CASE WHEN c.relkind='S' THEN has_sequence_privilege(r.oid,c.oid,'USAGE,SELECT,UPDATE')
 WHEN c.relkind IN ('r','p','m','v','f') THEN
   EXISTS(SELECT FROM privileges p WHERE has_table_privilege(r.oid,c.oid,p.privilege)
     IS DISTINCT FROM (r.suffix='auth' AND n.nspname='public'
       AND ((c.relname IN ('user','account','community_restriction') AND p.privilege='SELECT')
       OR (c.relname IN ('session','rateLimit') AND p.privilege IN ('SELECT','INSERT','UPDATE','DELETE')))))
   OR has_table_privilege(r.oid,c.oid,'SELECT WITH GRANT OPTION,INSERT WITH GRANT OPTION,UPDATE WITH GRANT OPTION,DELETE WITH GRANT OPTION')
   OR EXISTS(SELECT FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) acl
     WHERE a.attrelid=c.oid AND a.attnum>0 AND acl.grantee IN (0,r.oid))
 ELSE false END
 ) AS grants_ok \gset
\if :grants_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Synthetic LOGIN or restricted privilege contract differs'; END $$;
\endif
