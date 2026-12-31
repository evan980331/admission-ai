# 部署前檢查清單（更新版，2026-12-31 全庫對帳後）

任一「阻擋」項未過，不得公開部署。目前結論：**不得公開部署**
（admin auth 已實作但部署環境 token 設定未實測、憑證輪替未確認）。
僅限本機／受信任網路。Auth 細節見 `docs/longterm/auth-and-deploy.md`。

## 阻擋項（未完成）

- [ ] **Auth 部署實測**：admin token auth 已實作並接上全部 16 個
  review／OCR-review 端點（route-guard 分類、fail-closed；未認證 401、
  user token 403、未分類 404，整合測試覆蓋）。部署環境仍須設定
  `ADMISSION_ADMIN_TOKEN`（≥16 字元隨機產生）並實測：未登入 401、
  非 admin 403、admin 登入後佇列／圖片／submit 正常、登出後 401。
  未設定 token 時管理端點對所有人 401（fail-closed）。
- [ ] 未分類路由 fail-closed 於部署環境實測（已整合；新增端點須
  登記 `ROUTE_RULES`）。
- [ ] **憑證輪替**：Neon 憑證曾暴露於公開 repo 與對話，輪替未確認；
  其他曾貼入對話的 key 同。輪替完成前不部署、不做需該憑證的正式寫入。
- [ ] Secret scan 全 repo（含歷史 commit）0 命中，或已輪替使舊值失效。
- [ ] DB 備份 branch `p0-baseline-20261231` 存在（checkpoint 記錄）；
  **還原演練未做**；部署不執行未 dry-run 的寫入。
- [ ] research_only 資料不經公開端點回傳（data-sources 過濾未驗證）；
  PARTIAL 列（116 共 147）預設不回傳或明確標示（API 修正版草案已備，
  repo 現行行為未驗證）。
- [x] 機率端點維持 null（prediction 僅 types、回 null + 警告；模組層
  readiness gate 對現有資料回 not-ready）；UI 無「錄取機率/準確率」宣稱。
- [x] 落點/適合/推薦文案分開；null 不補 0（文件與模組層已落實，
  repo UI 整合時須再驗）。

## 應完成項（未完成）

- [ ] **Rate limit**：登入失敗節流已實作（記憶體版，10 次／10 分鐘
  → 429，不跨實例）；平台層 rate limit（compute、登入）與請求大小
  上限（compute 路由已有 256KB）待部署環境補齊。
- [ ] **Env**：`.env.example` 已含 `ADMISSION_ADMIN_TOKEN`／
  `ADMISSION_USER_TOKEN` 說明（僅 placeholder）；部署環境須確認
  secrets 只走環境變數/安全儲存、不進 git。
- [ ] 錯誤回應不洩漏 stack/DB 細節（未全面驗證）；health 端點已實測
  程式碼：不回憑證/版本，僅 ok/status（此項程式碼層通過）。
- [ ] 個人資料：owner 隔離（IDOR）測試、刪除與匯出路徑、隱私說明
  （student_* 表目前全 0 列，功能未上線前先完成設計）。
- [ ] Admin 寫入稽核日誌（操作者/時間/before-after）；`backfill_audit`
  目前 0 列。
- [ ] 測試全綠：repo vitest 143 files/1,635 tests 為 app 基線紀錄，
  完整 suite 未全跑；長程整合 12 files／87 tests 已實跑全綠；
  typecheck 部署前重跑（整合檔 0 錯誤，既有 scripts 錯誤另案）。
- [ ] **監控**：5xx 率、DB 連線失敗告警未建；回滾步驟未文件化。
- [ ] 依賴漏洞掃描；Next.js 與套件版本支援期確認。

## 資料狀態標示（2026-12-31 對帳實測，部署當下須重跑對帳）

- [x] 115 READY 2,206/2,206；116 READY 2,093、PARTIAL 147
  （detail 78 含 2 列同時缺 APCS、APCS 合計缺 63、subject 8）；
  111–114 quality NULL 198。缺口須在 UI/文件標示，不假裝完整。
- [ ] 五標（score_statistics，30 列）信任狀態未確認；未驗證時
  eligibility 維持「無法可靠判定」呈現。
- [ ] 116 `special_requirements` 僅 255/2,240 列有資料、115
  `admission_notices` 2,205/2,206、115 READY 6 列無
  screening_subject_rules——呈現層不得假設子表完整。
