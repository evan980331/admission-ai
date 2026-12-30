-- 009_department_year_identity.sql
-- P10.0: 跨年度科系身份映射表，處理更名／合併／拆分
-- 向下相容：CREATE TABLE IF NOT EXISTS，不影響現有表

CREATE TABLE IF NOT EXISTS department_year_identity (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id        UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  academic_year        INTEGER NOT NULL CHECK (academic_year BETWEEN 100 AND 200),
  school_code          TEXT NOT NULL,
  department_code_year TEXT NOT NULL,
  department_name_year TEXT NOT NULL,
  group_name_year      TEXT NULL,
  identity_confidence  NUMERIC CHECK (identity_confidence >= 0 AND identity_confidence <= 100),
  identity_notes       TEXT NULL,
  source_image_id      TEXT NULL,
  source_hash          TEXT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (department_id, academic_year, department_code_year)
);

CREATE INDEX IF NOT EXISTS idx_dyi_department ON department_year_identity (department_id);
CREATE INDEX IF NOT EXISTS idx_dyi_year ON department_year_identity (academic_year);
CREATE INDEX IF NOT EXISTS idx_dyi_school_year_code ON department_year_identity (school_code, academic_year, department_code_year);
