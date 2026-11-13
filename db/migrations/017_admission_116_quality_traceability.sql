-- 017_admission_116_quality_traceability.sql
-- P6.5: 支援 116 學年度資料匯入的品質分級與來源追溯欄位
-- 原則：僅添加欄位（additive），不刪除、不修改既有欄位語義，
-- 不影響 111～115 年既有資料。可重複執行（IF NOT EXISTS / ALTER ... IF NOT EXISTS）。

-- 1. 允許 quota 為 NULL：部分校系未取得招生名額，null 表示「未取得」，
--    絕不可補成 0。既有 111～115 年資料 quota 均非 null，不受影響。
ALTER TABLE department_admissions
  ALTER COLUMN quota DROP NOT NULL;

-- 2. 品質分級欄位：READY / PARTIAL / QUARANTINE
ALTER TABLE department_admissions
  ADD COLUMN IF NOT EXISTS quality_status TEXT
    CHECK (quality_status IN ('READY','PARTIAL','QUARANTINE'));

CREATE INDEX IF NOT EXISTS idx_dept_adm_quality_status
  ON department_admissions (quality_status);

-- 3. NULL 欄位原因說明（null_reason）：記錄為何欄位為 null，供查詢端參考
ALTER TABLE department_admissions
  ADD COLUMN IF NOT EXISTS null_reason TEXT;

-- 4. 來源追溯：原始 HTML SHA256
ALTER TABLE department_admissions
  ADD COLUMN IF NOT EXISTS source_html_sha256 TEXT;

-- 5. 來源追溯：Parser 版本
ALTER TABLE department_admissions
  ADD COLUMN IF NOT EXISTS parser_version TEXT;

-- 6. 來源追溯：Layout 版本（layout-A / layout-B）
ALTER TABLE department_admissions
  ADD COLUMN IF NOT EXISTS layout_version TEXT;

-- 7. 來源追溯：擷取方法（official-detail-parser / manual-...）
ALTER TABLE department_admissions
  ADD COLUMN IF NOT EXISTS extraction_method TEXT;

-- 8. 來源追溯：證據定位器（DOM selector / 節點位置等）
ALTER TABLE department_admissions
  ADD COLUMN IF NOT EXISTS evidence_locator TEXT;

CREATE INDEX IF NOT EXISTS idx_dept_adm_source_html_sha256
  ON department_admissions (source_html_sha256);

-- 9. 資料庫匯入執行記錄已在 001_initial_schema 中建立 (data_import_runs)，
--    此處不重複建立。

-- 註：此 migration 僅添加欄位，不改變既有 UNIQUE (year, department_id, program_id)
-- 約束，116 年資料與 111～115 年資料透過 year 欄位隔離，不會互相覆蓋。
