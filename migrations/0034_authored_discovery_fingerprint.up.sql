-- Apply once under the migration owner's reviewed transaction and ledger.
-- Versioned expression semantics are immutable. A change requires new functions and an index.
CREATE FUNCTION public.authored_statement_blocks_v1(blocks jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE STRICT SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  block jsonb;
  span jsonb;
  result jsonb := '[]';
BEGIN
  IF jsonb_typeof(blocks) IS DISTINCT FROM 'array' THEN RETURN NULL; END IF;
  FOR block IN SELECT value FROM jsonb_array_elements(blocks) LOOP
    IF jsonb_typeof(block) IS DISTINCT FROM 'object' THEN RETURN NULL; END IF;
    CASE block->>'kind'
      WHEN 'math' THEN
        IF jsonb_typeof(block->'latex') IS DISTINCT FROM 'string'
          OR block - ARRAY['id', 'latex'] <> '{"kind":"math"}' THEN RETURN NULL; END IF;
        result := result || jsonb_build_array(jsonb_build_array('math', block->'latex'));
      WHEN 'text' THEN
        IF jsonb_typeof(block->'spans') IS DISTINCT FROM 'array'
          OR block - ARRAY['id', 'spans'] <> '{"kind":"text"}' THEN RETURN NULL; END IF;
        FOR span IN SELECT value FROM jsonb_array_elements(block->'spans') LOOP
          IF jsonb_typeof(span) IS DISTINCT FROM 'object' THEN RETURN NULL; END IF;
          IF NOT coalesce(
            (span->>'kind' = 'text' AND jsonb_typeof(span->'text') = 'string' AND span - 'text' = '{"kind":"text"}')
            OR (span->>'kind' = 'math' AND jsonb_typeof(span->'latex') = 'string' AND span - 'latex' = '{"kind":"math"}'),
            false) THEN RETURN NULL; END IF;
        END LOOP;
        result := result || jsonb_build_array(jsonb_build_array('text', block->'spans'));
      ELSE RETURN NULL;
    END CASE;
  END LOOP;
  RETURN result;
END $$;

CREATE FUNCTION public.authored_statement_v1(document jsonb, version integer) RETURNS bytea
LANGUAGE plpgsql IMMUTABLE STRICT SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  section jsonb;
  part jsonb;
  lead jsonb;
  body jsonb;
  prompt jsonb;
  parts jsonb;
  sections jsonb := '[]';
  canonical bytea;
BEGIN
  IF version <> 1 OR document->'attachments' IS DISTINCT FROM '[]'::jsonb
    OR jsonb_typeof(document->'title') IS DISTINCT FROM 'string'
    OR jsonb_typeof(document->'sections') IS DISTINCT FROM 'array'
    OR octet_length(convert_to(document::text, 'UTF8')) > 32768 THEN RETURN NULL; END IF;
  lead := public.authored_statement_blocks_v1(document->'context');
  IF lead IS NULL THEN RETURN NULL; END IF;
  FOR section IN SELECT value FROM jsonb_array_elements(document->'sections') LOOP
    IF jsonb_typeof(section->'title') IS DISTINCT FROM 'string'
      OR jsonb_typeof(section->'parts') IS DISTINCT FROM 'array' THEN RETURN NULL; END IF;
    body := public.authored_statement_blocks_v1(section->'blocks');
    IF body IS NULL THEN RETURN NULL; END IF;
    parts := '[]';
    FOR part IN SELECT value FROM jsonb_array_elements(section->'parts') LOOP
      IF jsonb_typeof(part->'label') IS DISTINCT FROM 'string'
        OR NOT coalesce(part->>'answerMode' IN ('numeric', 'expression', 'manual'), false) THEN RETURN NULL; END IF;
      prompt := public.authored_statement_blocks_v1(part->'blocks');
      IF prompt IS NULL THEN RETURN NULL; END IF;
      parts := parts || jsonb_build_array(jsonb_build_array(part->'label', part->'answerMode', prompt));
    END LOOP;
    sections := sections || jsonb_build_array(jsonb_build_array(section->'title', body, parts));
  END LOOP;
  canonical := convert_to(jsonb_build_array('authored-statement-v1', document->'title', lead, sections)::text, 'UTF8');
  IF octet_length(canonical) > 32768 THEN RETURN NULL; END IF;
  RETURN canonical;
END $$;

CREATE INDEX authored_revision_statement_v1_idx ON public.authored_revision
  (pg_catalog.sha256(public.authored_statement_v1(content, schema_version)), problem_id, id)
  WHERE public.authored_statement_v1(content, schema_version) IS NOT NULL;
