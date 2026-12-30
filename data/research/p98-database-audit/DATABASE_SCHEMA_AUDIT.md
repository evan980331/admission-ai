# DATABASE_SCHEMA_AUDIT.md

# P9.8 資料庫架構完整稽核報告

> 階段：P9.8 歷史資料庫全面架構稽核與資料模型重整規劃
> 生成時間：2026-11-04
> 連線方式：Neon 唯讀 (DATABASE_URL)
> 寫入操作：0 (禁止 INSERT/UPDATE/DELETE/TRUNCATE/ALTER/DROP)
> 115 年資料：完全未受影響

---

## 1. 資料庫總覽

| 項目 | 數值 |
|------|------|
| 資料庫 | neondb (Neon Postgres) |
| 連線端點 | ep-aged-heart-b4q9v2l4-pooler.c-6.us-east-2.aws.neon.tech |
| 表總數 | 35 |
| 視圖總數 | 0 |
| 觸發程序 | 0 |
| 列舉型別 (Enum) | 0 (使用 CHECK 限制代替) |
| 遷移檔案 | 8 (001_initial_schema → 008_source_evidence_chain) |
| schema_migrations 記錄 | 8 (全部已應用) |

---

## 2. 所有資料表清單 (35 張)

### 2.1 核心業務表 (12 張)

| # | 表名 | 列數 | 實際筆數 | 主鍵 | 一筆資料代表 |
|---|------|------|---------|------|-------------|
| 1 | schools | 7 | 67 | id | 一所學校 (跨年度主檔，無 year 欄位) |
| 2 | departments | 8 | 2,211 | id | 一個學校下的一个科系 (跨年度，無 year 欄位) |
| 3 | admission_programs | 7 | 5 | id | 一個年度的招生管道 (year + program_type 唯一) |
| 4 | department_admissions | 18 | 2,208 | id | 一個年度×學校×科系×招生管道的招生主紀錄 |
| 5 | historical_results | 13 | 1 | id | 一個年度×學校×科系的歷史錄取統計 (僅 1 筆 TEST) |
| 6 | score_statistics | 8 | 30 | id | 一個年度×考試類型×科目的五標統計 |
| 7 | score_distributions | 8 | 0 | id | 一個年度×考試類型×科目×分數段的分布統計 |
| 8 | admission_preferences | 9 | 0 | id | 一個年度×學校×科系的偏好統計 |

### 2.2 細項規則表 (6 張 - 都掛載於 department_admissions)

| # | 表名 | 列數 | 實際筆數 | 父表關聯 | 一筆資料代表 |
|---|------|------|---------|---------|-------------|
| 9 | screening_subject_rules | 10 | 5,965 | department_admissions.id | 一個科系一階檢定科目規則 |
| 10 | screening_sequences | 9 | 11,796 | department_admissions.id | 一個超額篩選/同分參酌規則 |
| 11 | second_stage_items | 9 | 4,231 | department_admissions.id | 一個二階甄試項目 |
| 12 | apcs_requirements | 8 | 387 | department_admissions.id | 一個 APCS 科目要求 |
| 13 | review_requirements | 11 | 2,206 | department_admissions.id | 一個審查資料項目 |
| 14 | special_requirements | 7 | 13,236 | department_admissions.id | 一個特殊資格限制 |
| 15 | tech_screening_groups | 7 | 65 | department_admissions.id | 一個術科篩選群組 |
| 16 | tech_screening_items | 8 | 170 | tech_screening_groups.id | 一個術科篩選細項 |

### 2.3 時程與通知表 (3 張)

| # | 表名 | 列數 | 實際筆數 | 父表關聯 | 一筆資料代表 |
|---|------|------|---------|---------|-------------|
| 17 | admission_schedule | 14 | 2,206 | department_admissions.id | 一個招生時程 |
| 18 | admission_notices | 8 | 6,662 | department_admissions.id | 一條官方備註 |
| 19 | review_requirements | 11 | 2,206 | department_admissions.id | (已列於細項規則表) |

### 2.4 來源證據與審查表 (6 張)

| # | 表名 | 列數 | 實際筆數 | 說明 |
|---|------|------|---------|------|
| 20 | data_sources | 9 | 5 | 資料來源登錄 (批次層級) |
| 21 | source_records | 20 | 0 | **空表** - 來源證據鏈 (P5.17) |
| 22 | row_source_links | 7 | 0 | **空表** - 資料行與來源的連結 |
| 23 | classification_evidence | 14 | 0 | **空表** - 分類證據 |
| 24 | other_review_decisions | 16 | 0 | **空表** - 人工審核決策 |
| 25 | backfill_audit | 9 | 0 | **空表** - 回填審計 |

### 2.5 學生偏好表 (8 張)

| # | 表名 | 列數 | 實際筆數 | 說明 |
|---|------|------|---------|------|
| 26 | student_profiles | 6 | 0 | **空表** - 學生檔案 |
| 27 | student_exam_scores | 6 | 0 | **空表** - 學生考試分數 |
| 28 | student_special_scores | 6 | 0 | **空表** - 學生特殊分數 |
| 29 | student_region_preferences | 8 | 0 | **空表** - 地區偏好 |
| 30 | student_interest_preferences | 7 | 0 | **空表** - 興趣偏好 |
| 31 | student_aptitude_preferences | 8 | 0 | **空表** - 適性偏好 |
| 32 | student_department_preferences | 8 | 0 | **空表** - 科系偏好 |
| 33 | student_career_preferences | 7 | 0 | **空表** - 職涯偏好 |

### 2.6 系統表 (2 張)

| # | 表名 | 列數 | 實際筆數 | 說明 |
|---|------|------|---------|------|
| 34 | schema_migrations | 2 | 8 | 遷移記錄 |
| 35 | model_versions | 6 | 0 | **空表** - 模型版本 |

---

## 3. 每張表的完整欄位與型別

### 3.1 schools (67 筆)

| 欄位 | 型別 | NULL | 預設值 | 說明 |
|------|------|------|--------|------|
| id | UUID | NOT NULL | gen_random_uuid() | 主鍵 |
| school_code | TEXT | NOT NULL | UNIQUE | 學校代碼 (3 碼，如 001) |
| name | TEXT | NOT NULL | | 學校名稱 |
| short_name | TEXT | NULL | | 學校簡稱 |
| school_type | TEXT | NULL | | 學校類型 (public/private) |
| location | TEXT | NULL | | 地點 |
| created_at | TIMESTAMPTZ | NOT NULL | now() | 建立時間 |
| updated_at | TIMESTAMPTZ | NOT NULL | now() | 更新時間 |

**一筆資料單位**：一所學校，跨年度主檔，無 academic_year 欄位。

### 3.2 departments (2,211 筆)

| 欄位 | 型別 | NULL | 預設值 | 說明 |
|------|------|------|--------|------|
| id | UUID | NOT NULL | gen_random_uuid() | 主鍵 |
| school_id | UUID | NOT NULL | REFERENCES schools(id) | 所屬學校外鍵 |
| department_code | TEXT | NOT NULL | | 科系代碼 (6 碼) |
| name | TEXT | NOT NULL | | 科系名稱 |
| group_name | TEXT | NULL | | 招生組別 |
| is_active | BOOLEAN | NOT NULL | TRUE | 是否啟用 |
| created_at | TIMESTAMPTZ | NOT NULL | now() | 建立時間 |
| updated_at | TIMESTAMPTZ | NOT NULL | now() | 更新時間 |

**一筆資料單位**：一個科系，跨年度，與 school_id 組成 UNIQUE (school_id, department_code)。

**問題**：departments 無 year 欄位，無法區分不同年度的科系變動 (改名、合併、拆分)。

### 3.3 admission_programs (5 筆)

| 年度 | program_type | name |
|------|-------------|------|
| 111 | application | 大學個人申請 |
| 112 | application | 大學個人申請 |
| 113 | application | 大學個人申請 |
| 114 | application | 大學個人申請 |
| 115 | application | 大學個人申請 |

**一筆資料單位**：一個年度的招生管道，UNIQUE (year, program_type)。

### 3.4 department_admissions (2,208 筆)

**年度分佈**：114 年 = 1 筆 (TEST)，115 年 = 2,207 筆

| 欄位 | 型別 | NULL | 說明 | 115 年非NULL率 |
|------|------|------|------|-------------|
| id | UUID | NOT NULL | 主鍵 | - |
| year | INTEGER | NOT NULL | CHECK 100-200 | 100% |
| department_id | UUID | NOT NULL | FK → departments | 100% |
| program_id | UUID | NOT NULL | FK → admission_programs | 100% |
| quota | INTEGER | NOT NULL | CHECK >= 0 | 100% |
| chinese_requirement | TEXT | NULL | 國文檢定 | ~45.7% |
| english_requirement | TEXT | NULL | 英文檢定 | ~49.7% |
| math_a_requirement | TEXT | NULL | 數學A檢定 | ~34.2% |
| math_b_requirement | TEXT | NULL | 數學B檢定 | ~14.8% |
| social_requirement | TEXT | NULL | 社會檢定 | ~16.2% |
| science_requirement | TEXT | NULL | 自然檢定 | ~26.5% |
| english_listening_requirement | TEXT | NULL | 英聽檢定 | ~1.2% |
| screening_ratio_1 | NUMERIC | NULL | 篩選倍率1 | ~0.05% |
| screening_ratio_2 | NUMERIC | NULL | 篩選倍率2 | 0% |
| screening_ratio_3 | NUMERIC | NULL | 篩選倍率3 | 0% |
| screening_score_1 | TEXT | NULL | 篩選門檻1 | 0% |
| screening_score_2 | TEXT | NULL | 篩選門檻2 | 0% |
| screening_score_3 | TEXT | NULL | 篩選門檻3 | 0% |
| final_quota | INTEGER | NULL | 最終名額 | 0% |
| source_id | UUID | NULL | FK → data_sources | ~99.95% |
| source_url | TEXT | NULL | 來源URL (004 遷移新增) | ~99.9% |
| first_stage_weight | TEXT | NULL | 一階佔比 (004 遷移新增) | ~99.6% |
| second_stage_weight | TEXT | NULL | 二階佔比 (004 遷移新增) | 0% |
| created_at | TIMESTAMPTZ | NOT NULL | now() | - |
| updated_at | TIMESTAMPTZ | NOT NULL | now() | - |

**一筆資料單位**：一個年度×學校×科系×招生管道，UNIQUE (year, department_id, program_id)。

**關鍵問題**：
- `screening_ratio_*` 欄位幾乎全部為 NULL (1 行有值)，詳細倍率資料不在此表
- `screening_score_*` 欄位全部為 NULL
- `final_quota` 全部為 NULL
- `second_stage_weight` 全部為 NULL
- 檢定標準存為 TEXT，無結構化倍率資訊

### 3.5 historical_results (1 筆 - 僅 TEST)

| 欄位 | 值 (TEST 114 年) |
|------|-----------------|
| year | 114 |
| quota | 40 |
| applicants | 320 |
| screened | 120 |
| second_stage | NULL |
| admitted | 40 |
| waitlisted | NULL |
| minimum_score | NULL |
| average_score | NULL |

**一筆資料單位**：一個年度×學校×科系的歷史錄取統計。

**關鍵問題**：
- **歷史資料庫中完全沒有 111-113 年的任何歷史錄取統計**
- 僅 114 年有 1 筆 TEST 資料
- 所有 P8.5-P9.7 的歷史招生資料 (2,474 筆) 不在 Neon 中，僅存在於 research 檔案中

### 3.6 screening_subject_rules (5,965 筆 - 全部 115 年)

| 欄位 | 型別 | 說明 |
|------|------|------|
| id | UUID | 主鍵 |
| admission_id | UUID | FK → department_admissions (CASCADE) |
| position | INTEGER | 檢定順序 (>=1) |
| subject | TEXT | 科目名稱 |
| requirement | TEXT | 檢定標準 (如 前標) |
| multiplier | NUMERIC | 倍率 |
| score_method | TEXT | 採計方式 |
| status | TEXT | active/not_applicable/unknown |
| source_text | TEXT | 原始文字 |
| created_at/updated_at | TIMESTAMPTZ | - |

**一筆資料單位**：一個科系一階檢定科目規則，UNIQUE (admission_id, subject)。

### 3.7 second_stage_items (4,231 筆 - 全部 115 年)

| 欄位 | 型別 | 說明 |
|------|------|------|
| id | UUID | 主鍵 |
| admission_id | UUID | FK → department_admissions (CASCADE) |
| position | INTEGER | 項目順序 |
| name | TEXT | 項目名稱 |
| requirement | TEXT | 檢定/門檻 |
| weight | TEXT | 權重 (文字) |
| item_type | TEXT | 項目類型 (未分類) |
| description | TEXT | 說明 |
| source_text | TEXT | 原始文字 |
| created_at/updated_at | TIMESTAMPTZ | - |

**一筆資料單位**：一個二階甄試項目，UNIQUE (admission_id, position)。

### 3.8 screening_sequences (11,796 筆 - 全部 115 年)

| 欄位 | 型別 | 說明 |
|------|------|------|
| kind | TEXT | over_quota/tie_break |
| subjects | TEXT | 科目列表 |
| description | TEXT | 說明 |
| source_text | TEXT | 原始文字 |

**一筆資料單位**：一個超額篩選或同分參酌規則。

### 3.9 data_sources (5 筆)

| source_name | source_type | 備註 |
|-------------|-------------|------|
| official-cac-detail | official | 4 筆重複 (應為同一來源不同版本) |
| p1-test-seed | research_only | TEST 資料 |

**關鍵問題**：data_sources 有 4 筆 `official-cac-detail`，UNIQUE (source_name, data_version) 應該能區分，但 data_version 未查詢到。

### 3.10 source_records, row_source_links (0 筆 - 空表)

這兩張表 (P5.17 來源證據鏈) 完全沒有資料，表示歷史資料沒有來源證據鏈追溯。

---

## 4. 約束與索引

### 4.1 Primary Keys: 35 張表皆有 UUID id 主鍵
### 4.2 Foreign Keys: 20+ 條 FK，皆使用 ON DELETE RESTRICT 或 CASCADE
### 4.3 Unique Constraints:
- schools(school_code)
- departments(school_id, department_code)
- admission_programs(year, program_type)
- department_admissions(year, department_id, program_id)
- historical_results(year, department_id, program_id)
- 細項規則表皆有 (admission_id, ...) 唯一鍵

### 4.4 Check Constraints:
- 年度範圍: 100-200
- quota >= 0
- source_type 枚舉值
- status 枚舉值
- gender/region/direction 枚舉值

---

## 5. 資料量分析 (關鍵發現)

### 5.1 年度分佈

| 表 | 111 年 | 112 年 | 113 年 | 114 年 | 115 年 | 總計 |
|----|--------|--------|--------|--------|--------|------|
| schools | - | - | - | - | 67 | 67 (跨年度) |
| departments | - | - | - | - | 2,211 | 2,211 (跨年度) |
| admission_programs | 1 | 1 | 1 | 1 | 1 | 5 |
| department_admissions | 0 | 0 | 0 | 1 (TEST) | 2,207 | 2,208 |
| historical_results | 0 | 0 | 0 | 1 (TEST) | 0 | 1 |
| screening_subject_rules | 0 | 0 | 0 | 0 | 5,965 | 5,965 |
| second_stage_items | 0 | 0 | 0 | 0 | 4,231 | 4,231 |
| source_records | 0 | 0 | 0 | 0 | 0 | 0 |
| row_source_links | 0 | 0 | 0 | 0 | 0 | 0 |

### 5.2 關鍵發現: 歷史資料 (111-114) 完全不在 Neon 中

| 資料類型 | Neon 中筆數 | 應有筆數 | 狀態 |
|---------|-----------|---------|------|
| 歷史招生主紀錄 (111-114) | 1 (TEST) | ~2,474 | **缺失** |
| 歷史錄取統計 (111-114) | 1 (TEST) | ~2,474 | **缺失** |
| 歷史檢定標準 (111-114) | 0 | ~2,474×7科目 | **缺失** |
| 歷史倍率 (111-114) | 0 | ~2,474 | **缺失** |
| 歷史超篩順序 (111-114) | 0 | ~2,474 | **缺失** |

**所有 P8.5-P9.7 恢復的歷史資料僅存在於 `data/research/` 檔案中，未匯入 Neon。**

---

## 6. 欄位級 NULL 分析 (department_admissions, 2,208 筆)

| 欄位 | 非NULL | NULL | NULL 率 |
|------|--------|------|---------|
| quota | 2,208 | 0 | 0% |
| chinese_requirement | 1,009 | 1,199 | 54.3% |
| english_requirement | 1,098 | 1,110 | 50.3% |
| math_a_requirement | 754 | 1,454 | 65.9% |
| math_b_requirement | 327 | 1,881 | 85.2% |
| social_requirement | 357 | 1,851 | 83.8% |
| science_requirement | 586 | 1,622 | 73.5% |
| english_listening_requirement | 27 | 2,181 | 98.8% |
| screening_ratio_1 | 1 | 2,207 | 99.95% |
| screening_ratio_2 | 0 | 2,208 | 100% |
| screening_score_1 | 0 | 2,208 | 100% |
| final_quota | 0 | 2,208 | 100% |
| second_stage_weight | 0 | 2,208 | 100% |

**解讀**：檢定標準欄位以 TEXT 形式儲存，約 34%-50% 有值，但倍率欄位 (screening_ratio_*) 幾乎全部為 NULL，詳細倍率資訊應在 screening_subject_rules 子表中。

---

## 7. 結論: 現有架構問題

1. **歷史資料 (111-114) 未在 Neon 中**：P8.5-P9.7 的 2,474 筆歷史紀錄僅存在於 research 檔案
2. **source_records / row_source_links 空表**：無來源證據鏈追溯歷史資料
3. **無欄位級完整度追蹤**：無 historical_data_quality 表在 Neon 中
4. **screening_ratio_* 欄位荒廢**：詳細倍率資料不在 header 表中
5. **departments 無 year 欄位**：無法區分跨年度科系變動
