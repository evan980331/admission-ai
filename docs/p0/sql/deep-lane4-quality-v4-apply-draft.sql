-- deep-lane4 quality v4 APPLY DRAFT (2026-12-31) -- NOT EXECUTED
-- GATE: coordinator/user must choose scope explicitly before execution:
--   'core'   = anti-whitewash recompute at current READY scope
--              (expected: status changes 0; reason change 1 row, 009432
--               gains screeningSubjectRules; 116 READY 2158/PARTIAL 82 kept)
--   'strict' = core + official first_stage_weight + APCS detail availability
--              (expected: 116 READY 0/PARTIAL 2240; 115 READY 2137/PARTIAL 69;
--               READY-only API would return no 116 rows -- decision required)
-- Default below is 'core' AND the file ends in ROLLBACK.
-- WARNING: scripts/neon_exec.py --batch strips BEGIN/COMMIT/ROLLBACK and
-- commits; never run this draft with --batch. Use a single psql session,
-- review the in-transaction SELECTs, then change ROLLBACK to COMMIT.
-- Backup branch must be confirmed before any execution.
BEGIN;
DO $$
BEGIN
  IF (SELECT count(*) FROM department_admissions WHERE year=115 AND quality_status='READY') <> 2206
     OR (SELECT count(*) FROM department_admissions WHERE year=116 AND quality_status='READY') <> 2158
     OR (SELECT count(*) FROM department_admissions WHERE year=116 AND quality_status='PARTIAL') <> 82 THEN
    RAISE EXCEPTION 'quality v4 guard: pre-state is not 115 READY 2206 / 116 READY 2158 PARTIAL 82';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS quality_v4_audit_20261231 (
  admission_id uuid PRIMARY KEY, scope text NOT NULL,
  before_status text, before_reason text, after_status text, after_reason text,
  created_at timestamptz NOT NULL DEFAULT now());
WITH base AS (
  SELECT a.id, a.year, a.quality_status AS current_status, a.null_reason AS current_reason,
         a.quota, a.source_url, a.source_html_sha256, a.parser_version, a.first_stage_weight,
         s.school_code,
         EXISTS (SELECT 1 FROM second_stage_items x WHERE x.admission_id=a.id) AS has_stage2,
         EXISTS (SELECT 1 FROM review_requirements x WHERE x.admission_id=a.id) AS has_review,
         EXISTS (SELECT 1 FROM screening_sequences x WHERE x.admission_id=a.id) AS has_seq,
         EXISTS (SELECT 1 FROM screening_subject_rules x WHERE x.admission_id=a.id) AS has_ssr,
         EXISTS (SELECT 1 FROM tech_screening_items x WHERE x.admission_id=a.id) AS has_tech_items,
         EXISTS (SELECT 1 FROM second_stage_items x WHERE x.admission_id=a.id AND x.position>=9000) AS has_pos9000,
         EXISTS (SELECT 1 FROM apcs_requirements x WHERE x.admission_id=a.id) AS has_apcs_rows,
         (SELECT count(*) FROM row_source_links) > 0
           AND NOT EXISTS (SELECT 1 FROM row_source_links r WHERE r.row_id=a.id) AS evidence_missing,
         (a.chinese_requirement IS NULL AND a.english_requirement IS NULL
          AND a.math_a_requirement IS NULL AND a.math_b_requirement IS NULL
          AND a.social_requirement IS NULL AND a.science_requirement IS NULL
          AND a.english_listening_requirement IS NULL) AS gsat_req_all_null,
         i.id AS identity_id, i.department_name_year, i.department_code_year, i.identity_confidence,
         f.apcs_detail_status, f.flag_basis,
         w.derived_status,
         coalesce(string_to_array(a.null_reason, ','), ARRAY[]::text[]) AS cur_tokens
  FROM department_admissions a
  JOIN departments d ON d.id=a.department_id
  JOIN schools s ON s.id=d.school_id
  LEFT JOIN department_year_identity i
    ON i.department_id=a.department_id AND i.academic_year=a.year
  LEFT JOIN v_apcs_requirement_flag f ON f.admission_id=a.id
  LEFT JOIN v_first_stage_weight_derived w ON w.admission_id=a.id
  WHERE a.year IN (115,116)
),
flags AS (
  SELECT *,
    (source_html_sha256 IS NOT NULL AND parser_version IS NOT NULL
     AND has_stage2 AND has_review AND has_seq AND NOT evidence_missing) AS detail_complete,
    (has_tech_items AND has_stage2 AND gsat_req_all_null) AS pure_tech_exempt,
    -- APCS official availability: 116 official table rows ONLY.
    -- 115 apcs_requirements rows are the disabled fake table and never clear a token.
    (year=116 AND has_apcs_rows AND apcs_detail_status='available_official_116_table')
      AS apcs_official_available,
    -- has_apcs_requirement boolean in the flag view is tri-state (NULL when
    -- null_reason IS NULL); v4 therefore keys on apcs_detail_status, never on that boolean.
    (apcs_detail_status='unavailable_disabled_fake_table') AS apcs_evidence_unavailable,
    ('apcsRequirementsMissing' = ANY(cur_tokens) OR 'apcsRequirements' = ANY(cur_tokens))
      AS has_apcs_token
  FROM base
),
tokens AS (
  SELECT *,
    ARRAY_REMOVE(ARRAY[
      CASE WHEN quota IS NULL THEN 'quota' END,
      CASE WHEN source_url IS NULL THEN 'sourceUrl' END,
      CASE WHEN source_html_sha256 IS NULL THEN 'sourceHtmlSha256' END,
      CASE WHEN parser_version IS NULL THEN 'parserVersion' END,
      CASE WHEN NOT has_stage2 THEN 'secondStageItems' END,
      CASE WHEN NOT has_review THEN 'reviewRequirements' END,
      CASE WHEN NOT has_seq THEN 'screeningSequences' END,
      CASE WHEN evidence_missing THEN 'evidenceChain' END,
      CASE WHEN NOT has_ssr AND NOT pure_tech_exempt THEN 'screeningSubjectRules' END,
      CASE WHEN identity_id IS NULL OR department_name_year IS NULL
                OR department_code_year IS NULL THEN 'identityMissing' END,
      -- core APCS: token-backed gap, or 116 evidence without official detail.
      -- (115 host-presence alone is strict-only; see strict_extra.)
      CASE WHEN NOT apcs_official_available
                AND (has_apcs_token OR (year=116 AND apcs_evidence_unavailable))
           THEN 'apcsRequirementsMissing' END
    ], NULL) AS computed_core,
    ARRAY_REMOVE(ARRAY[
      -- strict APCS: any APCS evidence whose detail is unavailable (115 fake-table hosts).
      CASE WHEN apcs_evidence_unavailable AND NOT apcs_official_available
           THEN 'apcsRequirementsMissing' END,
      -- strict weight: official column only; derived view NEVER clears this.
      -- explicit '0%' is non-null and passes; NULL is never rewritten to 0.
      CASE WHEN first_stage_weight IS NULL
                AND derived_status='source_blank_unverified_not_zero'
           THEN 'firstStageWeightSourceBlankUnverified'
           WHEN first_stage_weight IS NULL THEN 'firstStageWeightMissing' END
    ], NULL) AS strict_extra,
    -- preserved tokens: fail-closed. Non-auto-clearable tokens survive every recompute
    -- until an adjudicated update (official evidence) removes them; unknown tokens too.
    ARRAY(
      SELECT t FROM unnest(cur_tokens) AS t
      WHERE t IN ('identity_mismatch','quota_index_mismatch')
         OR t NOT IN ('detail_not_captured','sourceHtmlSha256','parserVersion',
                      'screeningSubjectRules','subjectRequirements','secondStageItems',
                      'reviewRequirements','screeningSequences','techScreening',
                      'admissionScheduleDates','evidenceChain','quotaIndexSummaryUnverified',
                      'quota_index_mismatch','identity_mismatch','identityMissing',
                      'apcsRequirements','apcsRequirementsMissing','secondStageRowCountDrift',
                      'quota','sourceUrl','firstStageWeightMissing',
                      'firstStageWeightSourceBlankUnverified','test_fixture_not_official')
         OR (t IN ('detail_not_captured','techScreening','admissionScheduleDates',
                   'quotaIndexSummaryUnverified') AND NOT detail_complete)
         OR (t='secondStageRowCountDrift' AND has_pos9000)
      -- all other known tokens are conditionally clearable and are recomputed above:
      -- detail/sha/parser/stage2/review/seq/evidence/subject from child presence,
      -- apcs only via 116 official rows, weight only via official first_stage_weight.
    ) AS preserved
  FROM flags
),
scored AS (
  SELECT id, year, current_status, current_reason, identity_confidence,
    CASE WHEN school_code LIKE 'TEST%' OR current_status='QUARANTINE' THEN 'QUARANTINE'
         WHEN cardinality(computed_core || preserved) > 0 THEN 'PARTIAL'
         ELSE 'READY' END AS core_status,
    CASE WHEN school_code LIKE 'TEST%' OR current_status='QUARANTINE' THEN 'QUARANTINE'
         WHEN cardinality(computed_core || strict_extra || preserved) > 0 THEN 'PARTIAL'
         ELSE 'READY' END AS strict_status,
    (SELECT NULLIF(string_agg(t, ',' ORDER BY ord), '')
       FROM (SELECT t, min(ord) AS ord
               FROM unnest(computed_core || preserved) WITH ORDINALITY AS u(t,ord)
              GROUP BY t) z) AS core_reason,
    (SELECT NULLIF(string_agg(t, ',' ORDER BY ord), '')
       FROM (SELECT t, min(ord) AS ord
               FROM unnest(computed_core || strict_extra || preserved) WITH ORDINALITY AS u(t,ord)
              GROUP BY t) z) AS strict_reason,
    computed_core, strict_extra, preserved
  FROM tokens
)

, params AS (SELECT 'core'::text AS scope),
chosen AS (
  SELECT s.*, p.scope,
    CASE WHEN p.scope='strict' THEN s.strict_status ELSE s.core_status END AS new_status,
    CASE WHEN p.scope='strict' THEN s.strict_reason ELSE s.core_reason END AS new_reason
  FROM scored s CROSS JOIN params p
)
INSERT INTO quality_v4_audit_20261231
  (admission_id, scope, before_status, before_reason, after_status, after_reason)
SELECT id, scope, current_status, current_reason, new_status, new_reason FROM chosen
WHERE current_status IS DISTINCT FROM new_status
   OR current_reason IS DISTINCT FROM new_reason
ON CONFLICT (admission_id) DO NOTHING;
WITH base AS (
  SELECT a.id, a.year, a.quality_status AS current_status, a.null_reason AS current_reason,
         a.quota, a.source_url, a.source_html_sha256, a.parser_version, a.first_stage_weight,
         s.school_code,
         EXISTS (SELECT 1 FROM second_stage_items x WHERE x.admission_id=a.id) AS has_stage2,
         EXISTS (SELECT 1 FROM review_requirements x WHERE x.admission_id=a.id) AS has_review,
         EXISTS (SELECT 1 FROM screening_sequences x WHERE x.admission_id=a.id) AS has_seq,
         EXISTS (SELECT 1 FROM screening_subject_rules x WHERE x.admission_id=a.id) AS has_ssr,
         EXISTS (SELECT 1 FROM tech_screening_items x WHERE x.admission_id=a.id) AS has_tech_items,
         EXISTS (SELECT 1 FROM second_stage_items x WHERE x.admission_id=a.id AND x.position>=9000) AS has_pos9000,
         EXISTS (SELECT 1 FROM apcs_requirements x WHERE x.admission_id=a.id) AS has_apcs_rows,
         (SELECT count(*) FROM row_source_links) > 0
           AND NOT EXISTS (SELECT 1 FROM row_source_links r WHERE r.row_id=a.id) AS evidence_missing,
         (a.chinese_requirement IS NULL AND a.english_requirement IS NULL
          AND a.math_a_requirement IS NULL AND a.math_b_requirement IS NULL
          AND a.social_requirement IS NULL AND a.science_requirement IS NULL
          AND a.english_listening_requirement IS NULL) AS gsat_req_all_null,
         i.id AS identity_id, i.department_name_year, i.department_code_year, i.identity_confidence,
         f.apcs_detail_status, f.flag_basis,
         w.derived_status,
         coalesce(string_to_array(a.null_reason, ','), ARRAY[]::text[]) AS cur_tokens
  FROM department_admissions a
  JOIN departments d ON d.id=a.department_id
  JOIN schools s ON s.id=d.school_id
  LEFT JOIN department_year_identity i
    ON i.department_id=a.department_id AND i.academic_year=a.year
  LEFT JOIN v_apcs_requirement_flag f ON f.admission_id=a.id
  LEFT JOIN v_first_stage_weight_derived w ON w.admission_id=a.id
  WHERE a.year IN (115,116)
),
flags AS (
  SELECT *,
    (source_html_sha256 IS NOT NULL AND parser_version IS NOT NULL
     AND has_stage2 AND has_review AND has_seq AND NOT evidence_missing) AS detail_complete,
    (has_tech_items AND has_stage2 AND gsat_req_all_null) AS pure_tech_exempt,
    -- APCS official availability: 116 official table rows ONLY.
    -- 115 apcs_requirements rows are the disabled fake table and never clear a token.
    (year=116 AND has_apcs_rows AND apcs_detail_status='available_official_116_table')
      AS apcs_official_available,
    -- has_apcs_requirement boolean in the flag view is tri-state (NULL when
    -- null_reason IS NULL); v4 therefore keys on apcs_detail_status, never on that boolean.
    (apcs_detail_status='unavailable_disabled_fake_table') AS apcs_evidence_unavailable,
    ('apcsRequirementsMissing' = ANY(cur_tokens) OR 'apcsRequirements' = ANY(cur_tokens))
      AS has_apcs_token
  FROM base
),
tokens AS (
  SELECT *,
    ARRAY_REMOVE(ARRAY[
      CASE WHEN quota IS NULL THEN 'quota' END,
      CASE WHEN source_url IS NULL THEN 'sourceUrl' END,
      CASE WHEN source_html_sha256 IS NULL THEN 'sourceHtmlSha256' END,
      CASE WHEN parser_version IS NULL THEN 'parserVersion' END,
      CASE WHEN NOT has_stage2 THEN 'secondStageItems' END,
      CASE WHEN NOT has_review THEN 'reviewRequirements' END,
      CASE WHEN NOT has_seq THEN 'screeningSequences' END,
      CASE WHEN evidence_missing THEN 'evidenceChain' END,
      CASE WHEN NOT has_ssr AND NOT pure_tech_exempt THEN 'screeningSubjectRules' END,
      CASE WHEN identity_id IS NULL OR department_name_year IS NULL
                OR department_code_year IS NULL THEN 'identityMissing' END,
      -- core APCS: token-backed gap, or 116 evidence without official detail.
      -- (115 host-presence alone is strict-only; see strict_extra.)
      CASE WHEN NOT apcs_official_available
                AND (has_apcs_token OR (year=116 AND apcs_evidence_unavailable))
           THEN 'apcsRequirementsMissing' END
    ], NULL) AS computed_core,
    ARRAY_REMOVE(ARRAY[
      -- strict APCS: any APCS evidence whose detail is unavailable (115 fake-table hosts).
      CASE WHEN apcs_evidence_unavailable AND NOT apcs_official_available
           THEN 'apcsRequirementsMissing' END,
      -- strict weight: official column only; derived view NEVER clears this.
      -- explicit '0%' is non-null and passes; NULL is never rewritten to 0.
      CASE WHEN first_stage_weight IS NULL
                AND derived_status='source_blank_unverified_not_zero'
           THEN 'firstStageWeightSourceBlankUnverified'
           WHEN first_stage_weight IS NULL THEN 'firstStageWeightMissing' END
    ], NULL) AS strict_extra,
    -- preserved tokens: fail-closed. Non-auto-clearable tokens survive every recompute
    -- until an adjudicated update (official evidence) removes them; unknown tokens too.
    ARRAY(
      SELECT t FROM unnest(cur_tokens) AS t
      WHERE t IN ('identity_mismatch','quota_index_mismatch')
         OR t NOT IN ('detail_not_captured','sourceHtmlSha256','parserVersion',
                      'screeningSubjectRules','subjectRequirements','secondStageItems',
                      'reviewRequirements','screeningSequences','techScreening',
                      'admissionScheduleDates','evidenceChain','quotaIndexSummaryUnverified',
                      'quota_index_mismatch','identity_mismatch','identityMissing',
                      'apcsRequirements','apcsRequirementsMissing','secondStageRowCountDrift',
                      'quota','sourceUrl','firstStageWeightMissing',
                      'firstStageWeightSourceBlankUnverified','test_fixture_not_official')
         OR (t IN ('detail_not_captured','techScreening','admissionScheduleDates',
                   'quotaIndexSummaryUnverified') AND NOT detail_complete)
         OR (t='secondStageRowCountDrift' AND has_pos9000)
      -- all other known tokens are conditionally clearable and are recomputed above:
      -- detail/sha/parser/stage2/review/seq/evidence/subject from child presence,
      -- apcs only via 116 official rows, weight only via official first_stage_weight.
    ) AS preserved
  FROM flags
),
scored AS (
  SELECT id, year, current_status, current_reason, identity_confidence,
    CASE WHEN school_code LIKE 'TEST%' OR current_status='QUARANTINE' THEN 'QUARANTINE'
         WHEN cardinality(computed_core || preserved) > 0 THEN 'PARTIAL'
         ELSE 'READY' END AS core_status,
    CASE WHEN school_code LIKE 'TEST%' OR current_status='QUARANTINE' THEN 'QUARANTINE'
         WHEN cardinality(computed_core || strict_extra || preserved) > 0 THEN 'PARTIAL'
         ELSE 'READY' END AS strict_status,
    (SELECT NULLIF(string_agg(t, ',' ORDER BY ord), '')
       FROM (SELECT t, min(ord) AS ord
               FROM unnest(computed_core || preserved) WITH ORDINALITY AS u(t,ord)
              GROUP BY t) z) AS core_reason,
    (SELECT NULLIF(string_agg(t, ',' ORDER BY ord), '')
       FROM (SELECT t, min(ord) AS ord
               FROM unnest(computed_core || strict_extra || preserved) WITH ORDINALITY AS u(t,ord)
              GROUP BY t) z) AS strict_reason,
    computed_core, strict_extra, preserved
  FROM tokens
)

, params AS (SELECT 'core'::text AS scope),
chosen AS (
  SELECT s.*, p.scope,
    CASE WHEN p.scope='strict' THEN s.strict_status ELSE s.core_status END AS new_status,
    CASE WHEN p.scope='strict' THEN s.strict_reason ELSE s.core_reason END AS new_reason
  FROM scored s CROSS JOIN params p
)
UPDATE department_admissions a
SET quality_status=c.new_status, null_reason=c.new_reason, updated_at=now()
FROM chosen c
WHERE a.id=c.id
  AND (a.quality_status IS DISTINCT FROM c.new_status
       OR a.null_reason IS DISTINCT FROM c.new_reason);
SELECT year, quality_status, count(*) AS rows FROM department_admissions
WHERE year IN (115,116) GROUP BY 1,2 ORDER BY 1,2;
ROLLBACK;
