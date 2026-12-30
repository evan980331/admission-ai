-- ============================================================================
-- 01-indexes.sql — 索引補齊 14 支（執行包步驟 2；db-organize §1）
-- 來源：reports/DB-EXECUTION-PACKAGE.md（步驟對照見 reports/lane2-exec-prep.md）
--       原始 SQL 逐字擷取自 sql/*.sql，未改原檔；本檔為 sql/exec/ 分段版。
-- 目的：建立演算法/FK 查詢索引；全 IF NOT EXISTS，可重跑。
-- 預期影響：DDL：最多新增 14 個索引，0 資料列變更。最大表 57k 列，鎖表可忽略，不用 CONCURRENTLY。
-- 執行前條件：00 已跑且 §0.3 確認目標表/欄位在 Neon 實況存在；基線數字吻合。
-- 失敗回滾：逐支 DROP INDEX IF EXISTS <indexname>;（不影響資料）或 branch 還原。同名異定義會被 IF NOT EXISTS 靜默跳過（F6），須以 08 的 pg_get_indexdef 比對為準。
-- 【Neon SQL Editor 操作陷阱】多語句貼上時，編輯器可能只顯示最後一支
--   查詢的結果（或在第一支錯誤處停止）。本檔把「摘要/驗證」放在最後一支，
--   整檔貼上至少能看到結論；需要逐支明細時，依編號標記逐段選取執行並存檔。
--   執行前確認編輯器選的是 production branch / neondb，且備份 branch
--   p0-baseline-20261230 存在（見 00 檔頭）。不要把 sql/*.template.sql 或
--   sql/selftest/*.sql 貼進正式 DB（執行包 F3/§1.1）。
-- ============================================================================

BEGIN;

-- ============================================================================
-- §1 索引補齊（CREATE INDEX IF NOT EXISTS；可重跑）
-- 說明：Neon Console 可能包在交易內，故不用 CONCURRENTLY；現行資料量
--       （最大表 ocr 57k、admissions 4.5k）建索引鎖表時間可忽略。
--       已存在且足夠者不重建（見 notes 的索引盤點表）。
-- ============================================================================

-- 1.1 演算法主查詢：依年度 + 品質分級撈 READY 列
--     （現有 idx_dept_adm_quality_status 僅單欄；UNIQUE(year,department_id,
--       program_id) 前綴已涵蓋 year+department，不需再建）
CREATE INDEX IF NOT EXISTS idx_da_year_quality
  ON department_admissions (year, quality_status);

-- 1.2 依 department_code 跨校/跨年查詢（現有 UNIQUE(school_id,department_code)
--     只能從 school 端進；趨勢 view 以 code 為鍵需要此索引）
CREATE INDEX IF NOT EXISTS idx_departments_code
  ON departments (department_code);

-- 1.3 departments 依學校 + 年度（academic_year 為 014 新增，現僅單欄索引）
CREATE INDEX IF NOT EXISTS idx_departments_school_year
  ON departments (school_id, academic_year);

-- 1.4 screening_subject_rules 依 position 排序讀取倍率序列
--     （現有 UNIQUE(admission_id,subject) 不含 position）
CREATE INDEX IF NOT EXISTS idx_screen_subj_adm_pos
  ON screening_subject_rules (admission_id, position);

-- 1.5 historical_admission_results 趨勢查詢：同校系跨年
--     （現有 UNIQUE(admission_year,school_code,department_code,...) 前綴
--       是年度優先，無法服務 code 優先的趨勢查詢）
CREATE INDEX IF NOT EXISTS idx_har_school_dept_year
  ON historical_admission_results (school_code, department_code, admission_year);

-- 1.6 historical_results 趨勢查詢：同系跨年
--     （現有 (department_id)、(year) 單欄；UNIQUE 前綴為 year 優先）
CREATE INDEX IF NOT EXISTS idx_hist_dept_year
  ON historical_results (department_id, year);

-- 1.7 OCR 複審佇列：依年度 + 狀態計數/撈取
--     （現有 (academic_year,school_code) 因 school_code 存年度而語義失效，
--       但保留不刪；新表 ocr_cells_v2 另建正確索引，見 ocr-v2-schema.sql）
CREATE INDEX IF NOT EXISTS idx_ocr_year_snap
  ON ocr_cell_results (academic_year, snap_status);

-- 1.8 FK 欄位缺索引補齊（刪除/更新父表與 join 皆受影響）
CREATE INDEX IF NOT EXISTS idx_da_source
  ON department_admissions (source_id);
CREATE INDEX IF NOT EXISTS idx_hist_source
  ON historical_results (source_id);
CREATE INDEX IF NOT EXISTS idx_har_source
  ON historical_admission_results (source_id);
CREATE INDEX IF NOT EXISTS idx_import_runs_source
  ON data_import_runs (source_id);

-- 1.9 admission_preferences 完全無索引（001 未建）
CREATE INDEX IF NOT EXISTS idx_adm_pref_dept_year
  ON admission_preferences (department_id, year);
CREATE INDEX IF NOT EXISTS idx_adm_pref_program
  ON admission_preferences (program_id);
CREATE INDEX IF NOT EXISTS idx_adm_pref_source
  ON admission_preferences (source_id);

COMMIT;

-- 驗證明細（定義比對在 08；此處先看 14 支是否存在）
SELECT indexname, indexdef FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN ('idx_da_year_quality','idx_departments_code',
    'idx_departments_school_year','idx_screen_subj_adm_pos',
    'idx_har_school_dept_year','idx_hist_dept_year','idx_ocr_year_snap',
    'idx_da_source','idx_hist_source','idx_har_source',
    'idx_import_runs_source','idx_adm_pref_dept_year',
    'idx_adm_pref_program','idx_adm_pref_source')
ORDER BY indexname;

-- SUMMARY（最後一支；預期 14）
SELECT count(*) AS indexes_present_of_14 FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN ('idx_da_year_quality','idx_departments_code',
    'idx_departments_school_year','idx_screen_subj_adm_pos',
    'idx_har_school_dept_year','idx_hist_dept_year','idx_ocr_year_snap',
    'idx_da_source','idx_hist_source','idx_har_source',
    'idx_import_runs_source','idx_adm_pref_dept_year',
    'idx_adm_pref_program','idx_adm_pref_source');
