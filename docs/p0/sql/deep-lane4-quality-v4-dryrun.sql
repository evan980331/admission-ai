-- deep-lane4 quality v4 DRY-RUN (SELECT only, 2026-12-31)
-- Anti-whitewash recompute for department_admissions 115/116.
-- Two scopes from the same computed tokens:
--   core   = current READY scope + preserved-token fail-closed rules
--            (identity_mismatch / quota_index_mismatch / unknown tokens never
--             auto-clear; APCS token clears only via 116 official rows, never
--             via the 115 fake table; detail token clears only when detail
--             children are measurably present).
--   strict = core + first_stage_weight official completeness
--            (derived view never clears; NULL never becomes 0; explicit '0%'
--             passes; source-blank type gets its own token)
--            + APCS detail availability for any APCS-evidence row (115 hosts).
-- Identity: row + yearly name/code required; identity_mismatch preserved.
-- identity_confidence NULL (115) is reported as a warning, not a blocker.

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

SELECT year, current_status, core_status, strict_status, count(*) AS rows,
  count(*) FILTER (WHERE current_status IS DISTINCT FROM core_status) AS core_status_changed,
  count(*) FILTER (WHERE current_status IS DISTINCT FROM strict_status) AS strict_status_changed
FROM scored GROUP BY 1,2,3,4 ORDER BY 1,2,3,4;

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

SELECT year, t AS token, count(*) AS rows FROM scored,
  unnest(string_to_array(strict_reason, ',')) AS t
GROUP BY 1,2 ORDER BY 1, rows DESC, 2;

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

SELECT year, strict_status, strict_reason, count(*) AS rows FROM scored
WHERE strict_status <> 'READY' GROUP BY 1,2,3 ORDER BY 1, rows DESC;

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

SELECT year,
  count(*) AS rows,
  count(*) FILTER (WHERE current_status='READY') AS current_ready,
  count(*) FILTER (WHERE core_status='READY') AS core_ready,
  count(*) FILTER (WHERE strict_status='READY') AS strict_ready,
  count(*) FILTER (WHERE identity_confidence IS NULL) AS identity_confidence_null_warning,
  count(*) FILTER (WHERE cardinality(preserved) > 0) AS rows_with_preserved_token
FROM scored GROUP BY 1 ORDER BY 1;
