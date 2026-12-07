-- Additive after 0013 and 0021. Replaces the fixed list of 18 Arena comment keys from 0013 with the same pattern 0021 gave
-- favourites, so comments on Arena problems added after 0013 are no longer refused. The API still accepts only keys in
-- lib/arena/index.json, so the pattern is a shape check, not the catalogue gate. authored:<uuid> keys keep their exact
-- pattern and the published-problem guard. No data is written.
-- Every key the old list allowed matches the new pattern, so existing rows stay valid. The block below checks that under the
-- lock before the constraint is replaced. If any row fails, it raises, the whole transaction rolls back and the 0013
-- constraint stays in place unchanged.
LOCK TABLE community_comment IN ACCESS EXCLUSIVE MODE;
DO $$ DECLARE bad bigint; BEGIN
 SELECT count(*) INTO bad FROM community_comment WHERE NOT(
  problem_key ~ '^authored:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  OR problem_key ~ '^arena:arena-[a-z0-9]+(-[a-z0-9]+)*$'
 );
 IF bad>0 THEN RAISE EXCEPTION 'community_comment has % rows outside the new key pattern; constraint left unchanged',bad USING ERRCODE='23514'; END IF;
END $$;
ALTER TABLE community_comment DROP CONSTRAINT community_comment_key_check;
ALTER TABLE community_comment ADD CONSTRAINT community_comment_key_check CHECK(
 problem_key ~ '^authored:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 OR problem_key ~ '^arena:arena-[a-z0-9]+(-[a-z0-9]+)*$'
);
