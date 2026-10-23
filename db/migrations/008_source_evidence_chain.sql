-- 008_source_evidence_chain
-- P5.17 Source evidence chain persistence tables.
-- Principles (mirrors 001/006): every data row traces to a source; every
-- classification carries evidence; every manual review is append-only;
-- backfill is fully audited. Re-runnable (IF NOT EXISTS). No destructive
-- changes to 001-007. Does NOT touch existing rows.

-- ---------- source_records ----------
-- Persistent source registry. One source may map to many data rows.
-- tier = source credibility (official/official_mirror/third_party/unverified).
-- status = acquisition/parsing progress (source_exists ... evidence_verified).
-- verification_level = depth of independent verification (none ... primary_verified).
-- import_approved = whether this source is approved for formal import (never true for third_party by default).
CREATE TABLE IF NOT EXISTS source_records (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_name       TEXT NOT NULL,
  tier              TEXT NOT NULL CHECK (tier IN ('official','official_mirror','third_party','unverified')),
  source_url        TEXT,
  academic_year     INTEGER CHECK (academic_year BETWEEN 100 AND 200),
  content_hash      TEXT,
  bytes             INTEGER,
  acquired_at       TIMESTAMPTZ,
  parser_version    TEXT,
  status            TEXT NOT NULL CHECK (status IN ('source_exists','source_acquired','content_parsed','rows_mapped','evidence_verified')),
  verification_level TEXT NOT NULL CHECK (verification_level IN ('none','structural','cross_checked','primary_verified')),
  import_approved   BOOLEAN NOT NULL DEFAULT FALSE,
  import_blocked_reason TEXT,
  research_only     BOOLEAN NOT NULL DEFAULT TRUE,
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source_name, academic_year, content_hash)
);
CREATE INDEX IF NOT EXISTS idx_source_records_tier ON source_records (tier);
CREATE INDEX IF NOT EXISTS idx_source_records_year ON source_records (academic_year);
CREATE INDEX IF NOT EXISTS idx_source_records_status ON source_records (status);

-- ---------- row_source_links ----------
-- Links a data row to its source. One row may have multiple links (different
-- sources for different fields); one source may link to many rows.
-- verification_level at link time captures how thoroughly this row was verified.
CREATE TABLE IF NOT EXISTS row_source_links (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  row_id           UUID NOT NULL,
  table_name       TEXT NOT NULL CHECK (table_name IN ('second_stage_items','screening_subject_rules','department_admissions','tech_screening_items','admission_programs')),
  source_id        UUID NOT NULL REFERENCES source_records (id) ON DELETE RESTRICT,
  linked_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  verification_level TEXT NOT NULL CHECK (verification_level IN ('none','structural','cross_checked','primary_verified')),
  notes            TEXT,
  UNIQUE (row_id, table_name, source_id)
);
CREATE INDEX IF NOT EXISTS idx_row_source_links_row ON row_source_links (row_id, table_name);
CREATE INDEX IF NOT EXISTS idx_row_source_links_source ON row_source_links (source_id);

-- ---------- classification_evidence ----------
-- Evidence verification for item_type classification. Append-only: each
-- (item_id, rule_version) pair is unique; stale evidence is superseded by a
-- new row with a new rule_version, never overwritten.
-- status starts at 'unverified'; only explicit verification sets 'evidence_verified'.
CREATE TABLE IF NOT EXISTS classification_evidence (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id           UUID NOT NULL REFERENCES second_stage_items (id) ON DELETE CASCADE,
  item_name         TEXT NOT NULL,
  source_text       TEXT,
  predicted_type    TEXT,
  rule_id           TEXT,
  rule_version      TEXT NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('unverified','source_present','rule_matched','evidence_verified','needs_review')),
  verified_at       TIMESTAMPTZ,
  verifier          TEXT,
  verification_method TEXT,
  source_hash       TEXT,
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (item_id, rule_version)
);
CREATE INDEX IF NOT EXISTS idx_class_evidence_item ON classification_evidence (item_id);
CREATE INDEX IF NOT EXISTS idx_class_evidence_status ON classification_evidence (status);
CREATE INDEX IF NOT EXISTS idx_class_evidence_rule_version ON classification_evidence (rule_version);

-- ---------- other_review_decisions ----------
-- Manual review decisions for classifier 'other' items. Append-only: each
-- item_id is unique; superseded decisions are recorded as new rows with
-- updated timestamps, never overwritten.
-- status transitions: pending -> in_review -> classified | unclassifiable | rejected.
CREATE TABLE IF NOT EXISTS other_review_decisions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id          UUID NOT NULL REFERENCES second_stage_items (id) ON DELETE CASCADE,
  item_name        TEXT NOT NULL,
  source_text      TEXT,
  department_code  TEXT,
  department_name  TEXT,
  school_code      TEXT,
  academic_year    INTEGER,
  current_type     TEXT NOT NULL DEFAULT 'other',
  candidate_type   TEXT,
  candidate_rule_id TEXT,
  candidate_basis  TEXT,
  status           TEXT NOT NULL CHECK (status IN ('pending','in_review','classified','unclassifiable','rejected')),
  decided_by       TEXT,
  decided_at       TIMESTAMPTZ,
  decision_notes   TEXT,
  rule_version     TEXT NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (item_id)
);
CREATE INDEX IF NOT EXISTS idx_other_review_status ON other_review_decisions (status);
CREATE INDEX IF NOT EXISTS idx_other_review_item ON other_review_decisions (item_id);
CREATE INDEX IF NOT EXISTS idx_other_review_year ON other_review_decisions (academic_year);

-- ---------- backfill_audit ----------
-- Audit log for item_type backfill operations. Append-only: every execution
-- creates records for every row it attempted to update, successful or not.
-- execution_id groups all records from a single backfill run.
CREATE TABLE IF NOT EXISTS backfill_audit (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_item_id UUID NOT NULL REFERENCES second_stage_items (id) ON DELETE CASCADE,
  year             INTEGER NOT NULL CHECK (year BETWEEN 100 AND 200),
  before_item_type TEXT,
  after_item_type  TEXT NOT NULL,
  predicted_type   TEXT NOT NULL,
  rule_id          TEXT,
  rule_version     TEXT NOT NULL,
  source_name      TEXT NOT NULL,
  execution_id     TEXT NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_backfill_audit_item ON backfill_audit (admission_item_id);
CREATE INDEX IF NOT EXISTS idx_backfill_audit_exec ON backfill_audit (execution_id);
CREATE INDEX IF NOT EXISTS idx_backfill_audit_year ON backfill_audit (year);