# DB-FINAL 資料庫收尾與後端開發 Gate

## 實際連線與驗收環境

- 正式 Neon 已連線，migration 001–008 全部套用。
- 測試：`npm test` 119 files / 1328 tests PASS；`npm run typecheck` PASS；`npm run lint` PASS。

## Schema 與資料量

主要資料表列數（正式資料）：
- schools 67, departments 2211, department_admissions 2208
- screening_subject_rules 5965, screening_sequences 11796
- second_stage_items 4231, tech_screening_items 170
- admission_notices 6662, admission_schedule 2206, review_requirements 2206
- special_requirements 13236, apcs_requirements 387
- historical_results 1
- score_statistics 30, score_distributions 0
- source_records 0, row_source_links 0, classification_evidence 0

## 年度/校系覆蓋

- 115 年招生資料為正式主體；111–114 年為 third_party/歷史資料，不得混用。

## 已修復

- 套用既有 migration 008（source_records、row_source_links、classification_evidence、other_review_decisions、backfill_audit），非破壞性。

## 尚未修復 / BLOCKED

- 歷史結果資料僅 1 筆：正式機率模型訓練資料不足。
- OCR 候選 1,603 列仍為待驗證，未匯入正式招生資料表。
- 尚未建立 100+ 獨立標準答案。

## 結論

A. 資料庫已足以支援正式後端 API 與規則引擎開發。
B. 可立即開發：校系基本資料、年度招生資料、篩選規則、二階項目、來源狀態查詢。
C. 正式機率模型仍被歷史結果不足阻塞。
D. 已實際完成 migration 008 與驗收；其餘為建議/草稿。
E. 正式 Neon 已完成 schema 驗收；效能未量測（BLOCKED）。
F. 下一步可直接進入後端 API 與規則引擎開發。
