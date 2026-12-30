# P0-K.1 UAC 114 人工取得後唯讀驗收報告（2026-10-18）

> 結論先行：**BLOCKED — 未執行任何驗收**。核准的五份檔案**全部不存在於本機**。
> 本階段**未下載、未連網、未連 Neon、未執行 SQL、未 migration、未改任何程式或模型**。
> 未產生任何 SHA-256、bytes、頁數、工作表、欄位值、筆數——因為沒有檔案可量測。
> **未偽造任何驗收結果。**

## 1. 存在性檢查（本次唯一實際執行的檢查）

| 檢查 | 對象 | 結果 | 說明 |
|---|---|---|---|
| EX-1 | `data/raw/official/114/distribution/` | **FAIL** | 目錄不存在（P0-K runbook 指定路徑） |
| EX-2 | 工作區遞迴搜尋 `114_04.pdf`、`114_05.pdf`、`114_12.pdf`、`count.xlsx`、`114_dept_upd.pdf` | **FAIL** | 命中 **0** 筆 |
| EX-3 | `%USERPROFILE%/Downloads`（僅列檔，未複製、未移動） | **FAIL** | 無任何 114／uac／分發／錄取 相關檔案（僅有 2025 年無關的升學 zip） |
| EX-4 | `data/raw` 現況盤點 | INFO | `114/` 僅有 `apply-sieve` 報表產物（PNG／OCR json／groundtruth）；`115/application` 有校方 PDF；**任何年度皆無 `distribution/` 目錄** |

## 2. 缺件清單（依 P0-K 已核實之官方連結）

| # | 檔名 | 官方 URL（來源：`uac.edu.tw/downloads.htm` 114 區塊／首頁／`uac114_note/`） | 是否存在 |
|---|---|---|---|
| 1 | `114_04.pdf` | `https://www.uac.edu.tw/114data/114_04.pdf` | ✗ 缺 |
| 2 | `114_05.pdf` | `https://www.uac.edu.tw/114data/114_05.pdf` | ✗ 缺 |
| 3 | `114_12.pdf` | `https://www.uac.edu.tw/114data/114_12.pdf` | ✗ 缺 |
| 4 | `count.xlsx` | `https://www2.uac.edu.tw/uac114_note/count.xlsx` | ✗ 缺 |
| 5 | `114_dept_upd.pdf` | `https://www.uac.edu.tw/114data/114_dept_upd.pdf` | ✗ 缺 |
| — | 各檔 `.meta.json`（source_url／retrieved_at／sha256／byte_size／human_verified） | — | ✗ 全缺 |

## 3. 逐項工作內容狀態

| 工作項 | 狀態 | 說明 |
|---|---|---|
| ① 核對五檔 | **無法執行** | 檔案不存在（EX-1/EX-2） |
| ② bytes／SHA-256／頁數／工作表／metadata | **無法執行** | 無檔可量；**不填任何推測值** |
| ③ `114_12.pdf` 是否校系層級、有無明確分母 | **無法判定（維持 unknown）** | 檔案未取得；依停止條件，**不得建立錄取率標籤** |
| ④ 抽樣人工核對（欄位／錄取人數／最低錄取分數／名額／代碼更新） | **無法執行** | — |
| ⑤ 疑似重複文件（`114_04.pdf` vs `114_result_school_data.pdf` 等） | **暫不擴大下載** | 兩者皆缺，無法判別；待取得主檔後再依「欄位或內容差異會否影響結論」決定是否補取 |
| ⑥ `-----`／空白／未知／0 分離 | 規則已定，**未套用於任何資料** | 規則見 `p0k/uac-114-download-and-verification-runbook.md` V8；另重申禁止把最低登記標準／倍率／預計甄試人數當錄取結果 |
| ⑦ 重複校系／跨年鍵／TEST 隔離／來源完整性／解析失敗 | **無法執行** | 無資料；V9／V10 仍為待執行 |
| ⑧ 輸出僅至 `data/research/p0k/`、不連 Neon／不 SQL | **PASS** | 本階段僅寫本目錄之 `.md`／`.json`，無 DB client、無 SQL 字串、無網路呼叫 |

## 4. 通過／失敗／未知彙整

| 項目 | 狀態 |
|---|---|
| V1 檔案存在與大小 | **FAIL**（無檔） |
| V2 magic bytes 格式 | NOT_EXECUTED |
| V3 SHA-256 重算 | NOT_EXECUTED |
| V4 metadata 完整性與網域白名單 | NOT_EXECUTED |
| V5 PDF 頁數／XLSX 工作表 | NOT_EXECUTED |
| V6 每檔抽 10 列欄位核對 | NOT_EXECUTED |
| V7 筆數與缺漏（差異 >2% FAIL） | NOT_EXECUTED |
| V8 四態分離 | 規則已定義，未套用 |
| V9 重複與跨年鍵 | NOT_EXECUTED |
| V10 TEST 種子隔離 | NOT_EXECUTED |
| V11 無 DB／無 SQL | **PASS** |
| 實際資料粒度 | **unknown**（無檔） |
| 可支援的分析目標 | **目前無**（P0-J 之目標 4 仍待資料） |
| 不可支援的目標 | 目標 1（一階篩選）、目標 2（二階正備取）、目標 3（最終分發個人結果）、**個人錄取機率**——本階段未取得任何新證據，結論不變 |

## 5. 停止條件觸發

- **「來源或授權不明 → 停止資料擴散與訓練用途」**：不適用（來源已知為 UAC 官方，
  但 `ai-train` 授權仍由 robots 未給定 → 維持「僅內部統計分析」限制）。
- **「若檔案不存在，停止並回報缺件」**：**本輪即以此條件停止。**
- 「114_12.pdf 無可驗證分母 → 不得建立錄取率標籤」：維持禁止。
- 「校系鍵無法可靠對應 → 保留待審」：維持待審（跨年 rekey 未建立）。

## 6. 下一步所需核准／動作

1. **使用者（或操作者）依 runbook 人工下載**五檔至
   `data/raw/official/114/distribution/`，並附各檔 `.meta.json`
   （真實 UTC `retrieved_at`、真實 SHA-256、`byte_size`、`source_url`）。
2. 確認下載後**再**授權執行唯讀檢查器（V1–V11）。
3. 若操作者希望本代理**代為執行檢查**（讀檔、算 SHA、解析 PDF/XLSX、抽樣比對），
   請一併明示授權；目前僅授權「驗收」而不含「取得」。
4. 補取決策（可延後）：`114_result_school_data.pdf`、`114_result_presentation.pdf`、
   `114_15.pdf` 是否補取——**僅在**主檔取得後證實其欄位或內容差異會影響結論時才提。

## 7. 本階段完整性聲明

- 零下載、零網路請求、零 Neon 連線、零 SQL、零 migration、零 push／deploy。
- 未修改任何正式應用程式、schema 或模型行為。
- 既有未提交修改全保留（本階段僅新增 `data/research/p0k/` 兩個檔案）。
- 未對任何不存在的檔案填入 SHA、bytes、頁數、欄位或筆數。