# P0 交付打包清單（2026-12-30）

- 範圍：`~/workspace/admission-ai-p0-work/` 全部產物分類與去向建議。
- 原則：程式/報告/SQL 進 repo（可稽核、可重跑）；大體量原始資料（PNG、OCR raw JSON、
  traineddata、node_modules）封存不進 git；含合成樣本的 SQL 明確標示不可執行於正式 DB。
- 本清單不執行任何搬移/commit/push；去向為建議，待使用者確認後另案執行。
- 體量為清單產出當下量測；OCR 全量進行中，`ocr-out/full` 持續增長（複驗當下 44 張 JSON）。

## 1. 報告（reports/，432K + 本批新增）

| 檔案 | 內容 | 去向 |
|---|---|---|
| `P0-CHECKPOINT.md` | P0 檢查點（對帳/OCR 97.7%/SQL/待辦） | 進 repo `docs/research/p0/` |
| `116-reconciliation.md` | 115/116 對帳、122 逐筆清單、子表可重建性 | 進 repo `docs/research/p0/` |
| `acceptance-115-116.md` | 完整性驗收（CONDITIONAL PASS / PARTIAL） | 進 repo `docs/research/p0/` |
| `ocr-method-validation.md` | OCR 方法重做與 650 格真值驗證 | 進 repo `docs/research/p0/` |
| `ocr-postprocess.md` | 區塊偵測與後處理、run6 驗證 | 進 repo `docs/research/p0/` |
| `ocr-sample-verify.md` + `.json` | 全量程式化品質指標（可重跑產出） | 進 repo（全量完成後重跑更新一次） |
| `dept-name-map-coverage.md` + `.json` | 對照表覆蓋與交叉驗證 | 進 repo `docs/research/p0/` |
| `dept-name-map.json`（324K） | 2,206 碼系名對照表（衍生資料） | 進 repo `data/research/p0/`，或僅進產生器重跑產出；二擇一並在 coverage 註明 |
| `schema-map.md` | migrations 001–021 schema 圖（40+1 表） | 進 repo `docs/research/p0/` |
| `db-organize-notes.md` | DB 整理 SQL 說明/順序/風險 | 進 repo `docs/research/p0/` |
| `DB-EXECUTION-PACKAGE.md`（32K） | SQL 靜態驗證、執行順序 0–10、Q1–Q8、回滾 | 進 repo `docs/research/p0/`；執行後補執行紀錄 |
| `docs-update-draft.md` | AGENTS/README/PROJECT_STATUS 更新草案 | 套用後封存（不進 repo，或進 `docs/research/p0/` 留痕） |
| `delivery-manifest.md` | 本清單 | 進 repo `docs/research/p0/` |
| `EXECUTION-LOG.md` | P0 執行紀錄（時間/分工/用量） | 封存（過程紀錄，不進 repo） |
| `admissions-route-fixed.ts` | API 修正版（預設 READY only） | **程式碼**：審查後合入 repo 對應 route + 測試，不以報告形式進 repo |

## 2. 腳本（scripts/）

| 檔案 | 用途 | 去向 |
|---|---|---|
| `ocr-pipeline.mjs` + `preprocess.py` + `normalize-validate.py` | OCR 新管線（97.7% 真值） | 進 repo `scripts/p0-ocr/`（附版本標記 parser_version） |
| `block_detect.py` + `block-detect.py` + `block-title-ocr.mjs` | 區塊分割/標題 OCR/分類 | 進 repo `scripts/p0-ocr/` |
| `ocr-postprocess.py` + `gen-ocr-sql.py` | structured/review-queue/SQL 產生 | 進 repo `scripts/p0-ocr/` |
| `ocr-sample-verify.py` | 全量品質複驗（可重跑） | 進 repo `scripts/p0-ocr/` |
| `build-dept-name-map.py` | 對照表產生器（git show 讀 repo） | 進 repo `scripts/p0-ocr/` |
| `gen-child-rebuild-sql.py` + `export-115-normalized.ts` | 子表重建產生器（桌面跑真實 VALUES） | 進 repo `scripts/p0-rebuild/` |
| `ground-truth-001.json` | 26 列×25 欄人工真值（650 格） | 進 repo `data/research/p0/`（驗證證據，須保留） |
| `fetch-png.sh`、`grid.py`、`ocr-test.mjs` | 抓圖/幾何探查/早期測試 | 封存（grid/ocr-test 為探查遺留；fetch-png 視來源政策決定是否保留） |
| `__pycache__/` | Python bytecode | 不進 repo、不封存（刪除即可） |

## 3. SQL（sql/，980K）

| 檔案 | 內容 | 去向/警告 |
|---|---|---|
| `db-organize.sql`（26K） | 盤點/14 索引/12 約束兩段式/對帳/刪除模板（全註解） | 進 repo `db/p0/`；**分段執行**，不可整檔貼上 |
| `algorithm-views.sql`（16K） | 寬表/趨勢/歷史/quality views | 進 repo `db/p0/`；`is_research_only` NULL 語義先裁決（執行包 F4） |
| `ocr-v2-schema.sql`（13K） | ocr_runs + ocr_cells_v2 | 進 repo `db/p0/`；執行後轉正式 migration 編號 |
| `derived-tables-rebuild.sql`、`quality-recompute.sql` | 衍生表重建、quality 重算 | 進 repo `db/p0/`；quality 須先 dry-run 段、後 UPDATE 段 |
| `*.template.sql` ×10 | 子表 INSERT 模板（VALUES 僅註解範例） | 進 repo `db/p0/templates/`；**絕不可直接貼**，只貼產生器輸出 |
| `selftest/*.sql` ×5 | 合成樣本形狀自測 | 封存或進 repo 標 `DO_NOT_RUN_ON_PROD`；**絕不可在正式 DB 執行**（含假資料列） |
| `ocr-run6/`（schema + 2 批 INSERT，855K） | run6 兩校示範入庫 SQL | 封存（示範產物，全量 SQL 由 gen-ocr-sql 重新產生） |

## 4. 資料（封存，不進 git）

| 路徑 | 體量 | 說明/去向 |
|---|---|---|
| `png/` | 87M、273 張 | 111–114 篩選標準表原圖（去重 256 唯一）；封存於工作區/桌面備份，repo 只留 `png-list.txt` 清單與來源紀錄 |
| `png-list.txt` | 273 行 | 來源路徑清單；進 repo `data/research/p0/` 作 provenance |
| `ocr-out/full/` | 14M↑、44 張 JSON+TSV（增長中） | 全量 raw 輸出；封存，入庫走後處理 structured 結果；完成後以 ocr-sample-verify 重跑驗收 |
| `ocr-out/full114/` | 3.6M、9 張 | 114 先行批次（與 full 重疊）；封存，全量完成後可刪 |
| `ocr-out/run1–run6/`、`post-run6/` | 各 0.6–1.2M | 方法迭代與 run6 後處理證據；run6+post-run6 封存保留，run1–run5 可刪 |
| `ocr-out/111_001/`、`114_001/`、`114_008/`、clean2x 圖等 | 2.2–7.3M | 分欄 strip/幾何探查；封存或刪（方法已固化於腳本） |
| `tessdata/` | 30M | tessdata_best chi_tra/eng + fast 版；不進 git，腳本註明下載來源與版本 |
| `node_modules/` + `package.json/lock` | 36M | tesseract.js 5.1.1；不進 git，package.json 併入 repo 腳本目錄或註明依賴版本 |
| `*.log`（fetch-png/ocr-full/ocr-full114/ocr-resume-a） | 小 | 執行紀錄；封存，全量完成後可刪 |

## 5. 打包建議順序

1. **先進 repo（文件+程式）**：reports 報告組、scripts 正式腳本、sql 正式檔與模板、
   ground-truth、png-list；commit 前跑 secret scan（本批無憑證，仍須掃描確認）。
2. **審查後合入**：`admissions-route-fixed.ts`（需測試）、ocr-v2-schema 轉 migration。
3. **封存**：png、ocr-out、tessdata、logs、EXECUTION-LOG、ocr-run6 SQL、selftest SQL；
   封存位置與保留期限待使用者指定（建議至少保留至 OCR 全量入庫驗收完成）。
4. **可刪**：`__pycache__`、run1–run5、full114（全量完成後）、探查 strip 圖。
5. **不得進 repo**：node_modules、tessdata、PNG 原圖、OCR raw 全量 JSON（體量與來源政策）。
