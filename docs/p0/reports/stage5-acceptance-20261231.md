# P0 計劃 v3 驗收（2026-12-31，用量 46%）

## 完成
- 階段0：新基線 + 備份 branch p0-baseline-20261231（br-little-forest-b4xfumwb）
- 階段1：索引 14/14、ocr_runs/ocr_cells_v2 空表（41→43 表）、identity +4,368、views 5/5、constraints 12/12 VALIDATED（0 違規）；04 dry-run 完成，05 未套用（001 drift 73 列待裁決，避免洗白）
- 階段2：sieve_standard_ocr 9,622 列入庫對帳一致，舊 OCR 57,475 保留標 superseded
- 階段3：116 補至官方母體 2,240（READY 2,154/PARTIAL 86）；44 個 404 確認為消失碼不建列；APCS 63 列 BLOCKED
- 階段4：review 4,407 裁決回寫（accepted 467、rejected 3、flagged 剩 3,937）；規則驗證退回高錯誤率方案，不猜值
- 階段5：08 verify 約束 12/12 present；wide view 4,644 列；departments 2,284；identity 4,566

## DB 修改總表
| 表 | 變更 |
|---|---|
| department_year_identity | +4,368（總 4,566） |
| departments | +78（總 2,284） |
| department_admissions | +78（116 PARTIAL；總 4,644） |
| special_requirements / admission_schedule / admission_notices | +48 / +78 / +78 |
| sieve_standard_ocr | 新表 +9,622；stage4 三欄 + 4,407 UPDATE |
| ocr_runs / ocr_cells_v2 | 新空表 |
| 索引 / 約束 / views / 函數 | +14 / +12 / +5 / +1 |
| ocr_cell_results | COMMENT 標 superseded，資料未動 |

## 部分 / BLOCKED
- 116 detail 明細 78 列（檢定/倍率/二階/審查/APCS/tech）：待補採集（桌面/人工）
- APCS 63 列：待桌面 HTML 修 parser
- review pending 3,937（2,236 chk/sieve 未讀需裁切重 OCR 或人工；1,701 other/apcs 模板映射）
- 001 drift 73 列裁決 → 之後才可跑 05 quality apply
- classification_evidence=0（衍生表二，待桌面子表）
- 桌面 D:\落點 子表 VALUES、原始照片（延後，使用者回電腦）
- ocr_cells_v2 格級載入未做（staging 已載入，整合待裁決）

## 檔案
reports/exec-*.log、stage3-116-gap.md、stage4-review-adjudication.md、stage5-modifications-log.md、P0-CHECKPOINT.md；sql/stage3-116-rebuild.sql、stage4-review-writeback.sql；scripts/neon_exec.py、neon_create_backup.py、review-adjudicate*.py、gen-stage4-sql.py。repo 未 commit/push。
