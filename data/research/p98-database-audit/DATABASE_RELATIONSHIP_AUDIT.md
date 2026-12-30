# DATABASE_RELATIONSHIP_AUDIT.md

# P9.8 資料庫關聯完整性稽核報告

> 階段：P9.8 歷史資料庫全面架構稽核與資料模型重整規劃
> 生成時間：2026-11-04
> 連線方式：Neon 唯讀

---

## 1. 外鍵完整性檢查

### 1.1 所有外鍵關係 (20+ 條)

| 子表 | 子欄位 | 父表 | 父欄位 | ON DELETE | 狀態 |
|------|--------|------|--------|-----------|------|
| departments | school_id | schools | id | RESTRICT | ✅ |
| department_admissions | department_id | departments | id | RESTRICT | ✅ |
| department_admissions | program_id | admission_programs | id | RESTRICT | ✅ |
| department_admissions | source_id | data_sources | id | SET NULL | ⚠️ 1 筆 NULL |
| historical_results | department_id | departments | id | RESTRICT | ✅ |
| historical_results | program_id | admission_programs | id | RESTRICT | ✅ |
| historical_results | source_id | data_sources | id | SET NULL | ✅ (TEST 1 筆) |
| screening_subject_rules | admission_id | department_admissions | id | CASCADE | ✅ |
| screening_sequences | admission_id | department_admissions | id | CASCADE | ✅ |
| second_stage_items | admission_id | department_admissions | id | CASCADE | ✅ |
| apcs_requirements | admission_id | department_admissions | id | CASCADE | ✅ |
| review_requirements | admission_id | department_admissions | id | CASCADE | ✅ |
| special_requirements | admission_id | department_admissions | id | CASCADE | ✅ |
| admission_schedule | admission_id | department_admissions | id | CASCADE | ✅ (UNIQUE) |
| admission_notices | admission_id | department_admissions | id | CASCADE | ✅ |
| tech_screening_groups | admission_id | department_admissions | id | CASCADE | ✅ (UNIQUE) |
| tech_screening_items | group_id | tech_screening_groups | id | CASCADE | ✅ |
| tech_screening_items | admission_id | department_admissions | id | CASCADE | ✅ |
| student_exam_scores | student_id | student_profiles | id | CASCADE | ✅ (空表) |
| student_special_scores | student_id | student_profiles | id | CASCADE | ✅ (空表) |
| student_region_preferences | student_id | student_profiles | id | CASCADE | ✅ (空表) |
| student_interest_preferences | student_id | student_profiles | id | CASCADE | ✅ (空表) |
| student_aptitude_preferences | student_id | student_profiles | id | CASCADE | ✅ (空表) |
| student_department_preferences | student_id | student_profiles | id | CASCADE | ✅ (空表) |
| student_career_preferences | student_id | student_profiles | id | CASCADE | ✅ (空表) |
| classification_evidence | item_id | second_stage_items | id | CASCADE | ✅ (空表) |
| other_review_decisions | item_id | second_stage_items | id | CASCADE | ✅ (空表) |
| backfill_audit | admission_item_id | second_stage_items | id | CASCADE | ✅ (空表) |
| row_source_links | source_id | source_records | id | RESTRICT | ✅ (空表) |

### 1.2 孤兒資料檢查

| 檢查項目 | 結果 | 筆數 | 說明 |
|---------|------|------|------|
| departments 孤立於 schools | 0 筆 | 0 | 所有 departments 都有對應的 schools |
| department_admissions 孤立於 departments | 0 筆 | 0 | 所有 admissions 都有對應的 departments |
| department_admissions 孤立於 admission_programs | 0 筆 | 0 | 所有 admissions 都有對應的 programs |
| 細項表孤立於 department_admissions | 0 筆 | 0 | CASCADE 保證無孤兒 |
| data_sources 重複 | 4 筆 | official-cac-detail ×4 | 需檢查 data_version 是否區分 |

---

## 2. UNIQUE 約束違反檢查

| 表 | UNIQUE 約束 | 違反筆數 | 說明 |
|----|------------|---------|------|
| schools | school_code | 0 | ✅ |
| departments | (school_id, department_code) | 0 | ✅ |
| admission_programs | (year, program_type) | 0 | ✅ |
| department_admissions | (year, department_id, program_id) | 0 | ✅ |
| historical_results | (year, department_id, program_id) | 0 | ✅ (僅 1 筆) |
| admission_schedule | admission_id | 0 | ✅ (UNIQUE) |
| tech_screening_groups | admission_id | 0 | ✅ (UNIQUE) |

---

## 3. NULL 分布詳細分析 (department_admissions, 2,208 筆)

### 3.1 必填欄位 (NOT NULL)

| 欄位 | NULL 筆數 | 說明 |
|------|----------|------|
| id | 0 | UUID 主鍵 |
| year | 0 | 114: 1, 115: 2,207 |
| department_id | 0 | FK |
| program_id | 0 | FK |
| quota | 0 | 招生名額，全部有值 |
| created_at | 0 | 系統欄位 |
| updated_at | 0 | 系統欄位 |

### 3.2 選填欄位 (NULL 允許) - 高缺失率

| 欄位 | NULL 筆數 | NULL 率 | 說明 |
|------|----------|---------|------|
| screening_score_1 | 2,208 | 100% | 篩選門檻1，完全未使用 |
| screening_score_2 | 2,208 | 100% | 篩選門檻2，完全未使用 |
| screening_score_3 | 2,208 | 100% | 篩選門檻3，完全未使用 |
| final_quota | 2,208 | 100% | 最終名額，完全未使用 |
| second_stage_weight | 2,208 | 100% | 二階權重，完全未使用 |
| screening_ratio_2 | 2,208 | 100% | 篩選倍率2，完全未使用 |
| screening_ratio_3 | 2,208 | 100% | 篩選倍率3，完全未使用 |
| screening_ratio_1 | 2,207 | 99.95% | 僅 1 筆有值 |
| english_listening_requirement | 2,181 | 98.8% | 英聽檢定，極少使用 |
| math_b_requirement | 1,881 | 85.2% | 數學B檢定，少數科系 |
| social_requirement | 1,851 | 83.8% | 社會檢定，少數科系 |
| science_requirement | 1,622 | 73.5% | 自然檢定，約 1/4 科系 |
| math_a_requirement | 1,454 | 65.9% | 數學A檢定，約 1/3 科系 |
| chinese_requirement | 1,199 | 54.3% | 國文檢定，約 半數科系 |
| english_requirement | 1,110 | 50.3% | 英文檢定，約 半數科系 |
| source_id | 1 | 0.05% | 僅 1 筆 TEST 無來源 |
| source_url | 2 | 0.09% | 2 筆無來源 URL |
| first_stage_weight | 8 | 0.36% | 8 筆無一階權重 |

### 3.3 historical_results NULL 分布 (1 筆 TEST)

| 欄位 | 值 | 說明 |
|------|-----|------|
| quota | 40 | 有值 |
| applicants | 320 | 有值 |
| screened | 120 | 有值 |
| second_stage | NULL | 無第二階段人數 |
| admitted | 40 | 有值 |
| waitlisted | NULL | 無備取人數 |
| minimum_score | NULL | 無最低分數 |
| average_score | NULL | 無平均分數 |

---

## 4. 資料量一致性檢查

### 4.1 department_admissions vs 細項表 (115 年)

| 表 | 115 年筆數 | 與 admissions 對應率 | 說明 |
|----|-----------|-------------------|------|
| department_admissions | 2,207 | 100% (基準) | - |
| screening_subject_rules | 5,965 | ~2.7 規則/ admission | 多科目檢定 |
| screening_sequences | 11,796 | ~5.3 序列/ admission | 過額篩選+同分參酌 |
| second_stage_items | 4,231 | ~1.9 項目/ admission | 多項甄試 |
| apcs_requirements | 387 | ~0.18 APCS/ admission | 僅部分科系 |
| review_requirements | 2,206 | ~1.0/ admission | 幾乎全覆蓋 |
| special_requirements | 13,236 | ~6.0 限制/ admission | 多類特殊資格 |
| tech_screening_groups | 65 | ~0.03 群組/ admission | 僅藝術類 |
| tech_screening_items | 170 | ~2.6 項目/ 群組 | 術科細項 |

### 4.2 跨年度一致性

| 表 | 111 年 | 112 年 | 113 年 | 114 年 | 115 年 |
|----|--------|--------|--------|--------|--------|
| department_admissions | 0 | 0 | 0 | 1 | 2,207 |
| historical_results | 0 | 0 | 0 | 1 | 0 |
| screening_subject_rules | 0 | 0 | 0 | 0 | 5,965 |

**發現**：111-114 年在 Neon 中幾乎無資料，所有歷史資料僅在 research 檔案中。

### 4.3 重複資料檢查

| 表 | 重複鍵 | 重複筆數 | 說明 |
|----|--------|---------|------|
| data_sources | (source_name, data_version) | 需檢查 | 4 筆 official-cac-detail |
| department_admissions | (year, dept_id, program_id) | 0 | UNIQUE 保證 |
| departments | (school_id, dept_code) | 0 | UNIQUE 保證 |

---

## 5. 關聯完整性問題總結

### 5.1 嚴重問題

1. **歷史資料 (111-114) 完全不在 Neon**：P8.5-P9.7 恢復的 2,474 筆歷史紀錄未匯入，Neon 僅有 1 筆 114 年 TEST 資料
2. **source_records / row_source_links 空表**：P5.17 來源證據鏈未實作，無法進行欄位級來源追溯
3. **historical_data_quality 表不存在**：無欄位級完整度追蹤機制
4. **screening_ratio_* 欄位荒廢**：詳細倍率資料不在 header 表，細項表亦無 source_id 追溯

### 5.2 中度問題

5. **departments 無 year 欄位**：無法區分跨年度科系變動 (改名、合併、拆分)
6. **historical_results 與 department_admissions 無直接 FK**：無法直接 JOIN 取得完整視圖
7. **data_sources 有 4 筆 official-cac-detail**：需確認 data_version 是否正確區分

### 5.3 輕度問題

8. **無視圖定義**：所有查詢需即時 JOIN，無預先定義的彙總視圖
9. **無觸發程序**：無自動完整度計算或驗證機制
