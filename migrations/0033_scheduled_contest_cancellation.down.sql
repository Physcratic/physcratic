-- Refuse to resurrect cancelled rounds on downgrade. Run under one transaction.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
LOCK TABLE contest IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM contest WHERE "cancelledAt" IS NOT NULL) THEN
    RAISE EXCEPTION 'Retain 0033 while there are cancelled contests';
  END IF;
END $$;
ALTER TABLE contest DROP CONSTRAINT contest_cancelled_before_start, DROP COLUMN "cancelledAt";
COMMIT;
