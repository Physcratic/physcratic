SELECT transaction_timestamp()=statement_timestamp() AS idle_verified \gset
\if :idle_verified
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums package needs an idle psql connection in autocommit mode'; END $$;
\endif
