# 長程計劃線A：三項裁決執行報告（2026-12-31）

執行方式：每步先唯讀 dry-run/審查，再以 `neon_exec.py --batch`（單一 transaction，
含 pre-guard 與 post-assert，任一不符整段 rollback）套用。備份 branch
`p0-baseline-20261231` 已建（任務前提，未重建）。憑證未落地。
紅線遵守：null 不補 0、年度不覆寫（111–114 未動）、不猜值。

## 結論

| 項目 | 執行前 | 執行後 |
|---|---|---|
| second_stage_items 總數 | 8,319（含 52 測試列） | **8,267**（position>=9000 = 0） |
| 115 quality | READY 2,133 / PARTIAL 73 | **READY 2,206 / PARTIAL 0** |
| 116 quality | READY 2,154 / PARTIAL 86 | **READY 2,093 / PARTIAL 147** |
| 111–114 quality | NULL 198（48/49/50/51） | NULL 198（未動） |
| department_admissions 總數 | 4,644 | 4,644 |

116 PARTIAL 147 組成（與缺口一致、無洗白）：
detail 未採集 78（其中 2 列另標 apcsRequirements）、APCS 條件缺失 61、
subjectRequirements（一階篩選科目未解析）8。APCS 標記合計 63。

## 步驟1：刪 001012 測試 52 列

- Dry-run（`sql/longterm-laneA-01-delete-test-rows-dryrun.sql`，log
  `reports/longterm-laneA-01-dryrun.log`，含 52 列全欄位匯出）：
  115/001012 共 55 列；position 9001、9003–9053 共 52 列
  （9002 不存在），name ∈ {測試 15、面試 26、面試測試 11}、weight 全 NULL、
  requirement/description 全 NULL；全表 position>=9000 恰此 52 列、單一 admission。
  FK 子表（classification_evidence / other_review_decisions / backfill_audit）
  引用此 52 列者 0 列（三表皆 0 列）。
- 套用（`sql/longterm-laneA-01-delete-test-rows-apply.sql --batch`）：
  pre-guard（target=52、total=8,319）→ **DELETE rowCount=52** →
  post-assert（total=8,267、001012 剩 3、pos9000=0）全過。
- 保留官方 3 列：審查資料 25%、語文測驗筆試 20%、寫作筆試 15%。

## 步驟2：null_reason 補標（laneC SQL 審查後執行）

審查（唯讀，`reports/longterm-laneA-02-audit.log`）：
- detail78 清單 78 碼唯一、116 全存在、全 PARTIAL、既有 null_reason 一致
  （`detail_not_captured,sourceHtmlSha256,parserVersion,screeningSubjectRules,secondStageItems,reviewRequirements`），
  sha/parser 全 NULL，quota/source_url 全有，stage2/review/link/apcs 全無。
- apcs61 清單 61 碼唯一、116 全存在、全 READY、null_reason 全 NULL、
  apcs_requirements 全無、screening_subject_rules 全有；與 detail78 不重疊；
  116 既有 apcs 標記 0 列、detail 標記恰 78 列。原 SQL 語意無誤。
- 注意：原 `sql/laneC-null-reason.sql` 的 BEGIN/ROLLBACK 在 neon_exec 非 batch
  模式下不構成 transaction（逐句 HTTP），不可直接整檔執行；改以衍生檔
  `sql/longterm-laneA-02-null-reason-apply.sql` 以 --batch 執行，STEP 1a/1b
  語意逐字保留，另加 pre-guard/post-assert。
- 套用結果：**UPDATE 78**（detail 原因補齊 screeningSequences、techScreening、
  admissionScheduleDates、evidenceChain、quotaIndexSummaryUnverified；
  012182/026312 另加 apcsRequirements）+ **UPDATE 61**
  （READY→PARTIAL，null_reason=`apcsRequirementsMissing`）。
  116：READY 2,154→2,093、PARTIAL 86→147，post-assert 全過。

## 步驟3：修 05 quality 規則並套用

新規則（`sql/longterm-laneA-04-quality-dryrun-v2.sql` /
`sql/longterm-laneA-05-quality-apply-v2.sql`，取代 sql/exec/04/05 規則）：
已知缺口標記僅在「缺口仍可由 DB 量測」時保留 PARTIAL，且保留既有
null_reason 原文（僅附加 computed 中未出現的 token）：

- `detail_not_captured` 且（sha NULL 或 parser NULL）→ 78 列保留
- `apcsRequirementsMissing`/`apcsRequirements` 且無 apcs_requirements 列 → 63 列保留
- `subjectRequirements` 且無 screening_subject_rules 列 → 8 列保留（見下）
- `secondStageRowCountDrift` 且存在 position>=9000 列 → 步驟1 後不成立，
  001 校 73 列合法轉 READY、原因清空

守衛以實測更新：總數 4,368→**4,446**；stage2 覆蓋 4,367/4,446、review
4,368/4,446（均 ≥80%）；evidence 115=2,206/2,206、116=2,162/2,240（均 ≥95%）；
quarantine-like=0（≤10）；新增守衛 detail 標記=78、apcs 標記=63、
subject 標記=8、position>=9000=0。
**classification_evidence 硬守衛移除**：實測 0 列（衍生表二未建），非 quality
輸入；改列 dry-run 資訊項。此為本線裁決點，若 coordinator 不同意，
可以備份 branch 還原或以本報告執行前分布逐列還原 73 列。

與 laneC 預測的差異（明示）：laneC 預測 116 READY 2,100/PARTIAL 140，
前提是舊規則把 8 列 subjectRequirements 中 7 列洗成 READY。實測該 8 列
screening_subject_rules 全為 0 列，`subjectRequirements`=未解析到一階篩選科目
（repo docs/research/116-quality-classification.md），屬真實缺口，
與 detail/APCS 同類，故一併保留。最終 116 READY **2,093**/PARTIAL **147**。

- Dry-run diff：僅 115 PARTIAL 73→READY（changed=73），116 全部 changed=0，
  守衛 11/11 PASS（log `reports/longterm-laneA-04-dryrun.log`）。
- 套用：**UPDATE rowCount=73**，post-assert（115 READY 2,206/PARTIAL 0、
  116 READY 2,093/PARTIAL 147、111–114 NULL 198、detail 78、apcs 63）全過。
- 冪等複驗：重跑 dry-run，changed=0（log `reports/longterm-laneA-04-dryrun-rerun.log`）。

## 步驟4：全庫對帳（`sql/longterm-laneA-06-reconcile.sql`）

- da 4,644；departments 2,284；schools 64；second_stage_items 8,267；
  review_requirements 4,368；apcs_requirements 387（全 115，116=0）；
  row_source_links 4,368；classification_evidence 0；
  department_year_identity 4,566；sieve_standard_ocr 9,622
  （accepted 4,404/pending 5,215/rejected 3，未動）；v_admission_wide 4,644。
- 001 校 115：73/73 READY；001012 stage2 恰官方 3 列。
- READY 列帶 null_reason 者 0；PARTIAL 無原因者 0；READY 帶 apcs 標記者 0。
- 觀察（未改，待裁決）：115 READY 中 6 列無 screening_subject_rules 且無標記
  （008432、009432、020672、023292、031222、050752）；其中前 4 碼在 116
  正是 subjectRequirements PARTIAL，跨年口徑不一致。本線依目標 115 READY
  2,206 未動，建議 coordinator 另案裁決是否補標 115。

## DB 修改清單（全部）

1. DELETE second_stage_items 52 列（115/001012，position 9001、9003–9053）。
2. UPDATE department_admissions 78 列（116 detail，null_reason 補齊，status 維持 PARTIAL）。
3. UPDATE department_admissions 61 列（116 APCS，READY→PARTIAL + apcsRequirementsMissing）。
4. UPDATE department_admissions 73 列（115 001 校，PARTIAL→READY，null_reason 清空）。
（2–4 均同步 updated_at=now()。其餘表 0 修改；無 DDL。）

## 產物

- SQL：`sql/longterm-laneA-01-*.sql`、`02-null-reason-apply.sql`、
  `04-quality-dryrun-v2.sql`、`05-quality-apply-v2.sql`、`06-reconcile.sql`
- Logs：`reports/longterm-laneA-{baseline,check2,check3,01-dryrun,01-apply,02-audit,02-apply,04-dryrun,05-apply,06-reconcile,04-dryrun-rerun}.log`
