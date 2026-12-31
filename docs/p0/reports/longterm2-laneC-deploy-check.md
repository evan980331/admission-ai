# 長程2線C：部署前檢查 + IdP/稽核落地評估（2026-12-31）

結論：**仍不得公開部署**。auth 守衛層已完整（16 admin 端點 fail-closed），
本線補 rate limit/稽核/session 硬化；阻擋項剩憑證輪替未確認、IdP 未接入、
平台層限流/監控/備份演練未做。產物在 longterm/app-integration（未 commit/push）。

## 落地程度評估

| 項目 | 設計（AUTH-DESIGN） | 落地 | 說明 |
|---|---|---|---|
| 路由分類+fail-closed | guard 分類表 | ✅ 完成 | 16 admin 端點（review 13+ocr-review 3）全接 requireRouteAccess；未分類 404 |
| 身分驗證 | 成熟 IdP、不自製密碼 | ⚠️ 過渡 | env 共享 token（≥16 字元，缺/短全擋 401、session 503）；IdP/MFA/個人帳號未實作，admin-auth 為替換接縫 |
| Session | HttpOnly/Secure/SameSite/短效 | ✅（本線強化） | HttpOnly+SameSite=Strict+production Secure+8h；v2 cookie 驗 iat/效期上界，舊 v1 拒絕 |
| CSRF | Strict+自訂 header | ✅ | cookie 寫入須 x-admission-admin:1 |
| Rate limit | compute+登入限流 | ⚠️ 記憶體層（本線新增） | compute 60/分、登入 30/分+失敗節流 10/10分；單實例、重啟重置，平台層仍缺 |
| 稽核 | append-only 操作者/時間/before-after | ⚠️ stdout 層（本線新增） | denied/write/session 結構化 JSON、actorHash、不記 token/body/IP；寫入稽核失敗 503 fail-closed；DB append-only+before/after 待 IdP |
| Owner 隔離/IDOR | user 資料強制 owner | ❌ 未實作 | 無 user 資料功能；D6 若啟動才需要 |
| research_only 隔離 | 不經公開端點外洩 | ⚠️ 部分驗證 | evidence adapter 限 official/university；public-read 全端點過濾未逐一實測 |
| 秘密管理 | env/安全儲存、輪替 | ❌ 阻擋 | Neon 憑證曾暴露，輪替未確認（memory 記錄）；.env.example 僅 placeholder（本線新增 4 變數說明） |

## 本線實作（app-integration）

新增：
- `src/server/auth/rate-limit.ts` — 固定窗限流 + clientKey（x-forwarded-for
  僅 ADMISSION_TRUST_PROXY=1 才採信，修掉原 session 路由無條件信任 xff
  可偽造繞過節流的問題）；429+Retry-After；bucket 上限 10,000 防記憶體膨脹。
- `src/server/auth/audit-log.ts` — 稽核事件/ sink 注入/actorHash。
- `tests/longterm/rate-limit-audit.test.ts` — 6 tests。

修改：
- `src/server/auth/admin-auth.ts` — session v2（iat+exp 簽章、未來 iat/超長
  效期/legacy v1 拒絕）；requireRouteAccess 記 auth.denied 與
  admin.write.allowed（稽核失敗→503 fail-closed，GET 不受影響）。
- `src/server/analysis/http.ts` — compute 端點（placement/suitability/
  evidence/essay-check）接 rate limit。
- `src/app/api/admin/session/route.ts` — clientKey + 登入限流 + session 稽核。
- `.env.example`、`docs/longterm/auth-and-deploy.md` — 新變數與狀態同步。

測試：repo 複本 overlay（同 laneA 方法）vitest tests/longterm +
ocr-review queue：**13 files / 93 tests 全 PASS**（原 87 + 新 6）。
tsc --noEmit：整合 src 檔 0 錯誤（既有 scripts/* 錯誤與本線無關，
同 laneA 基線）。overlay 已刪除；repo 工作樹未動。

注意：fit-check 為 repo 既有 compute 端點、不在 app-integration 覆蓋檔內，
尚未接 rate limit——coordinator 整合時須比照 http.ts 補上，或以平台層限流覆蓋。

## 部署阻擋清單（更新後）

阻擋（任一未過不得公開部署）：
- [ ] 憑證輪替完成且確認（Neon 密碼曾暴露於公開 repo 與對話；其他 key 同）。
- [ ] ADMISSION_ADMIN_TOKEN 設定並實測 401/403/登入/登出（整合後環境）。
- [ ] Secret scan 全 repo（含歷史）0 命中或舊值已輪替失效。
- [ ] DB 備份 branch 還原演練一次。
- [ ] research_only/PARTIAL 公開端點過濾逐一驗證（現 PARTIAL 140 列，
      D1 後；detail 78/APCS 63/secondStage 1）。
- [ ] HTTPS + 可信 proxy 設定（ADMISSION_TRUST_PROXY 與平台一致）。
- [ ] IdP 或明確接受共享 token 過渡的風險決策（單人 admin 可接受，
      多人/公開 user 功能不可）。
應完成：平台 rate limit、監控告警、回滾文件、依賴掃描、稽核 DB 化、
fit-check 限流、全 repo 測試重跑（本次僅相關子集 93）。

已通過：16 admin 端點 fail-closed、機率維持 null、compute 不落盤/不記 body、
256KB 上限、錯誤不洩漏內部細節、null 顯示資料不足（前端文案 laneA 已做）。
