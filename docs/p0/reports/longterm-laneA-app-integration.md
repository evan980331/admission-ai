# 長程線 A：模組接回 repo app + Auth + API/前端最小頁 — 交付報告

日期：2026-12-31。產物：`admission-ai-p0-work/longterm/app-integration/`
（58 檔，以 repo 相對路徑存放；coordinator 複製覆蓋 repo 同路徑即可）。
**未 commit、未 push、未改 DB、未改 repo 工作樹**（`git status` 乾淨）。

## 前提差異（先講）

- 任務稱 repo main `9610cfa`，實際 clone HEAD 為 `2c8fce8`
  （`feat: add research data, scripts, migrations, and review tooling`）。
  本組裝以實際檔案為準；coordinator commit 前請確認基線。
- 模組層 44 tests：適配後在 repo vitest 下為 44 個（見測試節），全過。

## 整合對映（modules → repo）

模組邏輯未改，僅 import 路徑對齊 repo 慣例（`@/* → src/*`）並加檔頭出處註記。

| 模組 | repo 位置 |
|---|---|
| shared/subjects.ts | `src/domain/shared/subjects.ts` |
| 04 contracts + trend-queries.sql（草案未執行） | `src/domain/algorithm-ready/` |
| 05 placement | `src/domain/placement/placement.ts` |
| 06 suitability（不覆蓋既有 heuristic.ts） | `src/domain/suitability/assess.ts` + `docs/longterm/suitability-evaluation.md` |
| 07 evidence（與 `src/data/evidence` 證據溯源區隔） | `src/domain/portfolio-evidence/organise.ts` |
| 08 essay | `src/domain/essay/structure-check.ts` |
| 09 backtest（不覆蓋既有 prediction/backtest.ts） | `src/server/prediction/backtest-gate.ts` + `docs/longterm/probability-data-requirements.md` |
| 10 route-guard | `src/server/auth/route-guard.ts`（登記新 compute/auth 路由） |
| 10 AUTH-DESIGN + DEPLOY-CHECKLIST | `docs/longterm/auth-and-deploy.md`（更新為已實作狀態） |

## Auth 守衛（任務 2）

過渡方案（依 10-app-api「guard 先行、IdP 後續」）：env 共享 token，
`src/server/auth/admin-auth.ts` + 分類表驅動 `requireRouteAccess`。

- 全部 16 個既有 admin 端點（`/api/review/*` 13 + `/api/ocr-review/*` 3，
  含佇列與圖片 GET，不只 submit 寫入）handler 入口插入守衛；
  未認證 401、user token 403、未分類路由 404 fail-closed。
- `ADMISSION_ADMIN_TOKEN`（≥16 字元，`openssl rand -hex 32`）：
  Bearer 用於 API；瀏覽器經 `POST /api/admin/session` 換 HttpOnly、
  SameSite=Strict、8h 簽章 cookie（不含原始 token，輪替即失效）；
  cookie 寫入須帶 `x-admission-admin: 1`（CSRF）。
  選填 `ADMISSION_USER_TOKEN` 區分 401/403。
- **Fail-closed**：token 未設定/過短時無人是 admin（401），session 回
  503 `auth_not_configured`。登入失敗節流 10 次/10 分鐘 → 429
  （記憶體實作，限制已文件化）。
- 前端：`src/components/AdminTokenBar.tsx` 登入列加入三個 review 頁面，
  其 fetch 全改 `src/lib/admin-fetch.ts`（cookie + CSRF header）；
  圖片靠 cookie 授權。token 不存 browser storage。
- `.env.example` 新增兩個變數說明（僅 placeholder）。
- 未實作（勿宣稱）：IdP/帳號、MFA、owner 隔離、寫入稽核、平台 rate
  limit。**無 auth 設定時管理端點全擋；公開部署前仍須過
  `docs/longterm/auth-and-deploy.md` 阻擋清單**（含憑證輪替確認）。

## API 化 + 前端最小頁（任務 3）

四個 compute 端點（純計算不落盤、不記錄 body、256KB 上限、no-store；
資料不足回 200 + `null + reason`，格式錯誤 400）：

| 端點 | 輸入要點 | 資料來源 | 紅線 |
|---|---|---|---|
| `POST /api/placement` | scores（null=未考，不補 0；接受 mathA 別名）、departmentCode、blockCategory?、gender? | `sieve_standard_ocr` SELECT（flagged/rejected 只列 excludedYears，不進比對） | `kind=placement-non-probability`、`probability:null`；多組別未指定回 null 請選組，不混合；附系碼跨年身分警告 |
| `POST /api/suitability` | keywords、excludeKeywords?、excludedRegions?、departmentCodes?、schoolCode?、limit? | departments JOIN schools（location 原文作 region；tags/description 無欄位 → null + evidenceGaps） | 非機率/非推薦；coverage 無關鍵字為 null；排除只標旗不移除；順序聲明非推薦 |
| `POST /api/evidence` | artifacts[] +（requirements[] 直接給 \| year+departmentCode+programType 查 DB） | review_requirements + second_stage_items（限 official/university 來源，research_only 隔離） | `score:null` 不評分；權重缺漏 null 不補 0；查無項目回警告 |
| `POST /api/essay-check` | text（≤20000 字）、departmentName? | 無（純函數） | `score:null` 不代寫不改寫；空文回 null+reason |

服務層 `src/server/analysis/{services,validation,db-adapters,http}.ts`：
handler 純函數 + 注入式 provider（測試免 DB）；adapter 唯讀 SELECT、
null 不 COALESCE。前端 `src/app/analysis/page.tsx` 四區塊最小可用頁，
紅線文案常駐（非機率/不評分/不代寫/null=資料不足/不宣稱準確率）；
首頁加 fit-check 與 analysis 連結。

## 測試結果（任務 4）

方法：repo 複本（排除 node_modules/.git/data，node_modules 以 symlink
共用）覆蓋 app-integration 後執行；overlay 已刪除。

- `vitest run tests/longterm tests/app/api/ocr-review/queue.test.ts`：
  **12 files / 87 tests 全 PASS**。組成：模組適配 44
  （contracts 10、placement 7、suitability 5、evidence 5、essay 4、
  backtest-gate 9、route-guard 4）+ 新增 auth 12、analysis-services 14、
  db-adapters 5、api-routes 7 + 更新後 queue 5（含新增 401 案例）。
  Auth 覆蓋：401/403/放行、fail-closed（未設定/過短）、cookie
  簽章/竄改/過期/輪替、CSRF header、節流、session 端點、守衛確實
  接在三個既有 submit 端點（admin 通過後以無效 body 得 400，未寫入）。
- 相關既有測試（tests/app、fitcheck、eligibility、backtest-harness、
  review-store、review-quality-audit、ocr-review lib 等）：
  補回 data 後僅剩 4 個既有/環境失敗，與本線無關：
  health 2（route/test 既有不一致）、fitcheck-cases 1 與
  review-store 1（`data/raw/...` fixture 在 clone 中缺失，ENOENT）。
  review-quality-audit、ocr-review lib、fit-check route 等全過。
- `tsc --noEmit`（全 repo）：整合檔案 **0 錯誤**；既有錯誤 144 行
  全在 `scripts/*`（135）與舊測試/xlsx 型別（9），非本線引入。
- `next build`：**Compiled successfully**（含 /analysis 與新 routes）；
  之後因既有 `scripts/check-extraction-v4.ts` 型別錯誤中止，與 tsc
  基線一致。lint 僅既有 2 警告（ocr-review page）。
- 未驗證：DB 實查（placement/suitability/evidence 的 SQL 未對 Neon
  執行，本線不改 DB 亦未讀正式庫；欄位依 trend-queries.sql 草案、
  migrations 與既有 routes 對齊，adapter mapper 有單元測試）。
  Coordinator 上線前應以唯讀方式實測三條查詢與 `sieve_standard_ocr`
  實際欄位。完整 repo test suite（143 files）未全跑，僅相關子集。

## 待 coordinator commit 的路徑清單（58 檔）

新增（36）：

```
docs/longterm/auth-and-deploy.md
docs/longterm/probability-data-requirements.md
docs/longterm/suitability-evaluation.md
src/app/analysis/page.tsx
src/app/api/admin/session/route.ts
src/app/api/essay-check/route.ts
src/app/api/evidence/route.ts
src/app/api/placement/route.ts
src/app/api/suitability/route.ts
src/components/AdminTokenBar.tsx
src/domain/algorithm-ready/contracts.ts
src/domain/algorithm-ready/trend-queries.sql
src/domain/essay/structure-check.ts
src/domain/placement/placement.ts
src/domain/portfolio-evidence/organise.ts
src/domain/shared/subjects.ts
src/domain/suitability/assess.ts
src/lib/admin-fetch.ts
src/server/analysis/db-adapters.ts
src/server/analysis/http.ts
src/server/analysis/services.ts
src/server/analysis/validation.ts
src/server/auth/admin-auth.ts
src/server/auth/route-guard.ts
src/server/prediction/backtest-gate.ts
tests/longterm/analysis-services.test.ts
tests/longterm/api-routes.test.ts
tests/longterm/auth.test.ts
tests/longterm/backtest-gate.test.ts
tests/longterm/contracts.test.ts
tests/longterm/db-adapters.test.ts
tests/longterm/essay.test.ts
tests/longterm/evidence.test.ts
tests/longterm/placement.test.ts
tests/longterm/route-guard.test.ts
tests/longterm/suitability.test.ts
```

修改既有（22）：

```
.env.example
src/app/page.tsx
src/app/review/page.tsx
src/app/review/p50/page.tsx
src/app/ocr-review/page.tsx
src/app/api/review/{blocks,history,image,p50-image-values,p50-image,p50-queue,p50-submit,p50-task,quality,queue,reports,submit,task}/route.ts
src/app/api/ocr-review/{image,queue,submit}/route.ts
tests/app/api/ocr-review/queue.test.ts
```

Commit 前檢查：①確認基線 HEAD（2c8fce8 vs 任務所述 9610cfa）；
②設定 `ADMISSION_ADMIN_TOKEN` 後實測登入/401/403/登出；
③唯讀實測三條 DB 查詢；④secret scan（組裝目錄已掃，僅
`.env.example` 既有 `<redacted>` placeholder）；⑤部署阻擋清單逐項。
