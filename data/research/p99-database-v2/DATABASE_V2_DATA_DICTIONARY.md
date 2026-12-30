# DATABASE_V2_DATA_DICTIONARY.md

# 資料庫 V2 資料字典

> 階段：P9.9 歷史資料庫 V2 架構定稿、正規化與遷移設計
> 生成時間：2026-11-04
> 適用範圍：111～115 年歷史招生資料 + 115 年正式資料
> 狀態：最終定稿 (可實作)

---

## 字典使用說明

每個欄位定義包含 11 項屬性：
1. 欄位名稱 (英文)
2. 中文名稱
3. 資料型別
4. 所屬資料表
5. 一筆資料代表的單位 (資料單位)
6. 是否必要 (Required/Optional)
7. 適用年度
8. 官方來源
9. 缺漏狀態 (verified/extracted/missing_source/not_collected/ocr_failed/manual_review/not_applicable/unknown)
10. 是否可供模型使用
11. 驗證方式

**重要原則**：NULL = 缺漏，永不補 0；0 是合法數值；不同統計口徑不可合併；招生規則、招生統計、歷史錄取結果、考生個別資料嚴格分離。

---

## A. 基本身分欄位

### A1. admission_year

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | admission_year |
| 中文名稱 | 學年度 |
| 資料型別 | INTEGER |
| 所屬資料表 | admission_programs, department_admissions, department_year_identity, historical_source_evidence, historical_field_completeness, historical_admission_results, historical_results |
| 一筆資料單位 | 學年度 (民國年，100-200) |
| 是否必要 | Required |
| 適用年度 | 111, 112, 113, 114, 115 |
| 官方來源 | 大學入學考試中心 (CEEC) 招生簡章 |
| 缺漏狀態 | verified |
| 模型可用 | 是 |
| 驗證方式 | 與 admission_programs 年度交叉驗證；CHECK 100-200 |

---

### A2. school_id / school_code

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | school_id (FK, UUID), school_code (業務鍵, TEXT 3碼) |
| 中文名稱 | 學校識別碼 / 學校代碼 |
| 資料型別 | UUID / TEXT |
| 所屬資料表 | schools (主檔), departments (FK), department_year_identity (冗餘) |
| 一筆資料單位 | 一所學校 |
| 是否必要 | Required |
| 適用年度 | 111-115 |
| 官方來源 | CEEC 大學校院代碼手冊 |
| 缺漏狀態 | verified |
| 模型可用 | 是 |
| 驗證方式 | 與 schools 表主鍵關聯，school_code 必須唯一，禁止連號生成 (010 不存在) |

---

### A3. department_id / department_code

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | department_id (FK, UUID), department_code (業務鍵, TEXT 6碼) |
| 中文名稱 | 穩定科系識別碼 / 系所代碼 |
| 資料型別 | UUID / TEXT |
| 所屬資料表 | departments (主檔), department_year_identity (FK) |
| 一筆資料單位 | 一個穩定科系識別 (跨年度) |
| 是否必要 | Required |
| 適用年度 | 111-115 |
| 官方來源 | CEEC 大學校院系所代碼手冊 |
| 缺漏狀態 | verified (2,206 筆), 11 筆 unresolved (P9.7) |
| 模型可用 | 是 |
| 驗證方式 | departments.school_id → schools.id；department_code 首 3 碼應與 school_code 一致 |

---

### A4. department_code_year / department_name_year / group_name_year

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | department_code_year, department_name_year, group_name_year |
| 中文名稱 | 該年度科系代碼 / 該年度科系名稱 / 該年度招生組別 |
| 資料型別 | TEXT / TEXT / TEXT |
| 所屬資料表 | department_year_identity |
| 一筆資料單位 | 特定年度的科系代碼、名稱、組別 |
| 是否必要 | Required (code/name), Optional (group) |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章、CEEC 代碼手冊 |
| 缺漏狀態 | partial (OCR 字形損傷導致部分 garbled) |
| 模型可用 | 是 |
| 驗證方式 | 與 CEEC 代碼手冊交叉驗證；同一 department_id 不同年度可有不同名稱 (支援更名) |

**關鍵設計**：不依名稱相似度自動認定同一科系。身份判斷需人工確認或官方文件佐證，記錄在 identity_notes 與 identity_confidence。

---

### A5. admission_result_type

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | admission_result_type |
| 中文名稱 | 結果類型 |
| 資料型別 | TEXT |
| 所屬資料表 | department_admissions, historical_admission_results, historical_results |
| 一筆資料單位 | 結果類型 (彙總統計 vs 個別記錄) |
| 是否必要 | Required (historical_admission_results), Optional (department_admissions/historical_results) |
| 適用年度 | 111-115 |
| 官方來源 | 各大學 |
| 缺漏狀態 | 不存在於現有資料 (需新增) |
| 模型可用 | 否 (僅用於資料分類) |
| 驗證方式 | 值限定為 'aggregate' 或 'individual'；本系統僅處理 'aggregate'，嚴禁 'individual' (個資) |

**重要區分**：'aggregate' = 校系層級彙總統計；'individual' = 個別考生層級記錄。不可混用。

---

### A6. academic_year (departments)

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | academic_year |
| 中文名稱 | 生效年度 |
| 資料型別 | INTEGER |
| 所屬資料表 | departments |
| 一筆資料單位 | 該科系名稱生效的學年度 |
| 是否必要 | Optional (NULL = 跨年度主檔) |
| 適用年度 | 111-115 |
| 官方來源 | 各大學更名/合併/拆分公告 |
| 缺漏狀態 | unknown (現有資料全為 NULL) |
| 模型可用 | 是 |
| 驗證方式 | CHECK 100-200；NULL 表示跨年度主檔，不與具體年度綁定 |

---

## B. 招生資訊欄位

### B1. enrollment_quota / quota

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | enrollment_quota (業務), quota (DB) |
| 中文名稱 | 招生名額 |
| 資料型別 | INTEGER (CHECK >= 0) |
| 所屬資料表 | department_admissions, historical_admission_results |
| 一筆資料單位 | 該年度該科系該管道的招生名額 |
| 是否必要 | Required (department_admissions), Optional (historical_admission_results) |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章、CEEC 簡章 |
| 缺漏狀態 | 97.7% (P9.6), 56 筆缺失 (P9.7 恢復 1,419 筆) |
| 模型可用 | 是 |
| 驗證方式 | 與 official 簡章交叉驗證；1 <= quota <= 1000 (合理範圍) |

**重要區分**：招生名額 (enrollment_quota) ≠ 正取人數 (regular_admission_count) ≠ 最終錄取人數 (final_admission_count) ≠ 備取人數 (waitlist_count)。不可混用。

---

### B2. application_count / applicants_count

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | application_count (業務), applicants_count (DB) |
| 中文名稱 | 報名人數 |
| 資料型別 | INTEGER (CHECK >= 0) |
| 所屬資料表 | historical_admission_results |
| 一筆資料單位 | 該年度該科系的報名總人數 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生統計、NCHU selection_stats |
| 缺漏狀態 | 歷史資料庫缺失 (111-114 無資料，照片不包含) |
| 模型可用 | 是 (若有) |
| 驗證方式 | applicants_count >= regular_admission_count + waitlist_count |

---

### B3. first_stage_pass_count

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | first_stage_pass_count |
| 中文名稱 | 第一階段篩選通過人數 |
| 資料型別 | INTEGER (CHECK >= 0) |
| 所屬資料表 | historical_admission_results |
| 一筆資料單位 | 通過第一階段篩選進入第二階段的人數 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生統計 |
| 缺漏狀態 | 歷史資料庫缺失 |
| 模型可用 | 是 |
| 驗證方式 | first_stage_pass_count <= applicants_count |

---

### B4. second_stage_registered_count

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | second_stage_registered_count |
| 中文名稱 | 第二階段報名人數 |
| 資料型別 | INTEGER (CHECK >= 0) |
| 所屬資料表 | historical_admission_results |
| 一筆資料單位 | 實際報名參加第二階段甄試的人數 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生統計 |
| 缺漏狀態 | 歷史資料庫缺失 |
| 模型可用 | 是 |
| 驗證方式 | second_stage_registered_count <= first_stage_pass_count |

---

### B5. admitted_count

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | admitted_count |
| 中文名稱 | 錄取人數 |
| 資料型別 | INTEGER (CHECK >= 0) |
| 所屬資料表 | historical_admission_results |
| 一筆資料單位 | 最終錄取人數 (正取 + 備取遞補) |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生統計 |
| 缺漏狀態 | 歷史資料庫缺失 |
| 模型可用 | 是 (作為預測標籤) |
| 驗證方式 | admitted_count <= second_stage_registered_count |

---

### B6. regular_admission_count

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | regular_admission_count |
| 中文名稱 | 正取人數 |
| 資料型別 | INTEGER (CHECK >= 0) |
| 所屬資料表 | historical_admission_results |
| 一筆資料單位 | 正取 (直接錄取) 人數 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生統計 |
| 缺漏狀態 | 歷史資料庫缺失 |
| 模型可用 | 是 |
| 驗證方式 | regular_admission_count <= admitted_count |

---

### B7. waitlist_count

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | waitlist_count |
| 中文名稱 | 備取人數 |
| 資料型別 | INTEGER (CHECK >= 0) |
| 所屬資料表 | historical_admission_results |
| 一筆資料單位 | 備取正取人數 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生統計 |
| 缺漏狀態 | 歷史資料庫缺失 |
| 模型可用 | 是 |
| 驗證方式 | waitlist_count 獨立於 regular_admission_count；regular_admission_count + waitlist_count <= admitted_count |

---

### B8. final_admission_count

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | final_admission_count |
| 中文名稱 | 最終錄取人數 |
| 資料型別 | INTEGER |
| 所屬資料表 | historical_admission_results |
| 一筆資料單位 | 實際完成註冊入學人數 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學註冊統計 |
| 缺漏狀態 | 不存在於現有資料庫 |
| 模型可用 | 否 |
| 驗證方式 | final_admission_count <= admitted_count |

**重要區分**：admitted_count (錄取人數，含遞補) ≠ final_admission_count (實際入學人數)。兩者不同，不可混用。

---

## C. 第一階段規則欄位

### C1. chinese_requirement / english_requirement / math_a_requirement / math_b_requirement / social_requirement / science_requirement / english_listening_requirement

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | chinese_requirement 等 7 欄位 |
| 中文名稱 | 國文/英文/數學A/數學B/社會/自然/英聽檢定標準 |
| 資料型別 | TEXT |
| 所屬資料表 | department_admissions (TEXT 欄位), screening_subject_rules (結構化) |
| 一筆資料單位 | 該科目的檢定標準 (如 前標, 頂標, 均標, 後標, 底標, --, A) |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章、CEEC 檢定標準 |
| 缺漏狀態 | ~45.7% 有值 (115 年) |
| 模型可用 | 是 |
| 驗證方式 | 與 CEEC 五標對照；允許值：前標、頂標、均標、後標、底標、--、A |

---

### C2. screening_multipliers / multiplier

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | screening_multiplier (業務), multiplier (DB) |
| 中文名稱 | 篩選倍率 |
| 資料型別 | NUMERIC |
| 所屬資料表 | screening_subject_rules (multiplier) |
| 一筆資料單位 | 特定科目的篩選倍率 (如 1.5, 2.0, 3) |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | P9.7 恢復 917 筆 (39.5%) |
| 模型可用 | 是 |
| 驗證方式 | 1 <= multiplier <= 20 (合理範圍)；超出範圍標記 ocr_failed |

**重要區分**：倍率 (screening_multiplier) ≠ 招生名額 (enrollment_quota)。不可混用。

---

### C3. screening_order / position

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
| 缺漏狀態 | 115 年有值，111-114 缺失 (P9.7 未完整解析) |
| 模型可用 | 是 |
| 驗證方式 | position >= 1；同一 admission_id 下 position 不得重複 |

---

### C4. superscreen_marker

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | superscreen_marker |
| 中文名稱 | 超篩記號 |
| 資料型別 | TEXT |
| 所屬資料表 | department_admissions (新增欄位) |
| 一筆資料單位 | 超額篩選標記 (* / --) |
| 是否必要 | Optional |
| 適用年度 | 111-114 (照片資料), 115 (未解析) |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | P9.7 恢復 393 筆 (16.9%) |
| 模型可用 | 是 |
| 驗證方式 | 值限定為 '*' 或 '--' |

---

### C5. superscreen_subjects

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | superscreen_subjects |
| 中文名稱 | 超篩科目 |
| 資料型別 | TEXT |
| 所屬資料表 | department_admissions (新增欄位) |
| 一筆資料單位 | 超篩使用的科目 (如 社會13, 英文15) |
| 是否必要 | Optional |
| 適用年度 | 111-114 |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | P9.7 恢復 56 筆 (2.4%) |
| 模型可用 | 是 |
| 驗證方式 | 科目名稱+數字格式 (如 社會13, 英文15, 數學A14) |

**重要區分**：倍率 (screening_multiplier) 與 超篩順序 (superscreen_marker / superscreen_subjects) 是兩個獨立欄位，不可混為同一欄位。

---

### C6. tie_breaking_rules / sequences

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | tie_breaking_rules (業務), screening_sequences (DB) |
| 中文名稱 | 同分參酌規則 |
| 資料型別 | TEXT |
| 所屬資料表 | screening_sequences (kind='tie_break') |
| 一筆資料單位 | 同分時的參酌科目順序 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | 115 年有值 (11,796 筆), 111-114 缺失 |
| 模型可用 | 是 |
| 驗證方式 | 與 screening_subject_rules 科目交叉驗證；kind 限定為 'over_quota' 或 'tie_break' |

---

### C7. gender_requirement

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | gender_requirement |
| 中文名稱 | 性別要求 |
| 資料型別 | TEXT |
| 所屬資料表 | special_requirements (kind='gender_restriction') |
| 一筆資料單位 | 性別限制 (無/男/女) |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學招生簡章 |
| 缺漏狀態 | partial |
| 模型可用 | 是 |
| 驗證方式 | 值限定為 '無'、'男'、'女' |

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

---

### D2. interview_weight / written_test_weight / practical_test_weight / document_review_weight

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | weight (DB, 依項目類型區分) |
| 中文名稱 | 評分占比 (面試/書面/術科/資料審閱) |
| 資料型別 | TEXT |
| 所屬資料表 | second_stage_items |
| 一筆資料單位 | 該項目佔總成績的比例 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學甄試須知 |
| 缺漏狀態 | partial |
| 模型可用 | 是 (需轉換為數值) |
| 驗證方式 | 同一 admission_id 下所有項目 weight 總和應為 100% |

**重要區分**：weight (評分占比) ≠ screening_multiplier (篩選倍率)。weight 是第二階段評分權重，multiplier 是第一階段篩選倍率。不可混用。

---

### D3. second_stage_requirements / second_stage_items.requirement

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | second_stage_requirements (業務), second_stage_items.requirement (DB) |
| 中文名稱 | 第二階段檢定要求 |
| 資料型別 | TEXT |
| 所屬資料表 | second_stage_items |
| 一筆資料單位 | 各甄試項目的檢定門檻 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學甄試須知 |
| 缺漏狀態 | partial |
| 模型可用 | 是 |
| 驗證方式 | 與第一階段檢定標準區分，不得混用 |

---

## E. 歷史結果欄位

### E1. minimum_admission_score

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | minimum_admission_score |
| 中文名稱 | 最低錄取分數 |
| 資料型別 | TEXT |
| 所屬資料表 | historical_admission_results |
| 一筆資料單位 | 該年度該科系的最低錄取分數或級分 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學錄取結果公告 |
| 缺漏狀態 | 歷史資料庫缺失 (照片不包含錄取結果) |
| 模型可用 | 是 (作為預測標籤) |
| 驗證方式 | 與 admitted_score_distribution 交叉驗證 |

---

### E2. admission_score_distribution

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | admission_score_distribution |
| 中文名稱 | 錄取分數分布 |
| 資料型別 | TEXT |
| 所屬資料表 | historical_admission_results |
| 一筆資料單位 | 錄取生的分數分布描述 |
| 是否必要 | Optional |
| 適用年度 | 111-115 |
| 官方來源 | 各大學錄取結果公告 |
| 缺漏狀態 | 歷史資料庫缺失 |
| 模型可用 | 是 |
| 驗證方式 | 統計合理性檢查 |

---

### E3. result_year / result_source

| 屬性 | 值 |
|------|-----|
| 欄位名稱 | result_year, result_source |
| 中文名稱 | 結果年度, 結果來源 |
| 資料型別 | INTEGER / TEXT |
| 所屬資料表 | historical_admission_results, historical_results (新增) |
| 一筆資料單位 | 資料所屬的學年度與來源 |
| 是否必要 | Required (historical_admission_results) |
| 適用年度 | 111-115 |
| 官方來源 | 各大學官方網頁 |
| 缺漏狀態 | source_records 空表，無來源追溯 (P9.9 新增 historical_source_evidence 解決) |
| 模型可用 | 是 |
| 驗證方式 | SHA-256 檔案驗證；result_year 與 admission_year 一致 |

---

## F. 欄位級來源證據欄位 (historical_source_evidence)

| 欄位名稱 | 中文名稱 | 型別 | 說明 |
|---------|---------|------|------|
| source_image_id | 來源圖片 ID | TEXT | 如 114_001 |
| source_hash | 圖片 SHA-256 | TEXT | 完整雜湊值 |
| source_type | 來源類型 | TEXT | photo/official_doc/university_doc |
| source_url | 來源文件 URL | TEXT | 來源文件連結 |
| page_number | 頁碼 | INTEGER | 來源頁碼 |
| bbox_x | OCR x 座標 | INTEGER | 詞級左側座標 |
| bbox_y | OCR y 座標 | INTEGER | 詞級頂部座標 |
| bbox_width | OCR 寬度 | INTEGER | 詞級寬度 |
| bbox_height | OCR 高度 | INTEGER | 詞級高度 |
| ocr_confidence | OCR 信心分數 | NUMERIC | 0-100 |
| extraction_method | 解析方法 | TEXT | 如 ocr_column_based, tsv_column_based |
| original_text | OCR 原始文字 | TEXT | 未修改的原始辨識文字 |
| standardized_value | 標準化後的值 | TEXT | 人工或程式標準化後的值，與 original_text 分開 |
| field_status | 欄位狀態 | TEXT | 8 種狀態之一 |
| verified_by | 驗證者 | TEXT | 人工驗證者姓名或系統 |
| verified_at | 驗證時間 | TIMESTAMPTZ | 驗證完成時間 |

**重要設計**：original_text 永不被人工修正覆蓋；standardized_value 分開儲存標準化後的值；同一欄位可有多個來源證據，支援來源衝突記錄。

---

## G. 欄位級完整度欄位 (historical_field_completeness)

| 欄位名稱 | 中文名稱 | 型別 | 說明 |
|---------|---------|------|------|
| field_status | 欄位狀態 | TEXT | 8 種狀態：verified/extracted/missing_source/not_collected/ocr_failed/manual_review/not_applicable/unknown |
| confidence | 完整度信心分數 | NUMERIC | 0-100 |
| source_text | 原始文字 | TEXT | 原始 OCR/文字 |
| standardized_value | 標準化後的值 | TEXT | 標準化後的欄位值 |
| source_image_id | 來源圖片 ID | TEXT | 如 114_001 |
| source_hash | 圖片 SHA-256 前 16 碼 | TEXT | 縮短雜湊值 |
| bbox_x | OCR x 座標 | INTEGER | 詞級左側座標 |
| bbox_y | OCR y 座標 | INTEGER | 詞級頂部座標 |
| verification_source | 驗證來源 | TEXT | 如 ground_truth_114_001 |
| verified_at | 驗證時間 | TIMESTAMPTZ | 驗證完成時間 |

**完整度分數計算**：完整度分數 = 基礎分(100) × 來源權重 × 驗證權重 × 信心係數

| 因子 | 權重 | 說明 |
|------|------|------|
| 基礎分 | 100 | 欄位存在即得 100 |
| 來源權重 | 1.0 (official), 0.8 (university), 0.6 (third_party), 0.3 (research_only) | 來源可信度 |
| 驗證權重 | 1.0 (verified), 0.7 (extracted), 0.3 (manual_review), 0.0 (其他) | 驗證程度 |
| 信心係數 | 0-1 | OCR 信心分數或解析信心 |

---

## H. 欄位與表的對應矩陣 (V2 最終)

| 欄位群 | department_admissions | historical_admission_results | screening_subject_rules | second_stage_items | historical_source_evidence | historical_field_completeness | department_year_identity |
|--------|---------------------|-----------------------------|------------------------|-------------------|---------------------------|-----------------------------|------------------------|
| 基本身分 | year, dept_identity_id | admission_year, school_code, dept_code | - | - | admission_year, school_code, dept_code | admission_year, school_code, dept_code | department_id, academic_year |
| 招生名額 | quota | quota | - | - | quota | quota | - |
| 報名人數 | - | applicants_count | - | - | applicants_count | applicants_count | - |
| 一階通過 | - | first_stage_pass_count | - | - | first_stage_pass_count | first_stage_pass_count | - |
| 二階報名 | - | second_stage_registered_count | - | - | second_stage_registered_count | second_stage_registered_count | - |
| 錄取人數 | - | admitted_count | - | - | admitted_count | admitted_count | - |
| 正取人數 | - | regular_admission_count | - | - | regular_admission_count | regular_admission_count | - |
| 備取人數 | - | waitlist_count | - | - | waitlist_count | waitlist_count | - |
| 最終錄取 | - | final_admission_count | - | - | final_admission_count | final_admission_count | - |
| 檢定標準 | chinese_*requirement | - | requirement | - | requirement | requirement | - |
| 倍率 | screening_ratio_* (荒廢) | - | multiplier | - | multiplier | multiplier | - |
| 篩選順序 | - | - | position | - | position | position | - |
| 超篩記號 | superscreen_marker (新) | - | - | - | superscreen_marker | superscreen_marker | - |
| 超篩科目 | superscreen_subjects (新) | - | - | - | superscreen_subjects | superscreen_subjects | - |
| 二階項目 | - | - | - | name | name | name | - |
| 二階權重 | second_stage_weight | - | - | weight | weight | weight | - |
| 最低錄取分 | - | minimum_admission_score | - | - | minimum_admission_score | minimum_admission_score | - |
| 結果類型 | admission_result_type (新) | result_type | - | - | admission_result_type | admission_result_type | - |
| 科系身份 | department_identity_id | (透過 code 邏輯關聯) | - | - | department_code | department_code | department_id, academic_year |
| 來源證據 | source_id | source_id | source_text | source_text | 原始證據 | source_image_id, source_hash | - |

---

## 8. 語義區分規則 (強制遵守)

| 區分項目 | 正確做法 | 禁止做法 |
|---------|---------|---------|
| 招生名額 vs 錄取人數 | quota ≠ admitted_count ≠ regular_admission_count ≠ waitlist_count | 將名額當錄取人數 |
| 倍率 vs 評分占比 | screening_multiplier ≠ weight | 將篩選倍率當評分權重 |
| 超篩記號 vs 檢定標準 | superscreen_marker ≠ requirement | 將 * 當前標 |
| 結果類型 | result_type = 'aggregate' 彙總統計 / 'individual' 個別記錄 | 將個考生資料混入彙總統計 |
| NULL vs 0 | NULL = 缺漏，0 = 合法數值 | 將 NULL 補 0 |
| 缺漏狀態 | 8 種 field_status 嚴格區分 | 將 ocr_failed 與 missing_source 混為一談 |
| 規則與結果 | screening_subject_rules ≠ historical_admission_results | 將篩選倍率當錄取標籤 |
| 原始文字 vs 標準化值 | original_text 永不覆蓋，standardized_value 分開 | 人工修正直接覆蓋原始 OCR 結果 |
