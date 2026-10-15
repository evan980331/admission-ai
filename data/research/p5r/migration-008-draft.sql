-- PENDING AUTHORIZATION — DO NOT PLACE IN db/migrations/ OR APPLY.
-- Draft for P4.8-E: historical first-stage screening rules (threshold layer).
-- Outcome counts stay in historical_results (untouched). j-codes excluded by
-- policy (no matching departments row may exist). Re-runnable by design.
CREATE TABLE IF NOT EXISTS historical_screening_rules (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  year            INTEGER NOT NULL CHECK (year BETWEEN 100 AND 200),
  department_id   UUID NOT NULL REFERENCES departments (id) ON DELETE RESTRICT,
  program_id      UUID NOT NULL REFERENCES admission_programs (id) ON DELETE RESTRICT,
  subject         TEXT NOT NULL,
  requirement     TEXT,
  multiplier      NUMERIC,
  threshold       TEXT,
  sequence_no     INTEGER CHECK (sequence_no IS NULL OR sequence_no >= 1),
  raw_text        TEXT NOT NULL,
  tier            TEXT NOT NULL CHECK (tier IN ('official','university','third_party','user_report','research_only')),
  kind            TEXT NOT NULL CHECK (kind IN ('official_value','third_party_value','ocr_candidate','human_confirmed','estimated','missing_unknown')),
  source_id       UUID NOT NULL REFERENCES data_sources (id) ON DELETE RESTRICT,
  file_sha256     TEXT NOT NULL,
  parser_version  TEXT NOT NULL,
  acquired_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  verified_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verified_status IN ('unverified','verified','disputed')),
  verified_at     TIMESTAMPTZ,
  reviewed_status TEXT NOT NULL DEFAULT 'pending' CHECK (reviewed_status IN ('pending','confirmed','corrected','undetermined','needs_second_review')),
  exception_reason TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (year, department_id, program_id, subject, sequence_no)
);
CREATE INDEX IF NOT EXISTS idx_hsr_dept ON historical_screening_rules (department_id);
CREATE INDEX IF NOT EXISTS idx_hsr_year ON historical_screening_rules (year);
