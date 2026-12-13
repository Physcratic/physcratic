-- Loaded within the named disposable database transaction in forums-persistence.sql.
CREATE TABLE moderation_case (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK (kind IN ('report','appeal')),
 post_id uuid NOT NULL REFERENCES post(id) ON DELETE RESTRICT,
 reply_id uuid,
 actor_id text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 request_id uuid NOT NULL,
 request_digest bytea NOT NULL CHECK (octet_length(request_digest)=32),
 content_version integer NOT NULL CHECK (content_version>0),
 review_version integer NOT NULL CHECK (review_version>0),
 original_reviewer text REFERENCES public."user"(id) ON DELETE RESTRICT,
 resolver_id text REFERENCES public."user"(id) ON DELETE RESTRICT,
 reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 1000),
 resolution text CHECK (char_length(resolution) BETWEEN 1 AND 1000),
 state text NOT NULL DEFAULT 'open',
 stale_basis text CHECK (stale_basis IN ('deleted','content-changed','review-changed','account-erasure')),
 version integer NOT NULL DEFAULT 1 CHECK (version>0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK (state IN ('open','superseded') OR (kind='report' AND state IN ('dismissed','actioned')) OR
        (kind='appeal' AND state IN ('accepted','rejected'))),
 CHECK ((state='superseded')=(stale_basis IS NOT NULL)),
 UNIQUE(kind,actor_id,request_id),
 FOREIGN KEY(post_id,reply_id) REFERENCES reply(post_id,id) ON DELETE RESTRICT
);
CREATE INDEX moderation_case_queue ON moderation_case(id) WHERE state='open';
CREATE INDEX moderation_case_owner ON moderation_case(actor_id,id);
CREATE UNIQUE INDEX moderation_report_once ON moderation_case
 (actor_id,post_id,reply_id,content_version,review_version) NULLS NOT DISTINCT WHERE kind='report' AND state='open';
CREATE UNIQUE INDEX moderation_appeal_once ON moderation_case
 (post_id,reply_id,content_version,review_version) NULLS NOT DISTINCT WHERE kind='appeal';

CREATE TABLE moderation_evidence (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 post_id uuid NOT NULL REFERENCES post(id) ON DELETE RESTRICT,
 reply_id uuid,
 content_version integer NOT NULL CHECK (content_version>0),
 title text CHECK (char_length(title)<=160),
 body text NOT NULL CHECK (char_length(body)<=4000),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE NULLS NOT DISTINCT(post_id,reply_id,content_version),
 FOREIGN KEY(post_id,reply_id) REFERENCES reply(post_id,id) ON DELETE RESTRICT
);

CREATE TABLE moderation_event (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 post_id uuid NOT NULL REFERENCES post(id) ON DELETE RESTRICT,
 reply_id uuid,
 case_id uuid REFERENCES moderation_case(id) ON DELETE RESTRICT,
 actor_id text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 action text NOT NULL,
 content_version integer NOT NULL,
 decision_version integer NOT NULL,
 reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 1000),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(post_id,reply_id) REFERENCES reply(post_id,id) ON DELETE RESTRICT
);

CREATE FUNCTION staff_role(actor text) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE actor_role text;
BEGIN
 -- Same staff-row lock as community_staff_role_locked. Keep it through commit.
 SELECT role INTO actor_role FROM public.community_staff WHERE user_id=actor FOR SHARE;
 IF coalesce(actor_role,'') NOT IN ('moderator','admin') THEN
  RAISE EXCEPTION 'Current staff authority required' USING ERRCODE='42501';
 END IF;
 RETURN actor_role;
END $$;

CREATE FUNCTION case_stale(gone boolean, old_cv integer, cv integer, old_rv integer, rv integer) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
 SELECT CASE WHEN gone THEN 'deleted' WHEN old_cv<>cv THEN 'content-changed' WHEN old_rv<>rv THEN 'review-changed' END
$$;

CREATE FUNCTION preserve_owner_removal(root_id uuid, item_id uuid, actor text, cv integer, rv integer, title_value text, body_value text)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
BEGIN
 INSERT INTO moderation_evidence(post_id,reply_id,content_version,title,body)
 VALUES(root_id,item_id,cv,title_value,body_value) ON CONFLICT DO NOTHING;
 INSERT INTO moderation_event(post_id,reply_id,actor_id,action,content_version,decision_version,reason)
 VALUES(root_id,item_id,actor,'owner-delete',cv,rv,'Owner removed restricted content');
END $$;

CREATE FUNCTION moderation_write(actor text, ip text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE
 op text:=input->>'op'; root_id uuid:=(input->>'postId')::uuid; item_id uuid:=(input->>'replyId')::uuid;
 note text:=input->>'reason'; desired text:=input->>'decision'; case_key uuid:=(input->>'caseId')::uuid;
 req uuid:=(input->>'requestId')::uuid; digest bytea:=sha256(convert_to(input::text,'UTF8'));
 root post; subject reply; owner_id text; reviewed_by text; cs moderation_case; existing moderation_case;
 cv integer; rv integer; state_value text; gone boolean; next_version integer; role_value text; text_title text; text_body text;
 change_visibility boolean:=false; stale text;
BEGIN
 IF op IS NULL OR op NOT IN ('report','appeal','review','resolve-report','resolve-appeal','close-stale','lock')
 OR note IS NULL OR char_length(btrim(note)) NOT BETWEEN 1 AND 1000 THEN
  RAISE EXCEPTION 'Invalid case action' USING ERRCODE='23514';
 END IF;
 -- Ownership is immutable. Acquire cross-actor account locks before role, quota and thread rows.
 IF op NOT IN ('report','appeal') THEN
  IF item_id IS NULL THEN SELECT author_id INTO owner_id FROM post WHERE id=root_id;
  ELSE SELECT author_id INTO owner_id FROM reply WHERE post_id=root_id AND id=item_id; END IF;
  PERFORM 1 FROM public."user" WHERE id IN (actor,owner_id) ORDER BY id FOR UPDATE;
 END IF;
 PERFORM lock_actor(actor);
 IF op IN ('report','appeal') THEN
  SELECT * INTO existing FROM moderation_case WHERE kind=op AND actor_id=actor AND request_id=req;
  IF FOUND THEN
   IF existing.request_digest<>digest THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='P0409'; END IF;
   RETURN jsonb_build_object('id',existing.id,'state',existing.state,'version',existing.version);
  END IF;
  PERFORM charge(actor,ip,op);
 ELSE
  role_value:=staff_role(actor);
  PERFORM charge(actor,ip,'staff');
 END IF;

 root:=lock_post(root_id,true);
 IF item_id IS NULL THEN
  owner_id:=root.author_id; reviewed_by:=root.reviewer_id; cv:=root.version; rv:=root.review_version;
  state_value:=root.visibility; gone:=root.deleted; text_title:=root.title; text_body:=root.body;
 ELSE
  SELECT * INTO subject FROM reply WHERE post_id=root_id AND id=item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reply unavailable' USING ERRCODE='P0002'; END IF;
  owner_id:=subject.author_id; reviewed_by:=subject.reviewer_id; cv:=subject.version; rv:=subject.review_version;
  state_value:=subject.visibility; gone:=subject.deleted; text_body:=subject.body;
 END IF;
 IF op='report' AND (gone OR root.visibility<>'visible' OR
    (item_id IS NOT NULL AND NOT reply_is_public(root_id,item_id))) THEN
  RAISE EXCEPTION 'Content unavailable' USING ERRCODE='P0002';
 END IF;
 IF op='appeal' AND actor<>owner_id THEN
  RAISE EXCEPTION 'Appeal authority required' USING ERRCODE='42501';
 END IF;
 IF op<>'close-stale' AND (gone OR (input->>'revision')::int IS DISTINCT FROM cv) THEN
  RAISE EXCEPTION 'Content revision changed' USING ERRCODE='P0409';
 END IF;
 IF op='report' THEN
  IF owner_id=actor THEN RAISE EXCEPTION 'Independent reporter required' USING ERRCODE='42501'; END IF;
 ELSIF op='appeal' THEN
  IF state_value NOT IN ('held','hidden') OR (input->>'reviewVersion')::int IS DISTINCT FROM rv THEN
   RAISE EXCEPTION 'Review changed' USING ERRCODE='P0409';
  END IF;
 ELSE
  IF owner_id=actor OR EXISTS(SELECT FROM moderation_case c WHERE c.kind='report' AND c.actor_id=actor
     AND c.post_id=root_id AND (op='lock' OR c.reply_id IS NOT DISTINCT FROM item_id)) THEN
   RAISE EXCEPTION 'Independent reviewer required' USING ERRCODE='42501';
  END IF;
  IF op='lock' THEN
   IF item_id IS NOT NULL OR desired IS NULL OR desired NOT IN ('locked','open') THEN
    RAISE EXCEPTION 'Invalid thread lock' USING ERRCODE='23514';
   END IF;
   IF desired='open' AND role_value<>'admin' THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
   IF (input->>'reviewVersion')::int IS DISTINCT FROM root.lock_version OR root.locked=(desired='locked') THEN
    RAISE EXCEPTION 'Thread lock changed' USING ERRCODE='P0409';
   END IF;
   UPDATE post SET locked=(desired='locked'),lock_version=lock_version+1 WHERE id=root_id RETURNING lock_version INTO next_version;
   INSERT INTO moderation_event(post_id,actor_id,action,content_version,decision_version,reason)
    VALUES(root_id,actor,desired,cv,next_version,note);
   RETURN jsonb_build_object('version',next_version);
  END IF;
  IF op IN ('resolve-report','resolve-appeal','close-stale') THEN
   SELECT * INTO cs FROM moderation_case WHERE id=case_key AND post_id=root_id AND reply_id IS NOT DISTINCT FROM item_id
    AND (op='close-stale' OR kind=substring(op FROM 9)) FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Case unavailable' USING ERRCODE='P0002'; END IF;
   IF cs.actor_id=actor OR (cs.kind='appeal' AND (role_value<>'admin' OR
     cs.original_reviewer=actor OR reviewed_by=actor)) THEN
    RAISE EXCEPTION 'Independent case reviewer required' USING ERRCODE='42501';
   END IF;
   IF cs.state<>'open' OR (input->>'caseVersion')::int IS DISTINCT FROM cs.version
    OR (input->>'revision')::int IS DISTINCT FROM cs.content_version
    OR (input->>'reviewVersion')::int IS DISTINCT FROM cs.review_version THEN
    RAISE EXCEPTION 'Case changed' USING ERRCODE='P0409';
   END IF;
   stale:=case_stale(gone,cs.content_version,cv,cs.review_version,rv);
   IF op='close-stale' THEN
    IF stale IS NULL OR (input->>'currentRevision')::int IS DISTINCT FROM cv OR
      (input->>'currentReviewVersion')::int IS DISTINCT FROM rv THEN
     RAISE EXCEPTION 'Content or review changed' USING ERRCODE='P0409';
    END IF;
    UPDATE moderation_case SET state='superseded',stale_basis=stale,resolver_id=actor,resolution=note,version=version+1
     WHERE id=cs.id RETURNING * INTO cs;
    INSERT INTO moderation_event(post_id,reply_id,case_id,actor_id,action,content_version,decision_version,reason)
     VALUES(root_id,item_id,cs.id,actor,'close-stale',cs.content_version,cs.review_version,note);
    RETURN jsonb_build_object('state',cs.state,'version',cs.version);
   END IF;
   IF stale IS NOT NULL THEN RAISE EXCEPTION 'Case superseded' USING ERRCODE='P0409'; END IF;
   IF op='resolve-report' AND coalesce(desired,'') NOT IN ('dismissed','actioned') OR
      op='resolve-appeal' AND coalesce(desired,'') NOT IN ('accepted','rejected') THEN
    RAISE EXCEPTION 'Invalid resolution' USING ERRCODE='23514';
   END IF;
   change_visibility:=desired IN ('actioned','accepted');
  ELSE
   IF (input->>'reviewVersion')::int IS DISTINCT FROM rv THEN RAISE EXCEPTION 'Review changed' USING ERRCODE='P0409'; END IF;
   IF coalesce(desired,'') NOT IN ('hidden','held','visible') THEN RAISE EXCEPTION 'Invalid visibility' USING ERRCODE='23514'; END IF;
   IF desired='visible' AND (role_value<>'admin' OR reviewed_by=actor) THEN
    RAISE EXCEPTION 'Independent administrator required' USING ERRCODE='42501';
   END IF;
   change_visibility:=true;
  END IF;

  IF desired IN ('visible','accepted') AND (
    NOT EXISTS(SELECT FROM public."user" WHERE id=owner_id AND "emailVerified" AND id<>'__physcratic_deleted_principal_v1__')
    OR EXISTS(SELECT FROM public.community_restriction WHERE kind='user' AND user_id=owner_id AND restricted)
    OR EXISTS(SELECT FROM moderation_case c WHERE c.kind='appeal' AND c.state='open' AND c.post_id=root_id
      AND c.reply_id IS NOT DISTINCT FROM item_id AND c.content_version=cv AND c.review_version=rv AND op='review')
    OR (item_id IS NOT NULL AND (root.visibility<>'visible' OR root.deleted OR
      (subject.parent_id IS NOT NULL AND NOT reply_path_visible(root_id,subject.parent_id))))
  ) THEN
   RAISE EXCEPTION 'Restoration blocked by an active restriction' USING ERRCODE='P0409';
  END IF;
 END IF;

 -- One private snapshot per reviewed revision. No full edit history or public join.
 INSERT INTO moderation_evidence(post_id,reply_id,content_version,title,body)
 VALUES(root_id,item_id,cv,text_title,text_body) ON CONFLICT DO NOTHING;
 IF op IN ('report','appeal') THEN
  INSERT INTO moderation_case(kind,post_id,reply_id,actor_id,request_id,request_digest,content_version,review_version,original_reviewer,reason)
   VALUES(op,root_id,item_id,actor,req,digest,cv,rv,reviewed_by,note) RETURNING * INTO cs;
  RETURN jsonb_build_object('id',cs.id,'state',cs.state,'version',cs.version);
 END IF;
 IF change_visibility THEN
  state_value:=CASE desired WHEN 'actioned' THEN 'hidden' WHEN 'accepted' THEN 'visible' ELSE desired END;
  IF item_id IS NULL THEN
   UPDATE post SET visibility=state_value,reviewer_id=actor,review_version=review_version+1 WHERE id=root_id RETURNING review_version INTO rv;
  ELSE
   UPDATE reply SET visibility=state_value,reviewer_id=actor,review_version=review_version+1 WHERE id=item_id RETURNING review_version INTO rv;
  END IF;
 END IF;
 IF cs.id IS NOT NULL THEN
  UPDATE moderation_case SET state=desired,resolver_id=actor,resolution=note,version=version+1 WHERE id=cs.id RETURNING * INTO cs;
 END IF;
 INSERT INTO moderation_event(post_id,reply_id,case_id,actor_id,action,content_version,decision_version,reason)
 VALUES(root_id,item_id,cs.id,actor,desired,cv,rv,note);
 RETURN jsonb_build_object('version',coalesce(cs.version,rv),'reviewVersion',rv);
END $$;

CREATE FUNCTION moderation_read(actor text, staff boolean, case_after uuid, restricted_post uuid, restricted_reply uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE
 role_value text; cases jsonb; held jsonb;
 lower_case uuid:=coalesce(case_after,'00000000-0000-0000-0000-000000000000');
 lower_post uuid:=coalesce(restricted_post,'00000000-0000-0000-0000-000000000000');
 lower_reply uuid:=coalesce(restricted_reply,'00000000-0000-0000-0000-000000000000');
BEGIN
 IF staff THEN
  PERFORM lock_actor(actor);
  role_value:=staff_role(actor);
 ELSE
  PERFORM lock_account(actor);
 END IF;
 WITH selected AS MATERIALIZED (
  (SELECT * FROM moderation_case WHERE staff AND state='open' AND id>lower_case ORDER BY id LIMIT 25)
  UNION ALL
  (SELECT * FROM moderation_case WHERE NOT staff AND actor_id=actor AND id>lower_case ORDER BY id LIMIT 25)
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'id',c.id,'kind',c.kind,'postId',c.post_id,'replyId',c.reply_id,'state',c.state,'version',c.version,
  'revision',c.content_version,'reviewVersion',c.review_version,'reason',c.reason,'resolution',c.resolution,
  'staleBasis',CASE WHEN staff THEN case_stale(t.deleted,c.content_version,t.cv,c.review_version,t.rv) ELSE c.stale_basis END,
  'currentRevision',CASE WHEN staff THEN t.cv END,'currentReviewVersion',CASE WHEN staff THEN t.rv END,
  'threadRevision',CASE WHEN staff AND NOT p.deleted THEN p.version END,'lockVersion',CASE WHEN staff THEN p.lock_version END,
  'locked',CASE WHEN staff THEN p.locked END,
  'evidence',CASE WHEN staff THEN (SELECT jsonb_build_object('title',e.title,'body',e.body) FROM moderation_evidence e
   WHERE e.post_id=c.post_id AND e.reply_id IS NOT DISTINCT FROM c.reply_id AND e.content_version=c.content_version) END
 ) ORDER BY c.id),'[]') INTO cases
 FROM selected c
 JOIN LATERAL (SELECT * FROM post WHERE id=c.post_id LIMIT 1) p ON true
 LEFT JOIN LATERAL (SELECT * FROM reply WHERE id=c.reply_id AND post_id=c.post_id LIMIT 1) r ON true
 CROSS JOIN LATERAL (SELECT coalesce(r.deleted,p.deleted) AS deleted,coalesce(r.version,p.version) AS cv,
                            coalesce(r.review_version,p.review_version) AS rv) t;

 -- The root sorts before replies in the same thread. Bound each input before merging the two streams.
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'postId',q.post_id,'replyId',q.reply_id,'revision',q.cv,'reviewVersion',q.rv,'visibility',q.visibility,
  'title',q.title,'body',CASE WHEN staff THEN q.body ELSE left(q.body,160) END
 ) ORDER BY q.post_id,q.reply_id NULLS FIRST),'[]') INTO held FROM (
  (SELECT id AS post_id,NULL::uuid AS reply_id,version AS cv,review_version AS rv,visibility,title,body
   FROM post WHERE staff AND visibility IN ('held','hidden') AND NOT deleted
     AND id>lower_post ORDER BY id LIMIT 25)
  UNION ALL
  (SELECT id AS post_id,NULL::uuid AS reply_id,version AS cv,review_version AS rv,visibility,title,body
   FROM post WHERE NOT staff AND author_id=actor AND visibility IN ('held','hidden') AND NOT deleted
     AND id>lower_post ORDER BY id LIMIT 25)
  UNION ALL
  (SELECT post_id,id,version,review_version,visibility,NULL,body
   FROM reply WHERE staff AND visibility IN ('held','hidden') AND NOT deleted
     AND (post_id,id)>(lower_post,lower_reply) ORDER BY post_id,id LIMIT 25)
  UNION ALL
  (SELECT post_id,id,version,review_version,visibility,NULL,body
   FROM reply WHERE NOT staff AND author_id=actor AND visibility IN ('held','hidden') AND NOT deleted
     AND (post_id,id)>(lower_post,lower_reply) ORDER BY post_id,id LIMIT 25)
  ORDER BY post_id,reply_id NULLS FIRST LIMIT 25
 ) q;
 RETURN jsonb_build_object('role',role_value,'cases',cases,'held',held);
END $$;
