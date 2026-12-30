# 階段3：116 缺口 122 列 + APCS parser 缺口盤點（2026-12-31）

- 範圍：repo `origin/main 2c8fce8`（git show 唯讀）+ P0 既有報告 + `reports/db-precheck-20261231.log`（coordinator 已跑的 DB 唯讀 precheck）。
- 未連 DB、未連 CAC（fail-closed）、未寫 DB、未 commit/push。產出：本報告 + `sql/stage3-116-rebuild.sql`（pglast 驗證 PASS，13 statements）。
- 口徑：116 官方索引 2,240；DB 2,162（READY 2,154 + PARTIAL 8，precheck 實測）；缺 122 = 78 未採集 + 44 官方 404（不在索引）。

## 結論先行

| 類別 | 列數 | 結論 | 處置 |
|---|---|---|---|
| 78 未採集（在索引、無 detail HTML） | 78 | **可由 repo 既有資料部分重建**：官方索引摘要在 repo 內完整存在（見 §2），可建 PARTIAL 列（quota/性別/外加/費用/二階日期）；detail 明細（檢定、倍率、二階項目/權重、審查、超篩序列、APCS）**無任何 repo 資料**，須補採集 | `sql/stage3-116-rebuild.sql` STEP 0–2（dry-run 型，coordinator 執行）；補採集後再升級 READY |
| 44 官方 404（不在索引） | 44 | **官方缺頁標記，不建 116 列**：44 碼全數是 115 碼、0 碼在 116 索引摘要；無名稱/quota 證據（CSV 為 unknown）。建 QUARANTINE 列會污染 116 計數與跨年 join | 僅文件記錄（manual-review.csv + 本報告）；標記 SQL 草案在 rebuild.sql 末段註解，**不建議執行**，理由見 §5 |
| APCS parser 缺口 | 61 列受影響（+2 未採集） | candidate `apcs` 區塊實為甄試時程，116 `apcs_requirements`=0；repo 內**無**可重建的 APCS 明細（candidate JSON 與 detail HTML 都不在 git） | 需桌面檔案修 parser 重解析，或補採集；見 §4 |

## 1. 清單完整性驗證（任務1）

以程式交叉核對三個來源，結果一致：

- `reports/116-reconciliation.md` 逐列表：122 列（not_captured 78 + http_404_not_in_index 44）。
- repo `docs/research/116-manual-review.csv`：122 列，系碼集合與上表**完全相等**（差集 0）、無重複碼、每列校碼 = 系碼前 3 碼、122 碼尾碼全為 `2`（個人申請）。
- 78 未採集分布 **24 校**（017 校 19、058 校 15、018 校 7、026 校 6、004 校 4、045/100 校各 3，其餘 18 校 1–2 筆）。註：`acceptance-115-116.md` §2.3 寫「23 校」為誤，實測 24 校。
- 44 個 404 分布 16 校（079 校 8、014/046/056/059 校各 4、042/047 校各 3、032/036/051/110/153 校各 2、019/035/044/130 校各 1）；名稱在 CSV 為 `unknown`/`學校NNN`，保留原值不臆造。
- 無 cancelled/recoded 標記；原因碼僅兩種（同對帳報告）。

## 2. repo 既有資料盤點（任務2）

### 2.1 關鍵發現：官方索引摘要完整在 repo 內

`docs/research/116-school-data-manual-capture.md`（人工採集追蹤文件）內含 64 校索引摘要表，程式解析結果：

- **2,240 個系碼、無重複**，與官方索引母體完全吻合；欄位：系名、招生名額、性別要求、預計甄試人數、原住民/離島/願景外加名額、甄試費、甄試日期，及（部分列）類別/術科/扶弱。
- **78 未採集：78/78 全數命中**，系名與 manual-review.csv **0 筆不一致**；quota 合計 1,200。
- **44 個 404：0/44 命中**——再次證明不在 116 索引（非採集漏抓）。
- 可信度交叉驗證：與 DB 衍生檔 `data/research/115-116-admission-rate-calculation.json` 的 116 年 2,162 列比對，manual-capture 恰多出 78 碼（=未採集）、少 0 碼；重疊 2,162 列 quota **2,159 吻合（99.86%）**，3 筆不一致（011352: 摘要 23 vs DB 86；013012: 7 vs 60；015012: 64 vs 80）——摘要為索引頁轉錄、detail 頁為準，該 3 筆不影響 78 列，但提示 quota 轉錄有 ~0.14% 誤差率，78 列 quota 應視為 PARTIAL 證據、補採集後以 detail 覆核。
- 欄位完整度（78 列）：quota/性別/預計甄試/三種外加/費用全數有值；甄試日期 61 列有值、17 列 `--`（未知，非 0）；**43 列為 8 欄截斷列**（缺類別/術科/扶弱，摘要轉錄時尾欄遺失），35 列 12 欄完整。性別限制僅 1 列（031272 男14女14），其餘 77 列「不要求」；原住民外加 40 列、離島外加 2 列、願景外加 5 列有值；費用 0–1,500（007332 費用 0 為官方值，保留不轉 NULL）。

### 2.2 其他來源：無 detail 明細

- `116-import-candidates.json`、`116-reconciliation.json`、`116-department-summary.json`、detail HTML/meta：**皆不在 git**（`.gitignore` 排除 `data/raw/*`、`data/processed/*`，tree 內僅 `.gitkeep`），只在桌面 `D:\落點`。repo 內 HTML 檔 25 個，無 116 detail 快照。
- `data/research/p13-completion/116-children-dryrun.json`：僅計數 + 子表樣本列（review/tech 樣本各數列），無 122 列資料；但含 APCS skipped 清單 61 碼（§4 用）。
- `reports/dept-name-map.json`（2,206 碼）：78 碼不在內（116 新碼、115 無此碼，實測 0/78 在 115）；44 碼全在內（44/44 是 115 碼，且恰為「僅 115 有、116 無」的 44 碼）。
- `docs/research/116-quality-classification.md` / `P6-116-data-quality-and-import-report.md`：122 列原分類 QUARANTINE（quota/departmentName 缺）——該分類在索引摘要被盤點前成立；現 quota/系名已可由摘要補，降為 PARTIAL 的依據成立，但 detail 明細仍缺，不得 READY。

### 2.3 可重建程度（78 列逐欄）

| 欄位/子表 | 可重建 | 來源/備註 |
|---|---|---|
| departments（校碼/系碼/系名） | ✅ 78/78 | manual-review.csv + 摘要系名一致；DB 現況 departments=2,206（115 集合），78 碼無 master 列，SQL 先建 |
| quota | ✅ 78/78 | 摘要；~0.14% 轉錄誤差風險，PARTIAL 揭露 |
| source_url | ✅ 78/78 | CSV 官方 detail URL（未採集頁） |
| special_requirements | ✅ 48 列 | gender_restriction 1 + indigenous_extra 40 + offshore_extra 2 + vision_extra 5（「不要求/無」不建列，沿用 116 candidate 對映） |
| admission_schedule | ⚠️ 78 列（費用全、日期 61/78） | 費用+二階日期；通知/繳交/放榜/複查日期無資料 NULL |
| admission_notices（索引摘要保存） | ✅ 78 列 | 預計甄試人數/類別/術科/扶弱無 schema 欄位，以 type='index_summary' 原文保存；43 列類別等未知明示 |
| screening_subject_rules（檢定/倍率） | ❌ 0 | detail 頁專屬，repo 無 |
| second_stage_items（項目/權重） | ❌ 0 | 同上 |
| review_requirements / screening_sequences | ❌ 0 | 同上 |
| apcs_requirements | ❌ 0 | 78 列中 2 列 APCS 組（012182、026312），同 §4 |
| tech_screening | ❌ 0 | 僅知術科旗標（35 列中 4 列「是」），無項目/權重 |
| source_html_sha256 / parser_version | ❌ NULL | 無 HTML，不偽造 |

## 3. 重建 SQL（任務4）

`sql/stage3-116-rebuild.sql`（26 KB，pglast 真文法驗證 PASS）：

- STEP 0 唯讀 diff：src 78 列、24 校存在、116 application program 1 列；78 列 department/admission 預期皆不存在；44 個 404 預期 department 存在、115 有列、116 無列。
- STEP 1 單一 transaction：departments 78 → department_admissions 78（`quality_status='PARTIAL'`，`null_reason='detail_not_captured,sourceHtmlSha256,parserVersion,screeningSubjectRules,secondStageItems,reviewRequirements'`，`extraction_method='official-index-summary-manual-capture'`，evidence_locator 指向 repo 兩檔）→ special 48 → schedule 78 → notices 78。全 `ON CONFLICT DO NOTHING`，冪等、不覆寫。dry-run：將 COMMIT 換 ROLLBACK。
- STEP 2 驗證：116 總數預期 2,240 = READY 2,154 + PARTIAL 86（既有 8 + 新 78），以 precheck 現況為基準。
- 注意：整檔須同一 session 執行（temp table `stage3_src`）；quality-recompute 若之後執行，78 列因缺 sha/parser/二階/review 仍判 PARTIAL（null_reason 會被改寫為其原因碼格式，detail_not_captured 標記將遺失——coordinator 若在意，recompute 前先備份 null_reason 或排除此 78 列）。
- 未決：departments.academic_year 留 NULL（跨年 master 語義）；若 coordinator 裁決逐年列，改填 116。系名為 116 索引名。

## 4. APCS parser 缺口（任務3）

- 受影響：**61 列**已入庫 116 列的 APCS 明細缺失（dryrun `skipped.apcs` 清單實測 61 碼：48 列 APCS 組 + 13 列資安組；116 索引 APCS 組共 50 列，另 2 列 012182/026312 在 78 未採集內，合計 63 列應有 APCS 條件）。`apcs_requirements` 現況：115 年 63 列 admissions / 387 列明細（precheck），116 年 **0**。
- 缺的欄位：`apcs_requirements` 全表（subject/requirement/multiplier/note/source_text），即 APCS 科目（觀念/實作）、檢定級分、篩選倍率。
- 根因：116 candidate 產生路徑把甄試時程表（第一階段/第二階段/甄試費）誤填入 `apcs` 區塊（p13-report、p13-116-children.ts 註解明載）；p13 正確地拒絕匯入，避免污染。115 路徑 parser（`src/data/importers/official/application115/detail/parser.ts`）以 `APCS篩選方式` 標記找內嵌表，邏輯正確——116 candidate 產生器未沿用或標記辨識失效（產生器本體不在 repo 可查範圍內確切定位，candidate JSON 不在 git）。
- repo 內可重建程度：**0 列**。無 candidate JSON、無 detail HTML、摘要表無 APCS 條件欄位（僅系名含 APCS 組）。115 的 387 列不可跨年套用（年度不覆寫紅線，且檢定/倍率逐年可能變）。
- 解法（擇一，皆需桌面/人工）：(a) 桌面以修正後 parser 對既有 116 detail HTML（2,206 htm）重解析 61 列，產 apcs VALUES；(b) 補採集 78 列時一併重採 61 列 detail。修 parser 須加 regression test（APCS 組/資安組樣本 + 時程表不得誤入）。在修復前 116 APCS 維持 0 並於 API/文件揭露；演算法對 61+2 列須把 APCS 條件視為未知，不得視為無要求。

## 5. 44 個 404 處置（任務5）

repo 內證據鏈（未連 CAC）：

1. manual-review.csv：44 列 `capture_status=404, http_status=404, html_exists=true, parser_status=not_found`，evidence 明載「HTML is 404 Not Found (145 bytes). Not in P5-A department summary」。
2. 索引摘要 2,240 碼中 0/44 命中（§2.1）——不在官方 116 索引。
3. 44/44 是 115 碼（dept-name-map/115 集合），且恰為 115→116 消失的 44 碼；採集清單推論源自 115 母體逐碼嘗試（P5-C 嘗試 2,251 含此 44）。
4. 結論：此 44 碼在 116 無官方招生頁面證據；可能為停招/改碼/併系，**不可推論取消招生**（P6.2 原則），但亦無任何可入庫欄位（名稱 unknown、quota 未知）。

建議：**不建 116 department_admissions 列**（含 QUARANTINE 列），僅文件記錄。理由：(1) department_admissions 以 year 為母體，建列會使 116 計數變 2,284 > 官方索引 2,240，破壞對帳口徑；(2) quota NULL + 名稱借用 115 名會製造跨年假象，趨勢 join 誤判為「116 有招生但資料缺」；(3) 44 碼的 department master 與 115 admission 已存在，歷史查詢不受影響；(4) 標記需求已由 manual-review.csv（逐碼 evidence/recommended_action）+ 本報告滿足，可稽核。若 coordinator 仍要 DB 側標記，rebuild.sql 末段附註解版 QUARANTINE INSERT 草案（`null_reason='official_page_missing_404'`），執行前須先跑 STEP 0 第三查詢確認 44 列 has_116=false，並接受計數口徑變更。

## 6. 完成/部分/BLOCKED

- **完成**：122 清單三方核對；repo 既有資料盤點（含索引摘要 2,240 碼全量解析與 quota 交叉驗證）；78 列 PARTIAL 重建 SQL 產出 + pglast PASS；44 個 404 證據鏈與處置建議；APCS 受影響 61+2 列定位。
- **部分**：78 列僅索引摘要層級重建（PARTIAL），detail 明細 0；43 列類別/術科/扶弱未知；17 列二階日期未知；quota 有 ~0.14% 轉錄誤差風險待 detail 覆核。
- **BLOCKED**：78 列 detail 補採集（需人工/CDP 採集，CAC robots fail-closed 不程式硬抓；017+058 兩校 34 列優先）；APCS 61 列明細（需桌面 detail HTML + 修 parser 重解析，或補採集）；44 個 404 是否停招/改碼（需官方索引更新或人工查證，不得推論）。
- DB 修改 0、repo 修改 0；產物：`reports/stage3-116-gap.md`、`sql/stage3-116-rebuild.sql`。
