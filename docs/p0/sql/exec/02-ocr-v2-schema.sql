-- ============================================================================
-- 02-ocr-v2-schema.sql — OCR v2 空表（執行包步驟 5；ocr-v2-schema §1-§3.1）
-- 來源：reports/DB-EXECUTION-PACKAGE.md（步驟對照見 reports/lane2-exec-prep.md）
--       原始 SQL 逐字擷取自 sql/*.sql，未改原檔；本檔為 sql/exec/ 分段版。
-- 目的：建 ocr_runs + ocr_cells_v2 空表與 8 索引；舊表 ocr_cell_results 只改 COMMENT 標 SUPERSEDED。
-- 預期影響：DDL + COMMENT：表總數 41→43，0 資料列寫入（新表初始 0 列）。§3.2 狀態欄 UPDATE 不在本檔（待裁決）。
-- 執行前條件：00 已跑（Q3 歷史校碼裁決只影響日後資料載入，不擋建空表）；PostgreSQL 13+（gen_random_uuid 內建）；schools(school_code) 須為唯一鍵，否則 FK 建立失敗整檔回滾。
-- 失敗回滾：空表可 DROP TABLE ocr_cells_v2, ocr_runs; 舊表 COMMENT 還原：COMMENT ON TABLE ocr_cell_results IS 'P6.10 research_only OCR cell results for fixed-layout sieve reports (25 columns).'; 或 branch 還原。若兩表先前已以異定義存在，IF NOT EXISTS 不會升級（F6），以 08 欄位/約束比對為準。
-- 【Neon SQL Editor 操作陷阱】多語句貼上時，編輯器可能只顯示最後一支
--   查詢的結果（或在第一支錯誤處停止）。本檔把「摘要/驗證」放在最後一支，
--   整檔貼上至少能看到結論；需要逐支明細時，依編號標記逐段選取執行並存檔。
--   執行前確認編輯器選的是 production branch / neondb，且備份 branch
--   p0-baseline-20261230 存在（見 00 檔頭）。不要把 sql/*.template.sql 或
--   sql/selftest/*.sql 貼進正式 DB（執行包 F3/§1.1）。
-- ============================================================================

BEGIN;

-- ============================================================================
-- §1 ocr_runs — 一次 OCR 擷取執行（一張圖一頁 × 一個 parser 版本）
-- ============================================================================
CREATE TABLE IF NOT EXISTS ocr_runs (
  run_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- 定位：年度 + 校碼（校碼以 FK 綁 schools，杜絕 v1 存年度的錯誤；
  -- 歷史年度若含 64 校外學校，須先經 §3 對帳裁決補主檔，不可繞 FK）
  academic_year   INTEGER NOT NULL CHECK (academic_year BETWEEN 100 AND 200),
  school_code     TEXT NOT NULL
                    CHECK (school_code ~ '^[0-9]{3}$')
                    REFERENCES schools (school_code) ON DELETE RESTRICT,

  -- 來源影像
  image_sha256    TEXT NOT NULL CHECK (image_sha256 ~ '^[0-9a-f]{64}$'),
  image_path      TEXT,            -- repo/物件儲存相對路徑（snapshot 定位）
  page_num        INTEGER NOT NULL DEFAULT 1 CHECK (page_num >= 1),
  source_type     TEXT NOT NULL DEFAULT 'research_only'
                    CHECK (source_type IN
                      ('official','official_mirror','third_party','research_only')),
  research_only   BOOLEAN NOT NULL DEFAULT TRUE,

  -- 擷取方法版本（重跑比對與重現的最小集合）
  parser_name     TEXT NOT NULL,   -- 例：tesseract / paddleocr / vision-llm
  parser_version  TEXT NOT NULL,
  model_name      TEXT,            -- 模型型 parser 才填
  model_version   TEXT,
  layout_version  TEXT NOT NULL,   -- 版面定義版本，例：sieve-25col-v1
  data_version    TEXT,

  -- 執行狀態與版本鏈
  status          TEXT NOT NULL DEFAULT 'running'
                    CHECK (status IN
                      ('running','succeeded','failed','partial','superseded')),
  supersedes_run_id UUID REFERENCES ocr_runs (run_id) ON DELETE RESTRICT,
  cell_count      INTEGER CHECK (cell_count IS NULL OR cell_count >= 0),
  started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at     TIMESTAMPTZ,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- 同圖同頁同 parser 版本只允許一個 run；修正重跑須升 parser_version
  -- 或以 supersedes_run_id 串新 run（見下方 partial unique 說明）
  UNIQUE (image_sha256, page_num, parser_name, parser_version, layout_version),
  -- 供 ocr_cells_v2 複合 FK 保證格級年度/校碼、影像與 run 一致
  UNIQUE (run_id, academic_year, school_code),
  UNIQUE (run_id, image_sha256, page_num)
);

CREATE INDEX IF NOT EXISTS idx_ocr_runs_year_school
  ON ocr_runs (academic_year, school_code);
CREATE INDEX IF NOT EXISTS idx_ocr_runs_image
  ON ocr_runs (image_sha256);
CREATE INDEX IF NOT EXISTS idx_ocr_runs_status
  ON ocr_runs (status) WHERE status IN ('running','partial','failed');

COMMENT ON TABLE ocr_runs IS
  'OCR extraction runs (v2). One row per image-page x parser version; supersedes chain keeps history, never overwrites.';
COMMENT ON COLUMN ocr_runs.school_code IS
  'True school code, FK to schools(school_code). v1 ocr_cell_results stored the year here by mistake.';
COMMENT ON COLUMN ocr_runs.research_only IS
  'Default TRUE. OCR output never enters formal tables directly; promotion requires review + import gate.';


-- ============================================================================
-- §2 ocr_cells_v2 — 格級 OCR 結果
-- ============================================================================
CREATE TABLE IF NOT EXISTS ocr_cells_v2 (
  cell_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id          UUID NOT NULL,

  -- 冗餘定位欄（演算法/複審查詢免 join run；複合 FK 保證與 run 一致）
  academic_year   INTEGER NOT NULL CHECK (academic_year BETWEEN 100 AND 200),
  school_code     TEXT NOT NULL CHECK (school_code ~ '^[0-9]{3}$'),
  image_sha256    TEXT NOT NULL CHECK (image_sha256 ~ '^[0-9a-f]{64}$'),
  page_num        INTEGER NOT NULL DEFAULT 1 CHECK (page_num >= 1),

  -- 版面座標（row/col 為保留字風險，改名 row_idx/col_idx；1-based）
  row_idx         INTEGER NOT NULL CHECK (row_idx >= 1),
  col_idx         INTEGER NOT NULL CHECK (col_idx >= 1),
  cell_type       TEXT NOT NULL
                    CHECK (cell_type IN
                      ('digits','decimal','level','flag','name','rule','gender')),

  -- 語義對映（該格屬於哪個系、哪個欄位；未知時 NULL，不猜）
  department_code TEXT CHECK (department_code IS NULL
                              OR department_code ~ '^[0-9]{6}$'),
  field_name      TEXT,            -- 例：quota / screening_ratio_1 / admitted_count

  -- 值：raw 為 OCR 原始輸出（可為 NULL = 未產生結果，與空字串區分）；
  -- normalized 為規則標準化後值；numeric 為可計算值（解析失敗 NULL）
  raw_value         TEXT,
  normalized_value  TEXT,
  normalized_numeric NUMERIC,

  -- 信心真值：NULL = 未知/未提供，嚴禁以 0 佔位（v1 全 0 的教訓）；
  -- 0 只表示 parser 明確回報零信心
  confidence        NUMERIC CHECK (confidence IS NULL
                                   OR (confidence >= 0 AND confidence <= 100)),
  confidence_source TEXT CHECK (confidence_source IS NULL OR confidence_source IN
                      ('parser','model','rule','manual')),

  -- 影像座標（像素；page 尺寸供正規化換算，缺值 NULL）
  bbox_x          INTEGER CHECK (bbox_x IS NULL OR bbox_x >= 0),
  bbox_y          INTEGER CHECK (bbox_y IS NULL OR bbox_y >= 0),
  bbox_width      INTEGER CHECK (bbox_width IS NULL OR bbox_width > 0),
  bbox_height     INTEGER CHECK (bbox_height IS NULL OR bbox_height > 0),
  page_width      INTEGER CHECK (page_width IS NULL OR page_width > 0),
  page_height     INTEGER CHECK (page_height IS NULL OR page_height > 0),

  -- 校驗與複審分離（v1 snap_status 混用兩者）：
  -- snap_status = 與已知值/規則的自動比對結果
  -- review_status = 人工複審流程狀態
  snap_status     TEXT NOT NULL DEFAULT 'not_checked'
                    CHECK (snap_status IN
                      ('exact','near','mismatch','not_checked','not_applicable')),
  review_status   TEXT NOT NULL DEFAULT 'pending_review'
                    CHECK (review_status IN
                      ('pending_review','review','verified','rejected','superseded')),
  reviewed_by     TEXT,
  reviewed_at     TIMESTAMPTZ,
  review_notes    TEXT,

  -- 版本鏈：同格修正以新列 supersede 舊列，不覆寫
  supersedes_cell_id UUID REFERENCES ocr_cells_v2 (cell_id) ON DELETE RESTRICT,

  research_only   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- 一個 run 內一格一列
  UNIQUE (run_id, row_idx, col_idx),
  -- 格級年度/校碼必須與所屬 run 一致（擋 v1 式語義錯置）
  FOREIGN KEY (run_id, academic_year, school_code)
    REFERENCES ocr_runs (run_id, academic_year, school_code)
    ON DELETE CASCADE,
  FOREIGN KEY (run_id, image_sha256, page_num)
    REFERENCES ocr_runs (run_id, image_sha256, page_num)
    ON DELETE CASCADE
);

-- 演算法/複審主查詢：依年度 + 校（正確校碼）
CREATE INDEX IF NOT EXISTS idx_ocr_v2_year_school
  ON ocr_cells_v2 (academic_year, school_code);
-- 依系所撈全部格（組裝一列系所資料）
CREATE INDEX IF NOT EXISTS idx_ocr_v2_year_school_dept
  ON ocr_cells_v2 (academic_year, school_code, department_code)
  WHERE department_code IS NOT NULL;
-- 複審佇列（partial，佇列清空後索引自動縮小）
CREATE INDEX IF NOT EXISTS idx_ocr_v2_review_queue
  ON ocr_cells_v2 (academic_year, school_code, review_status)
  WHERE review_status IN ('pending_review','review');
-- 依影像回溯（與 v1 以 image_sha256 對照）
CREATE INDEX IF NOT EXISTS idx_ocr_v2_image
  ON ocr_cells_v2 (image_sha256, page_num);
-- 低信心優先複審
CREATE INDEX IF NOT EXISTS idx_ocr_v2_confidence
  ON ocr_cells_v2 (confidence) WHERE confidence IS NOT NULL;

COMMENT ON TABLE ocr_cells_v2 IS
  'OCR cell results v2 (research_only). Correct school_code via composite FK to ocr_runs; confidence NULL=unknown, never 0-placeholder; corrections supersede, never overwrite.';
COMMENT ON COLUMN ocr_cells_v2.confidence IS
  'True parser confidence 0-100; NULL when unknown. Writing 0 as placeholder is forbidden (v1 defect).';
COMMENT ON COLUMN ocr_cells_v2.review_status IS
  'pending_review=no result yet; review=result failed rule check; verified=human confirmed; rejected=discarded; superseded=replaced by newer cell.';


-- ============================================================================
-- §3 舊表 ocr_cell_results 處置（標 superseded，不刪、不覆寫）
-- ============================================================================

-- 3.1 表註解更新（可執行，僅改 metadata）
COMMENT ON TABLE ocr_cell_results IS
  'SUPERSEDED by ocr_runs + ocr_cells_v2 (P0). Legacy defects: school_code stores year string, confidence all 0 placeholder, normalized_value empty, all pending_review. Retained read-only for audit; do not write new rows.';

COMMIT;

-- 驗證（初始皆 0 列；若已有資料表示 OCR 載入已開始，勿再以本檔回滾）
SELECT 'ocr_runs' AS tbl, count(*) AS rows FROM ocr_runs
UNION ALL SELECT 'ocr_cells_v2', count(*) FROM ocr_cells_v2
UNION ALL SELECT 'ocr_cell_results_legacy', count(*) FROM ocr_cell_results;

-- SUMMARY（最後一支；預期 tables_present=2、public_base_tables=43）
SELECT (SELECT count(*) FROM information_schema.tables
        WHERE table_schema='public' AND table_name IN ('ocr_runs','ocr_cells_v2')) AS tables_present_of_2,
       (SELECT count(*) FROM information_schema.tables
        WHERE table_schema='public' AND table_type='BASE TABLE') AS public_base_tables;
