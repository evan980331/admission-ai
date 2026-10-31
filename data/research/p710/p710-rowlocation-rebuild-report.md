# P7.10-A OCR rowLocation 重建報告

產生時間：2026-10-31T03:13:49.594Z
性質：research_only，唯讀，離線，不修改正式招生資料、不連線網路

## 一、重建結果彙總

| 項目 | 數量 |
|---|---:|
| OCR 去重後項目 | 2501 |
| 先前未定位 (unmatched) | 2162 |
| 涉及年份/學校組合 | 130 |
| 組合具有現有 TSV 中間資料 | 130 |
| 重建結果筆數 | 2162 |
| 新增已定位 (verified_location + strong_candidate) | 0 |
| verified_location | 0 |
| strong_candidate | 0 |
| ambiguous | 0 |
| unavailable_source | 2162 |
| invalid_location | 0 |
| 仍未定位 | 2162 |

## 二、分類定義

- verified_location: 代碼精確匹配預期系所，位置合理，已交叉驗證。
- strong_candidate: 代碼偵測到、位置合理，但未在規則 JSON 預期系所中或 OCR 信心不足；不自動升級為 verified。
- ambiguous: 同一代碼出現多個位置，無法唯一鎖定。
- unavailable_source: 無現有 OCR TSV 中間資料。
- invalid_location: 偵測位置明顯不合理或代碼不屬於該系所。

## 三、新增 rowLocation 候選資料 (前 50 筆)

| Review ID | 年度 | 學校 | 系所代碼 | 管道 | 狀態 | 匹配代碼 | OCR 信心 | y0 | y1 | 交叉驗證 | 原因 |
|---|---|---|---|---|---|---|---|---|---|---|---|

完整結果請見 `data/research/p710/p710-rowlocation-rebuild-report.json`。

## 四、限制
- OCR 辨識不可靠，僅因代碼出現在 TSV 即不代表位置絕對正確。
- strong_candidate 不自動升級為 verified_location。
- 僅利用既有 tesseract 中間資料，未重新下載照片或執行新 OCR。
- 未找到代碼的項目歸類為 unavailable_source (OCR 漏辨) 或 invalid_location。
