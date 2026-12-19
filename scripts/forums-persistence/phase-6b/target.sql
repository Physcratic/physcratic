SELECT current_database()='neondb' AND session_user='neondb_owner' AND current_user=session_user
 AND inet_server_addr() IS NOT NULL
 AND (SELECT oid::text FROM pg_database WHERE datname=current_database())=:'database_oid'
 AND current_setting('server_version_num')='180007'
 AND current_setting('session_replication_role')='origin' AND NOT pg_is_in_recovery()
 AS target_verified \gset
\if :target_verified
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected Forums installation target'; END $$;
\endif
