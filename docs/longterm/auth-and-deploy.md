# Auth 與部署（階段 10，長程線 A 整合）

## 現況

Repo 原本無 auth，`/api/review/*`、`/api/ocr-review/*`（含佇列、圖片與
submit 寫入端點）任何人可達即可讀寫。長程線 A 已接上守衛：

- 路由分類表：`src/server/auth/route-guard.ts`（public-read / compute /
  auth-write / admin / auth-endpoint，未分類 fail-closed 回 404）。
- 守衛入口：`src/server/auth/admin-auth.ts` 的 `requireRouteAccess`，
  已插入全部 16 個 review/ocr-review route handler 入口。
- 認證方式（過渡方案）：環境變數 `ADMISSION_ADMIN_TOKEN` 共享 token。
  - API 用戶端：`Authorization: Bearer <token>`。
  - 瀏覽器：review 頁面頂部登入列輸入 token →
    `POST /api/admin/session` 換 HttpOnly、SameSite=Strict、8 小時效期
    的簽章 cookie（cookie 不含原始 token；輪替 token 即失效）。
  - Cookie 認證的寫入須帶 `x-admission-admin: 1` header（CSRF 防護，
    `src/lib/admin-fetch.ts` 自動附加）；圖片端點靠 cookie 授權。
  - 選填 `ADMISSION_USER_TOKEN`：持有者為 user 角色，admin 端點回 403
    （已認證但權限不足）；未認證回 401。
  - **Fail-closed**：`ADMISSION_ADMIN_TOKEN` 未設定或短於 16 字元時，
    無人是 admin，管理端點對所有人回 401；session 端點回 503
    `auth_not_configured`。產生 token：`openssl rand -hex 32`，只存
    環境變數/安全儲存，不進 git。
  - 登入失敗節流：同來源 10 分鐘內失敗 10 次回 429（記憶體實作，
    重啟即重置、不跨實例；正式部署仍需平台層 rate limit）。
- 長程2線C 新增（2026-12-31）：
  - Rate limit（`src/server/auth/rate-limit.ts`，記憶體固定窗、單實例）：
    compute 端點預設 60/分、登入 30/分（env 可調），超限 429 + Retry-After。
    `x-forwarded-for` 僅在 `ADMISSION_TRUST_PROXY=1`（可信 proxy 後）才採信，
    否則共用 direct bucket，偽造 header 不能繞過節流。
  - 稽核 log（`src/server/auth/audit-log.ts`）：auth.denied /
    admin.write.allowed / auth.session.{success,failure,throttled} 結構化
    JSON 行（stdout）；不記 token/cookie/body/原始 IP（actorHash）。
    管理寫入稽核失敗 → 503 fail-closed。長期目標 append-only DB 表 +
    before/after，待 IdP（現共享 token 無個人身分）。
  - Session cookie v2（`v2.<iat>.<exp>.<sig>`）：驗 iat 不在未來、
    exp-iat ≤ 8h、剩餘效期有界；舊 v1 cookie 拒絕（需重新登入）。

## 角色

| 角色 | 權限 |
|---|---|
| anonymous | public-read + compute（fit-check、placement、suitability、evidence、essay-check；純計算不落盤） |
| user | 上列（個人資料功能尚未實作；token 僅用於區分 401/403） |
| admin | 上列 + review/OCR 佇列、圖片、資料修正提交 |

## 長期方向（未實作，勿宣稱完成）

1. 成熟身分方案（Auth.js / 託管 IdP），不自製密碼儲存；管理員 MFA。
2. user 帳號 + 個人資料表（owner 隔離防 IDOR、刪除/匯出）。
3. admin 寫入稽核 DB 化（操作者/時間/before-after，append-only；
   目前僅 stdout 結構化 log，見上）。
4. compute 與登入端點平台層 rate limit（目前僅記憶體層）；請求大小
   上限 compute 路由已有 256KB。

個人資料最小化：級分、志願、學習歷程素材、文章屬敏感個人資料；
compute 端點不落盤、不記錄請求 body。research_only 資料不經
public-read/compute 端點外洩（evidence 的 DB 查詢已限
official/university 來源，與 fit-check 一致）。

## 部署前檢查清單

任一「阻擋」項未過，不得公開部署。

### 阻擋項

- [ ] `ADMISSION_ADMIN_TOKEN` 已設定（≥16 字元、隨機產生）且實測：
      未登入打 review/ocr-review 任一端點回 401、user token 回 403、
      admin 登入後佇列/圖片/submit 正常、登出後回 401。
- [ ] 未分類路由 fail-closed；新增端點已登記 `ROUTE_RULES`。
- [ ] 憑證輪替完成且確認：Neon 密碼（曾暴露於公開 repo 與對話）、
      其他曾貼入對話的 key；新憑證只存環境變數/安全儲存。
- [ ] Secret scan 全 repo 0 命中（含歷史 commit 檢查或已輪替使舊值失效）。
- [ ] DB 備份 branch 存在且可還原演練過一次；部署不執行未 dry-run 的寫入。
- [ ] research_only 資料不經公開端點回傳；PARTIAL 列預設不回傳或明確標示。
- [ ] 機率端點維持 null（回測門檻未過前）；UI 無「錄取機率/準確率」宣稱。
- [ ] 落點/適合/推薦文案分開，未混用；null 顯示為「資料不足」而非 0。
- [ ] HTTPS 部署（cookie 在 production 自動加 Secure；token 不得經
      明文 HTTP 傳輸，`x-forwarded-for` 節流鍵須由可信 proxy 設定）。

### 應完成項

- [ ] 平台層 rate limit（compute、登入；記憶體層已實作但不跨實例）與請求大小上限。
- [ ] 錯誤回應不洩漏 stack/DB 細節；health 端點不回版本資訊。
- [ ] 個人資料：owner 隔離測試（IDOR）、刪除與匯出路徑、隱私說明。
- [ ] Admin 寫入稽核日誌可查（stdout JSON 已實作；DB append-only + before/after 未實作）。
- [ ] 測試全綠：repo vitest + `tests/longterm/`；typecheck 通過。
- [ ] 監控與告警（5xx 率、DB 連線失敗）；回滾步驟文件化。
- [ ] 依賴漏洞掃描；Next.js 與套件版本在支援期內。

### 資料狀態標示（部署當下填寫）

- [ ] 115/116 READY/PARTIAL 計數與 DB 一致；116 detail 78、APCS 63
      等已知缺口在 UI/文件標示，不假裝完整。
- [ ] 五標（score_statistics）信任狀態已確認，未驗證時 eligibility
      維持「無法可靠判定」呈現。
- [ ] `sieve_standard_ocr` 欄位與 placement adapter 查詢一致（111–114
      歷年標準）；系碼跨年身分（department_year_identity）斷鏈已標示。
