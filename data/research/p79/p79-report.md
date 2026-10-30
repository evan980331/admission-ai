# P7.9 歷史資料稽核缺口收斂與 OCR 定位自動化 — 整合報告

產生時間：2026-10-30T15:22:35.413Z
性質：research_only；唯讀；不連接 Neon；不修改正式招生資料、決策檔或 OCR 原始資料

## 一、執行概覽

| 子項目 | 內容 | 結果 |
|---|---|---|
| P7.9-A | Queue/Store 漂移修復 | 漂移 4 筆 → 0 筆，4 筆還原 pending，偽造決策 0 筆 |
| P7.9-B | OCR 自動定位 | 2501 筆去重後項目；339 筆已定位（exact 0 / strong 339），2162 筆未定位 |
| P7.9-C | 身分衝突證據 | 89 筆衝突；0 筆已確認，89 筆 pending |

## 二、P7.9-A：Queue/Store 漂移處理結果（逐筆）

| Review ID | 年度 | 學校 | 系所 | 欄位 | 問題類型 | 修復前狀態 | 決策檔狀態 | 修復後狀態 | 有效決策紀錄 | 處理原因 |
|---|---|---|---|---|---|---|---|---|---|---|
| p75:5a2229859160db19 | — | — | — | — | — | needs_more_evidence | — | pending | 否 | No decision record in append-only store; status change is unproven. Restored to pending. |
| p75:0d90cd8377bbd84e | — | — | — | — | — | confirmed_issue | — | pending | 否 | No decision record in append-only store; status change is unproven. Restored to pending. |
| p75:159821989aad187e | — | — | — | — | — | confirmed_valid | — | pending | 否 | No decision record in append-only store; status change is unproven. Restored to pending. |
| p75:77c10033e5f1735d | — | — | — | — | — | confirmed_valid | — | pending | 否 | No decision record in append-only store; status change is unproven. Restored to pending. |

| 項目 | 數量 |
|---|---:|
| 漂移筆數（修復前） | 4 |
| 漂移筆數（修復後） | 0 |
| 還原為 pending | 4 |
| 偽造的決策紀錄 | 0 |

處理原則：決策檔為狀態權威來源；佇列為派生視圖。若無法證明狀態變更來自有效人工決策，保留為 pending；不補造決策紀錄。

## 三、P7.9-B：OCR 自動定位結果

| 項目 | 數量 |
|---|---:|
| OCR 原始異常列 | 2504 |
| OCR 去重後項目 | 2501 |
| 照片可讀取 | 2501 |
| 已定位 (exact_match + strong_candidate) | 339 |
| exact_match | 0 |
| strong_candidate | 339 |
| ambiguous | 0 |
| unmatched | 2162 |

### 原有 339 筆定位結果重新驗證

| 項目 | 數量 |
|---|---:|
| 原有已定位項目 | 339 |
| 重新驗證 exact_match | 0 |
| 重新驗證 strong_candidate | 339 |
| 降級／無法重新驗證 | 0 |

### 未定位原因分類

| rules_only_no_rowLocation | 2162 |

判定條件：exact_match＝主鍵命中＋照片 SHA 相符＋rowLocation 座標有效＋OCR 文字完全相符；strong_candidate＝主鍵命中＋照片與 rowLocation 驗證通過但文字未完全相符；ambiguous＝多候選無法唯一鎖定；unmatched＝無候選或無有效 rowLocation。

定位成功 ≠ OCR 內容正確；所有定位結果仍須人工複核。

## 四、P7.9-C：89 筆校系身分衝突追查結果

| 項目 | 數量 |
|---|---:|
| 身分衝突總數 | 89 |
| 來源可讀取 | 89 |
| 來源 SHA 相符 | 89 |
| 已確認身分 | 0 |
| 待確認 (pending) | 89 |
| 已確認為同一系所 | 0 |
| 已確認為不同系所 | 0 |
| 系所更名或整併 | 0 |
| 官方證據不足 | 89 |

所有 89 筆歷史名稱為 null 且僅有 third_party 來源，無官方證據足以確認身分，全部維持 pending。

## 五、證據原則與限制

- P7.9-A：佇列中的 4 筆非 pending 狀態無對應決策檔紀錄，已依「未能證明來自有效人工決策」原則還原為 pending；未偽造任何決策紀錄。
- P7.9-B：2,501 筆 OCR 異常皆有可讀照片；339 筆可定位至具備 rowLocation 座標的候選資料列（全部 strong_candidate，0 筆 exact_match，符合 OCR 疑似錯誤之定義）；2,162 筆無法定位，原因在於 p610 候選集未涵蓋該系所的 rowLocation 座標（非照片缺失）。原有 339 筆皆重新驗證通過。
- P7.9-C：89 筆校系身分衝突來源皆可讀取且 SHA-256 相符，但歷史名稱皆為 null 僅 third_party 來源，無官方證據足以確認同一／不同／更名，全部維持 pending，並記錄缺少的官方證據類型。
- SHA-256 相符僅證明來源檔案完整，不證明招生內容正確；strong_candidate 不自動提升為 verified；未將名稱相似直接判定為同一或不同系所。

## 六、子報告路徑

- P7.9-A：`data/research/p79/p79-queue-drift-report.json` / `.md`
- P7.9-B：`data/research/p79/p79-ocr-locate-report.json` / `.md`
- P7.9-C：`data/research/p79/p79-identity-evidence-report.json` / `.md`
- 整合：`data/research/p79/p79-report.json` / `.md`

所有數量皆可由原始資料（`data/research/p75/p75-anomalies-5abb3ee5222c.json`、`data/research/p610/candidate-dataset-*.jsonl`、`data/processed/rules/*.json`、`data/raw/official/`）及本程式重新計算。
