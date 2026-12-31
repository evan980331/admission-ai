# Admission AI 長程計劃（至最終目標，2026-12-31）

使用者指示：能計劃多遠就多遠，不管 token 限制，能完成多少做多少。每階段 checkpoint 並經 GitHub API 同步 git；用量每階段記錄。

## 最終目標

升學輔助平台，五模組各自獨立驗證：客觀錄取機率（須回測）、適合程度、學習歷程證據、申請文章分析、落點分析。
紅線：落點/機率/適合/推薦不混用；未回測不稱準確率；官方優先；null 不補 0；年度不覆寫；research_only 不進正式表；無 auth 寫入端點不公開部署。

## 起點（2026-12-31 08:26，用量 52%）

DB da 4,644（115 READY2,133/PARTIAL73、116 2,240 READY2,154/PARTIAL86、111–114 NULL198）；sieve_standard_ocr 9,622 flagged 0；git main 4645c39。備份 branch p0-baseline-20261231。

## 階段

1. **三項裁決**：刪 001012 測試 52 列（dry-run→刪→驗證）；null_reason 補標；修 05 規則（查 APCS/detail、守衛更新）後套用 quality。完成標準：115 READY 2,206、116 狀態與明細缺口一致、無洗白。
2. **文件真相**：README/AGENTS/PROJECT_STATUS 同步現況，GitHub API commit。
3. **桌面一鍵包**：116 detail 78 補採、APCS 63 parser 修復、子表 VALUES、原始照片——腳本+步驟+驗證，BLOCKED 標示不擋其他段。
4. **演算法就緒層**：eligibility/篩選模擬資料契約、歷史趨勢查詢、wide view 驗證與測試。
5. **落點模組（非機率）**：個人分數 vs 歷史篩選標準比對後端邏輯+測試，明示非機率。
6. **適合程度模組**：關鍵字/興趣匹配改進+評估方法（非機率）。
7. **學習歷程證據模組**：審查資料項目整理邏輯（不評分）。
8. **申請文章分析模組**：結構檢查邏輯（不代寫、不保證效果）。
9. **機率模組前置**：回測框架+資料需求盤點；無標籤結果前不產機率數字。
10. **App/API 完整性**：auth 設計、測試補齊、部署前檢查清單（無 auth 不公開部署）。

## 執行方式

三線平行：A=DB 裁決（階段1）；B=文件+桌面包（2、3）；C=模組層（4–10 依序，產物在 admission-ai-p0-work/modules/，含測試）。coordinator 整合、checkpoint、API 同步 git（docs/p0/ 續傳+模組產物至合適路徑，secret scan 0 命中）。
