-- 018_admission_provenance_columns.sql
-- P13.0: provenance columns needed to backfill 115 from the local capture
-- metadata. Additive only; no existing column semantics change; no row writes.
-- Re-runnable (ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT EXISTS).

-- 1. Capture timestamp of the source HTML page (from meta.json capturedAt).
ALTER TABLE department_admissions
  ADD COLUMN IF NOT EXISTS source_captured_at TIMESTAMPTZ;

-- 2. Capture method (browser_cdp / ...) when recorded per page.
ALTER TABLE department_admissions
  ADD COLUMN IF NOT EXISTS acquisition_method TEXT;

CREATE INDEX IF NOT EXISTS idx_dept_adm_source_captured_at
  ON department_admissions (source_captured_at);
