# PROPOSED_DATABASE_V2.md

# P9.8 建議資料庫 V2 架構

> 階段：P9.8 歷史資料庫全面架構稽核與資料模型重整規劃
> 生成時間：2026-11-04
> 狀態：設計建議 (不執行任何 migration)

---

## 1. 現有架構問題總結

| 問題 | 說明 | 嚴重度 |
|------|------|--------|
| P1 | 歷史資料 (111-114) 未在 Neon | 嚴重 |
| P2 | source_records / row_source_links 空表 | 嚴重 |
| P3 | 無欄位級完整度追蹤表 | 嚴重 |
| P4 | screening_ratio_* 欄位荒廢 | 中 |
| P5 | departments 無 year 欄位 | 中 |
| P6 | historical_results 與 department_admissions 無直接關聯 | 中 |
| P7 | 無視圖與觸發程序 | 輕 |

---

## 2. 建議保留的表格 (不變更)

| 表 | 理由 |
|----|------|
| schools | 學校主檔，跨年度，設計合理 |
| departments | 科系主檔，但需新增 year 欄位 |
| admission_programs | 招生管道，設計合理 |
| department_admissions | 招生主紀錄，但需新增欄位 |
| screening_subject_rules | 一階檢定規則，設計合理 |
| screening_sequences | 超額篩選/同分參酌，設計合理 |
| second_stage_items | 二階甄試項目，設計合理 |
| apcs_requirements | APCS 要求，設計合理 |
| review_requirements | 審查要求，設計合理 |
| special_requirements | 特殊資格，設計合理 |
| tech_screening_groups/items | 術科篩選，設計合理 |
| admission_schedule | 招生時程，設計合理 |
| admission_notices | 官方備註，設計合理 |
| data_sources | 資料來源登錄，設計合理 |
| data_import_runs | 匯入記錄，設計合理 |
| schema_migrations | 遷移記錄，設計合理 |
| 學生偏好表 (8 張) | 學生偏好域，設計合理 |

---

## 3. 建議新增的表格

### 3.1 historical_results 增強 (修改現有表)

現有 `historical_results` 僅有 1 筆 TEST 資料，需要保留並擴充：

| 新增欄位 | 型別 | 說明 |
|---------|------|------|
| admission_result_type | TEXT | aggregate/individual (區分彙總統計 vs 個別結果) |
| result_year | INTEGER | 結果年度 (與 year 冗餘，為查詢方便) |
| result_source | TEXT | 資料來源 |

### 3.2 historical_field_completeness (新增)

欄位級完整度追蹤表 (詳見 FIELD_COMPLETENESS_SPEC.md)。

### 3.3 historical_source_evidence (新增，整合 source_records + row_source_links)

將 source_records 和 row_source_links 合併為一張更實用的表：

```sql
CREATE TABLE IF NOT EXISTS historical_source_evidence (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_year  INTEGER NOT NULL,
  school_code     TEXT NOT NULL,
  department_code TEXT NOT NULL,
  field_name      TEXT NOT NULL,
  source_image_id TEXT NOT NULL,        -- 如 114_001
  source_hash     TEXT NOT NULL,        -- 圖片 SHA-256
  source_type     TEXT NOT NULL CHECK ('photo','official_doc','university_doc'),
  source_url      TEXT,
  page_number     INTEGER,
  bbox_x          INTEGER,
  bbox_y          INTEGER,
  bbox_width      INTEGER,
  bbox_height     INTEGER,
  ocr_confidence  NUMERIC,
  extraction_method TEXT,
  original_text   TEXT,                 -- OCR 原始文字
  standardized_value TEXT,              -- 標準化後的值
  field_status    TEXT NOT NULL CHECK ('verified','extracted','missing_source','not_collected','ocr_failed','manual_review','not_applicable','unknown'),
  verified_by     TEXT,
  verified_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (admission_year, school_code, department_code, field_name, source_image_id)
);
```

### 3.4 historical_admission_results (新增，區分規則與結果)

將「招生規則」與「歷史錄取結果」嚴格分開：

```sql
CREATE TABLE IF NOT EXISTS historical_admission_results (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_year     INTEGER NOT NULL,
  school_code        TEXT NOT NULL,
  department_code    TEXT NOT NULL,
  program_type       TEXT NOT NULL,
  -- 招生統計 (類別 B)
  quota              INTEGER,
  applicants_count   INTEGER,
  first_stage_pass_count INTEGER,
  second_stage_registered_count INTEGER,
  admitted_count     INTEGER,
  regular_admission_count INTEGER,
  waitlist_count     INTEGER,
  final_admission_count INTEGER,
  -- 錄取分數 (類別 D)
  minimum_admission_score TEXT,
  admission_score_distribution TEXT,
  -- 來源
  source_id          UUID REFERENCES data_sources(id),
  result_type        TEXT NOT NULL CHECK ('aggregate','individual'),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (admission_year, school_code, department_code, program_type, result_type)
);
```

**關鍵設計**：`result_type` 欄位區分「校系層級彙總統計」(aggregate) 和「個別考生層級記錄」(individual)。本系統僅處理 aggregate，嚴禁 individual (個資)。

---

## 4. 建議修改的表格

### 4.1 departments: 新增 year 欄位

現有 `departments` 無 `year` 欄位，無法區分跨年度科系變動 (改名、合併、拆分)。

```sql
-- 建議修改 (不執行)
ALTER TABLE departments ADD COLUMN IF NOT EXISTS academic_year INTEGER;
-- 然後 UNIQUE 變為 (school_id, department_code, academic_year)
```

**向下相容**：現有資料的 academic_year 設為 NULL，表示「跨年度主檔」。

### 4.2 department_admissions: 擴充欄位

現有表已有 `source_url`, `first_stage_weight`, `second_stage_weight` (004 遷移新增)，建議再新增：

```sql
-- 建議修改 (不執行)
ALTER TABLE department_admissions 
  ADD COLUMN IF NOT EXISTS admission_result_type TEXT CHECK ('aggregate','individual'),
  ADD COLUMN IF NOT EXISTS superscreen_marker TEXT CHECK ('*','--'),
  ADD COLUMN IF NOT EXISTS superscreen_subjects TEXT;
```

---

## 5. 資料模型 V2 ER 圖 (概念)

```mermaid
erDiagram
    schools ||o{ departments : "學校-科系"
    departments ||o{ department_admissions : "科系-年度招生"
    admission_programs ||o{ department_admissions : "管道-年度招生"
    department_admissions ||o{ historical_field_completeness : "招生-欄位完整度"
    department_admissions ||o{ historical_source_evidence : "招生-來源證據"
    department_admissions ||o{ screening_subject_rules : "招生-檢定規則"
    department_admissions ||o{ second_stage_items : "招生-二階項目"
    department_admissions ||o{ screening_sequences : "招生-篩選順序"
    department_admissions ||o{ historical_admission_results : "招生-錄取結果"
    data_sources ||o{ historical_source_evidence : "來源-證據"
    
    historical_field_completeness }o--|| data_sources : "完整度-來源"
    
    %% 新增表 (虛線)
    historical_admission_results ..|> data_sources : "錄取結果-來源"
```

---

## 6. 向下相容方案

| 變更 | 向下相容措施 |
|------|------------|
| departments 新增 year 欄位 | 現有資料 year = NULL，查詢時 WHERE year IS NULL OR year = ? |
| historical_admission_results 新表 | 不影響現有表，僅新增 |
| historical_field_completeness 新表 | 不影響現有表，僅新增 |
| historical_source_evidence 新表 | 不影響現有表，僅新增 |
| department_admissions 新增欄位 | ADD COLUMN IF NOT EXISTS，不影響現有資料 |

**原則**：所有 schema 變更皆使用 `ADD COLUMN IF NOT EXISTS` 或 `CREATE TABLE IF NOT EXISTS`，不執行 DROP/ALTER 現有欄位，不刪除現有資料。

---

## 7. 索引建議

| 表 | 索引 | 說明 |
|----|------|------|
| historical_field_completeness | (admission_year, school_code, department_code, field_name) | 唯一鍵，支援快速查詢 |
| historical_field_completeness | (field_status) | 支援缺漏欄位自動找出 |
| historical_source_evidence | (admission_year, school_code, department_code, field_name) | 支援來源追溯 |
| historical_source_evidence | (source_hash) | 支援圖片去重 |
| historical_admission_results | (admission_year, school_code, department_code, result_type) | 支援錄取結果查詢 |
| departments | (school_id, department_code, academic_year) | 支援跨年度科系查詢 |

---

## 8. 實作優先級

| 優先級 | 項目 | 說明 |
|--------|------|------|
| P0 | 建立 historical_field_completeness 表 | 支援欄位級完整度管理 |
| P1 | 建立 historical_source_evidence 表 | 支援欄位級來源追溯 |
| P2 | 建立 historical_admission_results 表 | 區分規則與結果 |
| P3 | departments 新增 year 欄位 | 支援跨年度科系變動 |
| P4 | department_admissions 新增 superscreen 欄位 | 儲存超篩標記和科目 |
