# DATABASE_V2_IMPLEMENTATION_ORDER.md

# 資料庫 V2 實作順序

> 階段：P9.9 歷史資料庫 V2 架構定稿、正規化與遷移設計
> 生成時間：2026-11-04
> 狀態：實作順序規劃 (禁止連 Neon 執行)

---

## 1. 實作優先級總覽

| 優先級 | 項目 | 說明 | 預估工作量 |
|--------|------|------|-----------|
| P0 | 建立 historical_field_completeness 表 | 欄位級完整度追蹤，解決 P8.5-P9.7 無欄位級驗收問題 | 小 |
| P1 | 建立 historical_source_evidence + link 表 | 欄位級來源證據鏈，解決 source_records/row_source_links 空表 | 小 |
| P2 | 建立 department_year_identity 表 | 跨年度科系身份管理，解決 departments 無 year 欄位 | 小 |
| P3 | 建立 historical_admission_results 表 | 區分招生規則與歷史錄取結果 | 小 |
| P4 | departments 新增 academic_year 欄位 | 支援跨年度科系變動查詢 | 極小 |
| P5 | department_admissions 新增 superscreen 欄位 | 儲存超篩標記和科目 | 極小 |
| P6 | historical_results 新增 result 欄位 | 與 historical_admission_results 相容 | 極小 |
| P7 | 撰寫本機測試案例 | 驗證 V2 架構正確性 | 中 |
| P8 | 撰寫 Migration 前後驗收 SQL | 遷移前後資料一致性檢查 | 小 |

---

## 2. 詳細實作步驟

### Phase 1: 核心表建立 (P0-P3)

#### 步驟 1.1: 建立 department_year_identity 表

```sql
-- 009_department_year_identity.sql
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
```

**驗收**：
- 表建立成功
- UNIQUE 約束正確運作
- 索引建立成功

#### 步驟 1.2: 建立 historical_source_evidence 表

```sql
-- 011_historical_source_evidence.sql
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
-- 索引...
```

**驗收**：
- 8 種 field_status CHECK 約束正確
- original_text 與 standardized_value 分開儲存
- source_hash 支援圖片去重

#### 步驟 1.3: 建立 historical_source_evidence_link 表

```sql
-- 012_historical_source_evidence_link.sql
CREATE TABLE IF NOT EXISTS historical_source_evidence_link (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id      UUID NOT NULL REFERENCES historical_source_evidence(id) ON DELETE CASCADE,
  table_name       TEXT NOT NULL,
  row_id           UUID NOT NULL,
  field_name       TEXT NULL,
  verification_level TEXT NOT NULL,
  linked_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes            TEXT,
  UNIQUE (evidence_id, table_name, row_id, field_name)
);
```

**驗收**：
- evidence_id 外鍵 CASCADE 正確
- table_name CHECK 約束包含所有業務表
- UNIQUE 約束防止重複連結

#### 步驟 1.4: 建立 historical_field_completeness 表

```sql
-- 013_historical_field_completeness.sql
CREATE TABLE IF NOT EXISTS historical_field_completeness (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_year  INTEGER NOT NULL,
  school_code     TEXT NOT NULL,
  department_code TEXT NOT NULL,
  program_type    TEXT NOT NULL,
  field_name      TEXT NOT NULL,
  field_status    TEXT NOT NULL,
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
-- 索引...
```

**驗收**：
- 8 種 field_status CHECK 約束正確
- UNIQUE 約束防止重複完整度記錄
- confidence 分數 0-100 範圍

#### 步驟 1.5: 建立 historical_admission_results 表

```sql
-- 014_historical_admission_results.sql
CREATE TABLE IF NOT EXISTS historical_admission_results (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_year     INTEGER NOT NULL,
  school_code        TEXT NOT NULL,
  department_code    TEXT NOT NULL,
  program_type       TEXT NOT NULL,
  result_type        TEXT NOT NULL CHECK (result_type IN ('aggregate','individual')),
  quota              INTEGER CHECK (quota IS NULL OR quota >= 0),
  applicants_count   INTEGER CHECK (applicants_count IS NULL OR applicants_count >= 0),
  first_stage_pass_count INTEGER CHECK (first_stage_pass_count IS NULL OR first_stage_pass_count >= 0),
  second_stage_registered_count INTEGER CHECK (second_stage_registered_count IS NULL OR second_stage_registered_count >= 0),
  admitted_count     INTEGER CHECK (admitted_count IS NULL OR admitted_count >= 0),
  regular_admission_count INTEGER CHECK (regular_admission_count IS NULL OR regular_admission_count >= 0),
  waitlist_count     INTEGER CHECK (waitlist_count IS NULL OR waitlist_count >= 0),
  final_admission_count INTEGER CHECK (final_admission_count IS NULL OR final_admission_count >= 0),
  minimum_admission_score TEXT,
  admission_score_distribution TEXT,
  source_id          UUID REFERENCES data_sources(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (admission_year, school_code, department_code, program_type, result_type)
);
-- 索引...
```

**驗收**：
- result_type CHECK 約束正確 ('aggregate'/'individual')
- 所有人數欄位 CHECK >= 0
- UNIQUE 約束包含 result_type

---

### Phase 2: 現有表修改 (P4-P6)

#### 步驟 2.1: departments 新增 academic_year

```sql
-- 010_departments_add_academic_year.sql
ALTER TABLE departments
  ADD COLUMN IF NOT EXISTS academic_year INTEGER CHECK (academic_year BETWEEN 100 AND 200);
CREATE INDEX IF NOT EXISTS idx_departments_academic_year ON departments (academic_year);
```

**驗收**：
- 現有資料 academic_year = NULL
- 新資料可設定具體年度
- 現有查詢不受影響

#### 步驟 2.2: department_admissions 新增欄位

```sql
-- 015_department_admissions_add_superscreen.sql
ALTER TABLE department_admissions
  ADD COLUMN IF NOT EXISTS admission_result_type TEXT CHECK (admission_result_type IN ('aggregate','individual')),
  ADD COLUMN IF NOT EXISTS superscreen_marker TEXT CHECK (superscreen_marker IN ('*','--')),
  ADD COLUMN IF NOT EXISTS superscreen_subjects TEXT;
CREATE INDEX IF NOT EXISTS idx_dept_adm_result_type ON department_admissions (admission_result_type);
```

**驗收**：
- superscreen_marker 值限定為 '*' 或 '--'
- superscreen_subjects 儲存超篩科目
- 現有資料新欄位為 NULL

#### 步驟 2.3: historical_results 新增欄位

```sql
-- 016_historical_results_add_result_fields.sql
ALTER TABLE historical_results
  ADD COLUMN IF NOT EXISTS admission_result_type TEXT CHECK (admission_result_type IN ('aggregate','individual')),
  ADD COLUMN IF NOT EXISTS result_year INTEGER CHECK (result_year BETWEEN 100 AND 200),
  ADD COLUMN IF NOT EXISTS result_source TEXT;
CREATE INDEX IF NOT EXISTS idx_hist_result_type ON historical_results (admission_result_type);
```

**驗收**：
- 現有 1 筆 TEST 資料新欄位為 NULL
- 與 historical_admission_results 相容

---

### Phase 3: 測試與驗收 (P7-P8)

#### 步驟 3.1: 撰寫本機測試案例

測試覆蓋：
- 主外鍵完整性 (8 項)
- 唯一鍵驗證 (12 項)
- 年度隔離 (5 項)
- 科系跨年度識別 (6 項)
- 多招生管道 (4 項)
- 多組別 (4 項)
- 第一階段規則多筆 (5 項)
- 第二階段項目多筆 (5 項)
- 欄位完整度狀態 (8 項)
- NULL 與 0 區分 (4 項)
- 來源證據追溯 (6 項)
- 來源衝突 (3 項)
- Migration 前後一致性 (4 項)
- 115 年既有功能 (3 項)

**總計：77 項測試**

#### 步驟 3.2: 撰寫 Migration 前後驗收 SQL

**遷移前**：
- 記錄所有表筆數
- 記錄 115 年資料筆數 (基準)

**遷移後**：
- 確認新表存在
- 確認新欄位存在
- 確認 115 年資料筆數不變
- 確認無孤兒資料
- 確認唯一鍵無違反

---

## 3. 實作檢查清單

- [ ] department_year_identity 表建立並驗收
- [ ] historical_source_evidence 表建立並驗收
- [ ] historical_source_evidence_link 表建立並驗收
- [ ] historical_field_completeness 表建立並驗收
- [ ] historical_admission_results 表建立並驗收
- [ ] departments academic_year 欄位新增並驗收
- [ ] department_admissions superscreen 欄位新增並驗收
- [ ] historical_results result 欄位新增並驗收
- [ ] 本機測試案例撰寫並執行 (77 項全部通過)
- [ ] Migration 前後驗收 SQL 撰寫
- [ ] 115 年資料凍結驗證 (筆數不變)
- [ ] 向下相容性驗證 (現有查詢不受影響)

---

## 4. 實作限制

| 限制 | 說明 |
|------|------|
| 禁止 Neon 寫入 | 所有 SQL 僅供審查，禁止連 Neon 執行 |
| 禁止執行 Migration |  Migration SQL 僅供審查，不得直接執行 |
| 115 年完全凍結 | 115 年資料不得重新處理或修改 |
| 不修改原始資料 | 原始 PNG、OCR JSON、TSV、官方文件不得修改 |
| 不混淆語義 | NULL/0/未知/不適用/來源缺失不可混為一談 |
| 不混淆資料類型 | 招生規則/招生統計/考生個別資料不可混為一談 |

---

## 5. 結論

V2 架構實作採用漸進式方式，從核心表 (department_year_identity, historical_source_evidence, historical_field_completeness, historical_admission_results) 開始，逐步修改現有表 (departments, department_admissions, historical_results)，最後進行測試與驗收。所有變更皆為向下相容，115 年資料完全不受影響。
