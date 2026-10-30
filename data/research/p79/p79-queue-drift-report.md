# P7.9-A Queue/Store Drift 修復報告

產生時間：2026-10-30T15:22:29.232Z
性質：research_only，唯讀，不修改正式招生資料、不建立虛假決策紀錄

## 一、4 筆非 pending 佇列紀錄逐檢

| Review ID | 年度 | 學校 | 系所 | 欄位 | 問題類型 | 佇列狀態(修復前) | 決策檔狀態 | 修復後狀態 | 有效決策紀錄 | 原因 |
|---|---|---|---|---|---|---|---|---|---|---|
| p75:5a2229859160db19 | 115 | — | — | — | — | needs_more_evidence | — | pending | 否 | No decision record in append-only store; status change is unproven. Restored to pending. |
| p75:0d90cd8377bbd84e | 115 | — | — | — | — | confirmed_issue | — | pending | 否 | No decision record in append-only store; status change is unproven. Restored to pending. |
| p75:159821989aad187e | 115 | — | — | — | — | confirmed_valid | — | pending | 否 | No decision record in append-only store; status change is unproven. Restored to pending. |
| p75:77c10033e5f1735d | 115 | — | — | — | — | confirmed_valid | — | pending | 否 | No decision record in append-only store; status change is unproven. Restored to pending. |

## 二、修復前後狀態比較

| 項目 | 數量 |
|---|---:|
| 佇列紀錄總數 | 68521 |
| 決策檔紀錄總數 | 0 |
| 狀態漂移筆數(修復前) | 4 |
| 還原為 pending | 4 |
| 偽造的決策紀錄 | 0 |

## 三、處理原則
- 決策檔（review-decisions.json）是狀態權威來源；佇列是派生視圖。
- 若無法證明狀態變更來自有效人工決策，保留為 `pending`（未確認）。
- 不補造決策紀錄：`first-batch-decisions.json` 為候選檔，未經 `submitP77Decision` 寫入 append-only store，不得匯入。
- 重建佇列時僅從決策檔取得狀態，不反向寫入決策。

## 四、迴歸測試
請見 `tests/p79-queue-drift.test.ts`：驗證佇列／決策檔一致性，並確保重建佇列不會將無決策紀錄的項目設為非 pending。
