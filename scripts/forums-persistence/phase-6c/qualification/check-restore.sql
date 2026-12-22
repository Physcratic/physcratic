SELECT current_database()='forums_qualification_restore' AND session_user='neondb_owner'
 AND current_user=session_user AND inet_server_addr() IS NOT NULL AND NOT pg_is_in_recovery()
 AND current_setting('server_version_num')='180007' AND current_setting('session_replication_role')='origin'
 AND (SELECT oid::text FROM pg_database WHERE datname=current_database())=:'database_oid'
 AND :'database_oid'<>:'source_database_oid'
 AND :'independent_approval_sha' ~ '^[a-f0-9]{64}$' AS restore_target_ok \gset
\if :restore_target_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Synthetic restore boundary differs'; END $$;
\endif
\ir fence.sql
SELECT NOT EXISTS (SELECT FROM pg_roles WHERE rolcanlogin AND NOT rolsuper AND rolname<>session_user
 AND has_database_privilege(oid,current_database(),'CONNECT'))
 AND NOT EXISTS (SELECT FROM pg_database d CROSS JOIN LATERAL aclexplode(d.datacl) acl
   WHERE d.datname=current_database() AND acl.grantee=0) AS restore_ingress_ok \gset
\if :restore_ingress_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Synthetic restore must deny runtime CONNECT'; END $$;
\endif
\ir check-window.sql
\ir check-predecessor.sql
\ir check-attribution.sql
\ir check-receipt.sql
\ir check-restore-owner.sql
\ir check-granted-catalogue.sql
