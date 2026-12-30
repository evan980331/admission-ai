-- 019_historical_source_evidence_link.sql
-- P10.0: 證據與資料行的欄位級連結表
-- 支援同一欄位有多個來源證據

CREATE TABLE IF NOT EXISTS historical_source_evidence_link (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id      UUID NOT NULL REFERENCES historical_source_evidence(id) ON DELETE CASCADE,
  table_name       TEXT NOT NULL CHECK (table_name IN (
    'department_admissions','screening_subject_rules','second_stage_items',
    'screening_sequences','apcs_requirements','review_requirements',
    'special_requirements','tech_screening_items','historical_admission_results'
  )),
  row_id           UUID NOT NULL,
  field_name       TEXT NULL,
  verification_level TEXT NOT NULL CHECK (verification_level IN (
    'none','structural','cross_checked','primary_verified'
  )),
  linked_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes            TEXT,
  UNIQUE (evidence_id, table_name, row_id, field_name)
);

CREATE INDEX IF NOT EXISTS idx_hsel_row ON historical_source_evidence_link (row_id, table_name);
CREATE INDEX IF NOT EXISTS idx_hsel_evidence ON historical_source_evidence_link (evidence_id);
CREATE INDEX IF NOT EXISTS idx_hsel_field ON historical_source_evidence_link (table_name, row_id, field_name);