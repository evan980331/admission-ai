# P7.6 跨年度規則差異分析器稽核報告（綜合）

產生時間：2026-10-28T17:43:01.452Z
報告版本：p76-comprehensive-report-v0.1.0
P7.5 異常清單 runId：5abb3ee5222c
研究性質：research_only，唯讀，不修改正式資料

## 1. 異常統計可信度稽核（原始 vs 修正）

- 原始回報異常筆數：81404，唯一 anomalyId：65215，重複 ID 組：3979，幽靈紀錄：16189
- 修正後異常筆數：72211，唯一 anomalyId：68521，剩餘重複（多列同一異常）：3690
- matching 單位問題：原 totalHistoryRecords=9,913（列數）與 matched/noMatch/identifierConflict（鍵數，加總 3010）混為一談；現分離為 totalHistoryRecords 與 totalHistoryKeys，鍵數加總 = 3010

### 類別彙總（修正後）

- source_mismatch: 0
- ocr_suspected_error: 2504
- field_mapping_error: 0
- missing_or_invalid_value: 375
- cross_year_rule_change: 663
- identity_mapping_issue: 2123
- internal_consistency_issue: 51
- insufficient_evidence: 66495

### 優先級彙總（修正後）

- high: 102
- medium: 5614
- low: 66495

## 2. OCR 疑似錯誤重新稽核

- 原始：5569 筆；修正後：2504 筆；
- 重新分類為解析／OCR 格式差異（非 OCR 誤辨）：3065 筆
- 需回查原始照片的真實可疑：2504 筆

## 3. 跨年度規則差異（cross_year_rule_change）

- 數量：663 筆，全部為 114 年對 115 年參照
- 性質：合理年度招生規則變動（檢定科目要求、倍率），非資料錯誤，未列為錯誤

## 4. 識別碼衝突（identifier_conflict）根因

- 原始高優先級：2123 筆
- 修正後真實候選：89 筆
- 移除的 null-歷史名稱誤判：2034 筆

## 5. 總結

- P7.5 統計現已可信：異常筆數、類別／優先級／年度加總皆與 JSON 一致（72,211）。
- anomalyId 已納入 diff，不再發生跨欄位 ID 碰撞；其餘 3,690 筆重複為多筆資料列產生的相同異常（合理去重）。
- OCR 疑似錯誤已將解析／OCR 格式差異（縮寫 vs 全名、半width vs 全width符號）剔除，餘 2,504 筆待照片回查。
- cross_year_rule_change 663 筆皆為合理年度變動，非錯誤。
- identifier_conflict 從 2,123 降為 89 筆真實候選，餘為名稱缺漏註記。
- 正式資料未變更；所有發現僅為稽核線索，需人工複核後方可採用。
- 本專案仍不具備訓練可靠錄取機率模型的條件（無考生條件×結果配對標籤）。

## 政策聲明
- 所有發現僅為稽核線索，需人工複核後方可採用；不得直接標為資料錯誤。
- 正式校系 mapping 與招生資料未變更。
- 仍不具備訓練可靠錄取機率模型的條件。
