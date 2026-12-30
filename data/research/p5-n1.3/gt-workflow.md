# 002 獨立人工謄寫流程（P5-N1.3，研究用）

## 為何需要 fresh 人力

agent（含本次）已接觸 pilot OCR 與既有轉錄，**不得自稱完成盲謄寫**。
本文件只交付流程＋空表單＋凍結工具；真值狀態為**待人工執行**。

## 角色與防污染

- 謄寫者：只看官方 002 PNG（或指定切圖），不得開啟任何 OCR JSON／comparison／舊轉錄。
- 覆核者：與謄寫者不同人，持表單對圖抽查。
- 表單 `gt-form-002.csv` 的 `code_slot`／`y0`／`y1` 為**槽位標籤**（位置提示源自候選清單，
  內容一律空白）；謄寫者須自行讀出代碼並核對，不符即註記。
- 特殊值獨立狀態：`--`、`*`、`無`、`BLANK(有線無字)`、`0`、文字分開填；
  認不得的字填空＋`row_status=needs_review`，禁猜。

## 欄位與稽核

`slot_id,code_slot,y0,y1,code,name,gender,quota,s1,eq,row_status,transcriber_id,transcribed_at,method,notes`
`method` 必須為 `blind-visual`；`row_status` 僅 `verified`／`needs_review`。
verified 列要求 code／name／quota／gender／s1／eq 全非空（特殊值用顯式 token）。

## 凍結程序（`scripts/p5n13-freeze.py`）

1. 執行驗證：空值檢查、狀態合法、transcriber 具名、method 正確。
2. 通過後複製為 `gt-002-sealed-<UTC>.csv`＋`manifest.json`（SHA-256、時間、人員、版本）。
3. 此後先揭露 OCR 才能比較；`verify` 模式重算 hash，竄改即報。
4. 驗證不通過→拒絕封存並列出缺項（測試覆蓋）。
