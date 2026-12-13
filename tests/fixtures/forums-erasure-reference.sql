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
  moderation_evidence,erasure_evidence_hold,erasure_evidence_retention,erasure_evidence_subject
  IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 WITH owned AS MATERIALIZED (
  SELECT id AS post_id,NULL::uuid AS reply_id FROM post WHERE author_id=subject
  UNION ALL SELECT post_id,id FROM reply WHERE author_id=subject
 ), cases AS MATERIALIZED (
  SELECT c.* FROM moderation_case c
  WHERE subject IN (c.actor_id,c.original_reviewer,c.resolver_id)
   OR EXISTS (SELECT FROM owned o WHERE o.post_id=c.post_id AND o.reply_id IS NOT DISTINCT FROM c.reply_id)
   OR EXISTS (SELECT FROM moderation_event v WHERE v.case_id=c.id AND v.actor_id=subject)
 ), events AS MATERIALIZED (
  SELECT v.* FROM moderation_event v
  WHERE v.actor_id=subject OR v.case_id IN (SELECT id FROM cases)
   OR EXISTS (SELECT FROM owned o WHERE o.post_id=v.post_id AND o.reply_id IS NOT DISTINCT FROM v.reply_id)
 ), evidence AS MATERIALIZED (
  SELECT e.*,EXISTS (SELECT FROM owned o WHERE o.post_id=e.post_id
    AND o.reply_id IS NOT DISTINCT FROM e.reply_id) AS subject_authored
  FROM moderation_evidence e
  WHERE EXISTS (SELECT FROM owned o WHERE o.post_id=e.post_id AND o.reply_id IS NOT DISTINCT FROM e.reply_id)
   OR EXISTS (SELECT FROM erasure_evidence_subject s WHERE s.evidence_id=e.id AND s.subject_id=subject)
   OR EXISTS (SELECT FROM cases c WHERE c.post_id=e.post_id AND c.reply_id IS NOT DISTINCT FROM e.reply_id
     AND c.content_version=e.content_version)
   OR EXISTS (SELECT FROM events v WHERE v.post_id=e.post_id AND v.reply_id IS NOT DISTINCT FROM e.reply_id
     AND v.content_version=e.content_version)
 ), case_edges AS (
  -- Post and reply IDs identify different targets. A review-version change
  -- never changes the immutable content revision that owns the snapshot.
  SELECT e.id AS evidence_id,c.id AS case_id,NULL::bigint AS event_id,NULL::jsonb AS event
  FROM evidence e JOIN moderation_case c ON c.post_id=e.post_id
   AND c.reply_id IS NOT DISTINCT FROM e.reply_id AND c.content_version=e.content_version
  UNION ALL
  SELECT e.id,v.case_id,v.id,to_jsonb(v)
  FROM evidence e JOIN moderation_event v ON v.post_id=e.post_id
   AND v.reply_id IS NOT DISTINCT FROM e.reply_id AND v.content_version=e.content_version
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
  SELECT 'post' AS relation,jsonb_build_array(p.id) AS key,to_jsonb(p) AS data,
   CASE WHEN p.author_id=subject THEN 'tombstone' ELSE 'unlink-reviewer' END AS action
  FROM post p WHERE subject IN (p.author_id,p.reviewer_id)
  UNION ALL SELECT 'reply',jsonb_build_array(r.id),to_jsonb(r),
   CASE WHEN r.author_id=subject THEN 'tombstone' ELSE 'unlink-reviewer' END
   FROM reply r WHERE subject IN (r.author_id,r.reviewer_id)
  UNION ALL SELECT 'post_vote',jsonb_build_array(v.post_id),to_jsonb(v),'remove-vote'
   FROM post_vote v WHERE v.voter_id=subject
  UNION ALL SELECT 'reply_vote',jsonb_build_array(v.post_id,v.reply_id),to_jsonb(v),'remove-vote'
   FROM reply_vote v WHERE v.voter_id=subject
  UNION ALL SELECT 'quota',jsonb_build_array(q.action),to_jsonb(q),'remove-quota'
   FROM quota q WHERE q.bucket='account:'||subject
  UNION ALL SELECT 'moderation_case',jsonb_build_array(c.id),to_jsonb(c),'review-case' FROM cases c
  UNION ALL SELECT 'moderation_event',jsonb_build_array(v.id),to_jsonb(v),'review-event' FROM events v
  UNION ALL SELECT 'moderation_evidence',jsonb_build_array(e.id),e.data,e.action FROM evidence_scope e
 ), entries AS (
  SELECT relation,key,action,encode(sha256(convert_to(data::text,'UTF8')),'hex') AS digest FROM rows
 )
 SELECT coalesce(jsonb_agg(to_jsonb(entries) ORDER BY relation COLLATE "C",key),'[]') INTO inventory FROM entries;
 RETURN inventory;
END $$;
