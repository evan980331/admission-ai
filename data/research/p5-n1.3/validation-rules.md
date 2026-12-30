# 統一驗證狀態與轉換規則（P5-N1.3，001／002／008 通用）

三條軸線，**絕對分開**，任何升級都不得跨軸：

## A. GT 人工確認軸（真值）

`untranscribed` → `in_progress` → `needs_review`｜`verified` → `frozen`（hash 封存）。
`frozen` 為終態（比對程式只讀；竄改由 hash 驗出）。
`untranscribed` 不得封存；`needs_review` 不得計分。

## B. OCR 候選軸（機器）

`machine_candidate` → `machine_agreed`（多引擎一致）→ `needs_review`；
**終點就是 `needs_review`**——本軸沒有 `verified`，一致≠正確（P5-H 25/29 前科）。

## C. 匯入資格軸（流程）

`ineligible` → `candidate`（條件：B 完备＋A 對應格 frozen 且一致）→ `authorized`
（條件：另案簽核；本研究永不到達）。`rejected` 可由任何態進入。

## 禁混規則

1. B 的任何狀態不得寫入 A 欄位；A 的 `verified` 不得被 B 值覆蓋。
2. `--`／`*`／`無`／空白／NULL 六態在三軸一致保留（R05/P5-O）。
3. 跨年身分走 P5-K／P5-J 身分閘，不在本狀態機內自動判定。
4. OCR 信心分數不是狀態輸入（未校準）。
