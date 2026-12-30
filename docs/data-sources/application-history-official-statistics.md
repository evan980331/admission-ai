# 歷屆個人申請官方統計來源清單與資料字典（2026-10-18）

> 本檔為**來源清單＋資料字典**的權威入口，涵蓋 Batch 1–2 取得的官方檔。
> 全部為本機 staging（`data/processed/**`），**未寫入 Neon、未 migration、未切換正式模型**。
> 原始檔在 `data/raw/**`（依 `.gitignore` 不入版），每檔附 `.meta.json`（URL／SHA-256／
> retrieved_at／授權狀態／parser_version）。

## 1. 來源清單

| # | 來源 | 機構 | 類型 | 檔案 | 年度 | 層級 |
|---|---|---|---|---|---|---|
| S1 | 各科成績標準一覽表 | 大考中心 CEEC | 五標（門檻） | `data/raw/official/ceec/<年>/score_standards_<年>.xls` | 112–115 檔（內含 90、108–115 年度表） | official |
| S2 | 大學甄選入學校系分則 | 甄選會 CAC | 篩選規則 | Neon 唯讀匯出（`data/processed/rules/`） | 115 | official |
| S3 | 甄選入學資料統計（S4-B） | 國立中興大學 教務處 | **校系級實際結果** | `data/raw/university/nchu/S4-B<年>_selection_stats.xlsx` | 106–115（10 檔） | university |
| S4 | 招生情況統計表（申請/繁星） | 國立政治大學 教務處 | **校系級實際結果** | `data/raw/university/nccu/06_<年>_application_stars_stats.pdf` | 105–108、110–115（109 未公開） | university |

### 未採用來源（附原因）

| 來源 | 原因 |
|---|---|
| 清大錄取名單 PDF | 含考生個資；本專案禁止下載（未取得） |
| 中正大學篩選／錄取名單 | 官方頁已關閉（`system_closed.html`）→ not_public |
| CAC 第一階段篩選通過名單 | 需考生登入、作業期外已停止 → blocked |
| COM.tw 交叉查榜 | 驗證碼阻擋、條款 unknown → blocked |
| gsat 第三方彙整（既有 111–114） | third_party，manifest 明令禁止升格為官方 |

## 2. 資料字典

### 2.1 `data/processed/ceec/standards-by-year/standards-<年>.json`

| 欄位 | 型別 | 說明 |
|---|---|---|
| `admission_year` | int | 學年度（90、108–115） |
| `exam_type` | "gsat" | 學測 |
| `subject` | enum | chinese／english／math／math_a／math_b／social／science |
| `level` | enum | top／high／average／low／bottom |
| `grade` | number\|null | 級分（0–15）；**null＝缺漏，0＝真實 0** |
| `percentile` | number\|null | 官方百分位 |
| `missing_reason` | string\|null | 缺漏原因（`not_published_or_not_applicable` 等） |
| `cross_file_status` | enum | agree／conflict／single_source／absent |
| `cross_claim` | object | 與舊研究筆記比對結果 |
| `cross_code` | object | **與正式程式 `verified-standards.ts` 比對結果** |

### 2.2 `data/processed/results/nchu-selection-<年>.json`

| `data_type` | 語意 | 關鍵欄位 |
|---|---|---|
| `stage1_screening_result` | **第一階段實際結果** | `stage1_applicants`（分母）、`stage1_passed`（通過人數）、`stage1_passed_indigenous`／`_offshore`、`stage1_pass_rate` |
| `stage1_and_stage2_result` | 一階＋**二階實際報名人數** | 同上＋`stage2_applicants` |
| `stage1_cut_score` | **第一階段實際採用的總級分門檻** | `raw_values`（跨年對照版面） |
| `admission_outcome` | **最終結果** | `applicants`、`quota`、`primary_admitted`、`primary_min_score`、`waitlist_admitted`、`waitlist_min_score` |
| `stars_result` | 繁星管道（**獨立管道**） | `primary_admitted`、`vacancies`、`gave_up`、`enrolled` |
| `screening_rule` | **規則（非結果）** | `raw_values` |
| `year_total` | 校級合計（非校系） | `values` |

### 2.3 `data/processed/results/nccu-admission-<年>.json`

| 欄位 | 說明 |
|---|---|
| `admission_channel` | application／stars（**管道分離**） |
| `quota` | 招生名額 A（**由恆等式推導**，非讀表頭） |
| `primary_admitted` | 正取人數 B（同上） |
| `admit_rate` | 官方錄取率 B/A |
| `raw_tokens` | 該列所有原始數值 token（**位置保留**） |
| `field_definitions_verified` | 該列是否通過 `admit_rate == primary/quota` 驗證 |
| `verification_status` | `verified_result`／`partial_result`（**未通過即清空型別欄位並標原因**） |
| `missing_reason` | `row_layout_differs_from_derived_columns` 等 |
| `duplicate_rows_dropped` | PDF 重複區塊被丟棄的列數（保留紀錄，不靜默合併） |

### 2.4 `data/processed/mapping/nchu-dept-rekey-106-115.json`

| 檢視 | 內容 |
|---|---|
| `crosswalk_by_code` | 每個代碼各年度承載的系名（**代碼重用為衝突**） |
| `crosswalk_by_name` | 每個系名跨年度使用的代碼（重編旗標、confidence 0.9、需人審） |
| `unmapped_name_rows` | 無代碼之列（保留原名，**不自動合併**） |

欄位：`canonical_id`、`department_code`、`department_name`、`years_present`、
`mapping_basis`、`review_status`、`review_reason`、`confidence`。

## 3. 覆蓋率現況（截至 Batch 2）

| 資料類 | 年度覆蓋 | 校系年度列數 | 來源 |
|---|---|---|---|
| 五標（學測） | 90、108–115 | 每檔 35 格 | CEEC 官方 4 檔 |
| 一階篩選實際結果 | 106–115 | **473** | NCHU |
| 最終正備取結果 | 106–115 | **481** | NCHU |
| 一階＋最終結果（政大） | 105–108、110–115（109 無） | **307**（295 已驗證欄位、12 partial） | NCCU |
| 篩選規則 | 111–115 | 12,701 | CAC(115)／third_party(111–114) |
| **合計校系年度實際結果** | — | **1,261** | 2 校 |

## 4. 使用限制（不可違反）

1. 規則（`screening_rule`、`stage1_cut_score` 以外的規則欄）**不得**寫入結果欄位。
2. `partial_result` 列的型別欄位一律為 null + 原因，**不得**補 0。
3. 跨年合併只接受 `identical_code_and_name`；其餘一律 `review_required`。
4. 個資欄位（應試號碼／姓名／高中）**不得**進入本資料集；
   目前 0 筆，測試持續斷言。
5. UAC／分發入學資料**不得**與申請入學結果合併建模。