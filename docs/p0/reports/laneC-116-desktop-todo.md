# 116 detail 78 列 + APCS 63 列：盤點結論與桌面待辦（P0 線C，2026-12-31）

- 範圍：證據整理與程式嘗試。未寫 DB、未 commit/push、未連 CAC（robots fail-closed）。
- 結論先行：repo 內**沒有**可補 78 列 detail 明細或 63 列 APCS 明細的未用資料來源；
  兩者都只能靠桌面檔案（既有 116 detail HTML 重解析 + 78 頁補採集）。
  APCS 根因已定位到 parser 本身（無科目 guard），修法與 regression 草案已備，
  但缺 116 HTML 樣本驗證 layout，桌面補 3 個樣本即可定案。
  null_reason 現況不完整，補標 SQL 草案已產（`sql/laneC-null-reason.sql`，pglast PASS，未執行）。

## 1. 數字口徑（承 stage3 / stage5）

| 項目 | 數字 |
|---|---|
| 116 官方索引母體 / DB 現況 | 2,240 / 2,240（READY 2,154 + PARTIAL 86；PARTIAL = 既有 8 + 未採集 78） |
| 78 未採集（24 校，017 校 19、058 校 15 為大宗） | 已入庫 PARTIAL，僅索引摘要層級（quota/性別/外加/費用/二階日期）；detail 明細（檢定/倍率/二階項目權重/審查/超篩序列/tech）全缺 |
| APCS 應有條件 | 63 列 = 已入庫 61（48 APCS 組 + 13 資安組，candidate apcs 為時程表被 p13 拒絕）+ 未採集 2（012182、026312）；`apcs_requirements` 116 年 = 0（115 年 387 列 / 63 系） |
| 44 個 404 | 不在索引、不建列（stage3 已裁決，本線不重議） |

## 2. repo 未用資料來源盤點（docs/research + data/research）

方法：以 78 系碼與 APCS 61 系碼做系碼全文搜尋——`docs/research` 全量（20 檔）：
78 碼僅命中 manual-review.csv、116-reconciliation-report.md、116-school-data-manual-capture.md
三檔；APCS 61 碼僅命中 manual-capture 一檔。`data/research`（5,509 檔，多為 111–114 OCR
產物）因 partial clone（blob:none）全量 grep 兩次逾時（>110 秒，逐檔抓 blob），
改以目錄盤點 + 116 相關路徑（p13-completion、p6、acquisition、import-dry-run、
115-116 rate json）全文搜尋：78 碼 0 命中；APCS 61 碼命中 rate json、116-children-dryrun、
gate-115 逐校檔（115 年同系碼）與 acquisition/reports.json（114 年歷史報告索引），
皆非 116 APCS 明細。其餘目錄（p12-ocr、p610、p85/p89/p91 等）為 111–114 OCR/歷史資料，
以檔名與目錄語意判定年度不符——此為盤點限制，桌面完整 clone 可再跑一次全量 grep 複核。

| 來源 | 含 78 碼 | 含 APCS 61 碼 | 可用欄位 | 結論 |
|---|---|---|---|---|
| `docs/research/116-school-data-manual-capture.md`（索引摘要 2,240 碼） | 78/78 | 61/61（僅系名/quota 等摘要欄） | quota/性別/預計甄試/外加/費用/二階日期/類別/術科旗標/扶弱 | 已用於 stage3 重建；無 detail 明細、無 APCS 條件欄 |
| `docs/research/116-manual-review.csv`（122 列） | 78/78 | 0/61 | source_url、capture_status、evidence | 已用；無明細欄位 |
| `data/research/115-116-admission-rate-calculation.json`（4,368 列） | 0/78 | 61/61 | quota、學測科目檢定（subjects）、data_quality | 本線實測：欄位僅 quota/subjects/rate 判定，**無 APCS 欄、無倍率/二階/審查**；61 列 data_quality 標 complete 與 APCS 缺失矛盾，屬衍生檔口徑問題，不可作 APCS 證據 |
| `data/research/p13-completion/116-children-dryrun.json` | 0/78 | 61/61（skipped.apcs 清單） | 計數 + review/tech 樣本列 | 已用於定位 61 碼；無逐列 APCS 明細 |
| `docs/research/116-quality-classification.md`、`P6-116-data-quality-and-import-report.md`、`116-warning-audit.md`、`116-p6-environment-baseline.md` | 彙總提及 | 彙總提及 | 分類計數、流程說明 | 無逐列明細（012182/026312 實測 0 命中） |
| `docs/research/116-reconciliation-report.md` | 逐列（122） | — | 對帳清單 | 已用；無明細欄位 |
| 其餘 data/research（p12-ocr、p610、ocr-inventory、db-validate、gate-115 等） | 111–115 資料 | 115 資料 | — | 年度不符；115 APCS 387 列不可跨年套用（年度不覆寫紅線，檢定/倍率逐年可變） |
| detail HTML / candidate JSON / manifest | 不在 git | 不在 git | — | `.gitignore` 排除 `data/raw/*`、`data/processed/*`，只在桌面；repo 內 HTML 25 檔無 116 detail 快照 |

結論：**未用來源 = 0**。78 列明細與 63 列 APCS 明細在 repo 內無任何可重建證據，
不得以 115 值、索引摘要或衍生檔推測填充（null 不補值紅線）。

## 3. APCS parser 根因與修法草案

### 3.1 資料流定位（repo 實查）

1. 116 detail HTML 由 `scripts/p5c-collect-116-detail.ts` 以 CDP 採集，
   解析用的是同一個 `parseDetailHtml`（`src/data/importers/official/application115/detail/parser.ts`）。
2. `scripts/p6-reparse-all.ts` 以同一 parser 重解析 2,161 筆 116 HTML 產 detail JSON；
   `scripts/p6-quality-classification.ts:307` 把 `record.apcs` 原樣寫入 candidate；
   `scripts/p13-116-children.ts:137` 發現 candidate apcs 為時程表而拒絕匯入（正確處置）。
3. 因此缺陷在 **parser 對 116 layout 的 APCS 表選擇/列接受邏輯**，不在 candidate 產生器。

### 3.2 parser 現況（parser.ts / layout-b.ts）

- Layout A（有 `#BASIC`）：在 `#G_GRD` 內找含「APCS篩選方式」的 table，
  以 **tr 列數最少**者為 innermost APCS 表；逐列接受 `c.length>=3` 且
  `c[0]` 不含「科目|APCS」的列為 APCS 項目，**無科目白名單、無檢定格式檢查**。
- Layout B（桌面單表模板）：同 marker，以 **cellText 長度最短**者為 APCS 表，
  列接受邏輯相同，同樣無 guard。註解自承「layout-B structure unknown / unverified」。
- 本線合成重現（`npx tsx` 實跑現行 parser）：APCS marker 表內放時程列
  （第一階段/第二階段/指定項目甄試費）時，parser 原樣產出
  `items=[{subject:"第一階段",requirement:"116.03.01"},…]`——與 candidate 污染形狀完全一致；
  標準 APCS 表（觀念題 4級/倍率 null、實作題 4級/倍率 5）則解析正確。
  即：116 頁面 layout 使時程表成為被選中的「innermost APCS 表」（或 APCS 表與時程表
  巢狀關係與 115 不同），parser 無 guard 而全盤接受。確切 DOM 形狀須 116 樣本定案。

### 3.3 修法草案（桌面套用，兩檔同步）

1. **科目 guard**：APCS 項目列僅接受 subject 命中
   `/程式設計(觀念題|實作題)/`（或經樣本確認的 APCS 科目集合）；
   時程科目（第一階段/第二階段/指定項目甄試費等）一律拒絕並記 warning
   `apcs-schedule-row-rejected`，不得靜默丟棄。
2. **檢定格式 guard**：requirement 非 null 時須含「級」（如 4級）；
   日期/金額形狀（`116.03.01`、`1500`）拒絕並記 warning。
3. **表選擇優先序**：候選 table 中優先選含「程式設計」列者；
   無此列時回傳 apcs=null + warning `apcs-marker-without-items`，
   不得退而抓時程表。
4. guard 後 items 為空但 marker 存在 → `apcs=null` + warning，
   下游以「APCS 條件未知」處理（PARTIAL 標記），不得視為無要求。

### 3.4 Regression test 草案

`reports/laneC-apcs-regression.test.ts.draft`（桌面移至
`tests/application116-apcs-parser.test.ts`）：

- 合成負例：時程表不得誤入 apcs（現行 parser 實測會失敗 = 正確的 regression 鎖定）。
- 合成正例：標準 APCS 表照常解析（現行 parser 實測通過，防 guard 誤殺）。
- Fixture 例（待桌面樣本，現 skip）：116 APCS 組 001592、非 APCS 對照 001012；
  資安組樣本待桌面自 skipped.apcs 61 碼中取系名含「資安組」者補一例。
- 115 既有正例已存在：`tests/fixtures/official/application115/detail/115_001592.htm`
  （apcs 2 列）+ `tests/admission-domain.test.ts`「001592 APCS canonical preservation」，
  修 parser 後必須仍全綠。

### 3.5 缺的樣本（BLOCKED 項）

repo 內無任何 116 detail HTML，無法確認：116 APCS 組頁面是 Layout A 或 B、
APCS 表與時程表的巢狀關係、marker 文字是否相同、資安組 APCS 表形狀是否一致。
桌面只需提供 3 個既有檔案即可定案（見 §5 步驟 1），不需重新採集。

## 4. null_reason 完整性與補標 SQL

現況判定：**不完整**，已產 `sql/laneC-null-reason.sql`（pglast 真文法驗證 PASS，
6 statements，預設 ROLLBACK dry-run 型，未執行）：

- 78 列：現 reason 缺 `screeningSequences,techScreening,admissionScheduleDates,
  evidenceChain,quotaIndexSummaryUnverified`，012182/026312 另缺 `apcsRequirements`；
  補標後仍 PARTIAL，原因逐項明確。
- APCS 61 列：現多為 READY 且 null_reason NULL，與「APCS 條件未知」不符；
  補標降 PARTIAL + `apcsRequirementsMissing`（既有 reason 附加不覆寫；
  已有 apcs 列者由 NOT EXISTS 守衛跳過）。
- 預期驗證值：detail78 全 PARTIAL 且含 detail_not_captured（78）、
  apcs63 全 PARTIAL 且含 apcs 標記（63）、116 總數 2,240 不變；
  116 分布 READY 2,154 → 2,093、PARTIAL 86 → 147（若在 05 之前單獨執行）。
- **與 05 的交互警告**：05 規則不查 APCS/detail，套用後 61 列洗回 READY、
  78 列原因被改寫。正解是先修 05 規則（加入 APCS 63 列與 detail_not_captured
  判斷 + 守衛總數 4,368 → 4,446），再依序執行；詳見
  `reports/laneC-001-drift-decision.md` §3–4。

## 5. 桌面待辦清單（回電腦後依序執行）

前置：repo 工作目錄（桌面 clone），Chrome 開啟 CDP 9222（僅步驟 4 補採集需要）；
所有 DB 寫入先 dry-run、經裁決才 apply；不自動 push。

### 步驟 1：提供 APCS 樣本並定案 layout（不需採集，檔案已在桌面）

```powershell
# 自既有採集目錄複製 3 個樣本進 repo fixtures（APCS 組/資安組/對照）
Copy-Item data\raw\official\116\application\departments\116_001592.htm tests\fixtures\official\application116\detail\
Copy-Item data\raw\official\116\application\departments\116_001012.htm tests\fixtures\official\application116\detail\
# 資安組：自 116-children-dryrun.json skipped.apcs 61 碼中挑系名含「資安組」一碼，同法複製
```
- 產出：3 個 fixture HTML；人工確認每檔 layout（有無 `#BASIC`）、
  「APCS篩選方式」marker 位置、APCS 表與時程表巢狀關係，記錄於修復 PR 說明。
- 驗收：3 檔存在且非 404 頁（檔案大小 > 1 KB、含校系代碼）。

### 步驟 2：修 parser + regression test

- 依 §3.3 修 `parser.ts` 與 `layout-b.ts`（科目/檢定 guard + 表選擇優先序 + warning）。
- 將 `laneC-apcs-regression.test.ts.draft` 移入 `tests/application116-apcs-parser.test.ts`，
  補資安組 fixture case。
- 執行：`npm test -- tests/application116-apcs-parser.test.ts tests/admission-domain.test.ts tests/official-detail.test.ts tests/official-detail-layout.test.ts`
- 驗收：合成負/正例 + 3 fixture 例全綠；115 既有 APCS 測試（001592）仍綠；
  全測試套件無新增失敗。

### 步驟 3：重解析 61 列 APCS 並產匯入 SQL（不重新採集）

```powershell
npx tsx scripts/p6-reparse-all.ts          # 以修復後 parser 重解析 116 detail HTML
npx tsx scripts/p6-quality-classification.ts # 重產 116-import-candidates.json
npx tsx scripts/p13-116-children.ts         # dry-run：確認 skipped.apcs 應為 0 或僅剩真異常
```
- 產出：更新後 candidate JSON；APCS 明細 VALUES SQL（或經裁決後
  `npx tsx scripts/p13-116-children.ts --apply`，但該腳本目前不寫 apcs，
  須先補 apcs 匯入段並 dry-run 對帳）。
- 驗收：61 列 apcs.items 科目全為程式設計觀念題/實作題、requirement 含「級」、
  無時程科目；預期明細列數約 61×2=122 上下（以實測為準，不預設）；
  入庫後 `apcs_requirements` 116 年由 0 增至實測值，61 列可解除
  apcsRequirementsMissing 並交 05 重評。

### 步驟 4：78 頁補採集（CDP，人工監督，不程式硬抓 CAC）

```powershell
# Chrome 先開 --remote-debugging-port=9222；017+058 兩校 34 列優先
npx tsx scripts/p5c-collect-116-detail.ts --phase 3 --resume
```
- 產出：`data/raw/official/116/application/departments/116_<code>.htm` + `.meta.json`
  共 78 檔（含 012182、026312 兩 APCS 組）；URL index 狀態更新。
- 驗收：78/78 採集成功（或逐列記錄 404/異常原因，不得靜默缺漏）；
  每檔含校系代碼且與系碼一致；sha256 記錄於 meta。

### 步驟 5：78 列重解析入庫並升級品質

```powershell
npx tsx scripts/p6-reparse-all.ts
npx tsx scripts/p6-quality-classification.ts
npx tsx scripts/p13-116-children.ts   # dry-run 對帳後經裁決 --apply / 產 SQL
```
- 產出：78 列 screening_subject_rules / second_stage_items / review_requirements /
  screening_sequences / tech / apcs（2 列）明細；quota 以 detail 值覆核索引摘要
  （差異逐列記錄，預期誤差率約 0.14%）；source_html_sha256 / parser_version 回填。
- 驗收：78 列子表齊全後交修訂版 05 重評，預期多數轉 READY；
  未轉者逐列有明確 null_reason；116 READY/PARTIAL 分布與 dry-run 預測一致。

### 步驟 6：null_reason 補標與 05 規則修訂（順序不可顛倒）

1. 修 `sql/exec/05-quality-apply.sql`：守衛總數 4,368 → 4,446；
   規則加入 APCS 缺失與 detail_not_captured 判斷（或改以 laneC 補標為準並註明）。
2. 先跑 `sql/laneC-null-reason.sql` dry-run（ROLLBACK）核對 STEP 0/2 預期值，
   經裁決改 COMMIT 執行（若步驟 3/5 已補齊明細，僅剩真缺失列需標記，
   SQL 的 NOT EXISTS / IS DISTINCT FROM 守衛會自動跳過已補齊者）。
3. 重跑 04 dry-run → 分布核對 → 套用 05（classification_evidence 守衛
   待衍生表二完成或經裁決調整）。
- 驗收：116 每列 PARTIAL 都有明確原因、READY 列無未揭露缺失；
  001 drift 處置依 `reports/laneC-001-drift-decision.md` §4 併行完成後才跑 05。

## 6. 完成/部分/BLOCKED

- 完成：repo 未用來源盤點（結論 0）；APCS 根因定位 + 合成重現實測；
  修法草案 + regression test 草案；null_reason 補標 SQL（pglast PASS）；
  桌面待辦 6 步（含指令/產出/驗收）。
- 部分：116 layout 確切 DOM 形狀未定案（缺樣本）；APCS 明細預期列數為估計。
- BLOCKED：78 列 detail 明細（待桌面補採集）；63 列 APCS 明細
  （61 待桌面 HTML 重解析、2 待補採集）；補標 SQL 與 05 套用待裁決。
- DB 修改 0、repo 修改 0；產物：本檔、`reports/laneC-apcs-regression.test.ts.draft`、
  `sql/laneC-null-reason.sql`、`reports/laneC-001-drift-decision.md`。
