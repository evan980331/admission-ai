# 隔離報告：正式 store `008012:2` 污染紀錄（P4.1）

- 位置：`data/research/review/v1/records.json`（未追蹤；正式 store 預設路徑）。
- 證據備份：`data/research/p5r-audit/evidence/review-v1-records.20261015.json`
  （sha256 `ff5d993a16d0b8516d66804ff63ca36e02857d88cf9572f754ae98be1e7538a5`，1765 bytes）。
- 內容：legacy bare key `008012:2`（→`114-008` `008012` col2，校系名稱），
  `ocrRaw: 應用數學系` 正確；history：`2026-10-12T14:23:14Z confirm`（from=to=原文），
  11 秒後 `2026-10-12T14:23:25Z correct → "?????"`，reason `curl-verify`。
- 溯源：repo 內無任何程式產生 `curl-verify`／`?????`（grep 全庫僅命中本紀錄與 plan.md 描述）；
  寫入路徑為 `POST /api/review/submit` → `submit()`（`src/app/api/review/submit/route.ts:24`，
  `src/server/review/store.ts:304`），既有測試一律使用 `REVIEW_STORE_DIR` 隔離 tmpdir
  （`tests/review-store.test.ts:15` 等），故判定為**人工 curl 測試寫入預設 store**，
  非測試污染、非管線寫入。
- 影響：`ocrRaw` 未被覆蓋（仍為正確原文）；但該欄狀態為 `corrected`，
  `buildQueue` 會將其計入 `doneFields`（`store.ts:244`），下游若取 `history.to`
  即得錯誤值 `?????`。影響範圍限此 1 欄（全 store 僅 2 筆）。
- 處置（本次僅隔離宣告，未刪除／未覆寫原檔）：
  1. 本文件＋證據備份即隔離宣告：任何 GT／比對／匯入流程必須排除 key `008012:2`，
     以 `ocrRaw` 為準而非 `history.to`。
  2. 修復方案（待確認後另案執行）：以 `undetermined`＋reason 追記一筆 history
    （append-only，不刪歷史），或經授權後以隔離文件取代該 key 的下游可見性。
     在 P4.2 GT 中該欄列為 `quarantined`，不採信。
