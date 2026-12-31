# 部署前檢查清單（階段 10）

任一「阻擋」項未過，不得公開部署。

## 阻擋項

- [ ] Auth 已接上所有寫入端點（review/ocr-review submit），未登入回 401、
      非 admin 回 403，實測通過（非僅程式碼存在）。
- [ ] 未分類路由 fail-closed；新增端點已登記分類表。
- [ ] 憑證輪替完成且確認：Neon 密碼（曾暴露於公開 repo 與對話）、
      其他曾貼入對話的 key；新憑證只存環境變數/安全儲存。
- [ ] Secret scan 全 repo 0 命中（含歷史 commit 檢查或已輪替使舊值失效）。
- [ ] DB 備份 branch 存在且可還原演練過一次；部署不執行未 dry-run 的寫入。
- [ ] research_only 資料不經公開端點回傳；PARTIAL 列預設不回傳或明確標示。
- [ ] 機率端點維持 null（回測門檻未過前）；UI 無「錄取機率/準確率」字樣。
- [ ] 落點/適合/推薦文案分開，未混用；null 顯示為「資料不足」而非 0。

## 應完成項

- [ ] Rate limit（fit-check、登入）與請求大小上限。
- [ ] 錯誤回應不洩漏 stack/DB 細節；health 端點不回版本資訊。
- [ ] 個人資料：owner 隔離測試（IDOR）、刪除與匯出路徑、隱私說明。
- [ ] Admin 寫入稽核日誌（操作者/時間/before-after）可查。
- [ ] 測試全綠：repo vitest + 本模組層測試；typecheck 通過。
- [ ] 監控與告警（5xx 率、DB 連線失敗）；回滾步驟文件化。
- [ ] 依賴漏洞掃描；Next.js 與套件版本在支援期內。

## 資料狀態標示（部署當下填寫）

- [ ] 115/116 READY/PARTIAL 計數與 DB 一致；116 detail 78、APCS 63
      等已知缺口在 UI/文件標示，不假裝完整。
- [ ] 五標（score_statistics）信任狀態已確認，未驗證時 eligibility
      維持「無法可靠判定」呈現。
