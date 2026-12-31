-- residual lane4 draft (2026-12-31): DO NOT EXECUTE without coordinator decision.
-- §1 SELECT simulation only. §2 gated UPDATE draft ends in ROLLBACK.
-- Token design:
--   firstStageWeightMissing                 official value expected but absent in DB
--   firstStageWeightSourceBlankUnverified   pure-tech pattern (rules=0, tech present,
--                                           derived=0); source may legitimately be blank,
--                                           must NOT be written as 0% without source proof
-- Preserved-token rule for quality v4: token survives only while
-- first_stage_weight IS NULL (source-blank rows need a separate verified
-- not-applicable flag before the token can clear; see report).

-- §1 simulation (116; expected: READY 2097 -> PARTIAL, PARTIAL 143 add token,
--    missing token 2233, source-blank-unverified token 7, final READY 0/PARTIAL 2240)
WITH s AS (
  SELECT admission_id, sum(replace(weight,'%','')::numeric) AS w_sum
  FROM second_stage_items GROUP BY admission_id),
x AS (
  SELECT a.id, a.quality_status,
    CASE WHEN s.w_sum IS NULL THEN NULL ELSE 100 - s.w_sum - coalesce(
      CASE WHEN t.weight ~ '^[0-9]+(\.[0-9]+)?%$'
           THEN replace(t.weight,'%','')::numeric END,0) END AS derived,
    (SELECT count(*) FROM screening_subject_rules r WHERE r.admission_id=a.id) AS rules,
    t.admission_id IS NOT NULL AS has_tech
  FROM department_admissions a
  LEFT JOIN s ON s.admission_id=a.id
  LEFT JOIN tech_screening_groups t ON t.admission_id=a.id
  WHERE a.year=116 AND a.first_stage_weight IS NULL)
SELECT quality_status AS current_status, 'PARTIAL' AS new_status,
  CASE WHEN derived=0 AND rules=0 AND has_tech
       THEN 'firstStageWeightSourceBlankUnverified'
       ELSE 'firstStageWeightMissing' END AS new_token,
  count(*) AS rows
FROM x GROUP BY quality_status, new_token ORDER BY current_status, new_token;

-- §1b same rule on 115 (expected: 6 READY -> PARTIAL, all source-blank-unverified;
--     proves the rule must be year-scoped or 115 READY 2206 -> 2200)
WITH s AS (
  SELECT admission_id, sum(replace(weight,'%','')::numeric) AS w_sum
  FROM second_stage_items GROUP BY admission_id),
x AS (
  SELECT a.id, a.quality_status,
    100 - s.w_sum - coalesce(
      CASE WHEN t.weight ~ '^[0-9]+(\.[0-9]+)?%$'
           THEN replace(t.weight,'%','')::numeric END,0) AS derived,
    (SELECT count(*) FROM screening_subject_rules r WHERE r.admission_id=a.id) AS rules,
    t.admission_id IS NOT NULL AS has_tech
  FROM department_admissions a
  LEFT JOIN s ON s.admission_id=a.id
  LEFT JOIN tech_screening_groups t ON t.admission_id=a.id
  WHERE a.year=115 AND a.first_stage_weight IS NULL)
SELECT quality_status AS current_status, 'PARTIAL' AS new_status,
  CASE WHEN derived=0 AND rules=0 AND has_tech
       THEN 'firstStageWeightSourceBlankUnverified'
       ELSE 'firstStageWeightMissing' END AS new_token,
  count(*) AS rows
FROM x GROUP BY quality_status, new_token ORDER BY current_status, new_token;

-- §2 GATED DRAFT (not executed by lane4): strict PARTIAL marking for 116 only.
-- WARNING: applying this makes 116 READY = 0; list/detail APIs that only
-- return READY would show no 116 rows until desktop weight import lands.
-- Prefer sequencing after desktop import, or explicit coordinator acceptance.
BEGIN;
-- guard: refuse unless pre-state is exactly READY 2097 / PARTIAL 143 / weight-null 2240
DO $$
BEGIN
  IF (SELECT count(*) FROM department_admissions WHERE year=116) <> 2240
     OR (SELECT count(*) FROM department_admissions
         WHERE year=116 AND quality_status='READY') <> 2097
     OR (SELECT count(*) FROM department_admissions
         WHERE year=116 AND first_stage_weight IS NULL) <> 2240 THEN
    RAISE EXCEPTION 'lane4 guard: unexpected 116 pre-state, abort';
  END IF;
END $$;
WITH s AS (
  SELECT admission_id, sum(replace(weight,'%','')::numeric) AS w_sum
  FROM second_stage_items GROUP BY admission_id),
x AS (
  SELECT a.id,
    CASE WHEN s.w_sum IS NOT NULL
          AND 100 - s.w_sum - coalesce(
            CASE WHEN t.weight ~ '^[0-9]+(\.[0-9]+)?%$'
                 THEN replace(t.weight,'%','')::numeric END,0) = 0
          AND NOT EXISTS (SELECT 1 FROM screening_subject_rules r
                          WHERE r.admission_id=a.id)
          AND t.admission_id IS NOT NULL
         THEN 'firstStageWeightSourceBlankUnverified'
         ELSE 'firstStageWeightMissing' END AS token
  FROM department_admissions a
  LEFT JOIN s ON s.admission_id=a.id
  LEFT JOIN tech_screening_groups t ON t.admission_id=a.id
  WHERE a.year=116 AND a.first_stage_weight IS NULL)
UPDATE department_admissions a
SET quality_status='PARTIAL',
    null_reason = CASE WHEN a.null_reason IS NULL THEN x.token
                       WHEN ','||a.null_reason||',' LIKE '%,'||x.token||',%'
                       THEN a.null_reason
                       ELSE a.null_reason||','||x.token END,
    updated_at=now()
FROM x WHERE x.id=a.id;
SELECT quality_status, count(*) AS rows FROM department_admissions
WHERE year=116 GROUP BY quality_status ORDER BY quality_status;
ROLLBACK;

-- §3 Derived-weight view DRAFT (separate provenance; never writes the
-- official column). Expected coverage 116: derived 2161, of which
-- source-blank-unverified 7 must be exposed as NULL derived value.
-- BEGIN;
-- CREATE OR REPLACE VIEW v_first_stage_weight_derived AS
-- SELECT a.id AS admission_id, a.year, a.first_stage_weight AS official_raw,
--   CASE WHEN derived=0 AND rules=0 AND has_tech THEN NULL ELSE derived END
--     AS first_stage_weight_derived,
--   'derived_100_minus_stage2_minus_tech_shared' AS derivation_method,
--   CASE WHEN derived IS NULL THEN 'unavailable_no_stage2'
--        WHEN derived=0 AND rules=0 AND has_tech
--        THEN 'source_blank_unverified_not_zero'
--        ELSE 'derived_validated_115_backtest_2200_of_2200' END AS derived_status
-- FROM (...) x;
-- ROLLBACK;
