# Admission AI P0 計劃 v3：完成 DB（2026-12-31）

目標：把 Neon DB 補完到可供後續演算法使用的狀態。規則不變：程式優先、AI 輔助（FreeAI 可用但慢）、dry-run 先行、不 push GitHub、用量 85% 收尾、90% 前停並回報所有修改（起點約 44%）。

## 現況（2026-12-31 00:21 唯讀盤點，已驗證）

- department_admissions 4,566（111=48、112=49、113=50、114=51、115=2,206、116=2,162）
- schools 64、departments 2,206、admission_programs 6、ocr_cell_results 57,475（舊 OCR，不可用）
- quality READY 4,287／PARTIAL 81／NULL 198；子表已填充（review_requirements 4,368、second_stage_items 8,319、admission_schedule 4,368 等）
- OCR 新方法 97.7%，256/256 張重跑完成，後處理 9,622 列，review queue 4,407 列，入庫 SQL 已產
- DB 尚未寫入；repo 未 commit/push

## 階段 0：新基線與備份

1. 以現況為新基線（schools 64／departments 2,206／programs 6），更新 checkpoint。
2. 經 Neon API 建備份 branch `p0-baseline-20261231`（無到期），驗證存在後才寫入。

## 階段 1：DB 整理執行（執行包）

依序執行 sql/exec/，每段驗證筆數，失敗即停：
01 indexes → 02 ocr-v2 schema → 03 derived step1 → 06 views。
04/05 quality、07 constraints 視盤點結果決定是否同批（guard 條件已量測：guard_candidates 115/116 各 1，符合執行條件）。
08 verify 全量對帳。

## 階段 2：OCR 入庫（111–114）

1. sql/ocr-full/00_schema + insert-0001..0020 經程式分批入庫（HTTP SQL API），每批驗證列數。
2. 入庫後對帳：總列數、各年度列數、review 狀態分布與後處理報告一致。
3. 舊 ocr_cell_results 保留不刪（標記 superseded 或僅文件註記，不覆寫）。

## 階段 3：116 缺口 122 列

缺口 = 78 未採集 + 44 官方 404（母體 2,240，DB 2,162）。

1. 78 未採集：以程式重新採集官方頁（遵守既有 fail-closed 規則：CAC robots Disallow 則走既有 CDP/手動路徑，不硬抓）；解析後 dry-run diff 再入庫，quality 依規則判定。
2. 44 官方 404：逐列驗證是否仍 404；確認不存在者標記為官方缺頁（null_reason 明確記錄），不補造資料。
3. APCS parser 缺口：先以程式盤點受影響列數與欄位；能由既有資料重建者重建，不能者標 PARTIAL + null_reason，列入桌面待辦。
4. 完成標準：116 每列都有明確狀態（READY／PARTIAL+原因／官方缺頁），無「不明缺口」。

## 階段 4：OCR review queue 4,407 列

依序用程式方法縮小，最後才人工/AI review：

1. 規則裁決：以欄位型別、值域、跨欄一致性、系碼錨定、115/116 同系對照等程式規則自動裁決可判定列，記錄規則與信心。
2. 抽樣驗證：對自動裁決抽樣複驗，錯誤率超門檻的規則退回。
3. 剩餘列直接 review：AI 逐列看原圖裁切＋上下文裁決（FreeAI 輔助第二意見，權衡速度與用量）；無法判定者保留 pending_review + 原因，不猜值。
4. 裁決結果回寫 DB（review 狀態、修正值、來源標記），對帳 review 分布。

## 階段 5：驗收與交付

1. 全庫對帳：各表列數、年度分布、quality 分布、子表完整性、views 可查。
2. 115/116 完整性驗收報告更新；文件/AGENTS 草案交付（不 push）。
3. 修改清單回報：DB 每表寫入筆數、檔案清單、BLOCKED 剩餘項。

## 延後項（回電腦再做）

- 桌面 `D:\落點` 子表真實 VALUES：提供檔案後以既有 generator 產 SQL 入庫（執行包 04/05/07 相關段落視情況併入）。
- 原始 reference 照片不在 git：證據上限為 preprocessed PNG，是否補 LFS/外部儲存待決。

## 用量管理

- 每階段結束查用量並寫 checkpoint；85% 開始收尾（完成當前批次、對帳、回報），90% 前停在可回復點。
- AI review（階段 4.3）是主要用量消耗，先以程式規則縮小規模再啟動。
