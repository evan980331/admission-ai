# task-001：001 候選真值重新驗證（待人工執行）

> 狀態：待人工執行。Agent 已看過 OCR，不得代填；本表空白即證明未做。

## 目的

現有 47 格 GT（`groundtruth-114-001.json`）建立者不明、晚於 OCR 產生，
**不具盲測獨立性**（P5-N1.4：47 全待重驗）。本次是重新驗證，不是背書。

## 圖片與來源

- `data/raw/official/114/apply-sieve/report/114_001.png`
 （SHA `35dcc4d…99b5f4`，manifest 可查）。只看此圖。

## 表單與欄位

- `gt-form-001.csv`：11 槽（T01–T11），`code_slot` 只是位置標籤（未確認），
  y 區來自 band 幾何（非 OCR 文字）。必填：code／name／gender／quota／s1／eq
  ＋row_status＋transcriber_id＋transcribed_at＋method(`blind-visual`)。

## 特殊值／未知

`--`、`*`、`無`、`BLANK(有線無字)`、`0`、文字六態分開；認不得就空著＋
`row_status=needs_review`＋notes 原因。**禁猜、禁補值**，更禁抄舊 GT：
本表是驗證舊值，不是複製舊值；與記憶中舊值不同以圖為準並註記。

## 禁止／完成／角色／工時

- 禁止：開 OCR JSON／comparison／舊 GT.*

 內容比對（驗完封存後才准看）；禁止把頂部未覆蓋 5 列（001012–001052）當錯或當對——只驗 11 槽。
- 完成：11 槽非 `untranscribed`（verified 須六欄全滿，否則 needs_review）＋具名＋日期。
- 角色：謄寫者（本表）→覆核者（review-checklist）→凍結者。
- 工時：預估 1.5–2.5h＋覆核 1h（未實測，首列校準）。
