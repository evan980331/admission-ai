# admission-ai 現行 Schema 圖（migrations 001–021）

- 依據：`db/migrations/001–021`（origin/main `2c8fce8`，以 `git show` 讀取）+ Neon 凍結基線（2026-12-30，41 表）。
- migrations 共建 **40 表**，加 migrate runner 的 `schema_migrations`（`db/migrate.ts` 建立）= **41 表**，與基線吻合。
- 本文件描述 migration 定義的 schema；Neon 實況可能漂移，執行整理前先跑 `sql/db-organize.sql` §0 盤點對照。
- 所有表主鍵皆 `id UUID DEFAULT gen_random_uuid()`（`schema_migrations` 為 `filename TEXT PK`）。

## 1. 核心關係圖

```mermaid
erDiagram
  schools ||--o{ departments : "school_id RESTRICT"
  departments ||--o{ department_admissions : "department_id RESTRICT"
  admission_programs ||--o{ department_admissions : "program_id RESTRICT"
  data_sources ||--o{ department_admissions : "source_id SET NULL"
  department_admissions ||--o{ screening_subject_rules : CASCADE
  department_admissions ||--o{ screening_sequences : CASCADE
  department_admissions ||--o{ second_stage_items : CASCADE
  department_admissions ||--o{ apcs_requirements : CASCADE
  department_admissions ||--o{ review_requirements : CASCADE
  department_admissions ||--o{ special_requirements : CASCADE
  department_admissions ||--o| admission_schedule : CASCADE
  department_admissions ||--o{ admission_notices : CASCADE
  department_admissions ||--o| tech_screening_groups : CASCADE
  tech_screening_groups ||--o{ tech_screening_items : CASCADE
  departments ||--o{ historical_results : RESTRICT
  admission_programs ||--o{ historical_results : RESTRICT
  departments ||--o{ department_year_identity : RESTRICT
  student_profiles ||--o{ student_exam_scores : CASCADE
  source_records ||--o{ row_source_links : RESTRICT
  second_stage_items ||--o{ classification_evidence : CASCADE
  second_stage_items ||--o{ other_review_decisions : CASCADE
  historical_source_evidence ||--o{ historical_source_evidence_link : CASCADE
```

以校系碼（非 FK）為鍵、無 FK 連結的表：`historical_admission_results`、`historical_field_completeness`、`historical_source_evidence`、`ocr_cell_results`。多型連結（`row_id` + `table_name`，無 FK 可建）：`row_source_links`、`historical_source_evidence_link`。

## 2. 表清單（依 migration）

### 001 核心主檔與招生

| 表 | 唯一鍵 | 外鍵 | 索引（除 PK/唯一鍵外） | 基線列數 |
|---|---|---|---|---|
| `data_sources` | (source_name, data_version) | — | (source_type) | — |
| `schools` | school_code | — | — | 129（應 64） |
| `departments` | (school_id, department_code) | schools RESTRICT | (school_id)；014 加 (academic_year) | 2,172 |
| `admission_programs` | (year, program_type) | — | — | **2,172（異常，見 §4.1）** |
| `department_admissions` | (year, department_id, program_id) | departments/programs RESTRICT、data_sources SET NULL | (department_id)、(year)、(program_id)、015 (admission_result_type)、017 (quality_status)、(source_html_sha256)、018 (source_captured_at) | 4,566 |
| `historical_results` | (year, department_id, program_id) | 同上 | (department_id)、(year)、(program_id)、016 (admission_result_type) | 198 |
| `score_statistics` | (year, exam_type, subject) | — | (year)、(exam_type)、(subject) | 4 |
| `score_distributions` | (year, exam_type, subject, score) | — | (year)、(exam_type)、(subject) | 2,166 |
| `admission_preferences` | (year, department_id, program_id) | departments/programs RESTRICT、data_sources SET NULL | **無** | — |
| `data_import_runs` | — | data_sources SET NULL | 無 | — |
| `model_versions` | (name, version) | — | — | 1 |

`department_admissions` 後加欄位：004 `source_url/first_stage_weight/second_stage_weight`（TEXT）、015 `admission_result_type/superscreen_marker/superscreen_subjects`、017 `quality_status`（CHECK 大寫 READY/PARTIAL/QUARANTINE，可 NULL）、`null_reason`、provenance 五欄、quota 改可 NULL、018 `source_captured_at/acquisition_method`。

### 002 學生域（8 表，子表皆 CASCADE 掛 `student_profiles`）

`student_profiles`、`student_exam_scores`（UNIQUE student+year+subject，level 0–15）、`student_special_scores`（聽力 A/B/C/F、APCS 1–5）、`student_region/interest/aptitude/career_preferences`、`student_department_preferences`（school_code `^[0-9]{3}$`、department_code `^[0-9]{6}$` CHECK——全庫僅此處有系碼格式約束）。索引皆 (student_id)，dept prefs 另有 (school_code, department_code)。基線未給列數，推測多空。

### 003 招生明細子表（皆 CASCADE 掛 `department_admissions`，索引 (admission_id)）

| 表 | 唯一鍵 | 備註 |
|---|---|---|
| `screening_subject_rules` | (admission_id, subject) | position/multiplier(NUMERIC)/requirement；無 (admission_id, position) 索引 |
| `screening_sequences` | (admission_id, kind, position) | kind=over_quota/tie_break |
| `second_stage_items` | (admission_id, position) | **weight 為 TEXT** |
| `apcs_requirements` | (admission_id, position) | 基線 29 列 |
| `review_requirements` | (admission_id, position) | |
| `special_requirements` | (admission_id, kind) | |
| `admission_schedule` | admission_id UNIQUE | 基線 6 列 |
| `admission_notices` | (admission_id, position) | |

### 005/007 學校種子（非建表）

005 插入 10 校、007 插入 54 校，合計 64 校母體，`ON CONFLICT DO NOTHING`。基線 schools=129，故另有 65 列非種子來源（歷史/技專/TEST/誤植待對帳）。

### 006 術科

`tech_screening_groups`（admission_id UNIQUE、weight TEXT、weight_status CHECK）、`tech_screening_items`（UNIQUE group+position；另掛 admission_id；索引 group/admission）。

### 008 來源證據鏈（5 表）

`source_records`（UNIQUE source_name+academic_year+content_hash；tier/status/verification_level CHECK；`research_only` 預設 TRUE、`import_approved` 預設 FALSE；索引 tier/year/status）、`row_source_links`（UNIQUE row+table+source；table_name CHECK 5 值）、`classification_evidence`（UNIQUE item+rule_version）、`other_review_decisions`（UNIQUE item_id；**academic_year 無範圍 CHECK**）、`backfill_audit`（無唯一鍵，append-only）。

### 009–013 歷史域

| 表 | 唯一鍵 | 索引 | 備註 |
|---|---|---|---|
| `department_year_identity` | (department_id, academic_year, department_code_year) | (department_id)、(academic_year)、(school_code, academic_year, department_code_year) | 校系碼無格式 CHECK |
| `historical_source_evidence` | (admission_year, school_code, department_code, field_name, source_image_id) | year/school/dept/複合/hash/status | 校系碼無格式 CHECK |
| `historical_source_evidence_link` | (evidence_id, table_name, row_id, field_name) | (row_id, table_name) 等 | field_name 可 NULL，唯一鍵對 NULL 不生效（PG 語義），同列可重複連結 |
| `historical_admission_results` | (admission_year, school_code, department_code, program_type, result_type) | year/school/dept/type 單欄 | **program_type 無 CHECK**；result_type 含 'individual'（註解明訂嚴禁） |
| `historical_field_completeness` | (admission_year, school_code, department_code, program_type, field_name) | year/school/dept/program/field/status/confidence 單欄 | program_type 無 CHECK |

### 014–018 欄位追加

014 `departments.academic_year`（NULL=跨年度主檔）；015 超篩欄；016 `historical_results` 結果欄；017 quality/provenance；018 provenance 兩欄。皆 additive。

### 019–021 OCR

`ocr_cell_results`：UNIQUE INDEX (image_sha256, page_num, `row`, `col`)；索引 (academic_year, school_code)、(cell_type)、partial (snap_status) WHERE pending_review。020 cell_type 加 'gender'；021 snap_status 加 'review'。基線 57,475 列，school_code 存年度、confidence 全 0、normalized 空、全 pending_review。

## 3. 缺索引盤點（演算法查詢導向）

已足夠、不需重建：`department_admissions` 的 UNIQUE (year, department_id, program_id) 前綴涵蓋 year、year+department；`departments` UNIQUE (school_id, department_code) 涵蓋 school→系；`schools.school_code` UNIQUE；各明細子表 (admission_id) 與 UNIQUE (admission_id, position)；`score_*` 唯一鍵前綴；`ocr_cell_results` (academic_year, school_code) 索引存在但因 school_code 語義錯誤而無效（非缺索引，是資料錯誤）。

缺口（`sql/db-organize.sql` §1 補齊）：

| 查詢型態 | 缺的索引 |
|---|---|
| 年度 + 品質分級（撈 READY） | `department_admissions (year, quality_status)`（現僅 quality 單欄） |
| 以 department_code 查系（趨勢） | `departments (department_code)` |
| 學校 + 年度系所 | `departments (school_id, academic_year)` |
| 倍率序列依 position 讀 | `screening_subject_rules (admission_id, position)` |
| 歷史結果同校系跨年 | `historical_admission_results (school_code, department_code, admission_year)`、`historical_results (department_id, year)` |
| OCR 複審佇列依年度 | `ocr_cell_results (academic_year, snap_status)`（v2 表另建正確者） |
| FK join/刪除檢查 | `department_admissions/historical_results/historical_admission_results/data_import_runs (source_id)` |
| 志願統計 | `admission_preferences` 完全無索引 |

## 4. 缺約束與異常

### 4.1 【優先核查】admission_programs 列數與唯一鍵矛盾
基線 2,172 列，但 UNIQUE (year, program_type) + program_type 僅 4 值，理論上限為年度數×4（111–116 六年 = 24）。2,172 恰等於 departments 列數，推測 Neon 實況約束未建立/被移除，或匯入時逐系建 program 列。演算法 join program 前必須以 `db-organize.sql` §0.2/§0.4 確認實況；若 program 已退化為逐系列，`program_type` 語義與趨勢 view 的分組鍵都需重新裁決。

### 4.2 格式約束缺口
- `schools.school_code`、`departments.department_code` 主檔無格式 CHECK（僅 student prefs 有）。
- 以碼為鍵的歷史/身分表（009/010/012/013）校系碼全無格式 CHECK。
- `historical_admission_results`、`historical_field_completeness` 的 `program_type` 無值域 CHECK，與 `admission_programs` 不一致，UNION/JOIN 會靜默漏列。
- `other_review_decisions.academic_year` 無年度範圍 CHECK（其餘 year 欄皆有 100–200；上限 200 過寬，暫不收緊）。
- 倍率欄（screening/apcs/tech `multiplier`）無非負 CHECK。
- `quality_status` 大寫 CHECK **已存在**（017），缺口是可 NULL（基線 NULL=198，推測 111–114 歷史列未評級）。補值等於偽造評級，NOT NULL/DEFAULT 屬政策決定，本批不執行。

### 4.3 身分模型未定：departments 跨年主檔 vs 逐年列
UNIQUE (school_id, department_code) 使一系一列，但 014 又加 `academic_year`；基線 departments=2,172 < 115 母體 2,206，且 department_admissions 115 年 2,206 列引用 distinct department 數待查（`db-organize.sql` §3.3）。更名/合併/拆分的正規解是 `department_year_identity`，但該表疑多空。在身分模型裁決前，趨勢查詢以 department_code 為鍵，須知悉系碼重用/更名會造成斷鏈。

### 4.4 型別與語義債
- 權重皆 TEXT（`second_stage_items.weight`、`first/second_stage_weight`、`tech_screening_groups.weight`）：無數值約束，解析失敗必須回 NULL 不可當 0（views 已處理）。
- 檢定欄（`*_requirement`）、`minimum_score` 等為原文 TEXT，未標準化前演算法需自備對映表。
- `historical_source_evidence_link` 唯一鍵含可 NULL 的 field_name，NULL 列不去重。
- 多型 `row_id` 無 FK，孤兒連結只能靠定期核查查詢發現。
- `ocr_cell_results.row/col` 為保留字風險欄名；confidence 0 佔位與真值不可分（v2 以 NULL=未知解決）。
