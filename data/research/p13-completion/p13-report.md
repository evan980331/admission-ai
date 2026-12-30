# P13 DB 補完執行報告（第一輪）

生成：2026-11-29
範圍：115 / 116 招生資料可追溯性與子表、115 gate 品質標記、111–114 OCR 續跑
原則：只寫入由官方原始檔（HTML／meta／PNG）可推導的值；null 不補 0；不改招生規則；不刪既有列。

---

## 1. 對帳基線（`baseline.md`）

| 年度 | DB 列數 | 本機原始 | 差異 |
|---|---|---|---|
| 115 | 2,207（2,206 官方 + 1 TEST） | 2,206 htm + 2,206 meta + 65 PDF | 1 列為測試 fixture |
| 116 | 2,162 | 2,206 htm（44 為 404 頁）+ 2,206 meta | 78 頁未採集 |
| 111–114 | 48 / 49 / 50 / 52 | 256 PNG | OCR 缺 178 張 |

- `p12-ocr/state.json` 宣稱完成 104 張，磁碟 OCR 產物僅 78 份；DB 端證據顯示 111–114 皆有部分資料，113/114 僅 1 校（3 張圖）。
- historical coverage（`historical_source_evidence` 學校數）：111=57、112=30、113=1、114=1。

## 2. Phase A：可追溯性（已套用）

Migration `018_admission_provenance_columns.sql`（additive、冪等；rollback 在 `db/migrations/rollback/`）。

| 項目 | 前 | 後 |
|---|---|---|
| 115 `source_url` NULL | 1 | 1（TEST 列） |
| 115 `source_html_sha256` NULL | 2,207 | 1（TEST 列） |
| 115 `parser_version` NULL | 2,207 | 1（TEST 列） |
| 115 `source_captured_at` NULL | 2,207 | 1（TEST 列） |
| 116 `source_url` NULL | 2,162 | 0 |
| `row_source_links`（115） | 0 | 2,206 |
| `data_import_runs` | 4 | 6（115、116 各補一筆，時間取自實際 created_at 區間） |

- `source_records`：新增 `CAC 115 Detail Page`（official、rows_mapped、manifest hash = 2,206 頁 `code:sha256` 排序後 SHA-256）。
- TEST fixture：2 列標 `quality_status='QUARANTINE'`、`null_reason='test_fixture_not_official'`；115 那列補掛 `p1-test-seed`（research_only）來源。未刪除。

## 3. Phase C：115 gate 全量重驗

以 `normalize-admission-115.ts` 逐校 dry-run（64 校；完整的單次全量 run 會被 TEST 列破壞 count gate，因此改逐校並彙總）：

- **63/64 校 PASS**（0 errors）。
- **1 校 FAIL：001** — `001012` 的 `second_stage_items` DB 55 列，原始 HTML 重解析 3 列 → 重複匯入 drift。
- 品質狀態寫入（`p13-quality-115.ts`）：`READY` 2,133、`PARTIAL` 73（001 全校，原因 `secondStageRowCountDrift`）、`QUARANTINE` 1（TEST）。
- `008432`／`009432`：DB 已有二階列，但權重不完整（40%+20%／10%+90%），逐校 gate 未報錯（重解析一致），仍列為待人工核對項。
- 逐校報告：`data/research/p13-completion/gate-115/<school>.json`、`verdicts.json`。

## 4. Phase B：116 子表補完

由 `116-import-candidates.json`（官方 detail HTML 解析結果）回填：

| 表 | 補入 | 說明 |
|---|---|---|
| `review_requirements` | 2,162 | 每校系 1 列，`source_text` 保留官方審查資料全文（與 115 同構） |
| `tech_screening_groups` / `items` | 60 / 148 | 術科區塊（weight_status 沿用 candidate 的 shared／attributed_to_stage2） |
| `special_requirements` | 213 | offshore_restriction 208 + 既有 gender 5 |
| `quality_status` | 8 列降 `PARTIAL` | 有 `null_reason` 或無二階列者；`null_reason` 併入原因 |

未執行：

- **APCS 116**：candidate 的 `apcs` 區塊內容為甄試時程（第一階段／第二階段／指定項目甄試費），不是 APCS 條件 → 屬 parser 缺陷，匯入會注入錯誤資料，故不寫入。
- **78 頁未採集 / 44 頁 404 / `004332`**：需 Chrome CDP（`127.0.0.1:9222` 未開啟）；`004332` 頁面雖存在但無校系代碼等可用內容 → 維持未入庫，不臆造。

## 5. Phase D：111–114 OCR（已完成）

以 `scripts/p12/batch-ocr.mjs` 續跑（tesseract chi_tra；state 為準避免重複寫入）：

- **256/256 張全部處理完成**（批次 14–32 補完）。
- 校系 1,912；解析欄位 9,949（正常 4,166、待確認 5,782、失敗 1）；證據 9,536；完整度 9,481；`historical_admission_results` 寫入 610；review 佇列 +4,387。
- DB 覆蓋變化：

| 年度 | 證據學校數 | 證據校系數 | 完整度欄位 | 錄取結果列 |
|---|---|---|---|---|
| 111 | 57 | 1,170 | 6,632 | 454 |
| 112 | 41 | 749 | 3,566+ | 268 |
| 113 | 42 | 768 | 750+ | 315 |
| 114 | 44 | 958 | 765+ | 368 |

- `historical_field_completeness` 狀態分布：`extracted` 17,572、`manual_review` 2,825、`missing_source` 599、`verified` 198。
- 品質警示：待確認欄位佔 58%（5,782/9,949），主要為 `misidentification`（2,566）與 `missing`（1,157）；這些欄位保留原值並進人工佇列，未自動改寫。
- 尚未實作：25 欄 parser 的 `multiplier_*`、`same_score_order_*`、`practical_exam_required`（目前 0% 提取率）；未以臆測值填入。

## 6. 驗證

- `npm run db:validate`：PASS（orphan 0、duplicate 0、migration 18/18、staging 隔離、無連線字串外洩）。
- `npx tsc --noEmit`：P13 新腳本 0 錯誤；repo 既有 141 個錯誤（p97／test-jimp／p12-dedup 等既有檔案，本次未改動）。
- `npx vitest run`：1,612 passed / 8 failed（5 files）。6 個失敗與 P13 無關（依賴的檔案與資料本次未變動：admission-queue、p79-ocr-locate、official-browser-acquisition、scripts/review-queue），2 個失敗（`tests/ocr-review.test.ts`）是因 OCR 佇列由空變為有資料，測試假設「queue 為空」已不成立；未放寬斷言以迎合通過。
- 所有 Phase A/B 寫入皆在 transaction 中執行，並以 before/after 計數驗收。

## 7. 仍缺（下一步）

1. `001012` 二階列 drift 的 reconcile（需授權處理重複列；目前以 PARTIAL 隔離）。
2. 116 78 頁採集 + 44 頁 404 複查（需 Chrome 開啟 9222；`p5c-collect-116-detail.ts --resume` 已備妥）。
3. 116 APCS parser 修正（candidate 的 `apcs` 區塊實為甄試時程）。
4. 25 欄 parser（倍率／同分參酌／術科）與 5,782 筆待確認欄位的人工複審。
5. `008432`／`009432` 權重逐格核對。
6. 111–114 的 `department_admissions` 尚無 `quality_status`（歷史表以 `historical_field_completeness` 管理），需決定是否回填。
