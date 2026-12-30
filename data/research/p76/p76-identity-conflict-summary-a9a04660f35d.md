# P7.6 識別碼衝突（identifier_conflict）原因調查報告

產生時間：2026-10-28T17:41:43.672Z
報告版本：p76-identity-conflict-summary-v0.1.0
P7.5 異常清單 runId：5abb3ee5222c
研究性質：research_only，唯讀，不修改正式校系 mapping 或招生資料

## 調查摘要

| 項目 | 數量 |
|------|------|
| identity_mapping_issue 異常總數 | 2123 |
| 修正前高優先級 identifier_conflict | 2123 |
| 修正後真實 identifier_conflict 鍵（需人工確認） | 89 |
| 被移除的 null-歷史名稱誤判 | 2034 |
| 歷史名稱 null 註記（medium） | 2034 |
| 無 115 年對照鍵 | 0 |
| 真實名稱差異鍵 | 89 |

## 原因分群

### 歷史系所名稱為 null（來源缺漏）（null_history_name_artifact）

- 數量：0（高優先級 0）
- 說明：115 年有系所名稱，但 111–114 年對應紀錄的 department_name 全為 null。分析器把 normName(null)=null 視為第二個不同名稱，誤判為代碼重編。這是來源缺漏，非代碼重編，亦非資料錯誤。
- 證據：115 年官方明細頁的 department_name 皆非空； 111–114 third_party 來源對應紀錄的 department_name 為 null， uniqueNames = {null, 115 名稱} 尺寸為 2 而觸發 identifier_conflict， 修正後僅以非 null 名稱比較，此類不再列為 identifier_conflict。

### 系所名稱真實差異（可能代碼重編／更名）（genuine_name_difference）

- 數量：89（高優先級 89）
- 說明：115 與歷史年份的非 null 系所名稱確實不同。這是可能的代碼重編或系所更名，必須經人工確認後才能作為跨年鍵，不得直接標為資料錯誤。
- 證據：兩側皆有非 null 名稱且不相等，需人工核對原始簡章。

### 歷史名稱缺漏提醒（match 狀態下的身份註記）（missing_history_name_note）

- 數量：2034（高優先級 0）
- 說明：115 與歷史年份非 null 名稱相同（可配對），但部分缺漏（null）。列為 identity_mapping_issue 的 medium 註記，提醒身份連續性無法單憑名稱確認。
- 證據：非 null 名稱相等，matchStatus=matched，屬身份補充註記而非衝突。

### 無 115 年對照紀錄（no_115_counterpart）

- 數量：0（高優先級 0）
- 說明：歷史年份有紀錄但 115 年無對應，屬 insufficient_evidence（無法比較），非身份衝突。原先誤列為 identity_mapping_issue，已修正。
- 證據：buildDepartmentMatches 之 no_match 鍵，已改為僅由歷史區塊的 insufficient_evidence 處理。

## 結論與建議

- 89 個真實 identifier_conflict（非 null 名稱不同）才是需要人工確認的代碼重編候選；
- 2,034 個為歷史名稱 null 的註記或無 115 對照，不應列為高優先級衝突。
- 人工確認前，不得以 identifier_conflict 作為跨年 join 鍵。
- 名稱相似度僅作線索，不得單獨證明兩個校系相同；招生管道不同亦不得合併。

## 政策聲明
- 名稱相似度僅作線索，不得單獨證明兩個校系相同。
- 招生管道不同不得合併。
- 人工確認前，不得將 identifier_conflict 作為跨年 join 鍵。
- 正式校系 mapping 未變更。
