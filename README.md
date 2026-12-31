# Admission AI｜升學輔助平台

> **產品定位**：Admission AI 是升學輔助平台，落點分析只是其中一個功能模組，
> 不是整個專案。平台目前處於**資料基礎建設階段（P0 資料庫補完已執行至
> checkpoint，2026-12-31）**：不提供錄取機率、不宣稱任何模型準確率、
> 不提供選填建議。

## 產品願景

以官方招生資料為基礎，長期提供五類彼此獨立的功能（皆須各自驗證，不可混為一談）：

| 功能 | 說明 | 狀態 |
|---|---|---|
| 客觀錄取機率 | 以歷史分數與招生名額為基礎的統計估計，須經回測驗證 | 規劃中（無標籤結果前不產機率數字） |
| 適合程度 | 科系與考生興趣／能力的匹配參考，非機率 | 規劃中 |
| 學習歷程證據 | 審查資料項目整理，協助考生盤點佐證材料，不評分 | 規劃中 |
| 申請文章分析 | 備審文件結構檢查輔助，不代寫、不保證效果 | 規劃中 |
| 落點分析 | 個人分數與歷史篩選標準的比對參考，非機率（平台模組之一） | 規劃中 |

**名詞紅線**：文件中「落點」「機率」「適合」「推薦」不可混用；
任何未經回測的數字一律不得稱為準確率。

## 功能模組與實作狀態（以程式碼為準）

| 模組 | 位置 | 狀態 |
|---|---|---|
| 資料庫 schema／migration／seed | `db/`（migrations 至 021） | 已實作 |
| 官方簡章 CSV 解析與 import pipeline | `src/data/importers/official/application115/` | 已實作 |
| 招生 detail HTML 解析（layout-A／B） | `src/data/importers/official/application115/detail/` | 已實作（116 APCS 表選擇缺陷已知，見缺口） |
| Acquisition（單分頁 CDP、PENDING／LOAD_REQUIRED） | `src/data/acquisition/`、`scripts/admission-acquire.ts` | 已實作 |
| 學校／系組 inventory（64 校） | `src/data/discovery/official/application115/` | 已實作 |
| Normalization（DB 來源、dry-run、reconcile） | `src/data/normalization/admission115.ts`、`scripts/normalize-admission-115.ts` | 已實作 |
| App／API（31 routes，fit-check eligibility 已接線；錄取機率明示 unavailable） | `src/app/`、`src/server/` | 已實作，**無 authentication，僅限本機／受信任網路，不得公開部署** |
| Prediction 介面 | `src/server/prediction/`（僅 types，一律回 null + 警告） | 介面佔位，未實作模型 |
| 學生／志願 domain types | `src/domain/student/` | types only |
| 落點 UI、AI 聊天、embedding、機率模型 | — | 規劃中（不存在） |

## 目前實際進度（P0 checkpoint，2026-12-31）

- Git：`main` = `4645c39`（`docs/p0/` checkpoint 文件；app 程式碼基線 `2c8fce8`）。
  DB 備份 branch：`p0-baseline-20261231`。
- `department_admissions` 共 **4,644** 列：
  - 115：2,206 列（`READY` 2,206／`PARTIAL` 0；`001012` 測試 52 列已刪，
    001 校 73 列轉 READY）；
  - 116：2,240 列（官方索引母體全數入庫；`READY` 2,093／`PARTIAL` 147
    = 未採集 detail 78 + APCS 條件缺失 61 + subjectRequirements 未解析 8）；
  - 111–114：198 列，`quality_status` 為 NULL（歷史年度無完整官方系碼清單，
    不得用 115 名稱回填冒充歷史系名）。
- 44 個 116 索引外 404 系碼已確認為 115 後消失之系碼，不建 116 列。
- 子表：`departments` 2,284、`department_year_identity` 4,566、
  `review_requirements`／`admission_schedule` 各 4,368、
  `second_stage_items` 8,267（`001012` 52 列測試垃圾列已刪除，剩官方 3 列）、
  `apcs_requirements` 387（全為 115，116 = 0，見缺口）。
- DB 整理：14 indexes、5 views、12 validated constraints 已套用。
- 111–114 篩選標準 OCR：新管線（二值化→格線模板→去格線→分欄→逐欄 OCR→
  code 錨定）驗證正確率 97.7%（26 列人工真值 650 格）；全量 256/256 張完成，
  `sieve_standard_ocr` 9,622 列（111:2,420／112:2,438／113:2,419／114:2,345），
  review 全數裁決：accepted 4,404／pending（clean）5,215／rejected 3／**flagged 0**。
  舊 `ocr_cell_results` 57,475 列保留但標 superseded／不可用。
  注意：此表為**篩選標準表，非錄取結果表**，不含歷史報名人數／錄取人數。

### 已知缺口與待裁決（P0 後）

- **三項裁決已執行（2026-12-31，長程計劃線A）**：(1) 刪除 `001012` 52 列
  測試列（position 9001、9003–9053）；(2) `null_reason` 補標（detail 78 列
  原因補齊、APCS 61 列 READY→PARTIAL）；(3) quality v2 規則（缺口仍可由
  DB 量測才保留 PARTIAL：detail 78／APCS 63／subjectRequirements 8）
  套用，115 READY 2,206、116 READY 2,093／PARTIAL 147、無洗白，
  冪等複驗 changed=0。詳見 `docs/p0/reports/longterm-laneA-decisions.md`。
  待裁決觀察：115 READY 中 6 列無 screening_subject_rules 且無標記
  （008432、009432、020672、023292、031222、050752），跨年口徑不一致。
- **桌面 BLOCKED**（原始檔案僅在桌面 `D:\落點`，不在 git）：
  116 detail 78 列明細補採集；APCS 63 列（61 列待以修復後 parser 重解析
  桌面 HTML、2 列在 78 補採集內；parser 根因：APCS 表選擇無科目 guard，
  誤抓甄試時程表）；子表真實 VALUES 產生（產生器已備）；111–114 原始
  參考照片（git 內僅前處理 PNG 覆蓋 64 校×111–114）。
- `008432`、`009432`（術科系，`table.tech` 版面）二階權重完整性待與來源逐格核對。
- 111–114 無完整同年度官方系碼／系名 inventory；p80 對映系名為 115 回填，
  不得作正式歷史系名。
- App／API 無 authentication，review／OCR-review 寫入端點可被任何能連到
  的人寫入——**僅限本機／受信任網路，禁止公開部署**。

## 技術架構

- Next.js 14 + TypeScript + ESLint + Prettier
- PostgreSQL on Neon（app 用 `@neondatabase/serverless`，migration／scripts 用 `pg`）
- Raw SQL migrations（可重複部署，`schema_migrations` 追蹤；migrations 至 021）
- Scripts：`admission:acquire`、`admission:queue`、`p4:normalize`（預設 dry-run）、`validate`
- 測試：vitest（143 test files／1,635 tests）；`npm run typecheck`、`eslint` 全綠為合併前門檻

## 資料可信度原則

- **官方資料優先**：甄選會 CAC、大考中心 CEEC、分發會 UAC、各大學官方；
  `com.tw` 僅競品／結構／交叉驗證（research-only），University TW 僅交叉驗證，
  未授權不進正式表（見 `docs/data-sources/source-policy.md`）。
- **來源追蹤**：重要資料保留 `source / source_url / academic_year / retrieved_at / parser_version / data_version`。
- **缺漏值語意**：null = 缺漏，永不補 0；選填資料（如 APCS）缺漏記 warning，不當 error。
- **年度不覆寫**：同校系不同年度為不同 record；跨年值不得互相填充。
- **驗證優先**：acquisition 按狀態機重試、normalization 附 raw 重 parse 比對、
  import 採 skip-if-identical reconcile；驗證失敗即停，不繞過、不硬塞。

## MVP 資料範圍

- 制度：大學個人申請（`program_type=application`）；考試：學測（欄位不寫死）。
- 年度為資料不寫死；school／department／program 分離。
- Seed 僅放 `research_only` 測試資料（`TEST-*`），絕不混充官方資料。

## 快速開始

```bash
npm install
cp .env.example .env.local   # 填入 Neon DATABASE_URL（絕不 commit）
npm run db:migrate
npm run db:seed
npm run validate
npm run dev
```

唯讀檢查：`npm run admission:queue`、`npm run p4:normalize`（預設 dry-run，不寫 DB）。

## 開發限制（現階段不做）

錄取機率計算與宣稱、模型準確率宣稱、AI chatbot、OpenAI API、embedding、
爬 com.tw、大量爬蟲、無 auth 下公開部署、以及為通過驗證而放寬規則或手寫資料。
