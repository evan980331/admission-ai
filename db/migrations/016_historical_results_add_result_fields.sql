-- 023_historical_results_add_result_fields.sql
-- P10.0: historical_results 新增結果類型欄位
-- 與 historical_admission_results 相容

ALTER TABLE historical_results
  ADD COLUMN IF NOT EXISTS admission_result_type TEXT CHECK (admission_result_type IN ('aggregate','individual')),
  ADD COLUMN IF NOT EXISTS result_year INTEGER CHECK (result_year BETWEEN 100 AND 200),
  ADD COLUMN IF NOT EXISTS result_source TEXT;

CREATE INDEX IF NOT EXISTS idx_hist_result_type ON historical_results (admission_result_type);