# DATABASE_V2_ERD.md

# 資料庫 V2 ER 圖

> 階段：P9.9 歷史資料庫 V2 架構定稿、正規化與遷移設計
> 生成時間：2026-11-04
> 基於：Neon 實際 schema (35 張表) + P9.8 建議 + P9.9 最終設計

---

## 1. ER 圖 (Mermaid 語法)

```mermaid
erDiagram
    %% ========== 主檔層 ==========
    schools ||o{ departments : "一所學校有多個穩定科系"
    schools ||o{ department_year_identity : "一所學校有多個年度科系身份"
    
    departments ||o{ department_year_identity : "一個穩定科系有多個年度身份"
    departments ||o{ historical_results (舊) : "一個科系有多個歷史結果"
    
    %% ========== 招生主紀錄層 ==========
    admission_programs ||o{ department_admissions : "一個招生管道有多個年度招生紀錄"
    department_year_identity ||o{ department_admissions : "一個年度科系身份有多個招生紀錄"
    
    department_admissions ||o| admission_programs : "屬於一個招生管道"
    department_admissions ||o| department_year_identity : "屬於一個年度科系身份"
    department_admissions }o--|| data_sources : "有批次來源 (可選)"
    
    %% ========== 細項規則層 (掛載於 department_admissions) ==========
    department_admissions ||o{ screening_subject_rules : "一階檢定科目規則 (多筆)"
    department_admissions ||o{ screening_sequences : "超額篩選/同分參酌規則 (多筆)"
    department_admissions ||o{ second_stage_items : "二階甄試項目 (多筆)"
    department_admissions ||o{ apcs_requirements : "APCS 科目要求 (多筆)"
    department_admissions ||o{ review_requirements : "審查資料項目 (多筆)"
    department_admissions ||o{ special_requirements : "特殊資格限制 (多筆)"
    department_admissions ||o|| admission_schedule : "招生時程 (至多1個)"
    department_admissions ||o{ admission_notices : "官方備註 (多條)"
    department_admissions ||o{ tech_screening_groups : "術科篩選群組 (至多1個)"
    
    %% ========== 來源證據層 (新增) ==========
    data_sources ||o{ historical_source_evidence : "一個來源有多個欄位證據"
    historical_source_evidence ||o{ historical_source_evidence_link : "一個證據連結多個資料行"
    
    historical_source_evidence_link }o--|| department_admissions : "連結招生主紀錄 (可選)"
    historical_source_evidence_link }o--|| screening_subject_rules : "連結檢定規則 (可選)"
    historical_source_evidence_link }o--|| second_stage_items : "連結二階項目 (可選)"
    historical_source_evidence_link }o--|| screening_sequences : "連結篩選順序 (可選)"
    historical_source_evidence_link }o--|| apcs_requirements : "連結 APCS 要求 (可選)"
    historical_source_evidence_link }o--|| review_requirements : "連結審查要求 (可選)"
    historical_source_evidence_link }o--|| special_requirements : "連結特殊資格 (可選)"
    historical_source_evidence_link }o--|| tech_screening_items : "連結術科細項 (可選)"
    historical_source_evidence_link }o--|| historical_admission_results : "連結錄取結果 (可選)"
    
    %% ========== 欄位級完整度層 (新增) ==========
    department_admissions }o--|| historical_field_completeness : "一個招生紀錄有多個欄位完整度"
    historical_source_evidence }o--|| historical_field_completeness : "一個證據支撐多個完整度記錄"
    
    %% ========== 歷史錄取結果層 (新增) ==========
    department_year_identity }o--|| historical_admission_results : "一個年度科系身份有多個錄取結果"
    data_sources ||o{ historical_admission_results : "一個來源有多個錄取結果"
    
    %% ========== 現有審查/學生層 (保留) ==========
    second_stage_items ||o{ classification_evidence : "二階項目分類證據 (空表)"
    second_stage_items ||o{ other_review_decisions : "二階項目人工審核 (空表)"
    second_stage_items ||o{ backfill_audit : "二階項目回填審計 (空表)"
    
    student_profiles ||o{ student_exam_scores : "學生考試分數 (空表)"
    student_profiles ||o{ student_special_scores : "學生特殊分數 (空表)"
    student_profiles ||o{ student_region_preferences : "地區偏好 (空表)"
    student_profiles ||o{ student_interest_preferences : "興趣偏好 (空表)"
    student_profiles ||o{ student_aptitude_preferences : "適性偏好 (空表)"
    student_profiles ||o{ student_department_preferences : "科系偏好 (空表)"
    student_profiles ||o{ student_career_preferences : "職涯偏好 (空表)"
    
    %% ========== 系統層 ==========
    model_versions }o--|| data_sources : "模型版本參考來源 (空表)"
```

---

## 2. 表群組分類 (V2)

### 2.1 主檔層 (Master Layer) - 3 張

| 表 | 一筆資料代表 | 關聯特性 |
|----|-------------|---------|
| schools | 一所學校 | 跨年度，無 year 欄位，school_code UNIQUE |
| departments | 一個穩定科系識別 | school_id + department_code，可跨年度 (academic_year NULL = 跨年度主檔) |
| department_year_identity | 特定年度科系身份 | department_id + academic_year + department_code_year，處理更名/合併/拆分 |
| admission_programs | 一個年度招生管道 | UNIQUE (year, program_type) |

### 2.2 交易層 (Transaction Layer) - 2 張

| 表 | 一筆資料代表 | 115 年筆數 | 111-114 年筆數 |
|----|-------------|-----------|---------------|
| department_admissions | 年度×科系身份×管道招生主紀錄 | 2,207 | 1 (TEST) |
| historical_admission_results | 年度×科系×管道×結果類型的歷史錄取統計 | 0 | 0 (需官方文件補回) |

### 2.3 細項規則層 (Detail Layer) - 8 張

| 表 | 一筆資料代表 | 115 年筆數 | 111-114 年筆數 |
|----|-------------|-----------|---------------|
| screening_subject_rules | 一階檢定科目規則 | 5,965 | 0 |
| screening_sequences | 超額篩選/同分參酌規則 | 11,796 | 0 |
| second_stage_items | 二階甄試項目 | 4,231 | 0 |
| apcs_requirements | APCS 科目要求 | 387 | 0 |
| review_requirements | 審查資料項目 | 2,206 | 0 |
| special_requirements | 特殊資格限制 | 13,236 | 0 |
| tech_screening_groups | 術科篩選群組 | 65 | 0 |
| tech_screening_items | 術科篩選細項 | 170 | 0 |

### 2.4 附屬層 (Attribute Layer) - 2 張

| 表 | 一筆資料代表 | 115 年筆數 |
|----|-------------|-----------|
| admission_schedule | 招生時程 | 2,206 |
| admission_notices | 官方備註 | 6,662 |

### 2.5 來源證據層 (Evidence Layer) - 2 張 (新增)

| 表 | 一筆資料代表 | 預估筆數 (111-114) |
|----|-------------|-------------------|
| historical_source_evidence | 欄位級來源證據 (來源文件、頁碼、區域、SHA-256) | ~16,000 |
| historical_source_evidence_link | 證據與資料行的欄位級連結 | ~16,000 |

### 2.6 欄位級完整度層 (Completeness Layer) - 1 張 (新增)

| 表 | 一筆資料代表 | 預估筆數 (111-114) |
|----|-------------|-------------------|
| historical_field_completeness | 欄位級完整度狀態 (8 種狀態) | ~16,000 |

### 2.7 歷史結果層 (Historical Layer) - 2 張

| 表 | 一筆資料代表 | 115 年筆數 | 111-114 年筆數 |
|----|-------------|-----------|---------------|
| historical_results | 歷史錄取統計 (舊表相容) | 0 | 1 (TEST) |
| historical_admission_results | 歷史錄取結果 (aggregate vs individual 嚴格分離) | 0 | 0 |

### 2.8 審查層 (Review Layer) - 3 張 (全空)

| 表 | 一筆資料代表 | 筆數 |
|----|-------------|------|
| classification_evidence | 分類證據 | 0 |
| other_review_decisions | 人工審核決策 | 0 |
| backfill_audit | 回填審計 | 0 |

### 2.9 學生層 (Student Layer) - 8 張 (全空)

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

### 2.10 系統層 (System Layer) - 2 張

| 表 | 筆數 |
|----|------|
| schema_migrations | 8 |
| model_versions | 0 |

### 2.11 棄用層 (Deprecated Layer) - 2 張 (保留不刪除)

| 表 | 狀態 | 說明 |
|----|------|------|
| source_records | 棄用 (deprecated) | 由 historical_source_evidence 取代職能 |
| row_source_links | 棄用 (deprecated) | 由 historical_source_evidence_link 取代職能 |

---

## 3. 關鍵關係分析

### 3.1 學校 → 穩定科系 → 年度科系身份 → 招生紀錄 (主鏈)

```
schools (1:N) departments (1:N) department_year_identity (1:N) department_admissions (1:N) {細項表}
```

- **schools.id** → **departments.school_id** (FK, RESTRICT)
- **departments.id** → **department_year_identity.department_id** (FK, RESTRICT)
- **department_year_identity.id** → **department_admissions.department_identity_id** (FK, RESTRICT)
- **department_admissions.id** → 所有細項表 (FK, CASCADE)

**改進**：引入 department_year_identity 中間層，支援跨年度科系更名、合併、拆分追蹤。

---

### 3.2 來源證據 → 欄位級連結 → 資料行

```
historical_source_evidence (1:N) historical_source_evidence_link (N:1) {目標表}
```

- **historical_source_evidence.id** → **historical_source_evidence_link.evidence_id** (FK, CASCADE)
- **historical_source_evidence_link.table_name + row_id + field_name** → 目標表的特定欄位

**改進**：不僅綁定整筆 department_admissions，能追溯到具體欄位、頁碼、區域、SHA-256。

---

### 3.3 招生紀錄 → 欄位級完整度

```
department_admissions (1:N) historical_field_completeness
```

- **department_admissions.id** → **historical_field_completeness** (透過 year/school_code/department_code/program_type + field_name 邏輯關聯)

**改進**：支援欄位級完整度自動計算與驗收門檻檢查。

---

### 3.4 年度科系身份 → 歷史錄取結果

```
department_year_identity (1:N) historical_admission_results
```

- **department_year_identity.id** → **historical_admission_results** (透過 admission_year/school_code/department_code/program_type 邏輯關聯)

**改進**：historical_admission_results 與 department_admissions 分離，result_type 區分 aggregate/individual。

---

## 4. 資料單位摘要 (V2 最終)

| 表 | 一筆資料代表 | 業務主鍵 |
|----|-------------|---------|
| schools | 一所學校 | school_code |
| departments | 一個穩定科系識別 | (school_id, department_code) |
| department_year_identity | 特定年度科系身份 | (department_id, academic_year, department_code_year) |
| admission_programs | 一個年度招生管道 | (year, program_type) |
| department_admissions | 年度招生主紀錄 | (year, department_identity_id, program_id) |
| screening_subject_rules | 一階檢定科目規則 | (admission_id, subject) |
| screening_sequences | 超額篩選/同分參酌規則 | (admission_id, kind, position) |
| second_stage_items | 二階甄試項目 | (admission_id, position) |
| apcs_requirements | APCS 科目要求 | (admission_id, position) |
| review_requirements | 審查資料項目 | (admission_id, position) |
| special_requirements | 特殊資格限制 | (admission_id, kind) |
| admission_schedule | 招生時程 | admission_id |
| admission_notices | 官方備註 | (admission_id, position) |
| tech_screening_groups | 術科篩選群組 | admission_id |
| tech_screening_items | 術科篩選細項 | (group_id, position) |
| historical_source_evidence | 欄位級來源證據 | (admission_year, school_code, department_code, field_name, source_image_id) |
| historical_source_evidence_link | 證據與資料行連結 | (evidence_id, table_name, row_id, field_name) |
| historical_field_completeness | 欄位級完整度狀態 | (admission_year, school_code, department_code, program_type, field_name) |
| historical_admission_results | 歷史錄取結果 | (admission_year, school_code, department_code, program_type, result_type) |
| historical_results | 歷史錄取統計 (舊相容) | (year, department_id, program_id) |
| data_sources | 資料來源登錄 | (source_name, data_version) |

---

## 5. 與 P9.8 ER 圖的差異

| 變更 | P9.8 | P9.9 最終 | 說明 |
|------|------|----------|------|
| departments 關聯 | 直接 FK → department_admissions | 經由 department_year_identity 中間層 | 引入跨年度科系身份管理 |
| source_records + row_source_links | 合併為 1 張 | 分為 2 張 (evidence + link) | 更細緻的欄位級連結 |
| historical_admission_results | 新增 | 新增 | 一致 |
| historical_field_completeness | 新增 | 新增 | 一致 |
| 總表數 | 35 + 4 = 39 | 35 + 4 = 39 | 一致 (source_records/row_source_links 標記棄用不刪除) |
