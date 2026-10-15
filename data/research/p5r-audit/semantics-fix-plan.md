# 語意缺口修復方案（P4.4-C，僅提案＋已實作提交驗證）

## 缺口

`submit({action:"correct", value:"--"})` 在 `raw === null`（img2table 沉默格、
OCR 未辨識、尚未調查）且無 reason 時被接受（walkthrough-store `008012#0`
col19／20／21／23 實例：`from: null → to: "--"`，reason 空）。
下游取 `history.to` 即得字面 `--`，與來源印出 `--` 不可區分。

## 已實作修復（向後相容）

- `src/server/review/store.ts` 新增 `nullToDashNeedsReason(raw, value)` 純函數，
  僅 `raw === null && value === "--"` 回傳 true。
- `validateSubmit` correct 分支新增：命中上式且 reason 為空 → 拒絕並提示。
- 相容性：既有紀錄零觸及（驗證僅作用於新提交）；既有測試全數提交皆附 reason，
  不受影響（`tests/review-simple-ui.test.ts:81`、`review-quality-audit.test.ts:46,68` 仍過）。
- 測試：`tests/review-semantics.test.ts`（6 項：守衛真值表、拒絕／放行、
  非 null 原值不受影響、自動流程六態直通、null quota 直通不轉 0／`--`）。

## 影響分析

- 拒絕面：僅「無理由的沉默→短橫」一種提交；其餘 correct／confirm／
  undetermined／second_review 行為不變。
- 風險：舊版 UI 若允許空理由送出此類修正，將收到 400；屬預期阻擋，需同步提示文案。

## 備份策略

- 正式 store 原始證據已備份（`p5r-audit/evidence/review-v1-records.20261015.json`＋SHA）；
  隔離宣告見 `quarantine-008012-2.md`（未刪除、未覆寫）。
- walkthrough-store 25 筆保持原樣（研究證據）；`008012:2` 修復（追記
  undetermined 或授權後隔離）待另案授權，本階段不執行。

## 未修項目

- 全形／變體短橫（`－`、`—`）的 null→dash 仍放行（樣本僅字面 `--`，不擴大規則）。
- OCR 原文（`ocrRaw`、a-table JSON、PNG）零修改。
