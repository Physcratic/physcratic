SELECT EXISTS(SELECT FROM pg_database WHERE datname=current_database() AND NOT datallowconn)
 AND NOT EXISTS(SELECT FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid())
 AND NOT EXISTS(SELECT FROM pg_prepared_xacts WHERE database=current_database())
 AS fence_verified \gset
\if :fence_verified
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums installation requires a verified exclusive database fence'; END $$;
\endif
