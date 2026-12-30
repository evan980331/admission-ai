# 審查紀錄保存規則（P5-N1.7，研究區隔離版）

採用方式：**檔案式 JSON 追加歷史**（`data/research/review/v1/records.json`），
不建正式表、不做 migration。限制：單機 localhost、低並發、008 先行 42 系。

## 不可覆寫

原始 OCR JSON、原圖、hash、manifest、provenance 只讀；store 模組無任何寫入
來源路徑的程式碼（測試以 mtime 斷言）。

## 紀錄結構

`{ version: 1, records: { "<code>:<colIdx>": ReviewRecord } }`

ReviewRecord：`{ year, school, code, field, fieldLabel, ocrRaw, ocrEngine,
sourceFile, sourceSha, coords | null, status, history: [{ ts, action, from, to, reason }] }`

- `coords` 僅在可信來源（P5-E region_hint）存在時填；否則 `null`，UI 顯示「無座標」。
- 特殊值以 JSON 原生保存：`--`／`*`／`無`／`""`／`null` 互不轉換；
  空字串修正必須附 reason（防自動轉換）。
- 狀態限 `confirmed`／`corrected`／`undetermined`／`needs_second_review`；
  **無 `source_verified`**（型別層排除）；審查狀態≠來源驗證狀態（後者不在本系統斷言）。

## 寫入語義

- 提交＝向 history 追加一筆（含 from→to 差異），status 取末筆；重複提交只增長歷史，
  永不靜默覆蓋；同一任務 key 具冪等定位（重開不建新任務）。
- 原子寫入（tmp＋rename）；缺檔視為空庫；壞檔拒寫並報錯（不修復、不丟棄：更名備份交人工）。
- 寫入目標唯一：`data/research/review/v1/`。正式招生表零耦合（新程式禁 `pg`／Neon／migration）。
