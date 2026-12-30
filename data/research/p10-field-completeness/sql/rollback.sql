-- P10.0 回滾 SQL（僅供審查，禁止執行）
-- 回滾順序與建立順序相反
-- 注意：DROP TABLE 會刪除所有資料，請謹慎執行

-- 步驟 023: historical_results 移除欄位（無法簡單回滾 ADD COLUMN，需手動處理）
-- ALTER TABLE historical_results DROP COLUMN IF EXISTS admission_result_type;
-- ALTER TABLE historical_results DROP COLUMN IF EXISTS result_year;
-- ALTER TABLE historical_results DROP COLUMN IF EXISTS result_source;

-- 步驟 022: department_admissions 移除欄位
-- ALTER TABLE department_admissions DROP COLUMN IF EXISTS admission_result_type;
-- ALTER TABLE department_admissions DROP COLUMN IF EXISTS superscreen_marker;
-- ALTER TABLE department_admissions DROP COLUMN IF EXISTS superscreen_subjects;

-- 步驟 021: departments 移除欄位
-- ALTER TABLE departments DROP COLUMN IF EXISTS academic_year;

-- 步驟 020: 刪除 historical_admission_results 表
-- DROP TABLE IF EXISTS historical_admission_results;

-- 步驟 019: 刪除 historical_source_evidence_link 表
-- DROP TABLE IF EXISTS historical_source_evidence_link;

-- 步驟 018: 刪除 historical_source_evidence 表
-- DROP TABLE IF EXISTS historical_source_evidence;

-- 步驟 017: 刪除 historical_field_completeness 表
-- DROP TABLE IF EXISTS historical_field_completeness;