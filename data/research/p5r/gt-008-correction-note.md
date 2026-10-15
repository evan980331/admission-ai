# 更正註記：`?` 損傷敘述（2026-10-16，證據保全優先）

- `gt-008-frozen.json` 內 14 筆 `nameBasis` 稱「A-output CJK carries legacy Big5
  decode damage」，經 codepoint 稽核證實為**誤述**：a-table／GT／walkthrough／
  UTW-TSV 全檔完整 UTF-8，字面 `?` 計數為零（`?` 僅見於：001 GT 方法文字、
  001 GT 一列 `"code": "?"` 未知標記、正式 store `?????` 污染值）。
  先前目擊為 console 渲染假影。
- 凍結檔本身**位元組不動**（證據完整性優先）；本註記為其修正附件。
  `scripts/p5r-freeze-008.ts` 字串已更正，未來重凍結適用新敘述。
- 行為影響：零。`?` 守衛在 008／001／002 從未觸發（無損傷可觸發）；
  HC precision 11/11、分類、metrics 維持。名稱欄仍排除自動放行，
  理由改為「待專用正規化規則」，非損傷。
