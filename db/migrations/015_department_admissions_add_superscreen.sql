-- 022_department_admissions_add_superscreen.sql
-- P10.0: department_admissions 新增超篩欄位與結果類型欄位

ALTER TABLE department_admissions
  ADD COLUMN IF NOT EXISTS admission_result_type TEXT CHECK (admission_result_type IN ('aggregate','individual')),
  ADD COLUMN IF NOT EXISTS superscreen_marker TEXT CHECK (superscreen_marker IN ('*','--')),
  ADD COLUMN IF NOT EXISTS superscreen_subjects TEXT;

CREATE INDEX IF NOT EXISTS idx_dept_adm_result_type ON department_admissions (admission_result_type);