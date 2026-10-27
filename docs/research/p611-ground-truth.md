# P6.11 獨立標準答案、OCR 錯誤診斷與自動化複核

## 範圍

本階段建立獨立標準答案 schema、驗證與比較工具，以及複核佇列風險排序。
不修改正式資料庫 schema，不匯入 OCR 候選資料。

## 檔案

- `src/data/sieve/ground-truth.ts`：標準答案 schema、驗證、比較、第二次核對一致性。
- `src/data/sieve/review-queue.ts`：複核佇列風險排序（風險分數僅供排序，非機率）。
- `tests/ground-truth.test.ts`、`tests/review-queue.test.ts`。

## 原則

- null = 缺漏，永不補 0。
- unreadable / unresolved 欄位不計入準確率分母，但必須列出未能評估數。
- 驗收集不得用於調校後再宣稱改善。
- 外部資料不能自動取代原始照片視覺標準答案。
