-- Synthetic checks. Roll back all test data before dumping or checking erasure state.
BEGIN;
SET LOCAL ROLE restore_owner;
SET LOCAL search_path=pg_catalog,public;
DO $$
DECLARE
  problem uuid := '88888888-0000-4000-8000-000000000001';
  revision uuid := '88888888-0000-4000-8000-000000000002';
  part uuid := '88888888-0000-4000-8000-000000000003';
  doc jsonb := jsonb_build_object('title','Wave  Ω', 'attachments','[]'::jsonb,
    'context','[{"kind":"math","latex":"x²=4"},{"kind":"text","spans":[{"kind":"text","text":" α  β "},{"kind":"math","latex":"x²"}]}]'::jsonb,
    'sections',jsonb_build_array(jsonb_build_object('title','Section A','blocks','[]'::jsonb,
      'parts',jsonb_build_array(jsonb_build_object('id',part,'label','a','answerMode','numeric','blocks','[]'::jsonb)))));
  expected bytea := public.authored_statement_v1(doc,1);
  changed jsonb;
  key bytea;
BEGIN
  IF expected IS NULL OR public.authored_statement_v1(jsonb_set(doc,'{context,0,id}',to_jsonb(revision)),1)
      IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Fingerprint must ignore record IDs'; END IF;
  FOR changed IN SELECT * FROM (VALUES
    (jsonb_set(doc,'{title}', '"Wave Ω"')),
    (jsonb_set(doc,'{context,0,latex}', '"x2=4"')),
    (jsonb_set(doc,'{context,1,spans,0,text}', '" α β "')),
    (jsonb_set(doc,'{sections,0,title}', '"Section B"')),
    (jsonb_set(doc,'{sections,0,parts,0,label}', '"b"')),
    (jsonb_set(doc,'{sections,0,parts,0,answerMode}', '"expression"')),
    (jsonb_set(doc,'{context}', jsonb_build_array(doc#>'{context,1}',doc#>'{context,0}'))),
    (jsonb_set(doc,'{sections,0,parts}', (doc#>'{sections,0,parts}') || (doc#>'{sections,0,parts}')))
  ) AS differences(value)
  LOOP
    IF public.authored_statement_v1(changed,1) IS NULL OR public.authored_statement_v1(changed,1)=expected
    THEN RAISE EXCEPTION 'Distinct canonical statement collapsed'; END IF;
  END LOOP;

  IF public.authored_statement_v1(doc,2) IS NOT NULL
    OR public.authored_statement_v1(jsonb_set(doc,'{attachments}','[{"purpose":"solution-pdf"}]'),1) IS NOT NULL
    OR public.authored_statement_v1(jsonb_set(doc,'{context,1,spans}','[1,null,"text"]'),1) IS NOT NULL
    OR public.authored_statement_v1(jsonb_set(doc,'{sections,0,blocks}','{}'),1) IS NOT NULL
    OR public.authored_statement_v1(jsonb_set(doc,'{title}',to_jsonb(repeat('x',32768))),1) IS NOT NULL
  THEN RAISE EXCEPTION 'Ineligible content received a fingerprint'; END IF;

  INSERT INTO public.authored_problem(id,slug,owner_id) VALUES(problem,'synthetic-fingerprint-test','synthetic-restore-b');
  INSERT INTO public.authored_revision_part VALUES(revision,part,'numeric');
  INSERT INTO public.authored_revision_private_part VALUES(revision,part,'numeric',
    jsonb_build_object('partId',part,'key',jsonb_build_object('kind','numeric')));
  INSERT INTO public.authored_revision(id,problem_id,number,content) VALUES(revision,problem,1,doc);
  UPDATE public.authored_problem SET state='published',published_revision_id=revision WHERE id=problem;
  SET CONSTRAINTS ALL IMMEDIATE;
  key := sha256(expected);
  IF NOT EXISTS (SELECT FROM public.authored_revision r
      WHERE r.id=revision AND public.authored_statement_v1(r.content,r.schema_version) IS NOT NULL
        AND sha256(public.authored_statement_v1(r.content,r.schema_version))=key
        AND public.authored_statement_v1(r.content,r.schema_version)=expected)
  THEN RAISE EXCEPTION 'Sealed revision missing its exact fingerprint'; END IF;
END $$;
SET LOCAL ROLE restore_runtime;
DO $$ BEGIN
  PERFORM public.authored_statement_v1('{}',1);
  IF has_table_privilege(current_user,'public.authored_revision','SELECT')
    OR has_table_privilege(current_user,'public.authored_revision_private_part','SELECT')
  THEN RAISE EXCEPTION 'Synthetic runtime acquired table privileges'; END IF;
END $$;
ROLLBACK;
\echo PASS canonical distinctions, malformed inputs, sealed insertion and restricted invocation
