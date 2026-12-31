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
| 適合程度 | 科系與考生興趣／能力的匹配參考，非機率 | 最小實作（效度未驗證） |
| 學習歷程證據 | 審查資料項目整理，協助考生盤點佐證材料，不評分 | 最小實作（不評分） |
| 申請文章分析 | 備審文件結構檢查輔助，不代寫、不保證效果 | 最小實作（結構檢查，不評分） |
| 落點分析 | 個人分數與歷史篩選標準的比對參考，非機率（平台模組之一） | 最小實作（逐年比對，機率維持 null） |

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
| App／API（fit-check eligibility 已接線；錄取機率明示 unavailable；長程 compute 端點 placement／suitability／evidence／essay-check 已接線） | `src/app/`、`src/server/` | 已實作；**admin token auth 已實作**（review／OCR-review 守衛 fail-closed，未設定 `ADMISSION_ADMIN_TOKEN` 時管理端點全擋），**部署清單未全過前僅限本機／受信任網路，不得公開部署** |
| Prediction 介面 | `src/server/prediction/`（僅 types，一律回 null + 警告） | 介面佔位，未實作模型 |
| 學生／志願 domain types | `src/domain/student/` | types only |
| AI 聊天、embedding、機率模型 | — | 規劃中（不存在）；`/analysis` 最小頁已實作 |

## 目前實際進度（P0 checkpoint，2026-12-31）

- Git：本文件以 `main` = `b9350bf` 為基線，隨修復 A→C checkpoint
  commit 同步（app 整合基線 `2c8fce8`，`docs/p0/` 已同步）。
  DB 備份 branch：`p0-baseline-20261231`（P0 前）、
  `p0-pre-repair-20261231`（`br-noisy-base-b4yapcry`，修復 A→C 前）。
- `department_admissions` 共 **4,644** 列：
  - 115：2,206 列（`READY` 2,206／`PARTIAL` 0；`001012` 測試 52 列已刪，
    001 校 73 列轉 READY）；
  - 116：2,240 列（官方索引母體全數入庫；深度盤查整合後 `READY` 2,158／
    `PARTIAL` 82 = detail_not_captured 71 + sourceHtmlSha256/evidenceChain 7
    + detail_suspect_manual_local 3 + secondStageItems 1；116 quota 總和 50,606。
    注意 READY 口徑未含一階權重：116 `first_stage_weight` 官方值仍全
    null，推導值見 `v_first_stage_weight_derived`，標 derived 非官方）；
  - 111–114：198 列，`quality_status` 為 NULL（歷史年度無完整官方系碼清單，
    不得用 115 名稱回填冒充歷史系名）。
- 44 個 116 索引外 404 系碼已確認為 115 後消失之系碼，不建 116 列。
- 子表：`departments` 2,284（`name` 為 115 主檔名、未覆寫為 116 名；
  逐年系名用 `department_year_identity`／`v_department_name_by_year`）、
  `department_year_identity` 4,644（115:2,206／116:2,240／111–114:198；
  修復 B 修正 116 系名 1,112、補 provenance 1,050、補 detail78 identity）、
  `department_identity_bridge_115_116` 2,240（matched 2,117 =
  exact_unique 1,957／adjudicated_pair 81／split_child 79；
  merge_multi 18／regroup_multi 12 僅群組總量比較（multi 表 63 邊 + view 22 群組）、insufficient_evidence 9 待 MOE ODS、new_no_predecessor 84 無前身）、`schools` 64（location／
  school_type 64/64 教育部名錄、short_name null 無官方來源）、
  `review_requirements` 44,301（1 列/審查項目，coded 44,228 + 無代碼 73、DA 4,375；category 已填、required/min/max/description/restriction null；program_rule 解析非 AI 逐列確認）、`admission_schedule` 4,446、
  `second_stage_items` 8,281（`001012` 52 列測試垃圾列已刪除，剩官方 3 列）、
  `apcs_requirements` 513（116 官方一覽表 126 列／63 系，官方「--」→
  NULL；115 表頭假資料 387 列 COMMENT 禁用、不刪列保留稽核；查詢必須
  分年，app 查 `v_apcs_requirement_flag`、`/api/apcs-requirements`
  服務 116 列、非 116 回 410）。
- DB 整理：14 indexes、12 validated constraints 已套用；全庫約束 573 項
  unvalidated = 0。Views：P0 新增 5 + 修復 A 新增 5（APCS 旗標、OCR guarded、
  placement 子組、identity bridge、historical bridged）+ 修復 B 新增
  `v_department_name_by_year` + 殘留整合新增
  `v_first_stage_weight_derived`，連既有 `v_admission_115_116` 全庫共 13。
- 111–114 篩選標準 OCR：新管線（二值化→格線模板→去格線→分欄→逐欄 OCR→
  code 錨定）驗證正確率 97.7%（26 列人工真值 650 格）；全量 256/256 張完成，
  `sieve_standard_ocr` 9,622 列（111:2,420／112:2,438／113:2,419／114:2,345），
  review 全數裁決：accepted 4,404／pending（clean）5,215／rejected 3／**flagged 0**。
  修復 C（2026-12-31）全量逐格重驗：修正 **5,198 格／3,839 列**
  （chk 漏標、mul 漏值、tiebreak 假陽性為主），`quota=0` 12 列清零，
  `dept_name_ref` 以 115 官方名對照回填 9,201 列（421 列 NULL；
  **非 111–114 歷史正式系名**），分層目視驗收殘餘錯誤 **0/138**；
  sieve 未驗證格原 11,170，殘留 lane3 再修正 207 格；deep-lane1
  AI 目視 9,691 格再修正 241 格，原未驗證池 8,965 全覆蓋；
  deep2 逐 hash 目視（hash-A 61,976 格修正 33、hash-B digit 7,627 格
  + shape dash 162,192 格字形）與 deep3（112/113 general 非候選
  3,824 列／61,184 格歸屬目視、修正 sieve_1 6 格；kNN 106 格差
  歸因未覆蓋 0）後，有標籤 254,152 格字形維度 ai_visual 254,142／
  program_rule 0（歸因口徑）／unverified 語意 10 格（25/2.5 待裁決）；
  欄位歸屬僅 112/113 general 63,680 格列裁切目視，其餘仍
  program_rule，不得宣稱全表歸屬已驗（三級總表見
  `docs/p0/reports/deep3-coverage.md`）；OCR 禁令分級解除：
  chk/mul/tiebreak usable 解遮罩（驗收殘餘 <5%）、sieve
  usable-with-risk 揭露、dept_name_ocr 維持禁用，`review_status`
  不批量改。詳見 `docs/p0/reports/repairC.md`、
  `residual-lane3-sieve.md`、`residual-integration.md`。
  舊 `ocr_cell_results` 57,475 列保留但標 superseded／不可用。
  注意：此表為**篩選標準表，非錄取結果表**，不含歷史報名人數／錄取人數。

### 已知缺口與待裁決（P0 後）

- **三項裁決已執行（2026-12-31，長程計劃線A）**：(1) 刪除 `001012` 52 列
  測試列（position 9001、9003–9053）；(2) `null_reason` 補標（detail 78 列
  原因補齊、APCS 61 列 READY→PARTIAL）；(3) quality v2 規則（缺口仍可由
  DB 量測才保留 PARTIAL：detail 78／APCS 63／subjectRequirements 8）
  套用，115 READY 2,206、116 READY 2,093／PARTIAL 147、無洗白，
  冪等複驗 changed=0。詳見 `docs/p0/reports/longterm-laneA-decisions.md`。
  （其後 D1 豁免 7 列 → 2,100／140；AI 稽核複驗後修復 A 止血降級
  → 1,019／1,221、修復 B identity 重建 → 2,097／143、殘留整合
  APCS 解除 → 現況 2,158／82，
  見 `docs/p0/reports/repairA.md`、`repairB.md` 與 P0-CHECKPOINT。）
  待裁決觀察：115 READY 中 6 列無 screening_subject_rules 且無標記
  （008432、009432、020672、023292、031222、050752），跨年口徑不一致。
- **桌面 BLOCKED**（原始檔案僅在桌面 `D:\落點`，不在 git）：
  116 detail 71 列明細補採集（64 全缺 + 靜宜 7；7 完整列待 CAC 原頁 sha；APCS 63 系明細已由
  官方一覽表入庫，不再 BLOCKED，parser 科目 guard 修復仍待桌面
  regression）；一階權重官方值回填（修 candidate/import 欄位遺漏後由
  桌面 detail JSON 產出，嚴格 PARTIAL 標記待裁決）；子表真實 VALUES
  產生（產生器已備）；111–114 原始參考照片（git 內僅前處理 PNG
  覆蓋 64 校×111–114）。
- `008432`、`009432`（術科系，`table.tech` 版面）二階權重完整性待與來源逐格核對。
- 111–114 無完整同年度官方系碼／系名 inventory；p80 對映系名為 115 回填，
  不得作正式歷史系名。
- App／API admin auth 已實作（過渡方案：env 共享 token + 簽章 cookie，
  見 `docs/longterm/auth-and-deploy.md`）；IdP／MFA／owner 隔離／寫入稽核
  未實作，且憑證輪替未確認——**部署清單全過前僅限本機／受信任網路，
  禁止公開部署**。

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

## 長程模組層進度（階段 4–10，已整合進 repo）

模組邏輯已接回 repo（`src/domain/`、`src/server/`、compute API 與
`/analysis` 最小頁）；模組層 44 tests 全綠，整合後 `tests/longterm/`
等 12 files／87 tests 全過（2026-12-31 實跑，見
`docs/p0/reports/longterm-laneA-app-integration.md`）：
演算法就緒契約（階段4）、落點逐年比對非機率（5）、適合程度匹配（6，
效度未驗證）、學習歷程證據盤點（7，不評分）、申請文章結構檢查（8，
不代寫不評分）、機率回測框架與 readiness gate（9，對現有資料正確回
not-ready，無標籤不產機率）、route-guard 分類+fail-closed 與 admin
token auth（10，已實作過渡方案；IdP／MFA／稽核未實作，部署檢查清單
見 `docs/DEPLOY-CHECKLIST.md` 與 `docs/longterm/auth-and-deploy.md`）。
效度／回測未驗證前不宣稱為已驗證產品功能。
