# Admission AI — 專案現況總覽

> 最後整理日期：2026-12-31（P0 checkpoint + 修復 A→C + 深度盤查整合執行後）。現階段定位：
> **資料基礎建設階段**，非產品上線階段。本檔數字以 DB 實測與
> `docs/p0/` checkpoint 為準；與舊文件衝突時以本檔為準。

## 1. 專案簡介

- **名稱**：Admission AI 升學輔助平台（repo `admission-ai`）。
- **定位**：升學輔助平台，**落點分析只是其中一個模組**，不是整個專案。
- **現階段**：資料基礎建設（官方招生資料取得／解析／normalization／稽核），
  不提供錄取機率、不宣稱模型準確率、不提供選填建議。
- **五類獨立功能**（皆須各自驗證，不可混用）：客觀錄取機率、適合程度、
  學習歷程證據、申請文章分析、落點分析。
- **名詞紅線**：「落點／機率／適合／推薦」不可混用；未經回測數字不得稱準確率。

## 2. 技術架構

- Next.js 14 + TypeScript + ESLint + Prettier
- PostgreSQL on Neon（app 用 `@neondatabase/serverless`；migration／scripts 用 `pg`）
- Raw SQL migrations（可重複部署，`schema_migrations` 追蹤；migrations 至 021）
- App／API：fit-check eligibility 已接線，錄取機率明示 unavailable；
  長程 compute 端點（placement／suitability／evidence／essay-check）已接線；
  **admin token auth 已實作（fail-closed），部署清單未全過前僅限
  本機／受信任網路，不得公開部署**
- 測試：vitest（143 test files／1,635 tests）
- typecheck（`tsc --noEmit`）與 lint 全綠為合併前門檻
- 秘密僅進 `.env.local` / Neon secrets，永不進 Git

## 3. 目錄結構概覽

| 路徑 | 說明 |
|---|---|
| `db/` | schema / migration / seed |
| `src/data/importers/official/application115/` | 官方簡章 CSV 解析與 import pipeline |
| `src/data/importers/official/application115/detail/` | 招生 detail HTML 解析（layout-A/B） |
| `src/data/acquisition/` + `scripts/admission-acquire.ts` | Acquisition（單分頁 CDP、PENDING/LOAD_REQUIRED） |
| `src/data/discovery/official/application115/` | 學校/系組 inventory（64 校，010 不存在） |
| `src/data/normalization/admission115.ts` + `scripts/normalize-admission-115.ts` | Normalization（DB 來源、dry-run、reconcile） |
| `src/data/sieve/` | 歷史超篩比對／UTW 驗證／identity 等研究管線 |
| `src/server/prediction/` | Prediction 介面（僅 types，一律回 null + 警告） |
| `src/domain/student/` | 學生/志願 domain types（types only） |
| `src/app/review/p50/` | 歷史招生人工審查工作台（localhost） |
| `scripts/` | 各階段腳本（acquire/queue/normalize/validate/研究） |
| `tests/` | vitest 測試 |
| `data/research/` | 研究產物（research_only，不入正式 DB） |
| `docs/` | 資料來源政策、研究文件、`docs/p0/` P0 checkpoint |

## 4. 資料庫現況（2026-12-31 實測）

| 表／項目 | 數字 | 備註 |
|---|---|---|
| `department_admissions` | 4,644 | 115:2,206（READY 2,206/PARTIAL 0）；116:2,240（深度盤查整合後 READY 2,158/PARTIAL 82 = detail_not_captured 71+sourceHtmlSha256/evidenceChain 7+detail_suspect_manual_local 3+secondStage 1；116 quota 總和 50,606；READY 口徑未含全 null 一階權重官方值，derived view 另揭露；quality v4 core 防洗白）；111–114:198（quality NULL） |
| `departments` | 2,284 | 含 116 索引重建 +78；`name` 為 115 主檔名，修復 B 未覆寫（逐年名見 identity／`v_department_name_by_year`） |
| `department_year_identity` | 4,644 | 115:2,206／116:2,240／111–114:198；修復 B 修正 116 系名 1,112、補 provenance 1,050、INSERT detail78 identity，116 系名與官方索引 2,240/2,240 相符（官方即時抽樣未做，confidence 85） |
| `department_identity_bridge_115_116` | 2,240 | matched 2,117（exact_unique 1,957／adjudicated_pair 81／split_child 79）；merge/regroup 30 列逐列比較禁用、改用 `department_identity_bridge_multi_115_116` 63 邊 + `v_bridge_multi_group_totals` 22 群組總量；insufficient 9 待 MOE ODS、new 84 無前身 |
| `schools` | 64 | location／school_type 64/64（教育部名錄本部縣市區）；short_name 0（無官方來源，維持 null） |
| `review_requirements` / `admission_schedule` | 44,301 / 4,446 | review 已展開 1 列/審查項目（coded 44,228 + 無代碼 blob 73、DA 4,375；115:22,199、116:22,102；category_code/name 已填、required/min/max/description/restriction 維持 null；method=program_rule regex 解析，非 AI 逐列確認）；schedule 116:2,240 |
| `second_stage_items` | 8,281 | `001012` 52 列測試垃圾列已刪除（2026-12-31），剩官方 3 列 |
| `apcs_requirements` | 513 | 116 官方一覽表 126（63 系，--→NULL）；115 表頭假資料 387 COMMENT 禁用不刪列；查詢分年，app 查 `v_apcs_requirement_flag`、`/api/apcs-requirements` 服務 116、非 116 回 410 |
| `sieve_standard_ocr` | 9,622 | 111:2,420/112:2,438/113:2,419/114:2,345；accepted 4,404、pending(clean) 5,215、rejected 3、flagged 0；修復 C 修正 5,198 格 + lane3 207 格 + deep-lane1 AI 目視修正 241 格（目視 9,691 格、原未驗證池 8,965 全覆蓋）、`dept_name_ref` 9,201（115 對照非歷史名）；deep2 逐 hash 目視 + deep3 非候選歸屬目視（修正 6 格）後，有標籤 254,152 格字形 ai_visual 254,142／program_rule 0（歸因口徑）／unverified 語意 10 格（25/2.5）；歸屬僅 112/113 general 列裁切目視，其餘 program_rule（見 deep3-coverage.md） |
| `ocr_cell_results`（舊） | 57,475 | superseded／不可用，保留追溯 |
| 索引／views／constraints | P0 新增 14 / 5 / 12 validated | 全庫 views 13（既有 1 + P0 5 + 修復 A 5 + 修復 B 1 + derived 權重 1）、全庫約束 573 項 unvalidated=0、索引 190 |
| 備份 branch | `p0-baseline-20261231`、`p0-pre-repair-20261231`（`br-noisy-base-b4yapcry`） | P0 寫入前基線／修復 A→C 前 |

- 116 母體：官方索引 2,240 全數入庫；detail 71 列仍缺明細（64 全缺 +
  靜宜 7 僅校級日期）、7 列官方補採維持 PARTIAL；44 個 404 系碼確認為
  115 後消失，不建列。
- OCR 新管線驗證正確率 97.7%（26 列人工真值 650 格）；舊資料不可用根源
  為切格幾何錯誤＋二值化缺失。篩選標準表非錄取結果表。

## 5. 已完成事項（摘要）

- P1–P3.5：schema/migration/seed、官方 CSV pipeline、115 inventory 64 校
  2,206 筆 LOADED（010 官方不存在）、inventory 擴充與 regression tests。
- P4–P5.5：normalization/reconcile、術科缺口定位、歷史超篩研究管線、
  人工審查工作台、映射安全與 rekey 核實（研究產物 research_only）。
- P13.0：115 可追溯性回填（source_url/sha256/parser_version/captured_at）、
  `row_source_links` 2,206；116 子表補齊（review 2,162、tech 60 組/148 項、
  special 213）；115 gate 63/64 PASS。
- P0（2026-12-30～31）：115/116 對帳閉合；116 78 列索引摘要重建入庫；
  OCR 方法重做與全量 256/256、review flagged 4,407→0；
  DB 整理（索引/views/constraints）；checkpoint 入庫 `docs/p0/`。
- 修復 A→C（2026-12-31，AI 稽核複驗後執行，備份
  `p0-pre-repair-20261231`）：A 止血（116 identity_mismatch 1,113 列
  audit、READY 2,100→1,019／PARTIAL 140→1,221、5 views、APCS 假表禁用
  + app overlay）；B identity 重建（系名修正 1,112、provenance 1,050、
  INSERT 78、bridge exact 1,957/base 124/none 159、quality 回升
  READY 2,097／PARTIAL 143、`departments.name` 未覆寫、
  `v_department_name_by_year`）；C OCR 重驗（修正 5,198 格／3,839 列、
  `dept_name_ref` 回填 9,194、quota=0 清零、驗收 0/138）。
  報告 `docs/p0/reports/repair{A,B,C}.md` + exec logs，SQL
  `docs/p0/sql/repair{A,B,C}.sql`。以 git `main` = `b9350bf` 為基線
  隨修復 checkpoint commit 同步。
- 殘留五線整合（2026-12-31）：bridge 裁決 283（matched 2,117）、
  sieve 再修正 207 格、APCS 116 官方 126 列入庫 + 61 列解除 PARTIAL
  （116 READY 2,158／PARTIAL 82）、schools location/type 64、
  一階權重 derived view（嚴格標記不執行待裁決）、OCR 禁令分級解除、
  app 逐年系名 join + APCS 116 服務。detail 021322 評估後不入庫
  （併桌面補採）。報告 `docs/p0/reports/residual-lane{1..5}-*.md`、
  `residual-integration.md`，SQL `docs/p0/sql/residual-*.sql`。
- 深度盤查整合（2026-12-31）：lane1 AI 目視 9,691 格修正 241；
  lane3 bridge multi 63 邊 + quota 3 列修正（總和 50,606、維持 PARTIAL）；
  lane4 056 33 格（與 lane1 同集合）+ quality v4 core（狀態變化 0）；
  lane5 detail 7 完整 + 靜宜 7 部分；lane2 review 展開 44,301 列
  （program_rule）。方法三級揭露 ai_visual/program_rule/unverified
  入 checkpoint，C 類不得稱 AI 確認。報告
  `docs/p0/reports/deep-{lane1-sieve,lane2-review,lane3-bridge-quota,lane4-quality056,lane5-detail78,method-audit,integration}.md`，
  SQL `docs/p0/sql/deep-integration/`。
- 深度盤查續跑 deep2/deep3（2026-12-31）：deep2 hash-A 逐 hash 目視
  61,976 格修正 33、hash-B digit 7,627 格 + shape dash 字形目視、
  候選 156 列歸屬目視無新串列、review 去重 overlay；deep3 非候選
  3,824 列／61,184 格歸屬目視修正 sieve_1 6 格（DB 唯一寫入+audit）、
  kNN 106 格差歸因未覆蓋 0、uncoded 73 可編碼 0、detail71/bridge9/
  quota3 官方再搜新增 0。覆蓋率總表 `docs/p0/reports/deep3-coverage.md`；
  對帳 115 READY 2,206、116 READY 2,158/PARTIAL 82 不變。

## 6. 待裁決／待做／規劃中

- **三項裁決已執行（2026-12-31）**：刪 `001012` 52 列測試列；
  `null_reason` 補標；quality v2 規則套用。結果：115 READY 2,206；
  116 READY 2,093／PARTIAL 147，狀態與明細缺口一致、無洗白，
  冪等複驗 changed=0（其後 D1 → 2,100／140，修復 A→B → 2,097／143）。
  待裁決觀察：115 READY 6 列無
  screening_subject_rules 且無標記（跨年口徑不一致）。
- **桌面 BLOCKED**：116 detail 71 列補採集（64 全缺 + 靜宜 7 系所分則；7 完整列待 CAC 原頁 sha）；quota 3 列 detail 重採；
  一階權重官方值回填（candidate/import 遺漏修復 + 桌面 detail JSON）；
  子表真實 VALUES 產生；111–114 原始參考照片 manifest。
  桌面一鍵包已備（步驟/腳本/驗證查詢）。APCS 63 系明細已官方入庫。
- `008432`、`009432` 術科二階權重逐格核對。
- 長程：演算法就緒層 → 落點（非機率）→ 適合程度 → 學習歷程證據 →
  申請文章分析 → 機率回測前置（無標籤不產數字）→ auth 與部署前檢查
  （模組整合與 admin auth 已完成，見 §11；部署清單未全過）。

## 7. 目前問題 / 缺口 / 阻塞

1. **APCS 115 明細缺失**：116 63 系官方明細已入庫（126 列）；
   115 `apcs_requirements` 387 列仍為表頭假資料禁用，115 門檻值
   不得以旗標冒充；parser 科目 guard 修復與 regression 仍待桌面
   HTML 樣本定案（防再犯）。
2. **116 detail 71 列**：64 列僅索引摘要層級明細全缺、靜宜 7 列僅校級日期；
   中山醫 6 + 海大 021322 已官方補採維持 PARTIAL（缺 raw HTML sha）。
3. **111–114 系名**：無完整同年度官方 inventory；p80 系名為 115 回填，
   系統性誤植，禁用為正式歷史系名；`dept_name_ref`（修復 C 回填
   9,201）同為 115 對照。116 系名已依官方索引重建，但官方即時抽樣
   未做（證據 = 人工採集檔 + 名額 99.9% 交叉，confidence 85）；
   bridge 已裁決 283 列（matched 2,117）；merge/regroup 30 列僅群組總量
   比較（multi 表 63 邊）、insufficient 9 列待教育部調整核定表 ODS。
4. **品質規則三套實作不一致**（大小寫、逐列/逐校、null_reason 字典、
   歷史狀態詞彙）；quality v2 規則已套用（見
   `docs/p0/reports/longterm-laneA-decisions.md`），三套實作收斂待另案。
5. **auth 過渡方案**：admin token 守衛已實作（fail-closed，未設定
   token 時管理端點全擋）；IdP／MFA／owner 隔離／寫入稽核未實作，
   部署清單全過前禁止公開部署。
6. **歷史資料來源授權**：CAC fail-closed；合法自動取得 = 0，
   僅人工開頁 + CDP readback。超篩總母體未知，不報完成率。
7. **憑證暴露**：曾有 Neon 憑證出現在公開 repo 與對話中，須視為已暴露；
   輪替未確認前不做需要該憑證的正式寫入（值不記錄於文件）。
8. **Big5 mojibake**：部分歷史 CJK 欄位含 Big5 誤讀損傷，待另案處理。

## 8. 驗證狀態

- DB 對帳（2026-12-31 全庫唯讀對帳）：44 表 + 6 views 全數可查；115 2,206／116 2,240 與官方索引一致；wide view 4,644 列；子表孤兒列 0（修復前基線；修復後 views 共 12、identity 4,644）。
- 修復執行驗證：A post-verify READY 1,019／PARTIAL 1,221、audit 1,113、views 5/5；B post identity116 2,240 系名全符、quality 2,097／143、bridge 1,957/124/159、quota 不符仍 3；C 逐格修正 5,198、目視驗收 0/138（未目視 54 列不宣稱已驗）。見 repair exec logs。
- 殘留整合驗證：bridge matched 2,117、sieve audit 207 全 guard 命中、
  APCS 116=126/63 系、location 64、116 quality 2,158／82、derived
  116 2,154/7/79 + 115 回測 2,200/2,200、guarded usable 解遮罩；
  app vitest 19 PASS。見 residual-integration exec/reconcile logs。
- OCR：方法驗證 97.7%；review flagged 0（accepted 4,404/pending 5,215/rejected 3）；內容級重驗見修復 C。
- Constraints 12/12 VALIDATED；verify 查詢通過（見 `docs/p0/`）。
- App 測試：143 files／1,635 tests（app 基線 `2c8fce8`）；長程整合
  `tests/longterm/` 等 12 files／87 tests 全過（2026-12-31 實跑，
  完整 suite 未全跑；DB 查詢未對 Neon 實測，見 laneA 報告）。

## 9. 相關文件索引

- `README.md`：產品定位、模組狀態、已知缺口、快速開始、開發限制
- `AGENTS.md`：工作準則、現階段任務、資料庫/工程準則
- `docs/p0/`：P0 checkpoint、驗收與執行紀錄
- `docs/data-sources/source-policy.md`：資料來源政策

## 10. 紅線提醒（不可違反）

- 落點／機率／適合／推薦不混用；未回測不稱準確率；無標籤不產機率數字
- 官方優先；research_only 不進正式表；null 不補 0；年度不覆寫
- 禁止改規則、手寫資料、放寬驗證求通過
- 禁止無 auth 公開部署；禁止爬 com.tw
- 測試資料必須標 `research_only`
- 不得 reset / revert / commit / push（除非使用者明確指示）

## 11. 長程模組層（階段 4–10，已整合進 repo）

04 演算法契約、05 落點（非機率）、06 適合程度（效度未驗證）、
07 證據、08 文章、09 機率回測 gate（not-ready）、10 route-guard +
admin token auth 已整合進 repo（`src/domain/`、`src/server/`、
compute API、`/analysis` 頁）；整合測試 12 files／87 tests 全過。
IdP／MFA／owner 隔離／寫入稽核未實作；部署前檢查見
`docs/DEPLOY-CHECKLIST.md` 與 `docs/longterm/auth-and-deploy.md`，
清單全過前不得公開部署。詳見
`docs/p0/reports/longterm-laneA-app-integration.md`。
