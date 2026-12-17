BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- No backfill. Historical event handles and profile visibility do not grant consent.
CREATE TABLE contest_ranking_publication (
  user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  handle text NOT NULL UNIQUE CHECK (handle ~ '^[a-z0-9][a-z0-9_]{2,23}$'),
  consent_version integer NOT NULL CHECK (consent_version = 1)
);
COMMIT;
