# DB 整理 SQL 說明（P0 子代理 C）

範圍：只產 SQL/文件，不連 DB。執行由 parent 經 Neon Console 進行。
Schema 盤點見 `reports/schema-map.md`；本文件說明三支 SQL 的用途、執行順序、風險與驗證。

## 1. 檔案清單

| 檔案 | 用途 | 寫入性 |
|---|---|---|
| `sql/db-organize.sql` | §0 現況盤點、§1 索引補齊、§2 約束補齊、§3 對帳查詢、§4 註解版刪除模板、§5 執行後驗證 | §0/§3/§5 唯讀；§1/§2 DDL（可重跑）；§4 全註解 |
| `sql/algorithm-views.sql` | 演算法 view：`v_admission_wide`、`v_department_trend`、`v_department_trend_pivot`、`v_historical_results_unified`、`v_quality_summary` + 輔助函數 `admission_parse_weight` | CREATE OR REPLACE，不寫資料 |
| `sql/ocr-v2-schema.sql` | `ocr_runs` + `ocr_cells_v2` 建表、索引、舊表 superseded 標記與寫入規範 | 建表（IF NOT EXISTS）+ 一句 COMMENT；不寫資料列 |

## 2. 執行順序

1. **備份點**：Neon 建 branch（或確認 PITR 時間點），記錄 branch 名與時間。
2. **`db-organize.sql` §0**（唯讀）：存下結果，重點看
   - §0.2/§0.4 `admission_programs` 實況約束與 (year, program_type) 分布——基線 2,172 列與 UNIQUE 矛盾，**此項未釐清前不要跑 views 的趨勢分組結論**（view 可建，但 program_type 分組語義待裁決）。
   - §0.7 權重實際格式：若出現 `30~40`、`依簡章` 等非純數字，`admission_parse_weight` 會回 NULL（安全），但需評估覆蓋率。
   - §0.8/§0.9 OCR school_code 值域、系碼格式與前綴核查。
3. **`db-organize.sql` §3**（唯讀對帳）：非 64 校清單、departments 差異拆解、子表覆蓋率、research_only 隔離核查。結果存回 reports 供裁決；§3.4 精確差 34 系碼需外部 115 母體清單（由子代理 A 的對帳產出 VALUES 後執行模板）。
4. **`db-organize.sql` §1**（索引）：整段可直接執行，IF NOT EXISTS 可重跑。
5. **`db-organize.sql` §2**（約束）：逐項先看驗證 SELECT；違規 0 列才取消註解對應 `VALIDATE CONSTRAINT`。有違規列時維持 NOT VALID（僅約束新寫入）並記錄，不要改寫歷史資料湊驗證。
6. **`ocr-v2-schema.sql`**：建表 + 舊表 COMMENT。§3.2 狀態欄為可選，裁決後再執行。
7. **`algorithm-views.sql`**：建函數與 views，跑檔末驗證查詢。
8. **`db-organize.sql` §5**：驗證新索引 14 個、新約束 12 個、基線列數未變。
9. **§4 刪除模板**：不在本批執行範圍；逐列裁決 + branch 備份後另案處理。

## 3. 關鍵設計決定

- **刪除零執行**：所有刪除只給 SELECT 清單與註解模板，且模板帶子表引用守衛與交易列數核對。schools 非 64 校 65 列、departments 孤兒列都先對帳裁決，不批次刪。
- **約束用 NOT VALID + VALIDATE 兩段式**：ADD 不掃表、不長時間鎖表；驗證與資料修復解耦。可重跑（DO 區塊查 `pg_constraint`）。
- **quality_status 不補值**：大寫 CHECK 已由 migration 017 建立；NULL=198 為未評級歷史列，補 READY/PARTIAL 等於偽造評級。NOT NULL/DEFAULT 留待政策裁決。
- **OCR 舊表不加格式約束**：現存年度字串同樣符合 `^[0-9]{3}$`，加了只會掩蓋語義錯誤。v2 以 FK `schools(school_code)` + 複合 FK（run_id, academic_year, school_code）從結構上杜絕錯置。
- **OCR v2 雙表**：`ocr_runs` 承載版本/來源/狀態與 supersedes 鏈，`ocr_cells_v2` 承載格級值；同圖重跑建新 run 不覆寫。confidence NULL=未知、0 只表真值；snap_status（自動比對）與 review_status（人工流程）分離；department_code/field_name 語義對映未知時 NULL 不猜。
- **舊 OCR 資料不遷移**：school_code 語義錯誤、confidence/normalized 為佔位/空值，遷移只是搬缺陷。路徑是以 image_sha256 對回影像與 manifest，在 v2 重跑；舊表保留比對。
- **views 的 null 語義**：值缺失 NULL、計數 0 表子表無列，兩者不混。權重解析失敗 NULL 並計 `stage2_weight_unparsed_count`，`stage2_weight_sum` 只加總可解析者且全不可解析時為 NULL——演算法端必須同時看 parsed/unparsed 計數，不可把 sum 當完整總權重。
- **research_only 以旗標暴露不靜默刪列**：`is_research_only` 欄位供演算法端 `WHERE NOT is_research_only`，稽核端仍可見全貌。`v_historical_results_unified` 排除 `result_type='individual'`（012 明訂嚴禁）；若核查發現此類列存在，屬資料事故，另案處理。
- **歷史雙表不自動去重**：`historical_results` 與 `historical_admission_results` 可能重複描述同一事實，以 `source_table` 區分，合併裁決在資料治理不在 view。

## 4. 風險

| 風險 | 說明 | 緩解 |
|---|---|---|
| Neon 實況與 migrations 漂移 | admission_programs 2,172 列已證明至少一處不一致；其他約束/索引也可能漂移 | §0 先盤點；§1/§2 皆 IF NOT EXISTS / 存在性檢查，漂移時不報錯但需人工比對 §0 結果 |
| 建索引鎖表 | 現行最大表 57k 列，鎖表時間可忽略；不用 CONCURRENTLY（Console 交易相容） | 低峰執行；branch 備份 |
| VALIDATE 掃表失敗 | 違規列存在時 VALIDATE 報錯，但約束已以 NOT VALID 生效於新寫入 | 逐項驗證 SELECT 先行；失敗不影響既有資料 |
| FK 擋住 v2 匯入 | 歷史年度校碼若不在 schools（非 64 校），ocr_runs 插入會被 FK 擋 | 先跑 §3.1 對帳；合法歷史學校經裁決補主檔，不繞 FK |
| 權重格式假設 | 解析器只認純數字/百分比；其他格式回 NULL | §0.7 先看值域；unparsed 計數揭露缺口 |
| view 效能 | v_admission_wide 每列 8 個 LATERAL 聚合，4.5k 列規模無虞；資料量成長後再評估物化 | §1 索引先行 |
| 函數命名衝突 | `admission_parse_weight` 建於 public schema | CREATE OR REPLACE；移除方式 `DROP FUNCTION admission_parse_weight(TEXT)`（需先 DROP 依賴 views） |

## 5. 驗證查詢（執行後）

```sql
-- 索引/約束/列數（db-organize.sql §5，預期 14 索引、12 約束、基線列數不變）

-- views 列數一致性
SELECT academic_year, count(*) FROM v_admission_wide GROUP BY 1 ORDER BY 1;
-- 應等於 department_admissions 逐年列數（115=2206、116=2162、111-114 各 48-51）

SELECT * FROM v_quality_summary ORDER BY academic_year;
-- READY 合計 4287、PARTIAL 81、NULL 198（基線對照）

SELECT count(*) FROM v_admission_wide WHERE is_research_only;  -- 預期 0

SELECT count(*) AS weight_gap_rows FROM v_admission_wide
WHERE stage2_weight_unparsed_count > 0;  -- 權重解析缺口規模

SELECT source_table, academic_year, count(*)
FROM v_historical_results_unified GROUP BY 1, 2 ORDER BY 1, 2;
-- historical_results 合計應 ≤198（individual 列被排除時更少，需追查）

SELECT count(*) FROM historical_admission_results
WHERE result_type = 'individual';  -- 預期 0；>0 為資料事故

-- OCR v2 空表確認
SELECT (SELECT count(*) FROM ocr_runs) AS runs,
       (SELECT count(*) FROM ocr_cells_v2) AS cells;  -- 皆 0
```

## 6. 未決事項（需 parent/使用者裁決）

1. `admission_programs` 2,172 列成因與 program 語義（§0.4 結果出來後裁決；影響趨勢 view 分組與所有 program join）。
2. schools 非 64 校 65 列逐列去留（歷史學校保留？TEST 列刪除？）。
3. departments 身分模型：跨年主檔 vs 逐年列，及 `department_year_identity` 是否啟用回填。
4. quality_status NULL 198 列是否評級、是否設 DEFAULT。
5. ocr_cell_results 是否加 superseded 狀態欄（`ocr-v2-schema.sql` §3.2）。
6. 權重單位政策：百分點（30）與比例（0.3）並存時演算法端如何正規化（view 保留原文與原值，不預先換算）。
