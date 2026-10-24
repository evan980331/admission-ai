# 資料品質欄位覆蓋率報告（2026-10-24）

> 唯讀稽核，未修改正式資料。依據：Git HEAD、實際 DB（Neon production）、程式碼、測試結果。
> 統計條件：`department_admissions` 年度=115，n=2206（除非另有註明）；`second_stage_items` 年度=115，n=4200。

## 1. 主表：department_admissions（115 年，n=2206）

| 欄位 | 型別 | NULL 數 | 非 NULL 數 | 覆蓋率 | 語意說明 |
|------|------|---------|-----------|--------|---------|
| id | uuid | 0 | 2206 | 100% | 主鍵 |
| year | integer | 0 | 2206 | 100% | 招生年度（115） |
| department_id | uuid | 0 | 2206 | 100% | 外鍵 → departments.id |
| program_id | uuid | 0 | 2206 | 100% | 外鍵 → admission_programs.id |
| quota | integer | 0 | 2206 | 100% | 招生名額，全非空 |
| chinese_requirement | text | 1198 | 1008 | 45.7% | 國文檢定要求，NULL = 缺漏 |
| english_requirement | text | 1109 | 1097 | 49.7% | 英文檢定要求 |
| math_a_requirement | text | 1453 | 753 | 34.1% | 數學 A 檢定要求 |
| math_b_requirement | text | 1880 | 326 | 14.8% | 數學 B 檢定要求 |
| social_requirement | text | 1850 | 356 | 16.1% | 社會檢定要求 |
| science_requirement | text | 1621 | 585 | 26.5% | 自然檢定要求 |
| english_listening_requirement | text | — | — | — | 英聽檢定要求（未在 NULL 統計中列出） |
| screening_ratio_1 | numeric | 2206 | 0 | 0% | 一階超篩倍率 1，全部 NULL（語意正確：明細頁為每科倍率） |
| screening_ratio_2 | numeric | 2207 | 0 | 0% | 一階超篩倍率 2 |
| screening_ratio_3 | numeric | 2207 | 0 | 0% | 一階超篩倍率 3 |
| screening_score_1 | text | 2207 | 0 | 0% | 一階超篩分數 1 |
| screening_score_2 | text | 2207 | 0 | 0% | 一階超篩分數 2 |
| screening_score_3 | text | 2207 | 0 | 0% | 一階超篩分數 3 |
| final_quota | integer | — | — | — | 最終名額（未在 NULL 統計中列出） |
| source_id | uuid | — | — | — | 外鍵 → data_sources.id |
| source_url | text | 1 | 2205 | 99.95% | 1 筆為 TEST-CS 種子（research_only） |
| first_stage_weight | text | 7 | 2199 | 99.7% | 一階整體權重 |
| second_stage_weight | text | 2207 | 0 | 0% | 二階整體權重，全部 NULL（語意正確：個別 weight 在子表） |
| created_at | timestamptz | 0 | 2206 | 100% | 建立時間 |
| updated_at | timestamptz | 0 | 2206 | 100% | 更新時間 |

### 主表缺值語意註記

- `NULL` = 缺漏，永不補 0。檢定欄位 NULL 表示該科目無檢定要求（純術科系等）。
- `screening_ratio_*` 全 NULL 為設計使然：明細頁只提供每科倍率，不提供 aggregate ratio。
- `second_stage_weight` 全 NULL 為設計使然：個別二階項目的 weight 已存於 `second_stage_items.weight`，不存在「整體二階權重」這個概念。

## 2. 子表：second_stage_items（115 年，n=4200）

| 欄位 | 型別 | NULL 數 | 非 NULL 數 | 覆蓋率 | 語意說明 |
|------|------|---------|-----------|--------|---------|
| id | uuid | 0 | 4200 | 100% | 主鍵 |
| admission_id | uuid | 0 | 4200 | 100% | 外鍵 → department_admissions.id |
| position | integer | 0 | 4200 | 100% | 項目順序 |
| name | text | 0 | 4200 | 100% | 甄試項目名稱 |
| requirement | text | — | — | — | 項目要求（部分 NULL） |
| weight | text | — | — | — | 項目權重（百分比文字，如 "25%"） |
| item_type | text | 4178 | 22 | 0.5% | 分類：interview/review/written/practical/portfolio/other/unknown |
| description | text | — | — | — | 項目說明 |
| source_text | text | 0 | 4200 | 100% | 原始來源文字（全部非 null） |
| created_at | timestamptz | 0 | 4200 | 100% | 建立時間 |
| updated_at | timestamptz | 0 | 4200 | 100% | 更新時間 |

### item_type 分類分布（分類器規則 IT-01..05）

| 分類 | 筆數 | 佔比 | 規則 | 語意 |
|------|------|------|------|------|
| review | 2208 | 52.6% | IT-03（含「審查」） | 審查資料 |
| interview | 1753 | 41.7% | IT-01（含「面試/口試/面談」） | 面試 |
| written | 133 | 3.2% | IT-02（含「筆試/測驗/學科」） | 筆試 |
| practical | 13 | 0.3% | IT-04（含「實作/實驗/術科/實測」） | 實作/術科 |
| portfolio | 1 | 0.02% | IT-05（含「作品/備審」） | 作品集 |
| other | 92 | 2.2% | 無規則匹配 | 待人工複核 |
| unknown | 0 | 0% | — | 空名稱 |

- **21 筆已有 item_type**（測試資料，source_text="測試"），已排除於回填候選。
- **92 筆 `other`** 待人工複核，不得強制分類。
- 分類器規則命中 4108/4200（97.8%），但 evidence_verified = 0，故 0 筆符合自動回填。

### 項目數量分布（每 admission 的 SSI 數）

| 項目數 | admissions 數 | 佔比 |
|--------|--------------|------|
| 1 | 320 | 14.5% |
| 2 | 1809 | 82.0% |
| 3 | 71 | 3.2% |
| 4 | 3 | 0.1% |
| 5 | 3 | 0.1% |
| 0 | 1 | 0.05%（無任何 SSI） |

## 3. 子表：screening_subject_rules（115 年，n=5965）

- 7 admissions 無 SSR（應檢查是否為純術科系）
- 欄位：position, subject, requirement, multiplier, score_method, status, source_text

## 4. 子表：tech_screening（115 年）

| 表 | 列數 | 說明 |
|----|------|------|
| tech_screening_groups | 65 | 術科區塊，weight_status: shared 47 / attributed_to_stage2 18 |
| tech_screening_items | 170 | 術科項目，65 筆 multiplier NULL |
| admissions 無 tech | 2142 | 多數為非術科系，需建立適用性分類 |

## 5. 子表：other 子表（115 年）

| 表 | 列數 | 說明 |
|----|------|------|
| apcs_requirements | 387 | 僅 APCS 群系所攜帶 |
| special_requirements | 6 kinds × 2206 | 性別/外加/離島/視力等，可能為 placeholder 全填 |
| review_requirements | 2206 | 審查資料項目 |
| admission_notices | — | 備註 |
| admission_schedule | — | 時程 |

## 6. 來源追溯欄位覆蓋率

| 表 | source_url | retrieved_at | parser_version | data_version | source_id |
|------|-----------|-------------|---------------|-------------|----------|
| department_admissions | 1 NULL (99.95%) | — | — | — | — |
| data_sources (5 筆) | — | 1 有，4 無 | 1 有，4 無 | 5 有 | — |
| data_import_runs (4 筆) | — | — | 4 有 | 4 有 | — |

### 來源追溯缺口

1. `department_admissions.source_url`：1 筆 NULL（TEST-CS 種子，research_only，非正式缺漏）。
2. `data_sources`：4 筆 official 來源缺 `retrieved_at`/`parser_version`/`source_url`，需人工補，不可虛構。

## 7. 跨表關聯完整性

| 關聯 | 孤兒數 | 說明 |
|------|--------|------|
| department_admissions → departments | 0 | 完整 |
| departments → schools | 0 | 完整 |
| second_stage_items → department_admissions | 0 | 完整 |
| screening_subject_rules → department_admissions | 0 | 完整 |
| tech_screening_items → tech_screening_groups | 0 | 完整 |
| tech_screening_groups → department_admissions | 0 | 完整 |

## 8. 重複與唯一性

| 檢查 | 結果 |
|------|------|
| department_admissions UNIQUE (year, department_id, program_id) | 通過，0 重複 |
| second_stage_items UNIQUE (admission_id, position) | 通過，0 重複 |
| 第二階段項目重複名稱 per admission | 3 組（需人工確認是否為正確重複） |

## 9. 歷史資料（111–114 年）

| 年度 | department_admissions | second_stage_items | 說明 |
|------|----------------------|-------------------|------|
| 114 | 1 (TEST) | 0 | 僅測試種子，非正式資料 |
| 113 | 0 | 0 | 本地零檔，僅第三方斷言 |
| 112 | 0 | 0 | 本地零檔，僅第三方斷言 |
| 111 | 0 | 0 | 本地零檔，僅第三方斷言 |

## 10. 欄位覆蓋率摘要

| 維度 | 覆蓋率 | 說明 |
|------|--------|------|
| 主表欄位完整性 | 99.7% | 僅 first_stage_weight 7 NULL、source_url 1 NULL（TEST 種子） |
| 二階項目分類 | 0.5% | item_type 4178 NULL，需人工/規則分類 |
| 來源追溯完整性 | 80% | 4/5 data_sources 缺追溯欄位 |
| 歷史資料完整性 | 0% | 111–114 無正式歷史資料（僅 114 TEST 1 筆） |

## 11. 建議優先修復順序

1. **P0**：補 `item_type` 分類與回填（需 evidenceVerified 獨立驗證步驟）
2. **P0**：補 `source_url` NULL 與 `data_sources` 追溯欄位
3. **P1**：區分 `tech_screening` 適用範圍（2142 admissions 無 tech 多數不適用）
4. **P2**：`special_requirements` 全填是否正確驗證
5. **P2**：111–114 年歷史資料來源登錄與缺口報告
6. **P2**：Big5 mojibake 在 `departments.name` 中的處理（唯讀發現，未修改）
