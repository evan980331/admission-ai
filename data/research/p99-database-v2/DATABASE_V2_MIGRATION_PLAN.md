# DATABASE_V2_MIGRATION_PLAN.md

# 資料庫 V2 遷移計畫 (僅供審查，禁止執行)

> 階段：P9.9 歷史資料庫 V2 架構定稿、正規化與遷移設計
> 生成時間：2026-11-04
> 執行狀態：**禁止執行任何 Neon 寫入**
> 本文件僅產生本機 SQL Migration 草稿，供未來審查與授權後執行
> 115 年資料：完全凍結，未受影響

---

## 1. 遷移原則

| 原則 | 說明 |
|------|------|
| P1 零破壞性變更 | 所有變更使用 `ADD COLUMN IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS`，不執行 DROP/ALTER 現有欄位，不刪除現有資料 |
| P2 向下相容 | 現有查詢與應用程式繼續運作，無需修改程式碼 |
| P3 年度隔離 | 111-114 年歷史資料與 115 年資料分開管理，不互相影響 |
| P4 可重複部署 | 同一份 SQL 可重複執行，不產生副作用 |
| P5 資料單位明確 | 每張表每一筆資料代表的業務單位必須明確定義 |
| P6 不可逆風險預警 | 若涉及不可逆資料變更，必須提出額外風險說明 |

---

## 2. 遷移步驟 (依序執行)

### 步驟 01: 建立 department_year_identity 表 (新增 N1)

```sql
-- 009_department_year_identity.sql
-- 跨年度科系身份表，處理更名/合併/拆分
-- 向下相容：不影響現有 departments 表
CREATE TABLE IF NOT EXISTS department_year_identity (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id        UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  academic_year        INTEGER NOT NULL CHECK (academic_year BETWEEN 100 AND 200),
  school_code          TEXT NOT NULL,
  department_code_year TEXT NOT NULL,
  department_name_year TEXT NOT NULL,
  group_name_year      TEXT NULL,
  identity_confidence  NUMERIC CHECK (identity_confidence >= 0 AND identity_confidence <= 100),
  identity_notes       TEXT NULL,
  source_image_id      TEXT NULL,
  source_hash          TEXT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (department_id, academic_year, department_code_year)
);
CREATE INDEX IF NOT EXISTS idx_dyi_dept ON department_year_identity (department_id);
CREATE INDEX IF NOT EXISTS idx_dyi_year ON department_year_identity (academic_year);
CREATE INDEX IF NOT EXISTS idx_dyi_school_year_code ON department_year_identity (school_code, academic_year, department_code_year);
```

---

### 步驟 02: departments 新增 academic_year 欄位 (修改 M1)

```sql
-- 010_departments_add_academic_year.sql
-- 為 departments 新增 academic_year，支援跨年度科系變動
-- 現有資料 academic_year = NULL，表示「跨年度主檔」
ALTER TABLE departments
  ADD COLUMN IF NOT EXISTS academic_year INTEGER CHECK (academic_year BETWEEN 100 AND 200);

CREATE INDEX IF NOT EXISTS idx_departments_academic_year ON departments (academic_year);
```

---

### 步驟 03: 建立 historical_source_evidence 表 (新增 N2)

```sql
-- 011_historical_source_evidence.sql
-- 欄位級來源證據表，取代 source_records + row_source_links 職能
CREATE TABLE IF NOT EXISTS historical_source_evidence (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_year  INTEGER NOT NULL CHECK (admission_year BETWEEN 100 AND 200),
  school_code     TEXT NOT NULL,
  department_code TEXT NOT NULL,
  field_name      TEXT NOT NULL,
  source_image_id TEXT NOT NULL,
  source_hash     TEXT NOT NULL,
  source_type     TEXT NOT NULL CHECK (source_type IN ('photo','official_doc','university_doc')),
  source_url      TEXT,
  page_number     INTEGER,
  bbox_x          INTEGER,
  bbox_y          INTEGER,
  bbox_width      INTEGER,
  bbox_height     INTEGER,
  ocr_confidence  NUMERIC CHECK (ocr_confidence >= 0 AND ocr_confidence <= 100),
  extraction_method TEXT,
  original_text   TEXT,
  standardized_value TEXT,
  field_status    TEXT NOT NULL CHECK (field_status IN (
    'verified','extracted','missing_source','not_collected',
    'ocr_failed','manual_review','not_applicable','unknown'
  )),
  verified_by     TEXT,
  verified_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (admission_year, school_code, department_code, field_name, source_image_id)
);
CREATE INDEX IF NOT EXISTS idx_hse_year ON historical_source_evidence (admission_year);
CREATE INDEX IF NOT EXISTS idx_hse_school ON historical_source_evidence (school_code);
CREATE INDEX IF NOT EXISTS idx_hse_dept ON historical_source_evidence (department_code);
CREATE INDEX IF NOT EXISTS idx_hse_field ON historical_source_evidence (admission_year, school_code, department_code, field_name);
CREATE INDEX IF NOT EXISTS idx_hse_hash ON historical_source_evidence (source_hash);
CREATE INDEX IF NOT EXISTS idx_hse_status ON historical_source_evidence (field_status);
```

---

### 步驟 04: 建立 historical_source_evidence_link 表 (新增 N2b)

```sql
-- 012_historical_source_evidence_link.sql
-- 證據與資料行的欄位級連結表
CREATE TABLE IF NOT EXISTS historical_source_evidence_link (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id      UUID NOT NULL REFERENCES historical_source_evidence(id) ON DELETE CASCADE,
  table_name       TEXT NOT NULL CHECK (table_name IN (
    'department_admissions','screening_subject_rules','second_stage_items',
    'screening_sequences','apcs_requirements','review_requirements',
    'special_requirements','tech_screening_items','historical_admission_results'
  )),
  row_id           UUID NOT NULL,
  field_name       TEXT NULL,
  verification_level TEXT NOT NULL CHECK (verification_level IN (
    'none','structural','cross_checked','primary_verified'
  )),
  linked_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes            TEXT,
  UNIQUE (evidence_id, table_name, row_id, field_name)
);
CREATE INDEX IF NOT EXISTS idx_hsel_row ON historical_source_evidence_link (row_id, table_name);
CREATE INDEX IF NOT EXISTS idx_hsel_evidence ON historical_source_evidence_link (evidence_id);
CREATE INDEX IF NOT EXISTS idx_hsel_field ON historical_source_evidence_link (table_name, row_id, field_name);
```

---

### 步驟 05: 建立 historical_field_completeness 表 (新增 N3)

```sql
-- 013_historical_field_completeness.sql
-- 欄位級完整度追蹤表
CREATE TABLE IF NOT EXISTS historical_field_completeness (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_year  INTEGER NOT NULL CHECK (admission_year BETWEEN 100 AND 200),
  school_code     TEXT NOT NULL,
  department_code TEXT NOT NULL,
  program_type    TEXT NOT NULL,
  field_name      TEXT NOT NULL,
  field_status    TEXT NOT NULL CHECK (field_status IN (
    'verified','extracted','missing_source','not_collected',
    'ocr_failed','manual_review','not_applicable','unknown'
  )),
  confidence      NUMERIC CHECK (confidence >= 0 AND confidence <= 100),
  source_text     TEXT,
  standardized_value TEXT,
  source_image_id TEXT,
  source_hash     TEXT,
  bbox_x          INTEGER,
  bbox_y          INTEGER,
  verification_source TEXT,
  verified_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (admission_year, school_code, department_code, program_type, field_name)
);
CREATE INDEX IF NOT EXISTS idx_hfc_year ON historical_field_completeness (admission_year);
CREATE INDEX IF NOT EXISTS idx_hfc_school ON historical_field_completeness (school_code);
CREATE INDEX IF NOT EXISTS idx_hfc_dept ON historical_field_completeness (department_code);
CREATE INDEX IF NOT EXISTS idx_hfc_program ON historical_field_completeness (program_type);
CREATE INDEX IF NOT EXISTS idx_hfc_field ON historical_field_completeness (field_name);
CREATE INDEX IF NOT EXISTS idx_hfc_status ON historical_field_completeness (field_status);
CREATE INDEX IF NOT EXISTS idx_hfc_confidence ON historical_field_completeness (confidence);
```

---

### 步驟 06: 建立 historical_admission_results 表 (新增 N4)

```sql
-- 014_historical_admission_results.sql
-- 歷史錄取結果表，與招生規則嚴格分離
CREATE TABLE IF NOT EXISTS historical_admission_results (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_year     INTEGER NOT NULL CHECK (admission_year BETWEEN 100 AND 200),
  school_code        TEXT NOT NULL,
  department_code    TEXT NOT NULL,
  program_type       TEXT NOT NULL,
  result_type        TEXT NOT NULL CHECK (result_type IN ('aggregate','individual')),
  -- 招生統計 (類別 B)
  quota              INTEGER CHECK (quota IS NULL OR quota >= 0),
  applicants_count   INTEGER CHECK (applicants_count IS NULL OR applicants_count >= 0),
  first_stage_pass_count INTEGER CHECK (first_stage_pass_count IS NULL OR first_stage_pass_count >= 0),
  second_stage_registered_count INTEGER CHECK (second_stage_registered_count IS NULL OR second_stage_registered_count >= 0),
  admitted_count     INTEGER CHECK (admitted_count IS NULL OR admitted_count >= 0),
  regular_admission_count INTEGER CHECK (regular_admission_count IS NULL OR regular_admission_count >= 0),
  waitlist_count     INTEGER CHECK (waitlist_count IS NULL OR waitlist_count >= 0),
  final_admission_count INTEGER CHECK (final_admission_count IS NULL OR final_admission_count >= 0),
  -- 錄取分數 (類別 D)
  minimum_admission_score TEXT,
  admission_score_distribution TEXT,
  -- 來源
  source_id          UUID REFERENCES data_sources(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (admission_year, school_code, department_code, program_type, result_type)
);
CREATE INDEX IF NOT EXISTS idx_har_year ON historical_admission_results (admission_year);
CREATE INDEX IF NOT EXISTS idx_har_school ON historical_admission_results (school_code);
CREATE INDEX IF NOT EXISTS idx_har_dept ON historical_admission_results (department_code);
CREATE INDEX IF NOT EXISTS idx_har_type ON historical_admission_results (result_type);
```

---

### 步驟 07: department_admissions 新增欄位 (修改 M2)

```sql
-- 015_department_admissions_add_superscreen.sql
-- 新增超篩欄位與結果類型欄位
ALTER TABLE department_admissions
  ADD COLUMN IF NOT EXISTS admission_result_type TEXT CHECK (admission_result_type IN ('aggregate','individual')),
  ADD COLUMN IF NOT EXISTS superscreen_marker TEXT CHECK (superscreen_marker IN ('*','--')),
  ADD COLUMN IF NOT EXISTS superscreen_subjects TEXT;

CREATE INDEX IF NOT EXISTS idx_dept_adm_result_type ON department_admissions (admission_result_type);
```

---

### 步驟 08: historical_results 新增欄位 (修改 M3)

```sql
-- 016_historical_results_add_result_fields.sql
-- 新增結果類型欄位，與 historical_admission_results 相容
ALTER TABLE historical_results
  ADD COLUMN IF NOT EXISTS admission_result_type TEXT CHECK (admission_result_type IN ('aggregate','individual')),
  ADD COLUMN IF NOT EXISTS result_year INTEGER CHECK (result_year BETWEEN 100 AND 200),
  ADD COLUMN IF NOT EXISTS result_source TEXT;

CREATE INDEX IF NOT EXISTS idx_hist_result_type ON historical_results (admission_result_type);
```

---

## 3. 遷移執行順序與依賴

| 順序 | 遷移檔案 | 依賴 | 說明 |
|------|---------|------|------|
| 01 | 009_department_year_identity.sql | 無 | 新增表，無依賴 |
| 02 | 010_departments_add_academic_year.sql | 無 | 僅 ADD COLUMN |
| 03 | 011_historical_source_evidence.sql | 無 | 新增表，無依賴 |
| 04 | 012_historical_source_evidence_link.sql | 011 | 依賴 historical_source_evidence |
| 05 | 013_historical_field_completeness.sql | 無 | 新增表，無依賴 |
| 06 | 014_historical_admission_results.sql | 無 (data_sources 已存在) | 新增表，FK → data_sources |
| 07 | 015_department_admissions_add_superscreen.sql | 無 | 僅 ADD COLUMN |
| 08 | 016_historical_results_add_result_fields.sql | 無 | 僅 ADD COLUMN |

**總計：8 個遷移檔案，無不可逆變更，可重複部署。**

---

## 4. 遷移前後驗收 SQL (本機，禁止連 Neon)

### 4.1 遷移前驗收 (baseline)

```sql
-- 記錄遷移前表筆數
SELECT 'schools' as table_name, COUNT(*) as cnt FROM schools
UNION ALL SELECT 'departments', COUNT(*) FROM departments
UNION ALL SELECT 'department_admissions', COUNT(*) FROM department_admissions
UNION ALL SELECT 'historical_results', COUNT(*) FROM historical_results
UNION ALL SELECT 'data_sources', COUNT(*) FROM data_sources
ORDER BY table_name;

-- 記錄 115 年資料筆數 (必須保持不變)
SELECT 'dept_adm_115' as check_item, COUNT(*) as cnt FROM department_admissions WHERE year = 115;
SELECT 'historical_results_115' as check_item, COUNT(*) FROM historical_results WHERE year = 115;
```

### 4.2 遷移後驗收 (post-migration)

```sql
-- 確認新表存在
SELECT table_name FROM information_schema.tables 
WHERE table_schema = 'public' 
  AND table_name IN ('department_year_identity','historical_source_evidence','historical_source_evidence_link','historical_field_completeness','historical_admission_results')
ORDER BY table_name;

-- 確認新欄位存在
SELECT table_name, column_name FROM information_schema.columns 
WHERE table_schema = 'public' 
  AND (table_name = 'departments' AND column_name = 'academic_year'
    OR table_name = 'department_admissions' AND column_name IN ('admission_result_type','superscreen_marker','superscreen_subjects')
    OR table_name = 'historical_results' AND column_name IN ('admission_result_type','result_year','result_source'))
ORDER BY table_name, column_name;

-- 確認 115 年資料未變
SELECT 'dept_adm_115' as check_item, COUNT(*) as cnt FROM department_admissions WHERE year = 115;
-- 預期：與遷移前相同 (2,207 筆)

-- 確認無孤兒資料
SELECT 'orphan_depts' as check_item, COUNT(*) FROM departments d LEFT JOIN schools s ON d.school_id = s.id WHERE s.id IS NULL;
SELECT 'orphan_dyi' as check_item, COUNT(*) FROM department_year_identity d LEFT JOIN departments d2 ON d.department_id = d2.id WHERE d2.id IS NULL;
-- 預期：0

-- 確認唯一鍵無違反
SELECT 'dup_dyi' as check_item, COUNT(*) FROM (
  SELECT department_id, academic_year, department_code_year, COUNT(*) as cnt
  FROM department_year_identity
  GROUP BY department_id, academic_year, department_code_year
  HAVING COUNT(*) > 1
) t;
-- 預期：0
```

---

## 5. 回滾計畫

| 步驟 | 回滾操作 | 說明 |
|------|---------|------|
| 01-03, 05-06 | `DROP TABLE IF EXISTS ...` | 新增表，可安全刪除 (若無資料) |
| 02, 07-08 | 無自動回滾 | ALTER TABLE ADD COLUMN 無簡單回滾，需手動處理，但不影響現有資料 |
| 所有步驟 | 禁止執行 DROP/DELETE 對現有表 | 保留現有資料，僅新增表與欄位 |

**重要**：因本階段禁止執行任何 Neon 寫入，回滾計畫僅供未來參考。實際執行前需完整備份。

---

## 6. 風險評估

| 風險 | 機率 | 影響 | 緩和措施 |
|------|------|------|---------|
| 現有查詢受影響 | 低 | 中 | 僅 ADD COLUMN，不修改現有欄位；UNIQUE 約束僅新增表 |
| 資料重複匯入 | 中 | 低 | 使用 ON CONFLICT DO NOTHING / DO UPDATE |
| 115 年資料受影響 | 低 | 嚴重 | 僅操作 111-114 年資料，115 年完全隔離；遷移後驗收需確認 115 年筆數不變 |
| 外鍵違反 | 中 | 中 | 先匯入主表 (schools/departments)，再匯入子表 |
| 部門身份錯誤映射 | 中 | 中 | department_year_identity 身份需人工確認，identity_confidence 低於閾值標記 manual_review |

---

## 7. 執行前檢查清單

- [ ] Neon 連線正常 (唯讀)
- [ ] 115 年資料備份確認
- [ ] 現有 schema 備份確認
- [ ] 所有 SQL 已在本機測試
- [ ] 使用者授權確認
- [ ] 回滾計畫準備就緒
- [ ] 115 年資料筆數記錄 (遷移前後對比)

---

## 8. 遷移後驗收標準

- [ ] historical_field_completeness 表有資料 (或可插入)
- [ ] historical_source_evidence 表有資料 (或可插入)
- [ ] historical_admission_results 表結構正確
- [ ] departments 表有 academic_year 欄位
- [ ] department_admissions 表有 superscreen 欄位
- [ ] historical_results 表有 result_type 欄位
- [ ] 115 年 department_admissions 筆數不變 (2,207 筆)
- [ ] 無孤兒資料 (所有 FK 指向有效記錄)
- [ ] 唯一鍵無違反
