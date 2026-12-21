SELECT :'baseline_source' ~ '^[a-f0-9]{40}$' AND :'plan_sha' ~ '^[a-f0-9]{64}$'
 AND :'recovery_sha' ~ '^[a-f0-9]{64}$'
 AND clock_timestamp()>=:'window_starts'::timestamptz AND clock_timestamp()<:'window_ends'::timestamptz
 AS window_ok \gset
\if :window_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Synthetic qualification approval window differs'; END $$;
\endif
