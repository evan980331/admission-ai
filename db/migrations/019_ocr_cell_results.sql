-- 019_ocr_cell_results
-- P6.9/P6.10 OCR cell-level results (research_only).
-- Stores per-cell OCR output from the fixed-layout sieve report images
-- (25 columns: digits, decimal, level, flag, name, rule).
-- research_only: never treated as official admission data; never used for
-- predictions. Idempotent (IF NOT EXISTS + ON CONFLICT DO NOTHING/UPDATE).
-- Does NOT touch 001..018 files.

CREATE TABLE IF NOT EXISTS ocr_cell_results (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year  INTEGER NOT NULL CHECK (academic_year BETWEEN 100 AND 200),
  school_code    TEXT NOT NULL,
  image_sha256   TEXT NOT NULL,
  page_num       INTEGER NOT NULL,
  row            INTEGER NOT NULL,
  col            INTEGER NOT NULL,
  cell_type      TEXT NOT NULL CHECK (cell_type IN ('digits','decimal','level','flag','name','rule')),
  raw_value      TEXT NOT NULL,
  normalized_value TEXT,
  confidence     NUMERIC CHECK (confidence >= 0 AND confidence <= 100),
  snap_status    TEXT NOT NULL CHECK (snap_status IN ('exact','near','mismatch','pending_review')),
  snapshot_path  TEXT,
  parser_version TEXT,
  data_version   TEXT,
  research_only  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_ocr_cell_results_unique
  ON ocr_cell_results (image_sha256, page_num, row, col);
CREATE INDEX IF NOT EXISTS idx_ocr_cell_results_year_school
  ON ocr_cell_results (academic_year, school_code);
CREATE INDEX IF NOT EXISTS idx_ocr_cell_results_type
  ON ocr_cell_results (cell_type);
CREATE INDEX IF NOT EXISTS idx_ocr_cell_results_review
  ON ocr_cell_results (snap_status) WHERE snap_status = 'pending_review';

COMMENT ON TABLE ocr_cell_results IS 'P6.10 research_only OCR cell results for fixed-layout sieve reports (25 columns).';
