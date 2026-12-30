-- 020_historical_admission_results.sql
-- P10.0: 歷史錄取結果表
-- 與招生規則（department_admissions）嚴格分離
-- result_type 區分 aggregate（校系層級彙總統計）/ individual（個別考生層級記錄，嚴禁）

CREATE TABLE IF NOT EXISTS historical_admission_results (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_year     INTEGER NOT NULL CHECK (admission_year BETWEEN 100 AND 200),
  school_code        TEXT NOT NULL,
  department_code    TEXT NOT NULL,
  program_type       TEXT NOT NULL,
  result_type        TEXT NOT NULL CHECK (result_type IN ('aggregate','individual')),
  -- 招生統計 (類別 B)
  quota              INTEGER CHECK (quota IS NULL OR quota >= 0),
  applicants_count   INTEGER CHECK (applicants_count IS NULL OR applicants_count >= 0),
  first_stage_pass_count INTEGER CHECK (first_stage_pass_count IS NULL OR first_stage_pass_count >= 0),
  second_stage_registered_count INTEGER CHECK (second_stage_registered_count IS NULL OR second_stage_registered_count >= 0),
  admitted_count     INTEGER CHECK (admitted_count IS NULL OR admitted_count >= 0),
  regular_admission_count INTEGER CHECK (regular_admission_count IS NULL OR regular_admission_count >= 0),
  waitlist_count     INTEGER CHECK (waitlist_count IS NULL OR waitlist_count >= 0),
  final_admission_count INTEGER CHECK (final_admission_count IS NULL OR final_admission_count >= 0),
  -- 錄取分數 (類別 D)
  minimum_admission_score TEXT,
  admission_score_distribution TEXT,
  -- 來源
  source_id          UUID REFERENCES data_sources(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (admission_year, school_code, department_code, program_type, result_type)
);

CREATE INDEX IF NOT EXISTS idx_har_year ON historical_admission_results (admission_year);
CREATE INDEX IF NOT EXISTS idx_har_school ON historical_admission_results (school_code);
CREATE INDEX IF NOT EXISTS idx_har_dept ON historical_admission_results (department_code);
CREATE INDEX IF NOT EXISTS idx_har_type ON historical_admission_results (result_type);