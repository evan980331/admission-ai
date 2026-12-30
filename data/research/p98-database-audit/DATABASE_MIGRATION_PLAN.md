# DATABASE_MIGRATION_PLAN.md

# P9.8 資料庫遷移計畫 (僅供審查，禁止執行)

> 階段：P9.8 歷史資料庫全面架構稽核與資料模型重整規劃
> 生成時間：2026-11-04
> 執行狀態：**禁止執行任何 Neon 寫入**
> 本文件僅產生本機 SQL，供未來審查與授權後執行

---

## 1. 遷移原則

| 原則 | 說明 |
|------|------|
| 零破壞性變更 | 所有變更使用 `ADD COLUMN IF NOT EXISTS`、`CREATE TABLE IF NOT EXISTS`，不執行 DROP/ALTER 現有欄位 |
| 零資料刪除 | 不刪除任何現有資料列 |
| 向下相容 | 現有查詢與應用程式繼續運作，不需要修改 |
| 年度隔離 | 111-114 年歷史資料與 115 年資料分開管理，不互相影響 |
| 可重複部署 | 同一份 SQL 可重複執行，不產生副作用 |

---

## 2. 遷移步驟 (依序)

### 步驟 1: 建立 historical_field_completeness 表

```sql
-- 009_historical_field_completeness.sql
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
CREATE INDEX IF NOT EXISTS idx_hfc_status ON historical_field_completeness (field_status);
CREATE INDEX IF NOT EXISTS idx_hfc_unique ON historical_field_completeness (admission_year, school_code, department_code, program_type, field_name);
```

### 步驟 2: 建立 historical_source_evidence 表

```sql
-- 010_historical_source_evidence.sql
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
  ocr_confidence  NUMERIC,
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
CREATE INDEX IF NOT EXISTS idx_hse_hash ON historical_source_evidence (source_hash);
CREATE INDEX IF NOT EXISTS idx_hse_field ON historical_source_evidence (admission_year, school_code, department_code, field_name);
```

### 步驟 3: 建立 historical_admission_results 表

```sql
-- 011_historical_admission_results.sql
CREATE TABLE IF NOT EXISTS historical_admission_results (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_year     INTEGER NOT NULL CHECK (admission_year BETWEEN 100 AND 200),
  school_code        TEXT NOT NULL,
  department_code    TEXT NOT NULL,
  program_type       TEXT NOT NULL,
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
  -- 來源與類型
  source_id          UUID REFERENCES data_sources(id) ON DELETE SET NULL,
  result_type        TEXT NOT NULL CHECK (result_type IN ('aggregate','individual')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (admission_year, school_code, department_code, program_type, result_type)
);
CREATE INDEX IF NOT EXISTS idx_har_year ON historical_admission_results (admission_year);
CREATE INDEX IF NOT EXISTS idx_har_school ON historical_admission_results (school_code);
CREATE INDEX IF NOT EXISTS idx_har_type ON historical_admission_results (result_type);
```

### 步驟 4: departments 新增 academic_year 欄位

```sql
-- 012_departments_add_year.sql
ALTER TABLE departments
  ADD COLUMN IF NOT EXISTS academic_year INTEGER CHECK (academic_year BETWEEN 100 AND 200);
-- 現有資料的 academic_year 保持 NULL (表示跨年度主檔)
-- 新資料可設定具體年度
```

### 步驟 5: department_admissions 新增 superscreen 欄位

```sql
-- 013_department_admissions_add_superscreen.sql
ALTER TABLE department_admissions
  ADD COLUMN IF NOT EXISTS admission_result_type TEXT CHECK (admission_result_type IN ('aggregate','individual')),
  ADD COLUMN IF NOT EXISTS superscreen_marker TEXT CHECK (superscreen_marker IN ('*','--')),
  ADD COLUMN IF NOT EXISTS superscreen_subjects TEXT;
```

---

## 3. 歷史資料匯入計畫 (P9.7 結果 → Neon)

### 3.1 匯入候選統計

| 表 | 候選筆數 | 說明 |
|----|---------|------|
| department_admissions | 2,278 | 2,323 筆中 2,278 筆 mapped，11 筆 unresolved |
| screening_subject_rules | 2,323 | 每筆系所最多 7 個檢定科目 |
| historical_field_completeness | ~16,000 | 2,323 筆 × 約 7 個欄位 |
| historical_source_evidence | ~16,000 | 同上 |
| historical_admission_results | 0 | 照片不包含錄取結果，需從官方文件補回 |

### 3.2 匯入順序 (依外鍵依賴)

1. data_sources (確保來源記錄存在)
2. schools (確保學校記錄存在)
3. departments (確保科系記錄存在)
4. admission_programs (確保管道記錄存在)
5. department_admissions (主紀錄)
6. screening_subject_rules (掛載於 admissions)
7. historical_field_completeness (獨立表)
8. historical_source_evidence (獨立表)
9. historical_admission_results (需官方文件補回)

### 3.3 匯入 SQL 樣本 (唯讀，禁止執行)

```sql
-- 範例：單筆 department_admissions 匯入 (ON CONFLICT DO NOTHING)
INSERT INTO department_admissions (year, department_id, program_id, quota, source_id)
VALUES (114, $dept_id, $program_id, $quota, $source_id)
ON CONFLICT (year, department_id, program_id) DO NOTHING;

-- 範例：historical_field_completeness UPSERT
INSERT INTO historical_field_completeness (admission_year, school_code, department_code, program_type, field_name, field_status, confidence, source_image_id, source_hash, created_at, updated_at)
VALUES (114, '001', '001012', 'application', 'quota', 'extracted', 85, '114_001', 'abc123def456', now(), now())
ON CONFLICT (admission_year, school_code, department_code, program_type, field_name)
DO UPDATE SET field_status = EXCLUDED.field_status, confidence = EXCLUDED.confidence, updated_at = now();
```

---

## 4. 回滾計畫

| 步驟 | 回滾 SQL |
|------|---------|
| 步驟 1-3 (CREATE TABLE) | `DROP TABLE IF EXISTS historical_field_completeness; DROP TABLE IF EXISTS historical_source_evidence; DROP TABLE IF EXISTS historical_admission_results;` |
| 步驟 4-5 (ALTER TABLE) | 否 (ALTER TABLE ADD COLUMN 無簡單回滾，需手動處理) |

**注意**：因本階段禁止執行任何 Neon 寫入，回滾計畫僅供未來參考。

---

## 5. 風險評估

| 風險 | 機率 | 影響 | 緩和措施 |
|------|------|------|---------|
| 現有查詢受影響 | 低 | 中 | 僅 ADD COLUMN，不修改現有欄位 |
| 資料重複匯入 | 中 | 低 | 使用 ON CONFLICT DO NOTHING / DO UPDATE |
| 115 年資料受影響 | 低 | 嚴重 | 僅操作 111-114 年資料，115 年完全隔離 |
| 外鍵違反 | 中 | 中 | 先匯入主表 (schools/departments)，再匯入子表 |

---

## 6. 執行前檢查清單

- [ ] Neon 連線正常 (唯讀)
- [ ] 115 年資料備份確認
- [ ] 現有 schema 備份確認
- [ ] 所有 SQL 已在本機測試
- [ ] 使用者授權確認
- [ ] 回滾計畫準備就緒

---

## 7. 執行後驗收

- [ ] historical_field_completeness 表有資料
- [ ] historical_source_evidence 表有資料
- [ ] historical_admission_results 表結構正確
- [ ] departments 表有 academic_year 欄位
- [ ] department_admissions 表有 superscreen 欄位
- [ ] 115 年資料筆數不變 (2,207 筆 department_admissions)
- [ ] 無孤兒資料
