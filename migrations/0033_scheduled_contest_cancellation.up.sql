BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
-- Nullable for existing contests. Registration and immutable contest problems are retained.
ALTER TABLE contest ADD COLUMN "cancelledAt" timestamptz;
ALTER TABLE contest ADD CONSTRAINT contest_cancelled_before_start CHECK (
  "cancelledAt" IS NULL OR (published AND NOT rated AND NOT "registrationOpen" AND "cancelledAt" < "startsAt")
);
COMMIT;
