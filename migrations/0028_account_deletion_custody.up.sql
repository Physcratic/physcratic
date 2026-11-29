BEGIN;

-- Keep canonical 0027 installed. Scope fingerprints use the function body,
-- independent of the approved schema name used by disposable fixtures.
DO $predecessor$
DECLARE schema_name text := current_schema();
BEGIN
 IF EXISTS (
  SELECT FROM (VALUES
   ('account_deletion_arm(uuid,text,text,text,timestamptz)','224242fa5cec95c816dd86824466862d06bbf71af4e6ed25579c881e841a16fe',false),
   ('account_deletion_arm_scope(uuid)','687404fc22bc23b26724762369d4ca4a252c47f7f8b103505854a4f4b5e4a998',false),
   ('account_deletion_disarm(uuid,text)','ee6abf9d1bf449982d99ad2e79d565da72e1bda4daee21b1caef5861f5761244',false),
   ('account_deletion_execute(text,text,text,text)','14abb9b56a4786c4a6d30dd7e7fe23e37a1f11e08a04123247729b3c7ccbbb5d',true),
   ('account_deletion_open_request(text,text,text,text)','ef084b644a322fc303c47f35be715a0d769162f3e6b0987334b958d8168e813d',true),
   ('account_deletion_scope(text)','50928ad6303972eeea9f41ad0b5c83b21cdcc1782aad39e532c4d5806b3451a4',false),
   ('account_deletion_upload_finished(text,text,text)','f5c748153e8851a8a53fdb1e266d190d58d0e029607da76be7f81261c3542cea',true)
  ) AS expected(signature,body_sha256,security_definer)
  LEFT JOIN pg_proc p ON p.oid=to_regprocedure(format('%I.%s',schema_name,expected.signature))
  WHERE p.oid IS NULL OR p.proowner<>current_user::regrole OR p.prosecdef<>expected.security_definer
   OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog, '||quote_ident(schema_name)||', pg_temp']
   OR encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')<>expected.body_sha256
   OR (NOT expected.security_definer AND (
     p.proacl IS NULL OR EXISTS (SELECT FROM aclexplode(p.proacl) a WHERE a.grantee<>p.proowner)
   ))
 ) THEN RAISE EXCEPTION 'Unexpected canonical 0027 authorization routines, ownership or ACL'; END IF;
END $predecessor$;

-- Old NULL receipt associations and all legacy receipts are retained. A
-- conflicting non-NULL digest stops the entire upgrade for adjudication.
ALTER TABLE account_deletion_receipt_store ADD UNIQUE (arm_intent_sha256);

-- This epoch changes the scope of every stored 0027 permit. Keep its original
-- digest, scope and expiry as evidence until the operator explicitly disarms
-- the exact stale permit. Any fresh permit requires a new scope and intent.
ALTER TABLE account_deletion_policy
 ADD COLUMN permit_epoch uuid NOT NULL DEFAULT gen_random_uuid();

CREATE OR REPLACE FUNCTION account_deletion_scope(subject text) RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE snapshot jsonb; epoch uuid;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN
   RAISE EXCEPTION 'Erasure scope requires a current snapshot' USING ERRCODE='25000';
 END IF;
 SELECT permit_epoch INTO STRICT epoch FROM account_deletion_policy FOR SHARE;
 LOCK TABLE authored_problem, author_media, author_revision_media, solution_evidence,
  community_profile_media, community_medal_claim, community_external_medal,
  account_deletion_pending_upload, account_deletion_publication, account_deletion_evidence,
  account_deletion_case_link IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 WITH owned AS (
   SELECT p.id, p.state, p.published_revision_id, d.continuing_display_authorized, d.reviewed_revision_id,
          d.review_reference, encode(sha256(convert_to(d.rights_basis,'UTF8')),'hex') AS rights_basis_sha256
   FROM authored_problem p LEFT JOIN account_deletion_publication d ON d.problem_id=p.id
   WHERE p.owner_id=subject
 ), paths AS (
   SELECT 'author' AS provider, m.pathname,
     EXISTS(SELECT FROM author_revision_media r WHERE r.media_id=m.id) AS revision_dependency
   FROM author_media m JOIN owned p ON p.id=m.problem_id
   UNION ALL SELECT 'author', pathname, false FROM solution_evidence WHERE "userId"=subject
   UNION ALL SELECT 'profile', pathname, false FROM community_profile_media WHERE user_id=subject
   UNION ALL SELECT 'medal', pathname, false FROM community_medal_claim WHERE user_id=subject
 ), scoped_paths AS (
   SELECT m.*, h.provider IS NOT NULL AS held,
     encode(sha256(convert_to(to_jsonb(h)::text,'UTF8')),'hex') AS hold_sha256
   FROM paths m LEFT JOIN account_deletion_pending_upload h USING (provider, pathname)
 )
 SELECT jsonb_build_object(
   'permitEpoch', epoch,
   'subjectFingerprint', encode(sha256(convert_to(jsonb_build_array(u.id,u."createdAt")::text,'UTF8')),'hex'),
   'emailSha256', encode(sha256(convert_to(u.email,'UTF8')),'hex'),
   'publications', coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM owned p), '[]'),
   'paths', coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.provider,m.pathname,m.revision_dependency) FROM scoped_paths m), '[]'),
   'evidenceSha256', encode(sha256(convert_to(jsonb_build_array(
     (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM account_deletion_evidence e WHERE e.subject_id=subject),
     (SELECT jsonb_agg(to_jsonb(l) ORDER BY l.source_relation,l.source_key) FROM account_deletion_case_link l WHERE l.subject_id=subject)
   )::text,'UTF8')),'hex'),
   'tallyReferences', coalesce((SELECT jsonb_agg(tally_reference ORDER BY tally_reference)
     FROM community_external_medal WHERE user_id=subject), '[]')
 ) INTO STRICT snapshot FROM "user" u WHERE u.id=subject;
 RETURN snapshot;
END $$;

CREATE OR REPLACE FUNCTION account_deletion_arm_scope(case_id uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE subject text; snapshot jsonb;
BEGIN
 PERFORM account_deletion_policy_ready();
 SELECT user_id INTO subject FROM account_deletion_request
 WHERE id=case_id AND expires_at>clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'Pending request not found' USING ERRCODE='P0027'; END IF;
 PERFORM 1 FROM "user" WHERE id=subject FOR UPDATE;
 PERFORM 1 FROM account_deletion_request
 WHERE id=case_id AND user_id=subject AND expires_at>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pending request not found' USING ERRCODE='P0027'; END IF;
 snapshot:=account_deletion_scope(subject);
 RETURN jsonb_build_object('subject', subject, 'scope', snapshot, 'scopeSha256',
   encode(sha256(convert_to(snapshot::text,'UTF8')),'hex'));
END $$;

CREATE OR REPLACE FUNCTION account_deletion_arm(case_id uuid, expected_subject text, expected_scope text,
 intent_sha256 text, expires timestamptz) RETURNS uuid
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE current_scope jsonb; existing account_deletion_request%ROWTYPE;
BEGIN
 IF expected_subject IS NULL OR (expected_scope ~ '^[a-f0-9]{64}$') IS NOT TRUE
    OR (intent_sha256 ~ '^[a-f0-9]{64}$') IS NOT TRUE
    OR (expires>clock_timestamp() AND expires<=clock_timestamp()+interval '24 hours') IS NOT TRUE
 THEN RAISE EXCEPTION 'Invalid arm intent'; END IF;
 current_scope:=account_deletion_arm_scope(case_id);
 IF current_scope->>'subject' IS DISTINCT FROM expected_subject
    OR current_scope->>'scopeSha256' IS DISTINCT FROM expected_scope THEN
   RAISE EXCEPTION 'Reviewed erasure scope changed' USING ERRCODE='P0028';
 END IF;
 SELECT * INTO STRICT existing FROM account_deletion_request WHERE id=case_id;
 IF expires>existing.expires_at THEN RAISE EXCEPTION 'Approval exceeds the request lifetime'; END IF;
 IF EXISTS (SELECT FROM account_deletion_receipt_store WHERE arm_intent_sha256=intent_sha256) THEN
   RAISE EXCEPTION 'Arm intent was consumed';
 END IF;
 IF intent_sha256=ANY(existing.revoked_arm_intents) THEN RAISE EXCEPTION 'Arm intent was revoked'; END IF;
 IF existing.arm_intent_sha256 IS NOT NULL THEN
   IF existing.arm_intent_sha256=intent_sha256 AND existing.armed_scope_sha256=expected_scope
      AND existing.armed_until=expires THEN RETURN case_id; END IF;
   RAISE EXCEPTION 'Request already has a different arm intent';
 END IF;
 UPDATE account_deletion_request SET arm_intent_sha256=intent_sha256,
   armed_scope_sha256=expected_scope, armed_until=expires WHERE id=case_id;
 RETURN case_id;
END $$;

CREATE FUNCTION account_deletion_fence_restored_permits() RETURNS uuid
LANGUAGE sql SET search_path FROM CURRENT AS $$
 UPDATE account_deletion_policy SET permit_epoch=gen_random_uuid() RETURNING permit_epoch
$$;

REVOKE ALL ON FUNCTION account_deletion_fence_restored_permits() FROM PUBLIC;
COMMENT ON FUNCTION account_deletion_fence_restored_permits() IS '0028_account_deletion_custody';

DO $configuration$
DECLARE schema_name text := current_schema(); signature text;
BEGIN
 FOREACH signature IN ARRAY ARRAY['account_deletion_scope(text)', 'account_deletion_arm_scope(uuid)',
  'account_deletion_arm(uuid,text,text,text,timestamptz)', 'account_deletion_fence_restored_permits()']
 LOOP
  EXECUTE format('ALTER FUNCTION %I.%s SET search_path=pg_catalog,%I,pg_temp',schema_name,signature,schema_name);
  IF EXISTS (SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
   WHERE p.oid=to_regprocedure(format('%I.%s',schema_name,signature)) AND a.grantee<>p.proowner)
  THEN RAISE EXCEPTION 'Unexpected owner-only erasure ACL'; END IF;
 END LOOP;
 ALTER FUNCTION account_deletion_scope(text) SET timezone='UTC';
END $configuration$;

COMMIT;
