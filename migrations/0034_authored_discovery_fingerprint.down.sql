-- Disable any separately approved reader integration before a separately reviewed rollback.
DROP INDEX public.authored_revision_statement_v1_idx;
DROP FUNCTION public.authored_statement_v1(jsonb, integer);
DROP FUNCTION public.authored_statement_blocks_v1(jsonb);
