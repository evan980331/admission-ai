# DATABASE_DATA_DICTIONARY.md

# P9.8 資料字典 — 歷史招生資料欄位定義

> 階段：P9.8 歷史資料庫全面架構稽核與資料模型重整規劃
> 生成時間：2026-11-04
> 適用範圍：111～114 年歷史招生資料 + 115 年正式資料
> 狀態：需求盤點清單 (不代表所有欄位都在同一張表)

---

## 字典使用說明

每個欄位定義包含 11 項屬性：
1. 欄位名稱 (英文)
2. 中文名稱
3. 資料型別
4. 所屬資料表
5. 一筆資料代表的單位
6. 是否必要 (Required/Optional)
7. 適用年度
8. 官方來源
9. 缺漏狀態 (verified/missing_source/not_collected/ocr_failed/manual_review/not_applicable/unknown)
10. 是否可供模型使用
11. 驗證方式

---

## A. 基本身分欄位

### A1. admission_year

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | admission_year |
| 中文名稱 | 學年度 |
| 資料型別 | INTEGER |
| 所屬資料表 | admission_programs, department_admissions, historical_results, screening_subject_rules, second_stage_items |
| 一筆資料單位 | 學年度 (ROC 年，100-200) |
| 是否必要 | Required |
| 適用年度 | 111, 112, 113, 114, 115 |
| 官方來源 | 大學入學考試中心 (CEEC) 招生簡章 |
| 缺漏狀態 | verified |
| 模型可用 | 是 |
| 驗證方式 | 與 admission_programs 年度交叉驗證 |

### A2. school_id / school_code

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | school_id (FK), school_code (業務鍵) |
| 中文名稱 | 學校識別碼 / 學校代碼 |
| 資料型別 | UUID (id), TEXT (code, 3碼) |
| 所屬資料表 | schools (主檔), departments (FK), department_admissions (透過 dept 間接) |
| 一筆資料單位 | 一所學校 |
| 是否必要 | Required |
| 適用年度 | 111-115 |
| 官方來源 | CEEC 大學校院代碼手冊 |
| 缺漏狀態 | verified |
| 模型可用 | 是 |
| 驗證方式 | 與 schools 表主鍵關聯，school_code 必須唯一 |

### A3. department_id / department_code

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | department_id (FK), department_code (業務鍵) |
| 中文名稱 | 科系識別碼 / 系所代碼 |
| 資料型別 | UUID (id), TEXT (code, 6碼) |
| 所屬資料表 | departments (主檔), department_admissions (FK) |
| 一筆資料單位 | 一個學校下的一个科系 (跨年度) |
| 是否必要 | Required |
| 適用年度 | 111-115 |
| 官方來源 | CEEC 大學校院系所代碼手冊 |
| 缺漏狀態 | verified (2,206 筆), 20 筆 unresolved (P8.5-P9.7) |
| 模型可用 | 是 |
| 驗證方式 | departments.school_id → schools.id |

### A4. department_name

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | department_name |
| 中文名稱 | 系所名稱 |
| 資料型別 | TEXT |
| 所屬資料表 | departments |
| 一筆資料單位 | 科系名稱 |
| 是否必要 | Required |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章、CEEC 代碼手冊 |
| 缺漏狀態 | verified (99.2%), OCR 字形損傷導致部分 garbled |
| 模型可用 | 是 |
| 驗證方式 | 與 CEEC 代碼手冊交叉驗證 |

### A5. group_name

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | group_name |
| 中文名稱 | 招生組別 |
| 資料型別 | TEXT |
| 所屬資料表 | departments |
| 一筆資料單位 | 科系的招生組別 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | partial |
| 模型可用 | 是 |
| 驗證方式 | 人工審核 |

### A6. admission_channel / program_type

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | admission_channel (業務), program_type (DB) |
| 中文名稱 | 招生管道 |
| 資料型別 | TEXT (CHECK: application/stars/distribution/tech_application) |
| 所屬資料表 | admission_programs |
| 一筆資料單位 | 招生管道類型 |
| 是否必要 | Required |
| 適用年度 | 111-115 |
| 官方來源 | CEEC 招生管道定義 |
| 缺漏狀態 | verified |
| 模型可用 | 是 |
| 驗證方式 | CHECK 限制 |

---

## B. 招生資訊欄位

### B1. enrollment_quota / quota

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | enrollment_quota (業務), quota (DB) |
| 中文名稱 | 招生名額 |
| 資料型別 | INTEGER (CHECK >= 0) |
| 所屬資料表 | department_admissions, historical_results |
| 一筆資料單位 | 該年度該科系的招生名額 |
| 是否必要 | Required (department_admissions), Optional (historical_results) |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章、CEEC 簡章 |
| 缺漏狀態 | 97.7% (P9.6), 56 筆缺失 |
| 模型可用 | 是 |
| 驗證方式 | 與 official 簡章交叉驗證 |

**重要區分**：招生名額 (enrollment_quota) ≠ 正取人數 ≠ 最終錄取人數。不可混用。

### B2. application_count / applicants

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | application_count (業務), applicants (DB) |
| 中文名稱 | 報名人數 |
| 資料型別 | INTEGER (CHECK >= 0) |
| 所屬資料表 | historical_results |
| 一筆資料單位 | 該年度該科系的報名總人數 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生統計、NCHU selection_stats |
| 缺漏狀態 | 歷史資料庫缺失 (111-114 無資料) |
| 模型可用 | 是 (若有) |
| 驗證方式 | 與 正取+備取+未錄取 交叉驗證 |

### B3. first_stage_pass_count / screened

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | first_stage_pass_count (業務), screened (DB) |
| 中文名稱 | 第一階段篩選通過人數 |
| 資料型別 | INTEGER (CHECK >= 0) |
| 所屬資料表 | historical_results |
| 一筆資料單位 | 通過第一階段篩選進入第二階段的人數 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生統計 |
| 缺漏狀態 | 歷史資料庫缺失 (111-114 無資料) |
| 模型可用 | 是 |
| 驗證方式 | screened <= applicants |

### B4. second_stage_participant_count / second_stage

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | second_stage_participant_count (業務), second_stage (DB) |
| 中文名稱 | 第二階段參與人數 |
| 資料型別 | INTEGER (CHECK >= 0) |
| 所屬資料表 | historical_results |
| 一筆資料單位 | 實際參加第二階段甄試的人數 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生統計 |
| 缺漏狀態 | 歷史資料庫缺失 |
| 模型可用 | 是 |
| 驗證方式 | second_stage <= screened |

### B5. admitted_count / admitted

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | admitted_count (業務), admitted (DB) |
| 中文名稱 | 錄取人數 |
| 資料型別 | INTEGER (CHECK >= 0) |
| 所屬資料表 | historical_results |
| 一筆資料單位 | 最終錄取人數 (正取+備取遞補) |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生統計 |
| 缺漏狀態 | 歷史資料庫缺失 |
| 模型可用 | 是 (作為預測標籤) |
| 驗證方式 | admitted <= second_stage |

### B6. waitlist_count / waitlisted

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | waitlist_count (業務), waitlisted (DB) |
| 中文名稱 | 備取人數 |
| 資料型別 | INTEGER (CHECK >= 0) |
| 所屬資料表 | historical_results |
| 一筆資料單位 | 備取正取人數 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生統計 |
| 缺漏狀態 | 歷史資料庫缺失 |
| 模型可用 | 是 |
| 驗證方式 | waitlisted 獨立於 admitted |

### B7. final_admitted_count

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | final_admitted_count |
| 中文名稱 | 最終錄取人數 |
| 資料型別 | INTEGER |
| 所屬資料表 | 無 (計算欄位) |
| 一筆資料單位 | 實際完成註冊入學人數 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學註冊統計 |
| 缺漏狀態 | 不存在於資料庫 |
| 模型可用 | 否 |
| 驗證方式 | final_admitted <= admitted |

**重要區分**：admitted_count (錄取人數) 包含遞補，final_admitted_count 為實際入學人數，兩者不同。

---

## C. 第一階段規則欄位

### C1. chinese_requirement

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | chinese_requirement |
| 中文名稱 | 國文檢定標準 |
| 資料型別 | TEXT |
| 所屬資料表 | department_admissions (TEXT), screening_subject_rules (結構化) |
| 一筆資料單位 | 國文科目的檢定標準 (如 前標, 均標, --) |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | ~45.7% 有值 (115 年) |
| 模型可用 | 是 |
| 驗證方式 | 與 CEEC 五標對照 |

### C2. english_requirement

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | english_requirement |
| 中文名稱 | 英文檢定標準 |
| 資料型別 | TEXT |
| 所屬資料表 | department_admissions, screening_subject_rules |
| 一筆資料單位 | 英文科目的檢定標準 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | ~49.7% 有值 |
| 模型可用 | 是 |
| 驗證方式 | 與 CEEC 五標對照 |

### C3. math_a_requirement / math_b_requirement

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | math_a_requirement, math_b_requirement |
| 中文名稱 | 數學A/數學B 檢定標準 |
| 資料型別 | TEXT |
| 所屬資料表 | department_admissions, screening_subject_rules |
| 一筆資料單位 | 數學科目的檢定標準 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | math_a ~34.2%, math_b ~14.8% |
| 模型可用 | 是 |
| 驗證方式 | 與 CEEC 五標對照 |

### C4. social_requirement / science_requirement

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | social_requirement, science_requirement |
| 中文名稱 | 社會/自然檢定標準 |
| 資料型別 | TEXT |
| 所屬資料表 | department_admissions, screening_subject_rules |
| 一筆資料單位 | 社會/自然科目的檢定標準 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | social ~16.2%, science ~26.5% |
| 模型可用 | 是 |
| 驗證方式 | 與 CEEC 五標對照 |

### C5. english_listening_requirement

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | english_listening_requirement |
| 中文名稱 | 英聽檢定標準 |
| 資料型別 | TEXT |
| 所屬資料表 | department_admissions, screening_subject_rules, special_requirements (kind=english_listening) |
| 一筆資料單位 | 英聽檢定標準 (A/B/C/F) |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | CEEC 英聽標準 |
| 缺漏狀態 | ~1.2% 有值 |
| 模型可用 | 是 |
| 驗證方式 | CHECK A/B/C/F |

### C6. screening_multipliers / multiplier

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | screening_multipliers (業務), multiplier (DB) |
| 中文名稱 | 篩選倍率 |
| 資料型別 | NUMERIC |
| 所屬資料表 | screening_subject_rules (multiplier), department_admissions.screening_ratio_* (荒廢) |
| 一筆資料單位 | 特定科目的篩選倍率 (如 1.5, 2.0) |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | department_admissions.screening_ratio_* 幾乎全部 NULL，screening_subject_rules 有值 (115 年 5,965 筆) |
| 模型可用 | 是 |
| 驗證方式 | 1 <= multiplier <= 20 (合理範圍) |

**重要區分**：倍率 (screening_multiplier) ≠ 招生名額 (enrollment_quota)。不可混用。

### C7. screening_order / position

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | screening_order (業務), position (DB) |
| 中文名稱 | 篩選順序 |
| 資料型別 | INTEGER |
| 所屬資料表 | screening_subject_rules, screening_sequences |
| 一筆資料單位 | 第一階段篩選的科目順序 |
| 是否必要 | Required |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | 115 年有值，111-114 缺失 |
| 模型可用 | 是 |
| 驗證方式 | position >= 1 |

### C8. superscreen_marker / eq

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | superscreen_marker (業務), eq (P9.7 解析欄位) |
| 中文名稱 | 超篩記號 |
| 資料型別 | TEXT |
| 所屬資料表 | 無 (P9.7 research 僅), 需新增 |
| 一筆資料單位 | 超額篩選標記 (* / --) |
| 是否必要 | Optional |
| 適用年度 | 111-114 (照片資料), 115 (未解析) |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | P9.7 恢復 393 筆 |
| 模型可用 | 是 |
| 驗證方式 | 值限定為 * 或 -- |

### C9. superscreen_subjects / s1

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | superscreen_subjects (業務), s1 (P9.7 解析欄位) |
| 中文名稱 | 超篩科目 |
| 資料型別 | TEXT |
| 所屬資料表 | 無 (P9.7 research 僅), 需新增 |
| 一筆資料單位 | 超篩使用的科目 (如 社會13, 英文15) |
| 是否必要 | Optional |
| 適用年度 | 111-114 |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | P9.7 恢復 56 筆 |
| 模型可用 | 是 |
| 驗證方式 | 科目名稱+數字格式 (如 社會13) |

### C10. tie_breaking_rules / sequences

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | tie_breaking_rules (業務), screening_sequences (DB) |
| 中文名稱 | 同分參酌規則 |
| 資料型別 | TEXT |
| 所屬資料表 | screening_sequences (kind=tie_break) |
| 一筆資料單位 | 同分時的參酌科目順序 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | 115 年有值 (11,796 筆), 111-114 缺失 |
| 模型可用 | 是 |
| 驗證方式 | 與 screening_subject_rules 科目交叉驗證 |

### C11. gender_requirement

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | gender_requirement |
| 中文名稱 | 性別要求 |
| 資料型別 | TEXT |
| 所屬資料表 | department_admissions (透過 special_requirements kind=gender_restriction) |
| 一筆資料單位 | 性別限制 (無/男/女) |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | partial |
| 模型可用 | 是 |
| 驗證方式 | 值限定為 無/男/女 |

---

## D. 第二階段規則欄位

### D1. review_items / second_stage_items.name

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | review_items (業務), second_stage_items.name (DB) |
| 中文名稱 | 第二階段甄試項目 |
| 資料型別 | TEXT |
| 所屬資料表 | second_stage_items |
| 一筆資料單位 | 一個甄試項目 (如 面試, 書面審查, 術科) |
| 是否必要 | Required |
| 適用年度 | 111-115 |
| 官方來源 | 各大學第二階段甄試須知 |
| 缺漏狀態 | 115 年 4,231 筆, 111-114 缺失 |
| 模型可用 | 是 |
| 驗證方式 | 人工審核 |

### D2. interview_weight / weight

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | interview_weight (業務), weight (DB TEXT) |
| 中文名稱 | 面試權重 |
| 資料型別 | TEXT |
| 所屬資料表 | second_stage_items |
| 一筆資料單位 | 面試佔總成績的比例 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學甄試須知 |
| 缺漏狀態 | partial |
| 模型可用 | 是 (需轉換為數值) |
| 驗證方式 | 權重總和應為 100% |

### D3. written_test_weight

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | written_test_weight |
| 中文名稱 | 書面審查權重 |
| 資料型別 | TEXT |
| 所屬資料表 | second_stage_items |
| 一筆資料單位 | 書面審查佔總成績的比例 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學甄試須知 |
| 缺漏狀態 | partial |
| 模型可用 | 是 |
| 驗證方式 | 權重總和應為 100% |

### D4. practical_test_weight

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | practical_test_weight |
| 中文名稱 | 術科/實作權重 |
| 資料型別 | TEXT |
| 所屬資料表 | second_stage_items, tech_screening_items |
| 一筆資料單位 | 術科佔總成績的比例 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學甄試須知 |
| 缺漏狀態 | partial (tech_screening_groups 65 筆) |
| 模型可用 | 是 |
| 驗證方式 | 權重總和應為 100% |

### D5. document_review_weight

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | document_review_weight |
| 中文名稱 | 資料審閱權重 |
| 資料型別 | TEXT |
| 所屬資料表 | second_stage_items |
| 一筆資料單位 | 資料審閱佔總成績的比例 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學甄試須知 |
| 缺漏狀態 | partial |
| 模型可用 | 是 |
| 驗證方式 | 權重總和應為 100% |

### D6. second_stage_requirements

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | second_stage_requirements |
| 中文名稱 | 第二階段檢定要求 |
| 資料型別 | TEXT |
| 所屬資料表 | second_stage_items.requirement |
| 一筆資料單位 | 各甄試項目的檢定門檻 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學甄試須知 |
| 缺漏狀態 | partial |
| 模型可用 | 是 |
| 驗證方式 | 與 第一階段檢定標準 區分 |

---

## E. 歷史結果欄位

### E1. minimum_admission_score / minimum_score

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | minimum_admission_score (業務), minimum_score (DB TEXT) |
| 中文名稱 | 最低錄取分數 |
| 資料型別 | TEXT |
| 所屬資料表 | historical_results |
| 一筆資料單位 | 該年度該科系的最低錄取分數或級分 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學錄取結果公告 |
| 缺漏狀態 | 歷史資料庫缺失 (1 筆 TEST 為 NULL) |
| 模型可用 | 是 (作為預測標籤) |
| 驗證方式 | 與 admitted_score_distribution 交叉驗證 |

### E2. admitted_score_distribution / average_score

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | admitted_score_distribution (業務), average_score (DB TEXT) |
| 中文名稱 | 錄取分數分布 / 平均錄取分數 |
| 資料型別 | TEXT |
| 所屬資料表 | historical_results |
| 一筆資料單位 | 錄取生的分數分布描述 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學錄取結果公告 |
| 缺漏狀態 | 歷史資料庫缺失 |
| 模型可用 | 是 |
| 驗證方式 | 統計合理性檢查 |

### E3. admission_result_type

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | admission_result_type |
| 中文名稱 | 錄取結果類型 |
| 資料型別 | TEXT |
| 所屬資料表 | 無 (需新增) |
| 一筆資料單位 | 結果類型 (招生統計/考生實際結果) |
| 是否必要 | Required |
| 適用年度 | 111-115 |
| 官方來源 | 各大學 |
| 缺漏狀態 | 不存在於資料庫 |
| 模型可用 | 否 |
| 驗證方式 | 值限定為 aggregate/individual |

**重要區分**：admission_result_type 用於區分資料是「校系層級彙總統計」還是「個別考生層級記錄」，不可混用。

### E4. result_year

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | result_year |
| 中文名稱 | 結果年度 |
| 資料型別 | INTEGER |
| 所屬資料表 | historical_results (year 欄位) |
| 一筆資料單位 | 資料所屬的學年度 |
| 是否必要 | Required |
| 適用年度 | 111-115 |
| 官方來源 | 各大學 |
| 缺漏狀態 | verified |
| 模型可用 | 是 |
| 驗證方式 | 與 admission_year 一致 |

### E5. result_source

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | result_source |
| 中文名稱 | 結果來源 |
| 資料型別 | TEXT |
| 所屬資料表 | historical_results (source_id → data_sources) |
| 一筆資料單位 | 歷史結果的資料來源 |
| 是否必要 | Required |
| 適用年度 | 111-115 |
| 官方來源 | 各大學官方網頁 |
| 缺漏狀態 | source_records 空表，無來源追溯 |
| 模型可用 | 是 |
| 驗證方式 | SHA-256 檔案驗證 |

---

## 欄位與表的對應矩陣

| 欄位群 | department_admissions | historical_results | screening_subject_rules | second_stage_items | screening_sequences | 特殊需求表 |
|--------|---------------------|-------------------|------------------------|-------------------|-------------------|----------|
| 基本身分 | year, dept_id | year, dept_id | - | - | - | - |
| 招生名額 | quota | quota | - | - | - | - |
| 報名人數 | - | applicants | - | - | - | - |
| 一階通過 | - | screened | - | - | - | - |
| 二階參與 | - | second_stage | - | - | - | - |
| 錄取人數 | - | admitted | - | - | - | - |
| 備取人數 | - | waitlisted | - | - | - | - |
| 檢定標準 | chinese_*requirement | - | requirement | requirement | - | gender |
| 倍率 | screening_ratio_* (荒廢) | - | multiplier | - | - | - |
| 篩選順序 | - | - | position | position | position | - |
| 超篩記號 | - | - | - | - | - | - (需新增) |
| 超篩科目 | - | - | - | - | - | - (需新增) |
| 二階項目 | - | - | - | name | - | - |
| 二階權重 | second_stage_weight | - | - | weight | - | - |
| 最低錄取分 | - | minimum_score | - | - | - | - |
| 來源證據 | source_id | source_id | source_text | source_text | source_text | source_text |
