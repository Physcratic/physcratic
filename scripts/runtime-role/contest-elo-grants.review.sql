-- Optional rated-contest delta for an independently approved non-owner app
-- role. Apply only after reviewing the target's baseline contest permissions.
-- Bind runtime_role with psql. No grants are installed by the application.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';

GRANT SELECT, INSERT (id, "userId", "contestId", rating, change, "createdAt"),
  UPDATE (rating, change, "createdAt") ON public.contest_rating TO :"runtime_role";
-- FOR SHARE and FOR UPDATE on the administrator row require a lockable column.
GRANT UPDATE ("createdAt") ON public.contest_admin TO :"runtime_role";
COMMIT;
