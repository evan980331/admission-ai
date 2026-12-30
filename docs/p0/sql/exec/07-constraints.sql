-- ============================================================================
-- 07-constraints.sql — 約束補齊 12 支逐項（執行包步驟 10；db-organize §2）
-- 來源：reports/DB-EXECUTION-PACKAGE.md（步驟對照見 reports/lane2-exec-prep.md）
--       原始 SQL 逐字擷取自 sql/*.sql，未改原檔；本檔為 sql/exec/ 分段版。
-- 目的：逐項：違規計數 SELECT → ADD CONSTRAINT NOT VALID（transaction）→ 違規 0 才 VALIDATE；有違規維持 NOT VALID（僅約束新寫入）並在最後驗證表揭露 convalidated=false，不改歷史資料湊驗證。
-- 預期影響：DDL：最多新增 12 支 CHECK，0 資料列變更。NOT VALID 即刻約束新寫入（F7）：校碼格式擋 TEST 新列、program_type 擋非四值、multiplier 擋負值。
-- 執行前條件：所有載入完成後才跑：桌面子表、classification、04/05 quality；OCR/historical 資料載入若未完成，先裁決是否接受約束擋新寫入，否則延後本檔。§2.7 quality DEFAULT 為政策裁決，不在本檔；§2.8 ocr 舊表不加格式約束（理由見原檔）。存在性檢查已改為 conrelid+conname（原檔只查 conname，同名異表會誤跳過，F6）；同表同名異定義仍會跳過，以 08 定義比對為準。
-- 失敗回滾：逐支 ALTER TABLE <表> DROP CONSTRAINT IF EXISTS <名>;（不影響資料）或 branch 還原。本檔逐項獨立 transaction，中途失敗時已完成項目保留，重貼整檔冪等續跑。
-- 【Neon SQL Editor 操作陷阱】多語句貼上時，編輯器可能只顯示最後一支
--   查詢的結果（或在第一支錯誤處停止）。本檔把「摘要/驗證」放在最後一支，
--   整檔貼上至少能看到結論；需要逐支明細時，依編號標記逐段選取執行並存檔。
--   執行前確認編輯器選的是 production branch / neondb，且備份 branch
--   p0-baseline-20261230 存在（見 00 檔頭）。不要把 sql/*.template.sql 或
--   sql/selftest/*.sql 貼進正式 DB（執行包 F3/§1.1）。
-- ============================================================================


-- ---- 2.1 schools.schools_school_code_format ----
SELECT 'schools_school_code_format' AS constraint_name, count(*) AS violation_rows
FROM schools WHERE school_code IS NOT NULL AND school_code !~ '^[0-9]{3}$';
-- violation_rows=0 才會在下方 VALIDATE；>0 維持 NOT VALID 並記錄，不要改資料湊驗證。

BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'schools'::regclass AND conname = 'schools_school_code_format') THEN
    ALTER TABLE schools ADD CONSTRAINT schools_school_code_format CHECK (school_code ~ '^[0-9]{3}$') NOT VALID;
  END IF;
END $$;
COMMIT;

DO $$
DECLARE v integer;
BEGIN
  SELECT count(*) INTO v FROM schools WHERE school_code IS NOT NULL AND school_code !~ '^[0-9]{3}$';
  IF v = 0 AND EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conrelid = 'schools'::regclass AND conname = 'schools_school_code_format'
                         AND NOT convalidated) THEN
    EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', 'schools', 'schools_school_code_format');
  ELSIF v > 0 THEN
    RAISE NOTICE 'schools_school_code_format: % violation rows, left NOT VALID', v;
  END IF;
END $$;

-- ---- 2.2 departments.departments_department_code_format ----
SELECT 'departments_department_code_format' AS constraint_name, count(*) AS violation_rows
FROM departments WHERE department_code IS NOT NULL AND department_code !~ '^[0-9]{6}$';
-- violation_rows=0 才會在下方 VALIDATE；>0 維持 NOT VALID 並記錄，不要改資料湊驗證。

BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'departments'::regclass AND conname = 'departments_department_code_format') THEN
    ALTER TABLE departments ADD CONSTRAINT departments_department_code_format CHECK (department_code ~ '^[0-9]{6}$') NOT VALID;
  END IF;
END $$;
COMMIT;

DO $$
DECLARE v integer;
BEGIN
  SELECT count(*) INTO v FROM departments WHERE department_code IS NOT NULL AND department_code !~ '^[0-9]{6}$';
  IF v = 0 AND EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conrelid = 'departments'::regclass AND conname = 'departments_department_code_format'
                         AND NOT convalidated) THEN
    EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', 'departments', 'departments_department_code_format');
  ELSIF v > 0 THEN
    RAISE NOTICE 'departments_department_code_format: % violation rows, left NOT VALID', v;
  END IF;
END $$;

-- ---- 2.3a department_year_identity.dyi_code_format ----
SELECT 'dyi_code_format' AS constraint_name, count(*) AS violation_rows
FROM department_year_identity WHERE (school_code IS NOT NULL AND school_code !~ '^[0-9]{3}$') OR (department_code_year IS NOT NULL AND department_code_year !~ '^[0-9]{6}$');
-- violation_rows=0 才會在下方 VALIDATE；>0 維持 NOT VALID 並記錄，不要改資料湊驗證。

BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'department_year_identity'::regclass AND conname = 'dyi_code_format') THEN
    ALTER TABLE department_year_identity ADD CONSTRAINT dyi_code_format CHECK (school_code ~ '^[0-9]{3}$' AND department_code_year ~ '^[0-9]{6}$') NOT VALID;
  END IF;
END $$;
COMMIT;

DO $$
DECLARE v integer;
BEGIN
  SELECT count(*) INTO v FROM department_year_identity WHERE (school_code IS NOT NULL AND school_code !~ '^[0-9]{3}$') OR (department_code_year IS NOT NULL AND department_code_year !~ '^[0-9]{6}$');
  IF v = 0 AND EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conrelid = 'department_year_identity'::regclass AND conname = 'dyi_code_format'
                         AND NOT convalidated) THEN
    EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', 'department_year_identity', 'dyi_code_format');
  ELSIF v > 0 THEN
    RAISE NOTICE 'dyi_code_format: % violation rows, left NOT VALID', v;
  END IF;
END $$;

-- ---- 2.3b historical_source_evidence.hse_code_format ----
SELECT 'hse_code_format' AS constraint_name, count(*) AS violation_rows
FROM historical_source_evidence WHERE (school_code IS NOT NULL AND school_code !~ '^[0-9]{3}$') OR (department_code IS NOT NULL AND department_code !~ '^[0-9]{6}$');
-- violation_rows=0 才會在下方 VALIDATE；>0 維持 NOT VALID 並記錄，不要改資料湊驗證。

BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'historical_source_evidence'::regclass AND conname = 'hse_code_format') THEN
    ALTER TABLE historical_source_evidence ADD CONSTRAINT hse_code_format CHECK (school_code ~ '^[0-9]{3}$' AND department_code ~ '^[0-9]{6}$') NOT VALID;
  END IF;
END $$;
COMMIT;

DO $$
DECLARE v integer;
BEGIN
  SELECT count(*) INTO v FROM historical_source_evidence WHERE (school_code IS NOT NULL AND school_code !~ '^[0-9]{3}$') OR (department_code IS NOT NULL AND department_code !~ '^[0-9]{6}$');
  IF v = 0 AND EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conrelid = 'historical_source_evidence'::regclass AND conname = 'hse_code_format'
                         AND NOT convalidated) THEN
    EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', 'historical_source_evidence', 'hse_code_format');
  ELSIF v > 0 THEN
    RAISE NOTICE 'hse_code_format: % violation rows, left NOT VALID', v;
  END IF;
END $$;

-- ---- 2.3c historical_field_completeness.hfc_code_format ----
SELECT 'hfc_code_format' AS constraint_name, count(*) AS violation_rows
FROM historical_field_completeness WHERE (school_code IS NOT NULL AND school_code !~ '^[0-9]{3}$') OR (department_code IS NOT NULL AND department_code !~ '^[0-9]{6}$');
-- violation_rows=0 才會在下方 VALIDATE；>0 維持 NOT VALID 並記錄，不要改資料湊驗證。

BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'historical_field_completeness'::regclass AND conname = 'hfc_code_format') THEN
    ALTER TABLE historical_field_completeness ADD CONSTRAINT hfc_code_format CHECK (school_code ~ '^[0-9]{3}$' AND department_code ~ '^[0-9]{6}$') NOT VALID;
  END IF;
END $$;
COMMIT;

DO $$
DECLARE v integer;
BEGIN
  SELECT count(*) INTO v FROM historical_field_completeness WHERE (school_code IS NOT NULL AND school_code !~ '^[0-9]{3}$') OR (department_code IS NOT NULL AND department_code !~ '^[0-9]{6}$');
  IF v = 0 AND EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conrelid = 'historical_field_completeness'::regclass AND conname = 'hfc_code_format'
                         AND NOT convalidated) THEN
    EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', 'historical_field_completeness', 'hfc_code_format');
  ELSIF v > 0 THEN
    RAISE NOTICE 'hfc_code_format: % violation rows, left NOT VALID', v;
  END IF;
END $$;

-- ---- 2.3d historical_admission_results.har_code_format ----
SELECT 'har_code_format' AS constraint_name, count(*) AS violation_rows
FROM historical_admission_results WHERE (school_code IS NOT NULL AND school_code !~ '^[0-9]{3}$') OR (department_code IS NOT NULL AND department_code !~ '^[0-9]{6}$');
-- violation_rows=0 才會在下方 VALIDATE；>0 維持 NOT VALID 並記錄，不要改資料湊驗證。

BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'historical_admission_results'::regclass AND conname = 'har_code_format') THEN
    ALTER TABLE historical_admission_results ADD CONSTRAINT har_code_format CHECK (school_code ~ '^[0-9]{3}$' AND department_code ~ '^[0-9]{6}$') NOT VALID;
  END IF;
END $$;
COMMIT;

DO $$
DECLARE v integer;
BEGIN
  SELECT count(*) INTO v FROM historical_admission_results WHERE (school_code IS NOT NULL AND school_code !~ '^[0-9]{3}$') OR (department_code IS NOT NULL AND department_code !~ '^[0-9]{6}$');
  IF v = 0 AND EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conrelid = 'historical_admission_results'::regclass AND conname = 'har_code_format'
                         AND NOT convalidated) THEN
    EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', 'historical_admission_results', 'har_code_format');
  ELSIF v > 0 THEN
    RAISE NOTICE 'har_code_format: % violation rows, left NOT VALID', v;
  END IF;
END $$;

-- ---- 2.4a historical_admission_results.har_program_type_check ----
SELECT 'har_program_type_check' AS constraint_name, count(*) AS violation_rows
FROM historical_admission_results WHERE program_type IS NOT NULL AND program_type NOT IN ('application','stars','distribution','tech_application');
-- violation_rows=0 才會在下方 VALIDATE；>0 維持 NOT VALID 並記錄，不要改資料湊驗證。

BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'historical_admission_results'::regclass AND conname = 'har_program_type_check') THEN
    ALTER TABLE historical_admission_results ADD CONSTRAINT har_program_type_check CHECK (program_type IN ('application','stars','distribution','tech_application')) NOT VALID;
  END IF;
END $$;
COMMIT;

DO $$
DECLARE v integer;
BEGIN
  SELECT count(*) INTO v FROM historical_admission_results WHERE program_type IS NOT NULL AND program_type NOT IN ('application','stars','distribution','tech_application');
  IF v = 0 AND EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conrelid = 'historical_admission_results'::regclass AND conname = 'har_program_type_check'
                         AND NOT convalidated) THEN
    EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', 'historical_admission_results', 'har_program_type_check');
  ELSIF v > 0 THEN
    RAISE NOTICE 'har_program_type_check: % violation rows, left NOT VALID', v;
  END IF;
END $$;

-- ---- 2.4b historical_field_completeness.hfc_program_type_check ----
SELECT 'hfc_program_type_check' AS constraint_name, count(*) AS violation_rows
FROM historical_field_completeness WHERE program_type IS NOT NULL AND program_type NOT IN ('application','stars','distribution','tech_application');
-- violation_rows=0 才會在下方 VALIDATE；>0 維持 NOT VALID 並記錄，不要改資料湊驗證。

BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'historical_field_completeness'::regclass AND conname = 'hfc_program_type_check') THEN
    ALTER TABLE historical_field_completeness ADD CONSTRAINT hfc_program_type_check CHECK (program_type IN ('application','stars','distribution','tech_application')) NOT VALID;
  END IF;
END $$;
COMMIT;

DO $$
DECLARE v integer;
BEGIN
  SELECT count(*) INTO v FROM historical_field_completeness WHERE program_type IS NOT NULL AND program_type NOT IN ('application','stars','distribution','tech_application');
  IF v = 0 AND EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conrelid = 'historical_field_completeness'::regclass AND conname = 'hfc_program_type_check'
                         AND NOT convalidated) THEN
    EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', 'historical_field_completeness', 'hfc_program_type_check');
  ELSIF v > 0 THEN
    RAISE NOTICE 'hfc_program_type_check: % violation rows, left NOT VALID', v;
  END IF;
END $$;

-- ---- 2.5 other_review_decisions.other_review_year_range ----
SELECT 'other_review_year_range' AS constraint_name, count(*) AS violation_rows
FROM other_review_decisions WHERE academic_year IS NOT NULL AND (academic_year < 100 OR academic_year > 200);
-- violation_rows=0 才會在下方 VALIDATE；>0 維持 NOT VALID 並記錄，不要改資料湊驗證。

BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'other_review_decisions'::regclass AND conname = 'other_review_year_range') THEN
    ALTER TABLE other_review_decisions ADD CONSTRAINT other_review_year_range CHECK (academic_year IS NULL OR (academic_year BETWEEN 100 AND 200)) NOT VALID;
  END IF;
END $$;
COMMIT;

DO $$
DECLARE v integer;
BEGIN
  SELECT count(*) INTO v FROM other_review_decisions WHERE academic_year IS NOT NULL AND (academic_year < 100 OR academic_year > 200);
  IF v = 0 AND EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conrelid = 'other_review_decisions'::regclass AND conname = 'other_review_year_range'
                         AND NOT convalidated) THEN
    EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', 'other_review_decisions', 'other_review_year_range');
  ELSIF v > 0 THEN
    RAISE NOTICE 'other_review_year_range: % violation rows, left NOT VALID', v;
  END IF;
END $$;

-- ---- 2.6a screening_subject_rules.screen_subj_multiplier_nonneg ----
SELECT 'screen_subj_multiplier_nonneg' AS constraint_name, count(*) AS violation_rows
FROM screening_subject_rules WHERE multiplier < 0;
-- violation_rows=0 才會在下方 VALIDATE；>0 維持 NOT VALID 並記錄，不要改資料湊驗證。

BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'screening_subject_rules'::regclass AND conname = 'screen_subj_multiplier_nonneg') THEN
    ALTER TABLE screening_subject_rules ADD CONSTRAINT screen_subj_multiplier_nonneg CHECK (multiplier IS NULL OR multiplier >= 0) NOT VALID;
  END IF;
END $$;
COMMIT;

DO $$
DECLARE v integer;
BEGIN
  SELECT count(*) INTO v FROM screening_subject_rules WHERE multiplier < 0;
  IF v = 0 AND EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conrelid = 'screening_subject_rules'::regclass AND conname = 'screen_subj_multiplier_nonneg'
                         AND NOT convalidated) THEN
    EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', 'screening_subject_rules', 'screen_subj_multiplier_nonneg');
  ELSIF v > 0 THEN
    RAISE NOTICE 'screen_subj_multiplier_nonneg: % violation rows, left NOT VALID', v;
  END IF;
END $$;

-- ---- 2.6b apcs_requirements.apcs_multiplier_nonneg ----
SELECT 'apcs_multiplier_nonneg' AS constraint_name, count(*) AS violation_rows
FROM apcs_requirements WHERE multiplier < 0;
-- violation_rows=0 才會在下方 VALIDATE；>0 維持 NOT VALID 並記錄，不要改資料湊驗證。

BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'apcs_requirements'::regclass AND conname = 'apcs_multiplier_nonneg') THEN
    ALTER TABLE apcs_requirements ADD CONSTRAINT apcs_multiplier_nonneg CHECK (multiplier IS NULL OR multiplier >= 0) NOT VALID;
  END IF;
END $$;
COMMIT;

DO $$
DECLARE v integer;
BEGIN
  SELECT count(*) INTO v FROM apcs_requirements WHERE multiplier < 0;
  IF v = 0 AND EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conrelid = 'apcs_requirements'::regclass AND conname = 'apcs_multiplier_nonneg'
                         AND NOT convalidated) THEN
    EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', 'apcs_requirements', 'apcs_multiplier_nonneg');
  ELSIF v > 0 THEN
    RAISE NOTICE 'apcs_multiplier_nonneg: % violation rows, left NOT VALID', v;
  END IF;
END $$;

-- ---- 2.6c tech_screening_items.tech_item_multiplier_nonneg ----
SELECT 'tech_item_multiplier_nonneg' AS constraint_name, count(*) AS violation_rows
FROM tech_screening_items WHERE multiplier < 0;
-- violation_rows=0 才會在下方 VALIDATE；>0 維持 NOT VALID 並記錄，不要改資料湊驗證。

BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'tech_screening_items'::regclass AND conname = 'tech_item_multiplier_nonneg') THEN
    ALTER TABLE tech_screening_items ADD CONSTRAINT tech_item_multiplier_nonneg CHECK (multiplier IS NULL OR multiplier >= 0) NOT VALID;
  END IF;
END $$;
COMMIT;

DO $$
DECLARE v integer;
BEGIN
  SELECT count(*) INTO v FROM tech_screening_items WHERE multiplier < 0;
  IF v = 0 AND EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conrelid = 'tech_screening_items'::regclass AND conname = 'tech_item_multiplier_nonneg'
                         AND NOT convalidated) THEN
    EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', 'tech_screening_items', 'tech_item_multiplier_nonneg');
  ELSIF v > 0 THEN
    RAISE NOTICE 'tech_item_multiplier_nonneg: % violation rows, left NOT VALID', v;
  END IF;
END $$;

-- 驗證明細（12 列；convalidated=false 者須逐項記錄違規原因）
SELECT conrelid::regclass AS table_name, conname, convalidated,
       pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conname IN ('schools_school_code_format',
  'departments_department_code_format','dyi_code_format','hse_code_format',
  'hfc_code_format','har_code_format','har_program_type_check',
  'hfc_program_type_check','other_review_year_range',
  'screen_subj_multiplier_nonneg','apcs_multiplier_nonneg',
  'tech_item_multiplier_nonneg')
ORDER BY table_name, conname;

-- SUMMARY（最後一支；present 預期 12，validated 視違規而定）
SELECT count(*) AS constraints_present_of_12,
       count(*) FILTER (WHERE convalidated) AS constraints_validated
FROM pg_constraint
WHERE conname IN ('schools_school_code_format',
  'departments_department_code_format','dyi_code_format','hse_code_format',
  'hfc_code_format','har_code_format','har_program_type_check',
  'hfc_program_type_check','other_review_year_range',
  'screen_subj_multiplier_nonneg','apcs_multiplier_nonneg',
  'tech_item_multiplier_nonneg');
