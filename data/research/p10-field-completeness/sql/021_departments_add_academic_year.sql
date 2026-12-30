-- 021_departments_add_academic_year.sql
-- P10.0: departments 新增 academic_year 欄位
-- 現有資料 academic_year = NULL，表示「跨年度主檔」
-- 向下相容：不影響現有查詢

ALTER TABLE departments
  ADD COLUMN IF NOT EXISTS academic_year INTEGER CHECK (academic_year BETWEEN 100 AND 200);

CREATE INDEX IF NOT EXISTS idx_departments_academic_year ON departments (academic_year);