# P0 計劃 v3 修改清單（進行中，2026-12-31）

## DB 寫入（production / neondb，備份 branch p0-baseline-20261231 = br-little-forest-b4xfumwb）
| 階段 | 內容 | 筆數 |
|---|---|---|
| 0 | 備份 branch 建立 | 1 branch |
| 1-01 | 索引 CREATE INDEX IF NOT EXISTS | 14 支（驗證 14/14） |
| 1-02 | ocr_runs、ocr_cells_v2 空表+索引；ocr_cell_results COMMENT 標 superseded | 表 41→43，0 列 |
| 1-03 | department_year_identity INSERT（115=2,206、116=2,162）；row_source_links 已存在 | +4,368 列 / +0 |
| 1-06 | admission_parse_weight 函數 + 5 views | DDL，wide=4,566 |
| 1-04 | quality dry-run（唯讀） | 0 寫入；05 不套用（001 drift 73 列會被洗白） |
| 2 | sieve_standard_ocr 建表 + 20 批 INSERT | +9,622 列（111:2,420/112:2,438/113:2,419/114:2,345；flagged 4,407、pending 5,215） |

舊 ocr_cell_results 57,475 列保留未動。department_admissions 未改（4,566；READY 4,287/PARTIAL 81/NULL 198）。

## 檔案
- scripts/neon_exec.py（加 --batch 交易模式）、scripts/neon_create_backup.py
- reports/exec-01/02/03/06.log、exec-04-dryrun.log、exec-08-verify.log、exec-ocr-schema.log
- reports/P0-CHECKPOINT.md（第三任段落）

## 待整合
- 階段3 116 缺口（子代理）、階段4 review 裁決（子代理）
- 07 constraints：載入完成後執行
- classification_evidence=0（衍生表二未執行，待桌面子表/裁決）
