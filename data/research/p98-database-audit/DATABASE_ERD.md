# DATABASE_ERD.md

# P9.8 資料庫 ER 圖 (Entity Relationship Diagram)

> 階段：P9.8 歷史資料庫全面架構稽核與資料模型重整規劃
> 生成時間：2026-11-04
> 基於：Neon 實際 schema (35 張表)

---

## 1. ER 圖 (Mermaid 語法)

```mermaid
erDiagram
    schools ||o{ departments : "一所學校有多個科系"
    schools ||o{ "department_admissions (via dept)" : "間接關聯"
    
    departments ||o{ department_admissions : "一個科系有多個年度招生紀錄"
    departments ||o{ historical_results : "一個科系有多個年度歷史結果"
    
    admission_programs ||o{ department_admissions : "一個招生管道有多個科系紀錄"
    admission_programs ||o{ historical_results : "一個招生管道有多個年度結果"
    
    department_admissions ||o| admission_programs : "屬於一個招生管道"
    department_admissions }o--|| data_sources : "有來源 (可選)"
    department_admissions ||o{ screening_subject_rules : "有一個科系多條檢定科目規則"
    department_admissions ||o{ screening_sequences : "有一個科系多條篩選順序規則"
    department_admissions ||o{ second_stage_items : "有一個科系多個二階項目"
    department_admissions ||o{ apcs_requirements : "有一個科系多個 APCS 要求"
    department_admissions ||o{ review_requirements : "有一個科系多個審查要求"
    department_admissions ||o{ special_requirements : "有一個科系多個特殊資格"
    department_admissions ||o|| admission_schedule : "有一個時程"
    department_admissions ||o{ admission_notices : "有多條備註"
    department_admissions ||o{ tech_screening_groups : "有一個術科篩選群組 (至多1個)"
    
    screening_subject_rules }o--|| data_sources : "來源證據 (可選，未實作)"
    screening_sequences }o--|| data_sources : "來源證據 (可選，未實作)"
    second_stage_items }o--|| data_sources : "來源證據 (可選，未實作)"
    apcs_requirements }o--|| data_sources : "來源證據 (可選，未實作)"
    review_requirements }o--|| data_sources : "來源證據 (可選，未實作)"
    special_requirements }o--|| data_sources : "來源證據 (可選，未實作)"
    tech_screening_groups }o--|| data_sources : "來源證據 (可選，未實作)"
    tech_screening_items }o--|| data_sources : "來源證據 (可選，未實作)"
    
    tech_screening_groups ||o{ tech_screening_items : "一個群組有多個術科項目"
    
    data_sources ||o{ source_records : "一個來源有多個來源記錄 (P5.17，空表)"
    source_records ||o{ row_source_links : "一個來源記錄連結多個資料行 (空表)"
    
    student_profiles ||o{ student_exam_scores : "一個學生有多個考試分數"
    student_profiles ||o{ student_special_scores : "一個學生有多個特殊分數"
    student_profiles ||o{ student_region_preferences : "一個學生有多個地區偏好"
    student_profiles ||o{ student_interest_preferences : "一個學生有多個興趣偏好"
    student_profiles ||o{ student_aptitude_preferences : "一個學生有多個適性偏好"
    student_profiles ||o{ student_department_preferences : "一個學生有多個科系偏好"
    student_profiles ||o{ student_career_preferences : "一個學生有多個職涯偏好"
    
    second_stage_items ||o{ classification_evidence : "一個二階項目有多個分類證據 (空表)"
    second_stage_items ||o{ other_review_decisions : "一個二階項目有一個人工審核決策 (空表)"
    second_stage_items ||o{ backfill_audit : "一個二階項目有多個回填審計記錄 (空表)"
    
    model_versions }o--|| data_sources : "模型版本參考資料來源 (空表)"
```

---

## 2. 表群組分類

### 2.1 主檔層 (Master Layer)

| 表 | 一筆代表 | 關聯特性 |
|----|---------|---------|
| schools | 一所學校 | 跨年度，無 year 欄位，school_code UNIQUE |
| departments | 一個科系 | 跨年度，與 school_id 組成 UNIQUE，無 year 欄位 |
| admission_programs | 一個年度招生管道 | UNIQUE (year, program_type) |

### 2.2 交易層 (Transaction Layer - 115 年為主)

| 表 | 一筆代表 | 115 年筆數 | 111-114 年筆數 |
|----|---------|-----------|---------------|
| department_admissions | 年度×科系×管道招生主紀錄 | 2,207 | 1 (TEST) |
| historical_results | 年度×科系的歷史錄取統計 | 0 | 1 (TEST) |

### 2.3 細項層 (Detail Layer - 掛載於 department_admissions)

| 表 | 一筆代表 | 115 年筆數 |
|----|---------|-----------|
| screening_subject_rules | 一階檢定科目規則 | 5,965 |
| screening_sequences | 超額篩選/同分參酌規則 | 11,796 |
| second_stage_items | 二階甄試項目 | 4,231 |
| apcs_requirements | APCS 科目要求 | 387 |
| review_requirements | 審查資料項目 | 2,206 |
| special_requirements | 特殊資格限制 | 13,236 |
| tech_screening_groups | 術科篩選群組 | 65 |
| tech_screening_items | 術科篩選細項 | 170 |

### 2.4 附屬層 (Attribute Layer)

| 表 | 一筆代表 | 115 年筆數 |
|----|---------|-----------|
| admission_schedule | 招生時程 | 2,206 |
| admission_notices | 官方備註 | 6,662 |

### 2.5 來源證據層 (Evidence Layer - 全空)

| 表 | 一筆代表 | 筆數 | 狀態 |
|----|---------|------|------|
| data_sources | 資料來源登錄 | 5 | 有資料 (4 筆 official-cac-detail 重複) |
| source_records | 來源證據記錄 | 0 | **空表** |
| row_source_links | 資料行與來源連結 | 0 | **空表** |

### 2.6 審查層 (Review Layer - 全空)

| 表 | 一筆代表 | 筆數 |
|----|---------|------|
| classification_evidence | 分類證據 | 0 |
| other_review_decisions | 人工審核決策 | 0 |
| backfill_audit | 回填審計 | 0 |

### 2.7 學生層 (Student Layer - 全空)

| 表 | 筆數 |
|----|------|
| student_profiles | 0 |
| student_exam_scores | 0 |
| student_special_scores | 0 |
| student_region_preferences | 0 |
| student_interest_preferences | 0 |
| student_aptitude_preferences | 0 |
| student_department_preferences | 0 |
| student_career_preferences | 0 |

### 2.8 系統層 (System Layer)

| 表 | 筆數 |
|----|------|
| schema_migrations | 8 |
| model_versions | 0 |

---

## 3. 關鍵關係分析

### 3.1 學校 → 科系 → 招生紀錄 (主鏈)

```
schools (1:N) departments (1:N) department_admissions (1:N) {細項表}
```

- **schools.id** → **departments.school_id** (FK, RESTRICT)
- **departments.id** → **department_admissions.department_id** (FK, RESTRICT)
- **department_admissions.id** → 所有細項表 (FK, CASCADE)

**問題**：departments 無 year 欄位，無法區分同一科系在不同年度的屬性變動 (如改名、組別變更)。

### 3.2 部門招生 → 細項規則 (從鏈)

所有細項表皆透過 **admission_id** → **department_admissions.id** 關聯，使用 ON DELETE CASCADE。

**問題**：細項表無 source_id 欄位，無法進行欄位級來源追溯。source_text 僅保留原始文字，無法關聯到具體來源檔案。

### 3.3 歷史結果與招生主紀錄 (平行關係)

historical_results 與 department_admissions 皆透過 (year, department_id, program_id) 邏輯關聯，但 **無直接 FK 關聯**。

**問題**：無法直接 JOIN historical_results 與 department_admissions 取得完整的招生+結果視圖。

---

## 4. 缺失的關聯

| 欄位 | 應存在關聯 | 實際狀態 | 影響 |
|------|----------|---------|------|
| department_admissions.source_id | → data_sources.id | 有 (99.95%) | 批次層級來源，無欄位級追溯 |
| historical_results.source_id | → data_sources.id | 有 (TEST 1 筆) | 僅 1 筆歷史資料 |
| screening_subject_rules.source_id | → data_sources.id | **無** | 無法追溯倍率來源 |
| second_stage_items.source_id | → data_sources.id | **無** | 無法追溯二階項目來源 |
| departments.year | - | **無欄位** | 無法區分跨年度科系變動 |
| historical_data_quality | - | **無表** | 無欄位級完整度追蹤 |

---

## 5. 視圖與觸發程序

- **視圖**：0 個
- **觸發程序**：0 個
- **列舉型別**：0 個 (全部使用 CHECK 限制)

**影響**：無預先定義的彙總視圖，所有查詢需即時 JOIN。
