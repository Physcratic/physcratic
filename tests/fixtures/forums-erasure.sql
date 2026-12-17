-- Only loaded inside the disposable Forums fixture transaction.
CREATE TABLE erasure_evidence_hold (
 evidence_id bigint PRIMARY KEY REFERENCES moderation_evidence(id) ON DELETE RESTRICT,
 active boolean NOT NULL DEFAULT true
);
-- Synthetic inputs for approved retention and independently identified subjects.
CREATE TABLE erasure_evidence_retention (
 evidence_id bigint REFERENCES moderation_evidence(id) ON DELETE RESTRICT,
 obligation_id uuid NOT NULL,
 approved_basis text NOT NULL CHECK (btrim(approved_basis)<>''),
 active boolean NOT NULL DEFAULT true,
 PRIMARY KEY (evidence_id,obligation_id)
);
CREATE TABLE erasure_evidence_subject (
 evidence_id bigint REFERENCES moderation_evidence(id) ON DELETE CASCADE,
 subject_id text REFERENCES public."user"(id) ON DELETE RESTRICT,
 PRIMARY KEY (evidence_id,subject_id)
);

CREATE FUNCTION erasure_inventory(subject text) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, forum_fixture, pg_temp SET timezone='UTC' AS $$
DECLARE inventory jsonb;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' OR
    subject='__physcratic_deleted_principal_v1__' THEN
  RAISE EXCEPTION 'Exact live erasure scope required' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM public."user" WHERE id=subject FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Live account unavailable' USING ERRCODE='P0028'; END IF;
 -- Match the canonical NOWAIT fence. A blocked writer cannot create a missing
 -- row after the snapshot, and erasure releases the locks on any refusal.
 LOCK TABLE post,reply,post_vote,reply_vote,quota,moderation_case,moderation_event,
  moderation_evidence,erasure_evidence_hold,erasure_evidence_retention,erasure_evidence_subject,
  forum_admission.window,forum_admission.bucket,proof_generation,authorization_proof
  IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 -- Collect distinct IDs through indexable equality joins. The root branch
 -- always requires reply_id IS NULL, even if a post and reply share a UUID.
 WITH owned_posts AS MATERIALIZED (
  SELECT id AS post_id FROM post WHERE author_id=subject
 ), owned_replies AS MATERIALIZED (
  SELECT post_id,id AS reply_id FROM reply WHERE author_id=subject
 ), case_ids AS MATERIALIZED (
  SELECT c.id FROM moderation_case c WHERE subject IN (c.actor_id,c.original_reviewer,c.resolver_id)
  UNION SELECT c.id FROM moderation_case c JOIN owned_posts o USING(post_id) WHERE c.reply_id IS NULL
  UNION SELECT c.id FROM moderation_case c JOIN owned_replies o USING(post_id,reply_id)
  UNION SELECT v.case_id FROM moderation_event v WHERE v.actor_id=subject AND v.case_id IS NOT NULL
 ), cases AS MATERIALIZED (
  SELECT c.* FROM case_ids k JOIN moderation_case c USING(id)
 ), event_ids AS (
  SELECT v.id FROM moderation_event v WHERE v.actor_id=subject
  UNION SELECT v.id FROM moderation_event v JOIN case_ids c ON v.case_id=c.id
  UNION SELECT v.id FROM moderation_event v JOIN owned_posts o USING(post_id) WHERE v.reply_id IS NULL
  UNION SELECT v.id FROM moderation_event v JOIN owned_replies o USING(post_id,reply_id)
 ), events AS MATERIALIZED (
  SELECT v.* FROM event_ids k JOIN moderation_event v USING(id)
 ), affected_revisions AS MATERIALIZED (
  SELECT post_id,reply_id,content_version FROM cases
  UNION SELECT post_id,reply_id,content_version FROM events
 ), authored_evidence AS MATERIALIZED (
  SELECT e.id FROM moderation_evidence e JOIN owned_posts o USING(post_id) WHERE e.reply_id IS NULL
  UNION ALL SELECT e.id FROM moderation_evidence e JOIN owned_replies o USING(post_id,reply_id)
 ), evidence_ids AS (
  SELECT id FROM authored_evidence
  UNION SELECT s.evidence_id FROM erasure_evidence_subject s WHERE s.subject_id=subject
  UNION SELECT e.id FROM moderation_evidence e JOIN affected_revisions r USING(post_id,content_version)
   WHERE e.reply_id IS NULL AND r.reply_id IS NULL
  UNION SELECT e.id FROM moderation_evidence e JOIN affected_revisions r USING(post_id,reply_id,content_version)
 ), evidence AS MATERIALIZED (
  SELECT e.*,a.id IS NOT NULL AS subject_authored
  FROM evidence_ids k JOIN moderation_evidence e USING(id) LEFT JOIN authored_evidence a USING(id)
 ), case_edges AS (
  -- Include independent cases and all case-linked events, even if the case
  -- or event itself is outside the subject's affected rows.
  SELECT e.id AS evidence_id,c.id AS case_id,NULL::bigint AS event_id,NULL::jsonb AS event
  FROM evidence e JOIN moderation_case c USING(post_id,content_version) WHERE e.reply_id IS NULL AND c.reply_id IS NULL
  UNION ALL
  SELECT e.id,c.id,NULL::bigint,NULL::jsonb FROM evidence e JOIN moderation_case c USING(post_id,reply_id,content_version)
  UNION ALL
  SELECT e.id,v.case_id,v.id,to_jsonb(v) FROM evidence e JOIN moderation_event v USING(post_id,content_version)
   WHERE v.case_id IS NOT NULL AND e.reply_id IS NULL AND v.reply_id IS NULL
  UNION ALL
  SELECT e.id,v.case_id,v.id,to_jsonb(v) FROM evidence e JOIN moderation_event v USING(post_id,reply_id,content_version)
   WHERE v.case_id IS NOT NULL
 ), case_links AS (
  SELECT evidence_id,case_id,jsonb_agg(event ORDER BY event_id) FILTER (WHERE event_id IS NOT NULL) AS events
  FROM case_edges GROUP BY evidence_id,case_id
 ), links AS MATERIALIZED (
  -- Staff can need the evidence of an open case even when its target is stale.
  -- Retention beyond queue closure is represented by the separate obligations.
  SELECT l.evidence_id,jsonb_agg(jsonb_build_array(to_jsonb(c),l.events) ORDER BY c.id) AS dependencies,
   bool_or(c.state='open' AND c.actor_id NOT IN (subject,'__physcratic_deleted_principal_v1__')) AS required
  FROM case_links l JOIN moderation_case c ON c.id=l.case_id GROUP BY l.evidence_id
 ), evidence_scope AS (
  SELECT e.id,
   jsonb_build_array(to_jsonb(e),to_jsonb(h),coalesce(links.dependencies,'[]'),retention.obligations,mixed.subjects) AS data,
   CASE WHEN h.active THEN 'held-evidence'
    WHEN links.required OR retention.required THEN
     CASE WHEN e.subject_authored OR mixed.includes_subject THEN 'conflicting-evidence'
      ELSE 'review-preserve-evidence' END
    ELSE 'review-dispose-evidence'
   END AS action
  FROM evidence e LEFT JOIN erasure_evidence_hold h ON h.evidence_id=e.id
  LEFT JOIN links ON links.evidence_id=e.id
  CROSS JOIN LATERAL (
   SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.obligation_id),'[]') AS obligations,
    coalesce(bool_or(r.active),false) AS required
   FROM erasure_evidence_retention r WHERE r.evidence_id=e.id
  ) retention
  CROSS JOIN LATERAL (
   SELECT coalesce(jsonb_agg(s.subject_id ORDER BY s.subject_id COLLATE "C"),'[]') AS subjects,
    coalesce(bool_or(s.subject_id=subject),false) AS includes_subject
   FROM erasure_evidence_subject s WHERE s.evidence_id=e.id
  ) mixed
 ), rows AS (
  SELECT 'post' AS relation,jsonb_build_array(p.id) AS key,to_jsonb(p)-'public_children' AS data,
   CASE WHEN p.author_id=subject THEN 'tombstone' ELSE 'unlink-reviewer' END AS action
  FROM post p WHERE subject IN (p.author_id,p.reviewer_id)
  UNION ALL SELECT 'reply',jsonb_build_array(r.id),to_jsonb(r)-'public_children',
   CASE WHEN r.author_id=subject THEN 'tombstone' ELSE 'unlink-reviewer' END
   FROM reply r WHERE subject IN (r.author_id,r.reviewer_id)
  UNION ALL SELECT 'post_vote',jsonb_build_array(v.post_id),to_jsonb(v),'remove-vote'
   FROM post_vote v WHERE v.voter_id=subject
  UNION ALL SELECT 'reply_vote',jsonb_build_array(v.post_id,v.reply_id),to_jsonb(v),'remove-vote'
   FROM reply_vote v WHERE v.voter_id=subject
  UNION ALL SELECT 'quota',jsonb_build_array(q.action),to_jsonb(q),'remove-quota'
   FROM quota q WHERE q.bucket='account:'||subject
  UNION ALL SELECT 'admission_bucket',jsonb_build_array(b.lane),jsonb_build_array(to_jsonb(b),w.started),'remove-admission'
   FROM forum_admission.bucket b JOIN forum_admission.window w USING(lane) WHERE b.account_id=subject
  UNION ALL SELECT 'authorization_proof',jsonb_build_array(encode(p.digest,'hex')),to_jsonb(p),'remove-proof'
   FROM authorization_proof p WHERE p.actor_id=subject
  UNION ALL SELECT 'moderation_case',jsonb_build_array(c.id),to_jsonb(c),'review-case' FROM cases c
  UNION ALL SELECT 'moderation_event',jsonb_build_array(v.id),to_jsonb(v),'review-event' FROM events v
  UNION ALL SELECT 'moderation_evidence',jsonb_build_array(e.id),e.data,e.action FROM evidence_scope e
 ), entries AS (
  SELECT relation,key,action,encode(sha256(convert_to(data::text,'UTF8')),'hex') AS digest FROM rows
 )
 SELECT coalesce(jsonb_agg(to_jsonb(entries) ORDER BY relation COLLATE "C",key),'[]') INTO inventory FROM entries;
 RETURN inventory;
END $$;

CREATE FUNCTION erase_reviewed_rows(subject text, expected_inventory jsonb, reviewed_rows jsonb) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE actual jsonb; required_review jsonb;
 neutral constant text:='__physcratic_deleted_principal_v1__';
BEGIN
 actual:=erasure_inventory(subject);
 IF actual IS DISTINCT FROM expected_inventory THEN
  RAISE EXCEPTION 'Reviewed Forums scope changed' USING ERRCODE='P0028';
 END IF;
 SELECT coalesce(jsonb_agg(entry ORDER BY ordinal),'[]') INTO required_review
 FROM jsonb_array_elements(actual) WITH ORDINALITY AS inv(entry,ordinal)
 WHERE entry->>'action' LIKE 'review-%';
 IF EXISTS (SELECT FROM jsonb_array_elements(actual) e WHERE e->>'action' IN ('held-evidence','conflicting-evidence')) OR
    required_review IS DISTINCT FROM reviewed_rows THEN
  RAISE EXCEPTION 'Forums evidence hold, retention conflict or missing independent row review' USING ERRCODE='P0028';
 END IF;

 -- Keep the exact scope and fence. Retire the subject's open cases, and
 -- unlink subject roles in surviving cases without closing those cases.
 UPDATE moderation_case c SET
  actor_id=CASE WHEN c.actor_id=subject THEN neutral ELSE c.actor_id END,
  original_reviewer=NULLIF(c.original_reviewer,subject),resolver_id=NULLIF(c.resolver_id,subject),
  request_id=gen_random_uuid(),request_digest=decode(repeat('00',32),'hex'),
  reason='[removed]',resolution=CASE WHEN c.resolution IS NOT NULL THEN '[removed]' END,
  state=CASE WHEN c.state='open' AND c.actor_id=subject THEN 'superseded' ELSE c.state END,
  stale_basis=CASE WHEN c.state='open' AND c.actor_id=subject THEN 'account-erasure' ELSE c.stale_basis END,version=c.version+1
 WHERE c.id IN (SELECT (e->'key'->>0)::uuid FROM jsonb_array_elements(required_review) e WHERE e->>'relation'='moderation_case');
 UPDATE moderation_event v SET actor_id=CASE WHEN v.actor_id=subject THEN neutral ELSE v.actor_id END,reason='[removed]'
 WHERE v.id IN (SELECT (e->'key'->>0)::bigint FROM jsonb_array_elements(required_review) e WHERE e->>'relation'='moderation_event');
 WITH disposal AS MATERIALIZED (
  SELECT (i->'key'->>0)::bigint AS id FROM jsonb_array_elements(required_review) i
  WHERE i->>'action'='review-dispose-evidence'
 ), released_holds AS (
  DELETE FROM erasure_evidence_hold h USING disposal d WHERE h.evidence_id=d.id AND NOT h.active
 ), ended_obligations AS (
  DELETE FROM erasure_evidence_retention r USING disposal d WHERE r.evidence_id=d.id AND NOT r.active
 )
 DELETE FROM moderation_evidence e USING disposal d WHERE e.id=d.id;

 WITH removed AS (DELETE FROM post_vote WHERE voter_id=subject RETURNING post_id)
 UPDATE post p SET score=p.score-1 FROM removed v WHERE p.id=v.post_id;
 WITH removed AS (DELETE FROM reply_vote WHERE voter_id=subject RETURNING reply_id)
 UPDATE reply r SET score=r.score-1 FROM removed v WHERE r.id=v.reply_id;
 DELETE FROM quota WHERE bucket='account:'||subject;
 DELETE FROM forum_admission.bucket WHERE account_id=subject;
 DELETE FROM authorization_proof WHERE actor_id=subject;

 UPDATE post SET author_id=neutral,title=NULL,body=NULL,policy=NULL,request_id=gen_random_uuid(),
  original_digest=decode(repeat('00',32),'hex'),created_at='epoch',deleted=true,version=version+1,
  review_version=review_version+1,reviewer_id=NULLIF(reviewer_id,subject) WHERE author_id=subject;
 UPDATE reply SET author_id=neutral,body=NULL,policy=NULL,request_id=gen_random_uuid(),
  original_digest=decode(repeat('00',32),'hex'),created_at='epoch',deleted=true,version=version+1,
  review_version=review_version+1,reviewer_id=NULLIF(reviewer_id,subject) WHERE author_id=subject;
 -- A retired reviewer remains different from a current live decision maker.
 UPDATE post SET reviewer_id=neutral,review_version=review_version+1 WHERE reviewer_id=subject;
 UPDATE reply SET reviewer_id=neutral,review_version=review_version+1 WHERE reviewer_id=subject;
END $$;

-- A second, fixture-only guard closes the quota-only path through the unextended
-- canonical eraser. Ordinary activity cannot set or bypass this trigger.
CREATE FUNCTION require_erased_forums() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
BEGIN
 IF erasure_inventory(OLD.id)<>'[]' THEN
  RAISE EXCEPTION 'Forums erasure requires an exact reviewed plan' USING ERRCODE='P0028';
 END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER fixture_require_erased_forums BEFORE DELETE ON public."user"
 FOR EACH ROW EXECUTE FUNCTION require_erased_forums();

-- The synthetic custody commitment is the exact JSON digest stored as the
-- canonical arm intent. Production uses a separately recoverable encrypted file.
CREATE FUNCTION erase_account(plan jsonb, session_proof text, credential_proof text, capability text) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE
 subject text:=plan->>'subject';
 case_id uuid:=(plan->>'caseId')::uuid;
 is_exception boolean;
 intent text:=encode(sha256(convert_to(plan::text,'UTF8')),'hex');
 pending public.account_deletion_request%ROWTYPE;
BEGIN
 IF plan->>'kind' IS NULL OR plan->>'kind' NOT IN ('ordinary','exceptional') OR
    subject IS NULL OR case_id IS NULL OR jsonb_typeof(plan->'inventory') IS DISTINCT FROM 'array' OR
    jsonb_typeof(plan->'reviewedRows') IS DISTINCT FROM 'array' THEN
  RAISE EXCEPTION 'Exact Forums case required' USING ERRCODE='42501';
 END IF;
 is_exception:=plan->>'kind'='exceptional';
 PERFORM 1 FROM public."user" WHERE id=subject FOR UPDATE;
 IF FOUND THEN
  SELECT * INTO pending FROM public.account_deletion_request r WHERE r.id=case_id AND r.user_id=subject FOR UPDATE;
  IF NOT FOUND OR pending.arm_intent_sha256 IS DISTINCT FROM intent OR
     (pending.exception_authority_sha256 IS NOT NULL)<>is_exception OR
     (NOT is_exception AND pending.nonce IS DISTINCT FROM capability) THEN
   RAISE EXCEPTION 'Reviewed Forums permit required' USING ERRCODE='P0027';
  END IF;
  -- Reuse canonical scope and epoch before applying any Forum dispositions.
  IF pending.armed_scope_sha256 IS DISTINCT FROM plan->>'canonicalScope' OR
     (public.account_deletion_arm_scope(case_id)->>'scopeSha256') IS DISTINCT FROM plan->>'canonicalScope' THEN
   RAISE EXCEPTION 'Reviewed account scope changed' USING ERRCODE='P0028';
  END IF;
  PERFORM erase_reviewed_rows(subject,plan->'inventory',plan->'reviewedRows');
 ELSIF NOT EXISTS (
  SELECT FROM public.account_deletion_receipt_store r WHERE r.id=case_id
   AND r.arm_intent_sha256=intent AND r.exceptional=is_exception AND r.expires_at>clock_timestamp()
   AND (is_exception OR r.nonce=capability)
 ) THEN
  RAISE EXCEPTION 'Forums outcome needs receipt reconciliation' USING ERRCODE='P0027';
 END IF;

 -- A canonical refusal rolls back all preceding Forum changes in the statement.
 IF is_exception THEN RETURN public.account_deletion_execute_exception(case_id,subject,intent); END IF;
 RETURN public.account_deletion_execute(subject,session_proof,credential_proof,capability);
END $$;

CREATE FUNCTION erase_forum_standard(plan jsonb, session_proof text, credential_proof text, capability text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, forum_fixture, pg_temp AS $$
BEGIN
 IF session_user<>current_database()||'_erase' OR (plan->>'custodySha256' ~ '^[0-9a-f]{64}$') IS NOT TRUE THEN
  RAISE EXCEPTION 'Forum erasure authority required' USING ERRCODE='42501';
 END IF;
 RETURN erase_account(plan,session_proof,credential_proof,capability);
END $$;

-- This predicate is evaluated from the target session and catalogue. Only the
-- already-connected operator can remain after the disposable connection fence.
CREATE FUNCTION assert_forum_fence() RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog, forum_fixture, pg_temp AS $$
BEGIN
 IF current_database() !~ '^forum_fixture_[a-f0-9]{32}$' OR
    NOT EXISTS(SELECT FROM pg_database WHERE datname=current_database() AND NOT datallowconn)
    OR EXISTS(SELECT FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid())
    OR EXISTS(SELECT FROM pg_prepared_xacts WHERE database=current_database()) THEN
  RAISE EXCEPTION 'Exclusive Forum database fence required' USING ERRCODE='42501';
 END IF;
END $$;

CREATE FUNCTION erase_forum_maintenance(plan jsonb, session_proof text, credential_proof text, capability text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, forum_fixture, pg_temp AS $$
BEGIN
 IF session_user<>current_database()||'_maint' OR (plan->>'custodySha256' ~ '^[0-9a-f]{64}$') IS NOT TRUE THEN
  RAISE EXCEPTION 'Forum maintenance authority required' USING ERRCODE='42501';
 END IF;
 PERFORM assert_forum_fence();
 RETURN erase_account(plan, session_proof, credential_proof, capability);
END $$;

CREATE FUNCTION fence_restored_forums() RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog, forum_fixture, pg_temp AS $$
DECLARE epoch uuid; proof_epoch uuid;
BEGIN
 PERFORM assert_forum_fence();
 epoch:=public.account_deletion_fence_restored_permits();
 UPDATE proof_generation SET generation=gen_random_uuid() RETURNING generation INTO proof_epoch;
 RETURN jsonb_build_object('permitEpoch',epoch,'proofGeneration',proof_epoch);
END $$;
