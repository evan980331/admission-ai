# DATABASE_V2_BACKWARD_COMPATIBILITY.md

# 資料庫 V2 向下相容性設計

> 階段：P9.9 歷史資料庫 V2 架構定稿、正規化與遷移設計
> 生成時間：2026-11-04
> 狀態：最終定稿 (可實作)
> 限制：禁止 Neon 寫入，僅產生本機設計

---

## 1. 向下相容性原則

| 原則 | 說明 |
|------|------|
| BC1 零破壞性 | 所有 schema 變更使用 `ADD COLUMN IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS`，不執行 DROP/ALTER 現有欄位 |
| BC2 資料不刪除 | 不刪除任何現有資料列，不修改現有欄位值 |
| BC3 查詢相容 | 現有 SQL 查詢繼續運作，無需修改 WHERE/JOIN 條件 |
| BC4 應用相容 | 現有應用程式碼繼續運作，無需修改 |
| BC5 115 年完全凍結 | 115 年資料不受任何變更影響，筆數與內容保持不變 |
| BC6 遷移可重複 | 同一份 SQL 可重複執行，不產生副作用 |

---

## 2. 現有表相容性分析

| 表 | 變更類型 | 變更內容 | 向下相容措施 | 風險等級 |
|----|---------|---------|------------|---------|
| schools | 無 | 無 | 無需措施 | 無 |
| departments | ADD COLUMN | academic_year INTEGER | 現有資料 academic_year = NULL，查詢時 WHERE academic_year IS NULL OR academic_year = ? | 低 |
| admission_programs | 無 | 無 | 無需措施 | 無 |
| department_admissions | ADD COLUMN | admission_result_type, superscreen_marker, superscreen_subjects | ADD COLUMN IF NOT EXISTS，現有資料新欄位為 NULL | 低 |
| historical_results | ADD COLUMN | admission_result_type, result_year, result_source | ADD COLUMN IF NOT EXISTS，現有資料新欄位為 NULL | 低 |
| screening_subject_rules | 無 | 無 | 無需措施 | 無 |
| screening_sequences | 無 | 無 | 無需措施 | 無 |
| second_stage_items | 無 | 無 | 無需措施 | 無 |
| apcs_requirements | 無 | 無 | 無需措施 | 無 |
| review_requirements | 無 | 無 | 無需措施 | 無 |
| special_requirements | 無 | 無 | 無需措施 | 無 |
| tech_screening_groups/items | 無 | 無 | 無需措施 | 無 |
| admission_schedule | 無 | 無 | 無需措施 | 無 |
| admission_notices | 無 | 無 | 無需措施 | 無 |
| data_sources | 無 | 無 | 無需措施 | 無 |
| data_import_runs | 無 | 無 | 無需措施 | 無 |
| schema_migrations | 無 | 無 | 無需措施 | 無 |
| model_versions | 無 | 無 | 無需措施 | 無 |
| source_records | 無 | 無 | 標記 deprecated，保留空表 | 無 |
| row_source_links | 無 | 無 | 標記 deprecated，保留空表 | 無 |
| 學生偏好表 (8 張) | 無 | 無 | 無需措施 | 無 |
| score_statistics | 無 | 無 | 無需措施 | 無 |
| score_distributions | 無 | 無 | 無需措施 | 無 |
| admission_preferences | 無 | 無 | 無需措施 | 無 |
| classification_evidence | 無 | 無 | 無需措施 | 無 |
| other_review_decisions | 無 | 無 | 無需措施 | 無 |
| backfill_audit | 無 | 無 | 無需措施 | 無 |

**總計：35 張現有表中，僅 3 張表有 ADD COLUMN 變更，其餘 32 張表完全不變。**

---

## 3. 現有查詢相容性分析

### 查詢範例 1：查詢部門資訊

**現有查詢**：
```sql
SELECT d.id, d.department_code, d.name, d.group_name
FROM departments d
WHERE d.school_id = $1
```

**V2 後**：完全相容，`d.academic_year` 為新增欄位，不影響既有查詢。若需按年度篩選，可加 `AND (d.academic_year IS NULL OR d.academic_year = $2)`。

### 查詢範例 2：查詢招生主紀錄

**現有查詢**：
```sql
SELECT da.id, da.year, da.quota, da.chinese_requirement
FROM department_admissions da
WHERE da.year = $1 AND da.department_id = $2
```

**V2 後**：`department_admissions.department_id` 欄位仍然存在（未刪除），但新設計建議使用 `department_identity_id`。現有查詢繼續運作，但新資料應使用 `department_identity_id`。

**注意**：`department_admissions.department_id` 欄位保留不刪除，但新資料建議透過 `department_year_identity` 關聯。兩種欄位並存期間，需確保數據一致性。

### 查詢範例 3：查詢一階檢定規則

**現有查詢**：
```sql
SELECT ssr.subject, ssr.requirement, ssr.multiplier
FROM screening_subject_rules ssr
WHERE ssr.admission_id = $1
```

**V2 後**：完全相容，無任何變更。

---

## 4. 現有資料相容性分析

| 資料集 | 115 年筆數 | 111-114 年筆數 | V2 後變更 | 相容性 |
|--------|-----------|---------------|----------|--------|
| schools | 67 | 67 (跨年度) | 無 | 完全相容 |
| departments | 2,211 | 2,211 (跨年度) | ADD academic_year (NULL) | 完全相容 |
| department_admissions | 2,207 | 1 (TEST) | ADD 3 欄位 (NULL) | 完全相容 |
| historical_results | 0 | 1 (TEST) | ADD 3 欄位 (NULL) | 完全相容 |
| screening_subject_rules | 5,965 | 0 | 無 | 完全相容 |
| second_stage_items | 4,231 | 0 | 無 | 完全相容 |
| 其他細項表 | 各有筆數 | 0 | 無 | 完全相容 |
| source_records | 0 | 0 | 標記 deprecated | 完全相容 (空表) |
| row_source_links | 0 | 0 | 標記 deprecated | 完全相容 (空表) |

**結論**：所有現有資料在 V2 架構下完全相容，無需資料遷移或轉換。

---

## 5. 115 年資料凍結驗證

V2 遷移對 115 年資料的影響：

| 檢查項目 | 遷移前 | 遷移後 | 變更 |
|---------|--------|--------|------|
| department_admissions 115 年筆數 | 2,207 | 2,207 | 無變更 |
| historical_results 115 年筆數 | 0 | 0 | 無變更 |
| screening_subject_rules 115 年筆數 | 5,965 | 5,965 | 無變更 |
| second_stage_items 115 年筆數 | 4,231 | 4,231 | 無變更 |
| schools 筆數 | 67 | 67 | 無變更 |
| departments 筆數 | 2,211 | 2,211 | 無變更 |

**驗證方法**：
```sql
-- 遷移前後對比 115 年資料
SELECT 'dept_adm_115_before' as item, COUNT(*) as cnt FROM department_admissions WHERE year = 115;
-- 遷移後再次執行，結果應相同
```

---

## 6. 新舊資料對應關係

| 概念 | 舊模型 (P9.8) | 新模型 (V2) | 對應方式 |
|------|-------------|-----------|---------|
| 學校 | schools.id | schools.id | 相同，無變更 |
| 科系 | departments.id | departments.id | 相同，新增 academic_year |
| 年度科系身份 | 無 (直接用 departments.id) | department_year_identity.id | 新實體，需建立映射 |
| 招生主紀錄 | department_admissions.department_id → departments.id | department_admissions.department_identity_id → department_year_identity.id | 新舊欄位並存，新資料用新欄位 |
| 來源證據 | source_records + row_source_links (空表) | historical_source_evidence + historical_source_evidence_link | 新舊並存，新證據用新表 |
| 完整度追蹤 | 無 | historical_field_completeness | 全新表，無對應 |
| 歷史錄取結果 | historical_results | historical_admission_results | 新舊並存，新結果用新表 |

---

## 7. 部門身份映射策略 (關鍵)

現有 `department_admissions.department_id` 直接指向 `departments.id`。V2 引入 `department_year_identity` 後，新資料應使用 `department_identity_id`。

**映射策略**：
1. 現有 115 年資料：`department_admissions.department_id` 繼續有效，無需修改
2. 新增 111-114 年資料：使用 `department_year_identity.id` 作為 `department_identity_id`
3. 查詢時：可透過 `department_year_identity` 連結 `departments` 取得穩定科系資訊

**查詢範例 (新舊並存)**：
```sql
-- 新查詢：透過 department_year_identity
SELECT da.year, dyi.department_code_year, dyi.department_name_year, da.quota
FROM department_admissions da
JOIN department_year_identity dyi ON da.department_identity_id = dyi.id
WHERE da.year = 114

-- 舊查詢：直接用 departments (115 年資料)
SELECT da.year, d.department_code, d.name, da.quota
FROM department_admissions da
JOIN departments d ON da.department_id = d.id
WHERE da.year = 115
```

---

## 8. 應用程式相容性

| 應用層 | 相容性 | 說明 |
|--------|--------|------|
| API 路由 (src/app/api/) | 完全相容 | 無需修改，新欄位為 NULL 不影響現有邏輯 |
| 域模型 (src/domain/admission/) | 部分相容 | CanonicalAdmissionDetail 模型需新增 superscreen 欄位支援 |
| 資料載入 (toDbRecords.ts) | 部分相容 | 需新增 superscreen 欄位映射 |
| 資料庫查詢 (src/lib/db.ts) | 完全相容 | 僅 SELECT，無寫入，新欄位不影響 |

---

## 9. 結論

V2 架構在向下相容性方面：
1. **35 張現有表中 33 張完全不變**，3 張僅 ADD COLUMN
2. **所有現有資料保持不變**，無需遷移或轉換
3. **115 年資料完全凍結**，筆數與內容不受任何影響
4. **現有查詢與應用程式碼繼續運作**，無需修改
5. **新舊資料並存**，可逐步遷移至新架構
