# 資料語意定義（P4.1 稽核，research_only）

以下六態在 SQL、JSON、OCR、審查紀錄中**永不合併**。任何轉換必須顯式留痕（reason＋history），
自動流程一律保留原始值並另存判斷。

| # | 語意 | SQL | JSON | 來源例 | 自動流程處置 |
|---|---|---|---|---|---|
| 1 | 缺漏（來源無此值） | `NULL` | `null` | img2table 沉默格、115 未映射欄位 | 保留 null，永不補 0／`--`；缺失即 `no_reference` 或待查 |
| 2 | 字面短橫（來源印出 `--`） | TEXT `'--'` | `"--"` | 超篩表「不採計」格 | 保留字串；正規化僅做全半形，不轉 null |
| 3 | 空字串／純空白 | TEXT `''` | `""` | OCR 空 token、空白儲存格 | 保留；`correct` 為空字串必須附 reason（`store.ts:294`） |
| 4 | OCR 未辨識（引擎回報失敗） | `NULL`＋註記 | `null`＋`ocrStatus` | WinRT 無字框、Gemini 無 bbox 格 | 標 `suspected_ocr_error`，一律進人工 |
| 5 | 未知／沉默（影像有格但無輸出） | `NULL` | `null` | p5g null 格（如 008012 col19–21 原始 null） | 與字面 `--` 嚴格區分；人工改寫必須附 reason（現行缺口，見下） |
| 6 | 來源缺漏（該來源本無此欄） | 無列 | 缺鍵 | 115-only `008432` 無 114 列 | `no_reference`，不得猜測補值 |

## 已知缺口（未修，僅提案）

- `src/server/review/store.ts:292-296`：`correct` 為空字串需 reason，但 `correct`
  由 `null` 改為 `"--"`（walkthrough-store `008012#0` col19／20／21／23 實例，
  `from: null → to: "--"` 且 reason 為空）**無需 reason**，造成第 5 態污染。
  提案：比照空字串規則，要求 `raw === null && value === "--"` 時必須附 reason；
  另見 `quarantine-008012-2.md` 對正式 store 污染紀錄的隔離方案。
- P5-Q 自動流程（`src/data/sieve/p5q-compare.ts:normalizeCell`）已鎖定六態分離，
  另有 `tests/p5q-compare-008.test.ts`「keeps --, *, empty, null, 無 distinct」
  回歸測試；正式自動流程不寫 review store（`git diff` 可驗）。
