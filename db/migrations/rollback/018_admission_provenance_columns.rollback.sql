-- 018_admission_provenance_columns.rollback.sql
-- Rollback for 018. Only safe if no other object depends on these columns.
-- Re-runnable.
DROP INDEX IF EXISTS idx_dept_adm_source_captured_at;
ALTER TABLE department_admissions DROP COLUMN IF EXISTS acquisition_method;
ALTER TABLE department_admissions DROP COLUMN IF EXISTS source_captured_at;
