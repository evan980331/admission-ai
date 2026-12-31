-- Residual integration 2026-12-31 (coordinator execution, single transaction
-- via neon_exec.py --batch; BEGIN/COMMIT stripped by batch runner).
-- Prerequisites already executed in this session:
--   residual-lane2-bridge.sql (283 adjudicated, matched=2117)
--   residual-lane3-sieve.sql  (207 cells, audit table written)
--   residual-lane5-web-dryrun.sql APCS 126 rows + schools location/type 64
--     (before tables lane5_before_schools / lane5_before_da116 retained)
-- This file: (1) APCS quality token clearance, (2) APCS flag view/comment
-- refresh, (3) derived first-stage-weight view (non-official provenance),
-- (4) OCR guarded view graded ban lift, (5) bridge table comment.
-- Strict firstStageWeight PARTIAL marking is NOT executed (would zero 116
-- READY; pending decision). Official first_stage_weight stays NULL for 116.
BEGIN;

-- (1) APCS quality clearance ---------------------------------------------
DO $$
BEGIN
  IF (SELECT count(*) FROM apcs_requirements x
        JOIN department_admissions a ON a.id = x.admission_id
        WHERE a.year = 116) <> 126
     OR (SELECT count(DISTINCT x.admission_id) FROM apcs_requirements x
        JOIN department_admissions a ON a.id = x.admission_id
        WHERE a.year = 116) <> 63
     OR (SELECT count(*) FROM department_admissions
         WHERE year = 116 AND null_reason = 'apcsRequirementsMissing') <> 61
     OR (SELECT count(*) FROM department_admissions
         WHERE year = 116 AND null_reason LIKE '%,apcsRequirements') <> 2
     OR (SELECT count(*) FROM department_admissions
         WHERE year = 116 AND quality_status = 'READY') <> 2097 THEN
    RAISE EXCEPTION 'residual-integration guard: unexpected APCS/quality pre-state';
  END IF;
END $$;

-- 61 rows whose only missing item was APCS detail: now present -> READY.
UPDATE department_admissions a
SET quality_status = 'READY', null_reason = NULL, updated_at = now()
WHERE a.year = 116 AND a.null_reason = 'apcsRequirementsMissing'
  AND EXISTS (SELECT 1 FROM apcs_requirements x WHERE x.admission_id = a.id);

-- 2 detail rows (012182/026312): APCS detail now present, detail still
-- missing -> drop only the apcsRequirements token, stay PARTIAL.
UPDATE department_admissions a
SET null_reason = regexp_replace(a.null_reason, ',apcsRequirements$', ''),
    updated_at = now()
WHERE a.year = 116 AND a.null_reason LIKE '%,apcsRequirements'
  AND EXISTS (SELECT 1 FROM apcs_requirements x WHERE x.admission_id = a.id);

DO $$
BEGIN
  IF (SELECT count(*) FROM department_admissions
      WHERE year = 116 AND quality_status = 'READY') <> 2158
     OR (SELECT count(*) FROM department_admissions
         WHERE year = 116 AND quality_status = 'PARTIAL') <> 82
     OR (SELECT count(*) FROM department_admissions
         WHERE year = 116 AND null_reason LIKE '%apcsRequirements%') <> 0 THEN
    RAISE EXCEPTION 'residual-integration assert: 116 quality not 2158/82';
  END IF;
END $$;

-- (2) APCS flag view + comments ------------------------------------------
-- has_apcs_requirement must survive token clearance: derive from real
-- 116 rows (official table), 115 host presence (content still disabled
-- fake headers), remaining token, or department name (over-flag is the
-- safe direction for fit-check: undecidable, never false-clear).
CREATE OR REPLACE VIEW v_apcs_requirement_flag AS
WITH base AS (
  SELECT a.id AS admission_id, a.year AS academic_year, d.department_code,
    EXISTS (SELECT 1 FROM apcs_requirements x
            WHERE x.admission_id = a.id) AS has_rows,
    (a.null_reason LIKE '%apcsRequirements%') AS has_token,
    (d.name LIKE '%APCS%') AS name_has_apcs
  FROM department_admissions a
  JOIN departments d ON d.id = a.department_id
)
SELECT admission_id, academic_year, department_code,
  (has_rows OR has_token OR name_has_apcs) AS has_apcs_requirement,
  CASE WHEN academic_year = 116 AND has_rows THEN 'official_116_apcs_table'
       WHEN academic_year = 115 AND has_rows
         THEN '115_host_presence_content_disabled'
       WHEN has_token THEN 'null_reason_token'
       WHEN name_has_apcs THEN 'department_name'
       ELSE 'none' END AS flag_basis,
  CASE WHEN academic_year = 116 AND has_rows
         THEN 'available_official_116_table'
       WHEN has_rows OR has_token OR name_has_apcs
         THEN 'unavailable_disabled_fake_table'
       ELSE 'not_applicable' END AS apcs_detail_status
FROM base;
COMMENT ON VIEW v_apcs_requirement_flag IS
  'APCS presence flag. 116: 63 depts / 126 rows from official 116 APCS table (residual lane5, 2026-12-31), detail available. 115: 387 rows are disabled fake headers, presence only proves host set, detail unavailable. Token/name are over-flag fallbacks.';
COMMENT ON TABLE apcs_requirements IS
  'MIXED PROVENANCE 2026-12-31: 116 rows (126 = 63 depts x 程式識讀/程式實作) are official 甄選會 116 APCS 校系一覽表 values (requirement=檢定級分, multiplier=篩選倍率, NULL=official -- not set, never 0). 115 rows (387) remain DISABLED mis-ingested 分則 table headers with zero APCS content: DO NOT display or derive thresholds from them; presence only proves the 115 host set (63 depts). Always filter by admission year; use v_apcs_requirement_flag for presence/detail status.';

-- (3) Derived first-stage weight view (non-official) ---------------------
-- derived = 100 - sum(second_stage_items.weight) - tech_shared.weight
-- (attributed_to_stage2 tech weight is already inside stage-2 items and
-- is NULL in tech_screening_groups, so it is never double-subtracted).
-- 115 backtest: 2,200/2,200 exact vs official. Blank-type rows
-- (derived=0, no screening rules, tech present: 116 x7, 115 x6) expose
-- NULL derived, never 0. Official column is not written by this view.
CREATE OR REPLACE VIEW v_first_stage_weight_derived AS
WITH s AS (
  SELECT admission_id,
         sum(replace(weight, '%', '')::numeric) AS w_sum,
         count(*) AS item_count
  FROM second_stage_items
  WHERE weight ~ '^[0-9]+(\.[0-9]+)?%$'
  GROUP BY admission_id
),
x AS (
  SELECT a.id AS admission_id, a.year, d.department_code, a.quality_status,
    a.first_stage_weight AS official_first_stage_weight,
    s.w_sum AS second_stage_weight_sum,
    CASE WHEN t.weight_status = 'shared'
              AND t.weight ~ '^[0-9]+(\.[0-9]+)?%$'
         THEN replace(t.weight, '%', '')::numeric END AS tech_shared_weight,
    (SELECT count(*) FROM screening_subject_rules r
     WHERE r.admission_id = a.id) AS screening_rule_count,
    (t.admission_id IS NOT NULL) AS has_tech,
    CASE WHEN s.w_sum IS NULL THEN NULL
         ELSE 100 - s.w_sum - coalesce(
           CASE WHEN t.weight_status = 'shared'
                     AND t.weight ~ '^[0-9]+(\.[0-9]+)?%$'
                THEN replace(t.weight, '%', '')::numeric END, 0)
    END AS derived_raw
  FROM department_admissions a
  JOIN departments d ON d.id = a.department_id
  LEFT JOIN s ON s.admission_id = a.id
  LEFT JOIN tech_screening_groups t ON t.admission_id = a.id
  WHERE a.year IN (115, 116)
)
SELECT admission_id, year, department_code, quality_status,
  official_first_stage_weight,
  CASE WHEN derived_raw = 0 AND screening_rule_count = 0 AND has_tech
       THEN NULL ELSE derived_raw END AS first_stage_weight_derived,
  'derived_non_official'::text AS provenance,
  '100_minus_stage2_minus_tech_shared'::text AS derivation_method,
  CASE WHEN derived_raw IS NULL THEN 'unavailable_no_stage2'
       WHEN derived_raw = 0 AND screening_rule_count = 0 AND has_tech
         THEN 'source_blank_unverified_not_zero'
       WHEN official_first_stage_weight IS NOT NULL
            AND derived_raw = replace(official_first_stage_weight, '%', '')::numeric
         THEN 'derived_equals_official'
       WHEN official_first_stage_weight IS NOT NULL
         THEN 'derived_differs_from_official_investigate'
       ELSE 'derived_only_official_missing' END AS derived_status,
  second_stage_weight_sum, tech_shared_weight,
  screening_rule_count, has_tech
FROM x;
COMMENT ON VIEW v_first_stage_weight_derived IS
  'Derived (NON-OFFICIAL) first-stage weight = 100 - stage2 items - tech_shared. 115 backtest 2200/2200 exact; 116 derived non-null 2154, source-blank-unverified 7 exposed NULL (never 0), unavailable_no_stage2 79 (detail78+009432). Consumers must disclose derived provenance; official department_admissions.first_stage_weight remains NULL for all 116 until desktop detail import. Strict PARTIAL marking for missing official weight NOT applied (pending decision; would zero 116 READY).';

DO $$
BEGIN
  IF (SELECT count(*) FROM v_first_stage_weight_derived
      WHERE year = 116 AND first_stage_weight_derived IS NOT NULL) <> 2154
     OR (SELECT count(*) FROM v_first_stage_weight_derived
         WHERE year = 116
           AND derived_status = 'source_blank_unverified_not_zero') <> 7
     OR (SELECT count(*) FROM v_first_stage_weight_derived
         WHERE year = 116
           AND derived_status = 'unavailable_no_stage2') <> 79
     OR (SELECT count(*) FROM v_first_stage_weight_derived
         WHERE year = 115
           AND derived_status = 'derived_equals_official') <> 2200
     OR (SELECT count(*) FROM v_first_stage_weight_derived
         WHERE derived_status = 'derived_differs_from_official_investigate') <> 0 THEN
    RAISE EXCEPTION 'residual-integration assert: derived weight coverage mismatch';
  END IF;
END $$;

-- (4) OCR guarded view: graded ban lift ----------------------------------
-- Evidence: repairC fixed 5,198 cells, acceptance residual 0/138;
-- residual lane3 fixed 207 more cells, acceptance sieve residual
-- 2/114 = 1.8% (row 3.1%), both < 5%; closed pools (chk/mul/tiebreak/
-- quota/gender/listening/bot) hash-level cross-checked, disagreements
-- adjudicated. Remaining unverified: sieve 5,612 cells (est. 60-100
-- bad reads), code 3,244 (sample 96/96), instrument blanks 78.
-- Therefore: chk/mul/tiebreak usable columns are unmasked for all
-- blocks (graded lift), while sieve values stay usable-with-risk
-- (never sole basis for hard screening decisions without disclosure),
-- dept_name_ocr stays banned as formal name, instrument blanks stay
-- NULL. review_status is NOT bulk-promoted: accepted/pending keep
-- their review-queue meaning and do not certify sieve cells.
CREATE OR REPLACE VIEW v_sieve_ocr_guarded AS
SELECT id, academic_year, school_code, dept_code, dept_code_inferred,
  gender, block_category, block_title, quota, review_status,
  sieve_1, sieve_2, sieve_3, sieve_4, sieve_5, sieve_6,
  chk_chinese AS chk_chinese_raw, chk_english AS chk_english_raw,
  chk_math_a AS chk_math_a_raw, chk_math_b AS chk_math_b_raw,
  chk_social AS chk_social_raw, chk_science AS chk_science_raw,
  chk_listening AS chk_listening_raw,
  mul_chinese AS mul_chinese_raw, mul_english AS mul_english_raw,
  mul_math_a AS mul_math_a_raw, mul_math_b AS mul_math_b_raw,
  mul_social AS mul_social_raw, mul_science AS mul_science_raw,
  mul_combo AS mul_combo_raw, tiebreak_star AS tiebreak_star_raw,
  chk_chinese AS chk_chinese_usable, chk_english AS chk_english_usable,
  chk_math_a AS chk_math_a_usable, chk_math_b AS chk_math_b_usable,
  chk_social AS chk_social_usable, chk_science AS chk_science_usable,
  mul_chinese::numeric AS mul_chinese_usable, mul_english::numeric AS mul_english_usable,
  mul_math_a::numeric AS mul_math_a_usable, mul_math_b::numeric AS mul_math_b_usable,
  mul_social::numeric AS mul_social_usable, mul_science::numeric AS mul_science_usable,
  tiebreak_star AS tiebreak_star_usable,
  'graded_lift_chk_mul_tiebreak_reverified_sieve_residual_risk'::text
    AS ocr_use_status,
  source_file, parser_version,
  'usable_reverified'::text AS chk_mul_tiebreak_use_status,
  'usable_with_residual_risk_5612_unverified_cells'::text
    AS sieve_use_status,
  'banned_as_formal_name_use_dept_name_ref_with_source_year'::text
    AS dept_name_use_status
FROM sieve_standard_ocr;
COMMENT ON VIEW v_sieve_ocr_guarded IS
  'OCR graded lift 2026-12-31 (repairC + residual lane3): chk/mul/tiebreak usable unmasked for all blocks (acceptance residual <5%: repairC 0/138 rows, lane3 sieve 2/114 cells). sieve_1..6 usable WITH residual risk: 5,612 cells unverified (est. 60-100 bad reads), disclose and never use as sole hard-screening basis. dept_name_ocr banned as formal name (use dept_name_ref + source year; ref is 115 name, not historical). instrument blanks (78) stay NULL. review_status accepted/pending is review-queue state, not per-cell certification.';
COMMENT ON TABLE sieve_standard_ocr IS
  '111-114 篩選標準 OCR (9,622 rows). GRADED LIFT 2026-12-31 after repairC (5,198 cells fixed, acceptance 0/138) + residual lane3 (207 cells fixed, sieve acceptance residual 1.8%): chk/mul/tiebreak usable via v_sieve_ocr_guarded; sieve cells carry residual risk (5,612 unverified, est. 60-100 bad reads) and must be disclosed, not used as sole hard-screening basis; dept_name_ocr must NOT be used as formal name (dept_name_ref is 115 official name, not historical); mul NULL / chk -- semantics: -- = explicitly none, NULL = missing/unverified, never read NULL as no-requirement; review_status is review-queue state, not correctness certification.';

-- (5) Bridge semantics comment -------------------------------------------
COMMENT ON TABLE department_identity_bridge_115_116 IS
  '116 -> 115 identity bridge (2,240 rows). matched_code_115 non-null = 2,117 (exact_unique 1957 + adjudicated_pair 81 + split_child 79; split_child is many-to-one, quota comparisons must aggregate siblings). merge_multi 18 / regroup_multi 12: matched NULL, predecessor list in basis, cross-year comparison disabled until multi-predecessor schema or manual representative. new_no_predecessor 84: no 115 predecessor. insufficient_evidence 9: candidates in basis, pending MOE adjustment table / manual decision. Before-state: bridge_before_residual_lane2_20261231.';

SELECT quality_status, count(*) AS n FROM department_admissions
WHERE year = 116 GROUP BY quality_status ORDER BY quality_status;
COMMIT;
