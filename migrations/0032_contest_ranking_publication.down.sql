BEGIN;
SET LOCAL lock_timeout = '5s';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM contest_ranking_publication) THEN
    RAISE EXCEPTION 'Disable rankings and review saved publication preferences before removing this table.';
  END IF;
END $$;
DROP TABLE contest_ranking_publication;
COMMIT;
