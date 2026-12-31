# Auth 設計（階段 10）

## 現況與紅線

Repo 目前無 auth。寫入端點 `/api/review/submit`、`/api/review/p50-submit`、
`/api/ocr-review/submit` 任何人可達即可寫；**未加 auth 前不得公開部署**，
僅限本機/受信網路。路由分類與 fail-closed 守衛邏輯見 `route-guard.ts`。

## 角色

| 角色 | 權限 |
|---|---|
| anonymous | public-read + compute（fit-check，rate-limit） |
| user | 上列 + 自己的資料（志願、歷程素材、文章草稿）讀寫 |
| admin | 上列 + review/OCR 佇列、資料修正提交 |

## 設計要點

1. **身分驗證**：優先採用成熟方案（Auth.js / 託管 IdP），不自製密碼
   儲存。Session cookie：HttpOnly、Secure、SameSite=Lax，短效期 +
   refresh 輪替；管理員強制 MFA（若 IdP 支援）。
2. **授權在伺服器端**：每個 route handler 入口呼叫 guard（分類表驅動），
   未分類路由 fail-closed。前端隱藏按鈕不構成授權。
3. **個人資料最小化**：級分、志願、學習歷程屬敏感個人資料。fit-check
   計算不落盤、不記錄請求 body；user 資料以 user_id 隔離，所有查詢
   強制帶 owner 條件，防 IDOR。
4. **寫入稽核**：admin 提交（review/OCR）記錄操作者、時間、before/after，
   append-only；與既有 `backfill_audit` 方向一致。
5. **CSRF**：cookie session 的寫入端點須 CSRF token 或 SameSite=Strict
   + 自訂 header 檢查。
6. **Rate limit**：compute 與登入端點限流；登入失敗鎖定/延遲。
7. **秘密管理**：DB 連線字串、session secret 只走環境變數/安全儲存，
   不進 git（既有 Neon 憑證暴露事件後，輪替狀態未確認前不部署）。
8. **research_only 資料**：不經 public-read 端點外洩；data-sources
   回應須過濾。

## 導入順序（建議）

1. guard 分類表接上所有 route（先以 admin 全擋、僅本機放行驗證）；
2. IdP 接入 + admin 帳號（單人即可）→ review 端點上線條件成立；
3. user 帳號與個人資料表（owner 隔離 + 刪除/匯出功能）；
4. 稽核日誌與 rate limit 驗證後，才評估公開部署。
