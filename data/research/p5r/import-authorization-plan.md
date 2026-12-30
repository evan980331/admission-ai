# 歷史資料匯入授權計畫（待核准；正式 Neon 仍唯讀）

## 範圍與數量（dry-run 實測）

- 008 preview：14 條語句（header 級映射探測）、28 跳過、issues 0
  （`p5r/import-preview-114-008.{sql,json}`）。
- 科目級展開未執行：14 列 × 欄位展開後筆數待 dry-run 重算。
- 預期新增：以 preview 語句數為準；更新：0（`ON CONFLICT DO NOTHING`，
  重複執行零寫入）；回滾：preview 階段無寫入故無需回滾；正式執行採
  逐校系單事務＋`data_import_runs` bookkeeping，失敗 ROLLBACK（沿用
  `db/migrate.ts`＋loader 事務模式）。

## 阻擋原因（未授權前不得執行）

1. `historical_screening_rules` 表不存在（草案在 `p5r/migration-008-draft.sql`，
   未放入 `db/migrations/`，防自動套用）。
2. preview 內 source_id／file_sha256 為佔位（`000…`／`pending-authorization`）；
   正式執行需回填真實 `data_sources` 列。
3. 008 以外無 frozen GT；`*`↔有語意未驗；111–113 變體未仲裁完。
4. `minimum_score` 語意凍結未定（沿用 P4.4-D）。

## 核准檢查清單

- [ ] migration 草案審閱通過並移入 `db/migrations/`（另案 PR）。
- [ ] preview 重跑為 0 issues 且 source 佔位全數回填。
- [ ] 目標年度 closure 全列具 CAC 側依據（008 已達；他校待補）。
- [ ] 執行窗口與備份確認（pg_dump 既有流程）。
