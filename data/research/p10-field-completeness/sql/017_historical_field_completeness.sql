-- 017_historical_field_completeness.sql
-- P10.0: 欄位級完整度追蹤表
-- 向下相容：CREATE TABLE IF NOT EXISTS，不影響現有表
-- 每筆資料單位：一個欄位在特定年度×學校×科系×管道下的完整度狀態

CREATE TABLE IF NOT EXISTS historical_field_completeness (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_year  INTEGER NOT NULL CHECK (admission_year BETWEEN 100 AND 200),
  school_code     TEXT NOT NULL,
  department_code TEXT NOT NULL,
  program_type    TEXT NOT NULL,
  field_name      TEXT NOT NULL,
  field_status    TEXT NOT NULL CHECK (field_status IN (
    'verified','extracted','missing_source','not_collected',
    'ocr_failed','manual_review','not_applicable','unknown'
  )),
  confidence      NUMERIC CHECK (confidence >= 0 AND confidence <= 100),
  source_text     TEXT,
  standardized_value TEXT,
  source_image_id TEXT,
  source_hash     TEXT,
  bbox_x          INTEGER,
  bbox_y          INTEGER,
  verification_source TEXT,
  verified_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (admission_year, school_code, department_code, program_type, field_name)
);

CREATE INDEX IF NOT EXISTS idx_hfc_year ON historical_field_completeness (admission_year);
CREATE INDEX IF NOT EXISTS idx_hfc_school ON historical_field_completeness (school_code);
CREATE INDEX IF NOT EXISTS idx_hfc_dept ON historical_field_completeness (department_code);
CREATE INDEX IF NOT EXISTS idx_hfc_program ON historical_field_completeness (program_type);
CREATE INDEX IF NOT EXISTS idx_hfc_field ON historical_field_completeness (field_name);
CREATE INDEX IF NOT EXISTS idx_hfc_status ON historical_field_completeness (field_status);
CREATE INDEX IF NOT EXISTS idx_hfc_confidence ON historical_field_completeness (confidence);