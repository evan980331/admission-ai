-- 018_historical_source_evidence.sql
-- P10.0: 欄位級來源證據表
-- 取代 source_records + row_source_links 職能
-- 每筆資料單位：一個欄位在特定來源圖片中的證據記錄

CREATE TABLE IF NOT EXISTS historical_source_evidence (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_year  INTEGER NOT NULL CHECK (admission_year BETWEEN 100 AND 200),
  school_code     TEXT NOT NULL,
  department_code TEXT NOT NULL,
  field_name      TEXT NOT NULL,
  source_image_id TEXT NOT NULL,
  source_hash     TEXT NOT NULL,
  source_type     TEXT NOT NULL CHECK (source_type IN ('photo','official_doc','university_doc')),
  source_url      TEXT,
  page_number     INTEGER,
  bbox_x          INTEGER,
  bbox_y          INTEGER,
  bbox_width      INTEGER,
  bbox_height     INTEGER,
  ocr_confidence  NUMERIC CHECK (ocr_confidence >= 0 AND ocr_confidence <= 100),
  extraction_method TEXT,
  original_text   TEXT,
  standardized_value TEXT,
  field_status    TEXT NOT NULL CHECK (field_status IN (
    'verified','extracted','missing_source','not_collected',
    'ocr_failed','manual_review','not_applicable','unknown'
  )),
  verified_by     TEXT,
  verified_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (admission_year, school_code, department_code, field_name, source_image_id)
);

CREATE INDEX IF NOT EXISTS idx_hse_year ON historical_source_evidence (admission_year);
CREATE INDEX IF NOT EXISTS idx_hse_school ON historical_source_evidence (school_code);
CREATE INDEX IF NOT EXISTS idx_hse_dept ON historical_source_evidence (department_code);
CREATE INDEX IF NOT EXISTS idx_hse_field ON historical_source_evidence (admission_year, school_code, department_code, field_name);
CREATE INDEX IF NOT EXISTS idx_hse_hash ON historical_source_evidence (source_hash);
CREATE INDEX IF NOT EXISTS idx_hse_status ON historical_source_evidence (field_status);