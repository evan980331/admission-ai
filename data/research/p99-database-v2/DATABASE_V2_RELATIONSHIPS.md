# DATABASE_V2_RELATIONSHIPS.md

# 資料庫 V2 關係設計

> 階段：P9.9 歷史資料庫 V2 架構定稿、正規化與遷移設計
> 生成時間：2026-11-04
> 基於：Neon 實際 schema (35 張表) + P9.8 關係稽核 + P9.9 最終設計

---

## 1. 主外鍵關係完整表

| 子表 | 子欄位 | 父表 | 父欄位 | ON DELETE | 唯一鍵 | 說明 |
|------|--------|------|--------|-----------|--------|------|
| departments | school_id | schools | id | RESTRICT | (school_id, department_code, academic_year) | 所屬學校 |
| department_year_identity | department_id | departments | id | RESTRICT | (department_id, academic_year, department_code_year) | 穩定科系身份 |
| admission_programs | - | - | - | - | (year, program_type) | 招生管道 |
| department_admissions | department_identity_id | department_year_identity | id | RESTRICT | (year, department_identity_id, program_id) | 年度科系身份 |
| department_admissions | program_id | admission_programs | id | RESTRICT | (year, department_identity_id, program_id) | 招生管道 |
| department_admissions | source_id | data_sources | id | SET NULL | (year, department_identity_id, program_id) | 批次來源 (99.95% 有值) |
| screening_subject_rules | admission_id | department_admissions | id | CASCADE | (admission_id, subject) | 一階檢定科目規則 |
| screening_sequences | admission_id | department_admissions | id | CASCADE | (admission_id, kind, position) | 超額篩選/同分參酌 |
| second_stage_items | admission_id | department_admissions | id | CASCADE | (admission_id, position) | 二階甄試項目 |
| apcs_requirements | admission_id | department_admissions | id | CASCADE | (admission_id, position) | APCS 科目要求 |
| review_requirements | admission_id | department_admissions | id | CASCADE | (admission_id, position) | 審查資料項目 |
| special_requirements | admission_id | department_admissions | id | CASCADE | (admission_id, kind) | 特殊資格限制 |
| admission_schedule | admission_id | department_admissions | id | CASCADE | admission_id | 招生時程 (1:1) |
| admission_notices | admission_id | department_admissions | id | CASCADE | (admission_id, position) | 官方備註 |
| tech_screening_groups | admission_id | department_admissions | id | CASCADE | admission_id | 術科篩選群組 (1:1) |
| tech_screening_items | group_id | tech_screening_groups | id | CASCADE | (group_id, position) | 術科篩選細項 |
| tech_screening_items | admission_id | department_admissions | id | CASCADE | (group_id, position) | 術科篩選細項 (反向) |
| historical_source_evidence_link | evidence_id | historical_source_evidence | id | CASCADE | (evidence_id, table_name, row_id, field_name) | 來源證據 |
| historical_source_evidence_link | table_name, row_id, field_name | 目標表 | 目標主鍵 | - | (evidence_id, table_name, row_id, field_name) | 欄位級連結 |
| historical_results | department_id | departments | id | RESTRICT | (year, department_id, program_id) | 歷史結果 (舊相容) |
| historical_results | program_id | admission_programs | id | RESTRICT | (year, department_id, program_id) | 歷史結果 (舊相容) |
| historical_results | source_id | data_sources | id | SET NULL | (year, department_id, program_id) | 歷史結果來源 (TEST 1 筆) |
| classification_evidence | item_id | second_stage_items | id | CASCADE | (item_id, rule_version) | 分類證據 (空表) |
| other_review_decisions | item_id | second_stage_items | id | CASCADE | item_id | 人工審核決策 (空表) |
| backfill_audit | admission_item_id | second_stage_items | id | CASCADE | - | 回填審計 (空表) |

---

## 2. 表與表之間如何關聯 (業務路徑)

### 2.1 主鏈：學校 → 穩定科系 → 年度科系身份 → 招生紀錄

```
schools ──(1:N)── departments ──(1:N)── department_year_identity ──(1:N)── department_admissions ──(1:N)── {細項規則表}
```

- **schools.id** → **departments.school_id** (FK, RESTRICT)：一所學校有多個穩定科系
- **departments.id** → **department_year_identity.department_id** (FK, RESTRICT)：一個穩定科系有多個年度身份 (支援更名/合併/拆分)
- **department_year_identity.id** → **department_admissions.department_identity_id** (FK, RESTRICT)：一個年度科系身份有多個年度招生紀錄
- **department_admissions.id** → 所有細項表 (FK, CASCADE)：一個招生主紀錄有多條檢定規則、二階項目等

**改進**：P9.8 中 departments 直接關聯 department_admissions，無法區分跨年度科系變動。P9.9 引入 department_year_identity 中間層，明確處理更名、合併、拆分。

---

### 2.2 來源證據鏈：證據 → 資料行 (欄位級)

```
historical_source_evidence ──(1:N)── historical_source_evidence_link ──(N:1)── {目標表}
```

- **historical_source_evidence.id** → **historical_source_evidence_link.evidence_id** (FK, CASCADE)
- **historical_source_evidence_link.table_name + row_id + field_name** → 目標表的特定欄位或整行

**關鍵設計**：
- 不僅綁定整筆 department_admissions，能追溯到具體欄位、頁碼、區域 (bbox_x/y/width/height)、SHA-256
- 同一欄位可有多個來源證據，支援來源衝突記錄
- 原始 OCR 結果 (original_text) 永不被人工修正覆蓋；標準化值 (standardized_value) 分開儲存

---

### 2.3 欄位級完整度關聯

```
department_admissions ──(1:N)── historical_field_completeness
historical_source_evidence ──(1:N)── historical_field_completeness
```

- 透過 (admission_year, school_code, department_code, program_type, field_name) 邏輯關聯
- 支援自動計算每個欄位的完整度狀態 (8 種狀態)

---

### 2.4 歷史錄取結果關聯

```
department_year_identity ──(1:N)── historical_admission_results
data_sources ──(1:N)── historical_admission_results
```

- 透過 (admission_year, school_code, department_code, program_type, result_type) 邏輯關聯
- **result_type** 區分 'aggregate' (校系層級彙總統計) / 'individual' (個別考生層級記錄，嚴禁)
- historical_admission_results 與 department_admissions **無直接 FK**，透過業務鍵邏輯關聯，避免跨年度錯誤合併

---

### 2.5 舊表相容關係 (historical_results)

historical_results 保留既有結構，與 department_admissions 透過 (year, department_id, program_id) 邏輯關聯，無直接 FK。新增 3 欄位 (admission_result_type, result_year, result_source) 後，可逐步遷移至 historical_admission_results。

---

## 3. 唯一鍵設計 (防止重複與錯誤合併)

| 表 | 唯一鍵 | 防止的問題 |
|----|--------|-----------|
| schools | school_code | 重複學校代碼 |
| departments | (school_id, department_code, academic_year) | 同一學校同一科系不同年度重複 |
| department_year_identity | (department_id, academic_year, department_code_year) | 同一科系同一年度多筆身份 |
| admission_programs | (year, program_type) | 同一年度同一管道重複 |
| department_admissions | (year, department_identity_id, program_id) | 同一年度同一科系同一管道重複 (組別/管道不可錯誤合併) |
| screening_subject_rules | (admission_id, subject) | 同一科系同一科目重複檢定規則 |
| screening_sequences | (admission_id, kind, position) | 同一規則類型同一順序重複 |
| second_stage_items | (admission_id, position) | 同一二階項目重複 |
| historical_source_evidence | (admission_year, school_code, department_code, field_name, source_image_id) | 同一欄位同一來源圖片重複證據 |
| historical_source_evidence_link | (evidence_id, table_name, row_id, field_name) | 同一證據同一資料行重複連結 |
| historical_field_completeness | (admission_year, school_code, department_code, program_type, field_name) | 同一欄位同一年度同一科系重複完整度記錄 |
| historical_admission_results | (admission_year, school_code, department_code, program_type, result_type) | 同一結果類型重複記錄 |
| historical_results | (year, department_id, program_id) | 同一年度同一科系同一管道重複 (舊相容) |

---

## 4. 資料單位明確定義

| 表 | 一筆資料代表 | 業務主鍵 | 可與哪些表合併 | 絕不可與哪些表合併 |
|----|-------------|---------|---------------|-----------------|
| schools | 一所學校 | school_code | - | departments (不同實體層級) |
| departments | 一個穩定科系識別 | (school_id, department_code) | - | department_admissions (不同年度) |
| department_year_identity | 特定年度科系身份 | (department_id, academic_year, department_code_year) | - | departments (身份 vs 穩定識別) |
| admission_programs | 一個年度招生管道 | (year, program_type) | - | department_admissions (管道 vs 紀錄) |
| department_admissions | 年度招生主紀錄 | (year, department_identity_id, program_id) | - | historical_admission_results (規則 vs 結果) |
| screening_subject_rules | 一階檢定科目規則 | (admission_id, subject) | - | second_stage_items (一階 vs 二階) |
| second_stage_items | 二階甄試項目 | (admission_id, position) | - | screening_subject_rules (二階 vs 一階) |
| historical_source_evidence | 欄位級來源證據 | (year, school, dept, field, image_id) | - | historical_field_completeness (證據 vs 狀態) |
| historical_field_completeness | 欄位級完整度狀態 | (year, school, dept, program, field) | - | historical_source_evidence (狀態 vs 證據) |
| historical_admission_results | 歷史錄取結果 | (year, school, dept, program, result_type) | - | department_admissions (結果 vs 規則) |

---

## 5. 與 P9.8 關係稽核的差異

| 問題 | P9.8 發現 | P9.9 解決方案 |
|------|----------|------------|
| departments 無 year 欄位，無法區分跨年度科系變動 | 部門無年度屬性 | 新增 department_year_identity 表，department_id + academic_year + department_code_year |
| screening_subject_rules 無 source_id，無法欄位級來源追溯 | 細項表無來源欄位 | 新增 historical_source_evidence + historical_source_evidence_link，支援欄位級連結 |
| historical_results 與 department_admissions 無直接 FK | 無法直接 JOIN | historical_admission_results 與 department_admissions 分離，透過業務鍵邏輯關聯，避免跨年度錯誤合併 |
| source_records / row_source_links 空表 | 來源證據鏈未實作 | 保留空表不刪除，新增 historical_source_evidence + link 承擔職能 |
| 無欄位級完整度追蹤 | 無 historical_data_quality 實作 | 新增 historical_field_completeness，8 種狀態，自動計算 |

---

## 6. 正規化方式說明 (為什麼採用此設計)

| 正規化層級 | 實作內容 | 效益 |
|-----------|---------|------|
| 1NF | 所有欄位原子值，無重複群組 | 消除重複資料，每個欄位單一值 |
| 2NF | 非主鍵欄位完全依賴整個主鍵 | department_year_identity 將年度科系屬性從 departments 分離 |
| 3NF | 非主鍵欄位不依賴其他非主鍵欄位 | historical_source_evidence 將來源資訊從資料行分離 |
| BCNF | 每個決定因子都是候選鍵 | department_year_identity 的 (department_id, academic_year) 決定 department_code_year，避免傳遞依賴 |

**關鍵正規化決策**：
1. **department_year_identity 從 departments 分離**：departments 作為穩定身份 (cross-year master)，department_year_identity 處理年度屬性 (更名/合併/拆分)，避免傳遞依賴。
2. **historical_admission_results 從 department_admissions 分離**：招生規則 (規則層) 與 歷史錄取結果 (結果層) 嚴格分離，避免語義混淆。
3. **historical_source_evidence 從細項規則表分離**：來源證據與業務資料分離，支援欄位級追溯，同一欄位可有多個來源。
4. **historical_field_completeness 獨立表**：完整度狀態與業務資料分離，支援自動計算與驗收門檻，不影響查詢效能。

---

## 7. 索引建議 (V2)

| 表 | 索引欄位 | 類型 | 說明 |
|----|---------|------|------|
| department_year_identity | (department_id, academic_year) | B-tree | 支援跨年度科系查詢 |
| department_year_identity | (school_code, academic_year, department_code_year) | B-tree | 支援按年度查找科系 |
| department_admissions | (year, department_identity_id) | B-tree | 支援年度×科系查詢 |
| department_admissions | (year, program_type) | B-tree | 支援年度×管道查詢 |
| historical_source_evidence | (admission_year, school_code, department_code, field_name) | B-tree | 支援欄位級來源追溯 |
| historical_source_evidence | (source_hash) | B-tree | 支援圖片去重 |
| historical_field_completeness | (admission_year, school_code, department_code, field_name) | B-tree | 支援完整度查詢 |
| historical_field_completeness | (field_status) | B-tree | 支援缺漏欄位自動找出 |
| historical_admission_results | (admission_year, school_code, department_code, result_type) | B-tree | 支援錄取結果查詢 |
| historical_admission_results | (result_type) | B-tree | 支援 aggregate/individual 區分查詢 |
| screening_subject_rules | (admission_id, subject) | Unique | 防止同一科目重複規則 |
| second_stage_items | (admission_id, position) | Unique | 防止同一項目重複 |

---

## 8. 結論

V2 關係設計在 P9.8 基礎上：
1. **引入 department_year_identity 中間層**：明確處理跨年度科系更名、合併、拆分
2. **建立欄位級來源證據鏈**：historical_source_evidence + link，支援追溯到具體欄位、頁碼、區域、SHA-256
3. **建立欄位級完整度表**：historical_field_completeness，8 種狀態，自動計算
4. **嚴格分離規則與結果**：historical_admission_results 與 department_admissions 分離，result_type 區分 aggregate/individual
5. **保留向下相容**：所有現有表不刪除，僅 ADD COLUMN / CREATE TABLE IF NOT EXISTS
