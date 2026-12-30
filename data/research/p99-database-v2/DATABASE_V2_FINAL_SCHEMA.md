# DATABASE_V2_FINAL_SCHEMA.md

# 資料庫 V2 最終架構定稿

> 階段：P9.9 歷史資料庫 V2 架構定稿、正規化與遷移設計
> 生成時間：2026-11-04
> 連線方式：Neon 唯讀參考 (DATABASE_URL)
> 寫入操作：0 (禁止任何 INSERT/UPDATE/DELETE/TRUNCATE/ALTER/DROP)
> 115 年資料：完全凍結，未受影響
> 執行狀態：僅產生本機 SQL 草稿，禁止連 Neon 執行

---

## 1. 架構設計原則

| 原則 | 說明 |
|------|------|
| P1 零破壞性變更 | 所有變更使用 `ADD COLUMN IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS`，不執行 DROP/ALTER 現有欄位，不刪除現有資料 |
| P2 向下相容 | 現有查詢與應用程式繼續運作，無需修改程式碼 |
| P3 年度隔離 | 111-114 年歷史資料與 115 年資料分開管理，不互相影響 |
| P4 可重複部署 | 同一份 SQL 可重複執行，不產生副作用 |
| P5 資料單位明確 | 每張表每一筆資料代表的業務單位必須明確定義 |
| P6 欄位級來源追溯 | 每個重要招生欄位都能追溯到具體來源文件、頁碼、區域、SHA-256 |
| P7 欄位級完整度 | 支援 8 種完整度狀態，不可將 NULL/0/未知/不適用混為一談 |
| P8 規則與結果分離 | 招生規則、招生統計、歷史錄取結果、考生個別資料嚴格分離 |

---

## 2. 資料表總覽 (V2)

V2 架構在現有 35 張表基礎上，**保留 33 張、新增 4 張、修改 3 張**，不刪除任何現有表。

### 2.1 保留不變的表格 (33 張)

| # | 表名 | 一筆資料代表 | 115 年筆數 | 111-114 年筆數 |
|---|------|-------------|-----------|---------------|
| 1 | schools | 一所學校 (跨年度主檔) | 67 | 67 (跨年度) |
| 2 | admission_programs | 一個年度招生管道 | 1 | 4 (111-114 各 1) |
| 3 | screening_subject_rules | 一階檢定科目規則 | 5,965 | 0 |
| 4 | screening_sequences | 超額篩選/同分參酌規則 | 11,796 | 0 |
| 5 | second_stage_items | 二階甄試項目 | 4,231 | 0 |
| 6 | apcs_requirements | APCS 科目要求 | 387 | 0 |
| 7 | review_requirements | 審查資料項目 | 2,206 | 0 |
| 8 | special_requirements | 特殊資格限制 | 13,236 | 0 |
| 9 | tech_screening_groups | 術科篩選群組 | 65 | 0 |
| 10 | tech_screening_items | 術科篩選細項 | 170 | 0 |
| 11 | admission_schedule | 招生時程 | 2,206 | 0 |
| 12 | admission_notices | 官方備註 | 6,662 | 0 |
| 13 | data_sources | 資料來源登錄 (批次層級) | 5 | 0 |
| 14 | data_import_runs | 匯入執行記錄 | 4 | 0 |
| 15 | schema_migrations | 遷移記錄 | 8 | 0 |
| 16 | model_versions | 模型版本 | 0 | 0 |
| 17-24 | student_profiles 等 8 張 | 學生偏好相關 | 0 | 0 |
| 25 | score_statistics | 五標統計 | 30 | 0 |
| 26 | score_distributions | 分數段分布 | 0 | 0 |
| 27 | admission_preferences | 偏好統計 | 0 | 0 |
| 28 | classification_evidence | 分類證據 (P5.17) | 0 | 0 |
| 29 | other_review_decisions | 人工審核決策 (P5.17) | 0 | 0 |
| 30 | backfill_audit | 回填審計 (P5.17) | 0 | 0 |

### 2.2 修改的表格 (3 張)

| # | 表名 | 修改內容 | 向下相容措施 |
|---|------|---------|------------|
| M1 | departments | ADD COLUMN academic_year INTEGER | 現有資料 academic_year = NULL，表示「跨年度主檔」 |
| M2 | department_admissions | ADD COLUMN admission_result_type, superscreen_marker, superscreen_subjects | ADD COLUMN IF NOT EXISTS，不影響現有資料 |
| M3 | historical_results | ADD COLUMN admission_result_type, result_year, result_source | ADD COLUMN IF NOT EXISTS，不影響現有資料 |

### 2.3 新增的表格 (4 張)

| # | 表名 | 一筆資料代表 | 預估筆數 (111-114) |
|---|------|-------------|-------------------|
| N1 | department_year_identity | 特定年度科系身份 (名稱、組別、代碼變動) | ~2,474 |
| N2 | historical_source_evidence | 欄位級來源證據 (來源文件、頁碼、區域、SHA-256) | ~16,000 |
| N3 | historical_field_completeness | 欄位級完整度狀態 (8 種狀態) | ~16,000 |
| N4 | historical_admission_results | 歷史錄取結果 (aggregate vs individual 嚴格分離) | 0 (需官方文件補回) |

**總表數：35 + 4 = 39 張**

---

## 3. 各表完整欄位定義

### 3.1 schools (保留不變)

| 欄位 | 型別 | NULL | 說明 |
|------|------|------|------|
| id | UUID | NOT NULL PK | 主鍵 |
| school_code | TEXT | NOT NULL UNIQUE | 學校代碼 (3 碼) |
| name | TEXT | NOT NULL | 學校名稱 |
| short_name | TEXT | NULL | 學校簡稱 |
| school_type | TEXT | NULL | 學校類型 |
| location | TEXT | NULL | 地點 |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |

**一筆資料單位**：一所學校，跨年度主檔。

---

### 3.2 departments (修改：ADD academic_year)

| 欄位 | 型別 | NULL | 說明 |
|------|------|------|------|
| id | UUID | NOT NULL PK | 主鍵 |
| school_id | UUID | NOT NULL FK → schools(id) | 所屬學校 |
| department_code | TEXT | NOT NULL | 科系代碼 (6 碼，穩定身份) |
| name | TEXT | NOT NULL | 科系名稱 (最新或標準名稱) |
| group_name | TEXT | NULL | 招生組別 (最新) |
| academic_year | INTEGER | NULL | 生效年度 (NULL = 跨年度主檔) |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE | 是否啟用 |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |

**一筆資料單位**：一個穩定科系識別。同一 school_id + department_code 可有多筆不同 academic_year，代表歷史變動。

**UNIQUE**：(school_id, department_code, academic_year) —— academic_year 為 NULL 時表示跨年度主檔，僅允許一筆。

---

### 3.3 department_year_identity (新增 N1)

跨年度科系身份映射表，處理更名、合併、拆分、組別變動。

| 欄位 | 型別 | NULL | 說明 |
|------|------|------|------|
| id | UUID | NOT NULL PK | 主鍵 |
| department_id | UUID | NOT NULL FK → departments(id) | 穩定科系身份 |
| academic_year | INTEGER | NOT NULL CHECK (100-200) | 學年度 |
| school_code | TEXT | NOT NULL | 學校代碼 (3 碼，冗餘以利查詢) |
| department_code_year | TEXT | NOT NULL | 該年度科系代碼 (6 碼) |
| department_name_year | TEXT | NOT NULL | 該年度科系名稱 |
| group_name_year | TEXT | NULL | 該年度招生組別 |
| identity_confidence | NUMERIC | CHECK (0-100) | 身份匹配信心分數 |
| identity_notes | TEXT | NULL | 身份判斷備註 (如「更名自 XX」、「合併自 XX+YY」) |
| source_image_id | TEXT | NULL | 來源圖片 ID |
| source_hash | TEXT | NULL | 圖片 SHA-256 |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |

**一筆資料單位**：特定年度的一個科系招生身份。

**UNIQUE**：(department_id, academic_year, department_code_year)

**關鍵設計**：
- 不依名稱相似度自動認定同一科系，身份判斷需人工確認或官方文件佐證
- identity_confidence 記錄匹配程度，低於閾值標記 manual_review
- 同一 department_id 不同年度可有不同名稱與代碼，支援更名/合併/拆分追蹤

---

### 3.4 admission_programs (保留不變)

| 欄位 | 型別 | NULL | 說明 |
|------|------|------|------|
| id | UUID | NOT NULL PK | 主鍵 |
| year | INTEGER | NOT NULL CHECK (100-200) | 學年度 |
| program_type | TEXT | NOT NULL CHECK (application/stars/distribution/tech_application) | 招生管道 |
| name | TEXT | NOT NULL | 管道名稱 |
| description | TEXT | NULL | 說明 |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |

**一筆資料單位**：一個年度的招生管道，**UNIQUE (year, program_type)**。

---

### 3.5 department_admissions (修改：ADD 3 欄位)

| 欄位 | 型別 | NULL | 說明 |
|------|------|------|------|
| id | UUID | NOT NULL PK | 主鍵 |
| year | INTEGER | NOT NULL CHECK (100-200) | 學年度 |
| department_identity_id | UUID | NOT NULL FK → department_year_identity(id) | 年度科系身份 (替代原 department_id) |
| program_id | UUID | NOT NULL FK → admission_programs(id) | 招生管道 |
| quota | INTEGER | NOT NULL CHECK >= 0 | 招生名額 |
| chinese_requirement | TEXT | NULL | 國文檢定標準 |
| english_requirement | TEXT | NULL | 英文檢定標準 |
| math_a_requirement | TEXT | NULL | 數學A檢定標準 |
| math_b_requirement | TEXT | NULL | 數學B檢定標準 |
| social_requirement | TEXT | NULL | 社會檢定標準 |
| science_requirement | TEXT | NULL | 自然檢定標準 |
| english_listening_requirement | TEXT | NULL | 英聽檢定標準 |
| screening_ratio_1 | NUMERIC | NULL | 篩選倍率1 (荒廢，保留相容) |
| screening_ratio_2 | NUMERIC | NULL | 篩選倍率2 (荒廢，保留相容) |
| screening_ratio_3 | NUMERIC | NULL | 篩選倍率3 (荒廢，保留相容) |
| screening_score_1 | TEXT | NULL | 篩選門檻1 (荒廢，保留相容) |
| screening_score_2 | TEXT | NULL | 篩選門檻2 (荒廢，保留相容) |
| screening_score_3 | TEXT | NULL | 篩選門檻3 (荒廢，保留相容) |
| final_quota | INTEGER | NULL CHECK >= 0 | 最終名額 (荒廢，保留相容) |
| admission_result_type | TEXT | NULL CHECK ('aggregate','individual') | 結果類型 (新增) |
| superscreen_marker | TEXT | NULL CHECK ('*','--') | 超篩記號 (新增) |
| superscreen_subjects | TEXT | NULL | 超篩科目 (新增) |
| source_id | UUID | NULL FK → data_sources(id) | 來源 (批次層級) |
| source_url | TEXT | NULL | 來源 URL |
| first_stage_weight | TEXT | NULL | 一階佔比 |
| second_stage_weight | TEXT | NULL | 二階佔比 |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |

**一筆資料單位**：一個年度×學校×年度科系身份×招生管道的招生主紀錄。

**UNIQUE**：(year, department_identity_id, program_id) —— 防止同一組別/管道重複

**關鍵設計**：
- department_identity_id 取代原 department_id，支援跨年度科系身份變動
- superscreen_marker / superscreen_subjects 專門儲存超篩資訊，不與檢定標準混淆
- admission_result_type 區分 aggregate/individual，本系統僅處理 aggregate

---

### 3.6 screening_subject_rules (保留不變，但建議加 source_id)

| 欄位 | 型別 | NULL | 說明 |
|------|------|------|------|
| id | UUID | NOT NULL PK | 主鍵 |
| admission_id | UUID | NOT NULL FK → department_admissions(id) CASCADE | 所屬招生紀錄 |
| position | INTEGER | NOT NULL CHECK >= 1 | 檢定順序 |
| subject | TEXT | NOT NULL | 科目名稱 |
| requirement | TEXT | NULL | 檢定標準 (前標/頂標/均標/後標/底標/--/A) |
| multiplier | NUMERIC | NULL | 篩選倍率 (1-20) |
| score_method | TEXT | NULL | 採計方式 |
| status | TEXT | NOT NULL DEFAULT 'active' CHECK ('active','not_applicable','unknown') | 規則狀態 |
| source_text | TEXT | NOT NULL | 原始文字 |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |

**一筆資料單位**：一個科系一階檢定科目規則，**UNIQUE (admission_id, subject)**。

**建議增強**：後續可加 source_id FK → data_sources(id) 以支援欄位級來源追溯。

---

### 3.7 screening_sequences (保留不變)

| 欄位 | 型別 | NULL | 說明 |
|------|------|------|------|
| id | UUID | NOT NULL PK | 主鍵 |
| admission_id | UUID | NOT NULL FK → department_admissions(id) CASCADE | 所屬招生紀錄 |
| kind | TEXT | NOT NULL CHECK ('over_quota','tie_break') | 規則類型 |
| position | INTEGER | NOT NULL CHECK >= 1 | 順序 |
| subjects | TEXT | NULL | 科目列表 |
| description | TEXT | NOT NULL | 說明 |
| source_text | TEXT | NOT NULL | 原始文字 |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |

**一筆資料單位**：一個超額篩選或同分參酌規則，**UNIQUE (admission_id, kind, position)**。

---

### 3.8 second_stage_items (保留不變)

| 欄位 | 型別 | NULL | 說明 |
|------|------|------|------|
| id | UUID | NOT NULL PK | 主鍵 |
| admission_id | UUID | NOT NULL FK → department_admissions(id) CASCADE | 所屬招生紀錄 |
| position | INTEGER | NOT NULL CHECK >= 1 | 項目順序 |
| name | TEXT | NOT NULL | 項目名稱 |
| requirement | TEXT | NULL | 檢定/門檻 |
| weight | TEXT | NULL | 評分占比 (文字，需轉換為數值) |
| item_type | TEXT | NULL | 項目類型 (未分類) |
| description | TEXT | NULL | 說明 |
| source_text | TEXT | NOT NULL | 原始文字 |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |

**一筆資料單位**：一個二階甄試項目，**UNIQUE (admission_id, position)**。

**重要區分**：weight (評分占比) ≠ screening_ratio (篩選倍率)，不可混用。

---

### 3.9 historical_source_evidence (新增 N2)

欄位級來源證據表，取代空表 source_records + row_source_links 的職能。

| 欄位 | 型別 | NULL | 說明 |
|------|------|------|------|
| id | UUID | NOT NULL PK | 主鍵 |
| admission_year | INTEGER | NOT NULL CHECK (100-200) | 學年度 |
| school_code | TEXT | NOT NULL | 學校代碼 (3 碼) |
| department_code | TEXT | NOT NULL | 科系代碼 (6 碼) |
| field_name | TEXT | NOT NULL | 欄位名稱 (如 quota, chinese_requirement, multiplier) |
| source_image_id | TEXT | NOT NULL | 來源圖片 ID (如 114_001) |
| source_hash | TEXT | NOT NULL | 圖片 SHA-256 (完整) |
| source_type | TEXT | NOT NULL CHECK ('photo','official_doc','university_doc') | 來源類型 |
| source_url | TEXT | NULL | 來源文件 URL |
| page_number | INTEGER | NULL | 頁碼 |
| bbox_x | INTEGER | NULL | OCR 詞級 x 座標 |
| bbox_y | INTEGER | NULL | OCR 詞級 y 座標 |
| bbox_width | INTEGER | NULL | OCR 詞級寬度 |
| bbox_height | INTEGER | NULL | OCR 詞級高度 |
| ocr_confidence | NUMERIC | NULL | OCR 信心分數 (0-100) |
| extraction_method | TEXT | NULL | 解析方法 (如 'ocr_column_based','tsv_column_based') |
| original_text | TEXT | NULL | OCR 原始文字 |
| standardized_value | TEXT | NULL | 標準化後的值 |
| field_status | TEXT | NOT NULL CHECK ('verified','extracted','missing_source','not_collected','ocr_failed','manual_review','not_applicable','unknown') | 欄位狀態 |
| verified_by | TEXT | NULL | 驗證者 |
| verified_at | TIMESTAMPTZ | NULL | 驗證時間 |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |

**一筆資料單位**：一個欄位在特定來源圖片中的證據記錄。

**UNIQUE**：(admission_year, school_code, department_code, field_name, source_image_id)

**關鍵設計**：
- 不僅綁定整筆 department_admissions，能追溯到具體欄位、頁碼、區域
- 原始 OCR 結果不被人工修正覆蓋，standardized_value 分開儲存
- 同一欄位可有多個來源證據，支援來源衝突記錄

---

### 3.9b historical_source_evidence_link (新增，連結證據與資料行)

將 source_records + row_source_links 合併後的實作表，連結證據與資料行。

| 欄位 | 型別 | NULL | 說明 |
|------|------|------|------|
| id | UUID | NOT NULL PK | 主鍵 |
| evidence_id | UUID | NOT NULL FK → historical_source_evidence(id) CASCADE | 來源證據 |
| table_name | TEXT | NOT NULL CHECK ('department_admissions','screening_subject_rules','second_stage_items','screening_sequences','apcs_requirements','review_requirements','special_requirements','tech_screening_items','historical_admission_results') | 目標表名 |
| row_id | UUID | NOT NULL | 目標資料行 ID |
| field_name | TEXT | NULL | 具體欄位名稱 (NULL = 整行) |
| verification_level | TEXT | NOT NULL CHECK ('none','structural','cross_checked','primary_verified') | 驗證層級 |
| linked_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | 連結時間 |
| notes | TEXT | NULL | 備註 |

**一筆資料單位**：一個來源證據與一個資料行 (或欄位) 的連結。

**UNIQUE**：(evidence_id, table_name, row_id, field_name)

---

### 3.10 historical_field_completeness (新增 N3)

欄位級完整度追蹤表。

| 欄位 | 型別 | NULL | 說明 |
|------|------|------|------|
| id | UUID | NOT NULL PK | 主鍵 |
| admission_year | INTEGER | NOT NULL CHECK (100-200) | 學年度 |
| school_code | TEXT | NOT NULL | 學校代碼 |
| department_code | TEXT | NOT NULL | 科系代碼 |
| program_type | TEXT | NOT NULL | 招生管道 |
| field_name | TEXT | NOT NULL | 欄位名稱 |
| field_status | TEXT | NOT NULL CHECK ('verified','extracted','missing_source','not_collected','ocr_failed','manual_review','not_applicable','unknown') | 欄位狀態 |
| confidence | NUMERIC | CHECK (0-100) | 完整度信心分數 |
| source_text | TEXT | NULL | 原始文字 |
| standardized_value | TEXT | NULL | 標準化後的值 |
| source_image_id | TEXT | NULL | 來源圖片 ID |
| source_hash | TEXT | NULL | 圖片 SHA-256 前 16 碼 |
| bbox_x | INTEGER | NULL | OCR 詞級 x 座標 |
| bbox_y | INTEGER | NULL | OCR 詞級 y 座標 |
| verification_source | TEXT | NULL | 驗證來源 (如 'ground_truth_114_001') |
| verified_at | TIMESTAMPTZ | NULL | 驗證時間 |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |

**一筆資料單位**：一個欄位在特定年度×學校×科系×管道下的完整度狀態。

**UNIQUE**：(admission_year, school_code, department_code, program_type, field_name)

**完整度分數計算**：完整度分數 = 基礎分(100) × 來源權重 × 驗證權重 × 信心係數

---

### 3.11 historical_admission_results (新增 N4)

歷史錄取結果表，與招生規則嚴格分離。

| 欄位 | 型別 | NULL | 說明 |
|------|------|------|------|
| id | UUID | NOT NULL PK | 主鍵 |
| admission_year | INTEGER | NOT NULL CHECK (100-200) | 學年度 |
| school_code | TEXT | NOT NULL | 學校代碼 |
| department_code | TEXT | NOT NULL | 科系代碼 |
| program_type | TEXT | NOT NULL | 招生管道 |
| result_type | TEXT | NOT NULL CHECK ('aggregate','individual') | 結果類型 (本系統僅處理 aggregate) |
| quota | INTEGER | NULL CHECK >= 0 | 招生名額 |
| applicants_count | INTEGER | NULL CHECK >= 0 | 報名人數 |
| first_stage_pass_count | INTEGER | NULL CHECK >= 0 | 一階通過人數 |
| second_stage_registered_count | INTEGER | NULL CHECK >= 0 | 二階報名人數 |
| admitted_count | INTEGER | NULL CHECK >= 0 | 錄取人數 (正取+備取遞補) |
| regular_admission_count | INTEGER | NULL CHECK >= 0 | 正取人數 |
| waitlist_count | INTEGER | NULL CHECK >= 0 | 備取人數 |
| final_admission_count | INTEGER | NULL CHECK >= 0 | 最終錄取人數 |
| minimum_admission_score | TEXT | NULL | 最低錄取分數 |
| admission_score_distribution | TEXT | NULL | 錄取分數分布 |
| source_id | UUID | NULL FK → data_sources(id) | 來源 |
| created_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |
| updated_at | TIMESTAMPTZ | NOT NULL DEFAULT now() | - |

**一筆資料單位**：一個年度×學校×科系×管道×結果類型的歷史錄取統計。

**UNIQUE**：(admission_year, school_code, department_code, program_type, result_type)

**重要區分**：
- admitted_count (錄取人數) ≠ regular_admission_count (正取人數) ≠ waitlist_count (備取人數) ≠ final_admission_count (最終錄取人數)
- result_type = 'aggregate' 為校系層級彙總統計，'individual' 為考生個別記錄 (本系統嚴禁處理 individual)
- 不與 department_admissions 直接 FK，透過 (admission_year, school_code, department_code, program_type) 邏輯關聯

---

### 3.12 historical_results (修改：ADD 3 欄位，保留相容)

現有 historical_results 僅有 1 筆 TEST 資料，保留並擴充：

| 新增欄位 | 型別 | 說明 |
|---------|------|------|
| admission_result_type | TEXT | NULL CHECK ('aggregate','individual') | 結果類型 |
| result_year | INTEGER | NULL CHECK (100-200) | 結果年度 (與 year 冗餘，為查詢方便) |
| result_source | TEXT | NULL | 資料來源 |

**向下相容**：現有資料的新欄位設為 NULL，不影響既有查詢。

---

### 3.13 來源證據表現狀 (source_records / row_source_links)

保留現有空表，不刪除。新增的 historical_source_evidence + historical_source_evidence_link 將承擔來源證據鏈職能。未來可考慮將 source_records / row_source_links 標記為 deprecated。

---

## 4. 主外鍵與唯一鍵摘要

| 表 | 主鍵 | 外鍵 | 唯一鍵 |
|----|------|------|--------|
| schools | id | - | school_code |
| departments | id | school_id → schools | (school_id, department_code, academic_year) |
| department_year_identity | id | department_id → departments | (department_id, academic_year, department_code_year) |
| admission_programs | id | - | (year, program_type) |
| department_admissions | id | department_identity_id → department_year_identity, program_id → admission_programs | (year, department_identity_id, program_id) |
| screening_subject_rules | id | admission_id → department_admissions | (admission_id, subject) |
| screening_sequences | id | admission_id → department_admissions | (admission_id, kind, position) |
| second_stage_items | id | admission_id → department_admissions | (admission_id, position) |
| historical_source_evidence | id | - | (admission_year, school_code, department_code, field_name, source_image_id) |
| historical_source_evidence_link | id | evidence_id → historical_source_evidence | (evidence_id, table_name, row_id, field_name) |
| historical_field_completeness | id | - | (admission_year, school_code, department_code, program_type, field_name) |
| historical_admission_results | id | - | (admission_year, school_code, department_code, program_type, result_type) |
| historical_results | id | department_id → departments, program_id → admission_programs | (year, department_id, program_id) |

---

## 5. 索引建議

| 表 | 索引欄位 | 說明 |
|----|---------|------|
| department_year_identity | (department_id, academic_year) | 支援跨年度科系查詢 |
| department_year_identity | (school_code, academic_year, department_code_year) | 支援按年度查找科系 |
| department_admissions | (year, department_identity_id) | 支援年度×科系查詢 |
| historical_source_evidence | (admission_year, school_code, department_code, field_name) | 支援欄位級來源追溯 |
| historical_source_evidence | (source_hash) | 支援圖片去重 |
| historical_field_completeness | (admission_year, school_code, department_code, field_name) | 支援完整度查詢 |
| historical_field_completeness | (field_status) | 支援缺漏欄位自動找出 |
| historical_admission_results | (admission_year, school_code, department_code, result_type) | 支援錄取結果查詢 |
| historical_admission_results | (result_type) | 支援 aggregate/individual 區分查詢 |

---

## 6. 資料單位摘要表

| 表 | 一筆資料代表 | 關鍵區分 |
|----|-------------|---------|
| schools | 一所學校 | 跨年度主檔，無 year |
| departments | 一個穩定科系識別 | school_id + department_code，可跨年度 |
| department_year_identity | 特定年度科系身份 | 處理更名/合併/拆分，identity_confidence |
| admission_programs | 一個年度招生管道 | year + program_type |
| department_admissions | 年度招生主紀錄 | year × 科系身份 × 管道，quota 必填 |
| screening_subject_rules | 一階檢定科目規則 | 科目 + 檢定標準 + 倍率 |
| screening_sequences | 超額篩選/同分參酌規則 | kind = over_quota/tie_break |
| second_stage_items | 二階甄試項目 | weight = 評分占比，不與倍率混用 |
| historical_source_evidence | 欄位級來源證據 | 原始文字不被覆蓋，standardized_value 分開 |
| historical_source_evidence_link | 證據與資料行連結 | 支援欄位級追溯 |
| historical_field_completeness | 欄位級完整度狀態 | 8 種狀態，不可混為一談 |
| historical_admission_results | 歷史錄取結果 | result_type 區分 aggregate/individual |
| historical_results | 歷史錄取結果 (舊表相容) | 保留既有結構，新增 3 欄位 |

---

## 7. 與 P9.8 建議的差異說明

| 項目 | P9.8 建議 | P9.9 最終 | 說明 |
|------|----------|----------|------|
| departments 年度欄位 | ADD academic_year | ADD academic_year | 一致 |
| department_admissions 關聯 | 直接 FK → departments | FK → department_year_identity | P9.9 引入中間層支援更名/合併/拆分 |
| source_records + row_source_links | 合併為 historical_source_evidence | 分為 historical_source_evidence + historical_source_evidence_link | P9.9 更細緻，支援欄位級連結 |
| historical_admission_results | 新增 | 新增 | 一致 |
| historical_field_completeness | 新增 | 新增 | 一致 |
| screening_subject_rules source_id | 未新增 | 建議後續新增 | P9.9 保留相容，不強制 |

---

## 8. 結語

V2 架構在保留現有 35 張表的基礎上，新增 4 張核心表、修改 3 張表，達到：
1. 跨年度科系變動有明確管理 (department_year_identity)
2. 每個欄位來源可追溯 (historical_source_evidence + link)
3. 欄位級完整度可自動計算 (historical_field_completeness)
4. 招生規則與錄取結果嚴格分離 (historical_admission_results)
5. NULL/0/未知/不適用有明確語義 (8 種 field_status)
6. 115 年資料完全不受影響 (僅 ADD COLUMN，不修改現有資料)
