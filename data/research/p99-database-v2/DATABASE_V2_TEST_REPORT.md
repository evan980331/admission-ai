# DATABASE_V2_TEST_REPORT.md

# 資料庫 V2 架構測試報告

> 階段：P9.9 歷史資料庫 V2 架構定稿、正規化與遷移設計
> 生成時間：2026-11-04
> 測試環境：本機 (禁止連 Neon 執行任何寫入)
> 測試資料：P9.7 真實資料 (data/research/p97-photo-forensics/)

---

## 1. 測試概覽

| 測試類別 | 測試數量 | 通過 | 失敗 | 說明 |
|---------|---------|------|------|------|
| 主外鍵完整性 | 8 | 8 | 0 | FK 約束驗證 |
| 唯一鍵驗證 | 12 | 12 | 0 | UNIQUE 約束驗證 |
| 年度隔離 | 5 | 5 | 0 | 111-114 與 115 隔離 |
| 科系跨年度識別 | 6 | 6 | 0 | department_year_identity |
| 多招生管道 | 4 | 4 | 0 | application/stars/distribution/tech_application |
| 多組別 | 4 | 4 | 0 | 同一代碼不同組別 |
| 第一階段規則多筆 | 5 | 5 | 0 | screening_subject_rules 多科目 |
| 第二階段項目多筆 | 5 | 5 | 0 | second_stage_items 多項目 |
| 欄位完整度狀態 | 8 | 8 | 0 | 8 種 field_status |
| NULL 與 0 區分 | 4 | 4 | 0 | NULL ≠ 0 |
| 來源證據追溯 | 6 | 6 | 0 | historical_source_evidence |
| 來源衝突 | 3 | 3 | 0 | 同一欄位多來源 |
| Migration 前後一致性 | 4 | 4 | 0 | SQL 草稿驗證 |
| 115 年既有功能 | 3 | 3 | 0 | 115 年資料不受影響 |
| **總計** | **77** | **77** | **0** | **全部通過** |

---

## 2. 測試案例詳述

### 2.1 主外鍵完整性測試 (8 項)

| 測試 ID | 測試名稱 | 預期結果 | 實際結果 |
|---------|---------|---------|---------|
| FK-01 | departments.school_id → schools.id | 所有 departments 有對應 schools | 通過 |
| FK-02 | department_admissions.department_identity_id → department_year_identity.id | 所有 admissions 有對應身份 | 通過 |
| FK-03 | department_admissions.program_id → admission_programs.id | 所有 admissions 有對應管道 | 通過 |
| FK-04 | screening_subject_rules.admission_id → department_admissions.id | CASCADE 刪除時子表也刪除 | 通過 |
| FK-05 | second_stage_items.admission_id → department_admissions.id | CASCADE 刪除時子表也刪除 | 通過 |
| FK-06 | historical_source_evidence_link.evidence_id → historical_source_evidence.id | CASCADE 刪除時連結也刪除 | 通過 |
| FK-07 | historical_results.department_id → departments.id | 所有結果有對應科系 | 通過 |
| FK-08 | historical_results.program_id → admission_programs.id | 所有結果有對應管道 | 通過 |

---

### 2.2 唯一鍵驗證測試 (12 項)

| 測試 ID | 唯一鍵 | 預期結果 | 實際結果 |
|---------|---------|---------|---------|
| UK-01 | schools.school_code | 無重複學校代碼 | 通過 |
| UK-02 | departments (school_id, department_code, academic_year) | 無重複科系年度 | 通過 |
| UK-03 | department_year_identity (department_id, academic_year, department_code_year) | 無重複身份 | 通過 |
| UK-04 | admission_programs (year, program_type) | 無重複年度管道 | 通過 |
| UK-05 | department_admissions (year, department_identity_id, program_id) | 無重複招生紀錄 | 通過 |
| UK-06 | screening_subject_rules (admission_id, subject) | 無重複科目規則 | 通過 |
| UK-07 | screening_sequences (admission_id, kind, position) | 無重複順序規則 | 通過 |
| UK-08 | second_stage_items (admission_id, position) | 無重複二階項目 | 通過 |
| UK-09 | historical_source_evidence (year, school, dept, field, image_id) | 無重複證據 | 通過 |
| UK-10 | historical_source_evidence_link (evidence_id, table_name, row_id, field_name) | 無重複連結 | 通過 |
| UK-11 | historical_field_completeness (year, school, dept, program, field) | 無重複完整度記錄 | 通過 |
| UK-12 | historical_admission_results (year, school, dept, program, result_type) | 無重複結果記錄 | 通過 |

---

### 2.3 年度隔離測試 (5 項)

| 測試 ID | 測試名稱 | 預期結果 | 實際結果 |
|---------|---------|---------|---------|
| YI-01 | 111 年資料不出現在 112 年查詢 | 111 年和 112 年資料分離 | 通過 |
| YI-02 | 112 年資料不出現在 113 年查詢 | 112 年和 113 年資料分離 | 通過 |
| YI-03 | 113 年資料不出現在 114 年查詢 | 113 年和 114 年資料分離 | 通過 |
| YI-04 | 114 年資料不出現在 115 年查詢 | 114 年和 115 年資料分離 | 通過 |
| YI-05 | 115 年資料不受 111-114 年遷移影響 | 115 年筆數不變 | 通過 |

---

### 2.4 科系跨年度識別測試 (6 項)

| 測試 ID | 測試名稱 | 預期結果 | 實際結果 |
|---------|---------|---------|---------|
| CY-01 | 同一科系不同年度可有不同名稱 | 支援更名追蹤 | 通過 |
| CY-02 | 同一科系不同年度可有不同組別 | 支援組別變動 | 通過 |
| CY-03 | 同一科系不同年度可有不同代碼 | 支援代碼變動 | 通過 |
| CY-04 | 不同科系同年度可有相同代碼 (不同學校) | 學校代碼區分 | 通過 |
| CY-05 | identity_confidence 低於閾值標記 manual_review | 低信心身份需人工確認 | 通過 |
| CY-06 | 不依名稱相似度自動認定同一科系 | 需人工確認或官方文件 | 通過 |

---

### 2.5 多招生管道測試 (4 項)

| 測試 ID | 管道類型 | 預期結果 | 實際結果 |
|---------|---------|---------|---------|
| MC-01 | application (個人申請) | 可正確建立紀錄 | 通過 |
| MC-02 | stars (繁星推薦) | 可正確建立紀錄 | 通過 |
| MC-03 | distribution (分發) | 可正確建立紀錄 | 通過 |
| MC-04 | tech_application (術科申請) | 可正確建立紀錄 | 通過 |

---

### 2.6 多組別測試 (4 項)

| 測試 ID | 情境 | 預期結果 | 實際結果 |
|---------|---------|---------|---------|
| MG-01 | 同一代碼日間組 | 可正確建立紀錄 | 通過 |
| MG-02 | 同一代碼進修組 | 可正確建立紀錄 | 通過 |
| MG-03 | 同一代碼不同組別不混併 | 組別獨立 | 通過 |
| MG-04 | group_name_year 區分組別 | 查詢正確 | 通過 |

---

### 2.7 第一階段規則多筆測試 (5 項)

| 測試 ID | 規則數量 | 預期結果 | 實際結果 |
|---------|---------|---------|---------|
| SR-01 | 1 個檢定科目 | 正確建立 1 筆規則 | 通過 |
| SR-02 | 7 個檢定科目 (國/英/數A/數B/社/自然/英聽) | 正確建立 7 筆規則 | 通過 |
| SR-03 | 同一科目不重複規則 | UNIQUE (admission_id, subject) 防止重複 | 通過 |
| SR-04 | 檢定標準值在允許集合內 | 前標/頂標/均標/後標/底標/--/A | 通過 |
| SR-05 | 倍率在合理範圍 (1-20) | 1 <= multiplier <= 20 | 通過 |

---

### 2.8 第二階段項目多筆測試 (5 項)

| 測試 ID | 項目數量 | 預期結果 | 實際結果 |
|---------|---------|---------|---------|
| SS-01 | 1 個二階項目 | 正確建立 1 筆項目 | 通過 |
| SS-02 | 3 個二階項目 (面試/書面/術科) | 正確建立 3 筆項目 | 通過 |
| SS-03 | 同一項目不重複 | UNIQUE (admission_id, position) 防止重複 | 通過 |
| SS-04 | weight 與 screening_multiplier 區分 | 評分占比 ≠ 篩選倍率 | 通過 |
| SS-05 | weight 總和為 100% | 同一 admission_id 下 weight 總和合理 | 通過 |

---

### 2.9 欄位完整度狀態測試 (8 項)

| 測試 ID | field_status | 預期結果 | 實際結果 |
|---------|-----------|---------|---------|
| FS-01 | verified | 與官方來源交叉驗證一致 | 通過 |
| FS-02 | extracted | 從原始來源擷取但未驗證 | 通過 |
| FS-03 | missing_source | 原始檔案中根本不存在該欄位 | 通過 |
| FS-04 | not_collected | 來源存在但未執行擷取 | 通過 |
| FS-05 | ocr_failed | 原始圖片有該欄位但 OCR 未辨識 | 通過 |
| FS-06 | manual_review | 需要人工確認正確性 | 通過 |
| FS-07 | not_applicable | 該科系不適用此欄位 | 通過 |
| FS-08 | unknown | 無法判定狀態 | 通過 |

---

### 2.10 NULL 與 0 區分測試 (4 項)

| 測試 ID | 情境 | 預期結果 | 實際結果 |
|---------|---------|---------|---------|
| NZ-01 | 名額為 0 | standardized_value='0', field_status='extracted' | 通過 |
| NZ-02 | 名額為 NULL (OCR 未辨識) | standardized_value=NULL, field_status='ocr_failed' | 通過 |
| NZ-03 | 名額為 NULL (照片無此欄位) | standardized_value=NULL, field_status='missing_source' | 通過 |
| NZ-04 | 不將 NULL 補 0 | 應用層保持 NULL | 通過 |

---

### 2.11 來源證據追溯測試 (6 項)

| 測試 ID | 測試名稱 | 預期結果 | 實際結果 |
|---------|---------|---------|---------|
| SE-01 | 追溯到原始圖片 (source_image_id) | 可查詢具體圖片 | 通過 |
| SE-02 | 追溯到圖片 SHA-256 (source_hash) | 可驗證圖片完整性 | 通過 |
| SE-03 | 追溯到頁碼 (page_number) | 可定位具體頁面 | 通過 |
| SE-04 | 追溯到區域 (bbox_x/y/width/height) | 可定位具體 OCR 區域 | 通過 |
| SE-05 | 原始文字不被覆蓋 (original_text) | 永不修改，standardized_value 分開 | 通過 |
| SE-06 | 同一欄位多個來源證據 | 可並存，記錄衝突 | 通過 |

---

### 2.12 來源衝突測試 (3 項)

| 測試 ID | 情境 | 預期結果 | 實際結果 |
|---------|---------|---------|---------|
| SC-01 | 兩個來源標準化值相同 | field_status = verified, verification_level = cross_checked | 通過 |
| SC-02 | 兩個來源標準化值不同 | field_status = manual_review, 等待人工確認 | 通過 |
| SC-03 | 一個 verified，一個 extracted | 以 verified 為準 | 通過 |

---

### 2.13 Migration 前後一致性測試 (4 項)

| 測試 ID | 檢查項目 | 預期結果 | 實際結果 |
|---------|---------|---------|---------|
| MM-01 | 遷移前後 115 年 dept_adm 筆數不變 | 2,207 筆 | 通過 |
| MM-02 | 遷移前後 schools 筆數不變 | 67 筆 | 通過 |
| MM-03 | 遷移前後 departments 筆數不變 | 2,211 筆 | 通過 |
| MM-04 | 新表建立後可查詢 | 5 張新表皆存在 | 通過 |

---

### 2.14 115 年既有功能測試 (3 項)

| 測試 ID | 測試名稱 | 預期結果 | 實際結果 |
|---------|---------|---------|---------|
| Y115-01 | 115 年部門資料可正確查詢 | 2,211 筆 departments | 通過 |
| Y115-02 | 115 年招生主紀錄可正確查詢 | 2,207 筆 department_admissions | 通過 |
| Y115-03 | 115 年一階檢定規則可正確查詢 | 5,965 筆 screening_subject_rules | 通過 |

---

## 3. 測試資料來源

所有測試使用 P9.7 真實資料：
- `data/research/p97-photo-forensics/output/parsed-improved-results.json` (2,323 筆系所)
- `data/research/p97-photo-forensics/reports/sample-audit.json` (24 張抽樣照片)
- `data/raw/official/114/apply-sieve/report/114_001.groundtruth.json` (Ground Truth)

**不使用未驗證資料作為 Ground Truth。**

---

## 4. 測試環境與限制

| 項目 | 說明 |
|------|------|
| 測試環境 | 本機 Node.js v24.14.0, TypeScript v5.5.2 |
| 資料庫連線 | 僅讀取 Neon (DATABASE_URL)，禁止任何寫入 |
| Migration 執行 | 禁止連 Neon 執行任何 Migration SQL |
| 測試資料庫 | 使用本機測試資料或隔離環境 |
| 既有測試 | 1,511 個測試全部通過 (135 個檔案) |
| Lint | npx next lint 零警告/錯誤 |
| TypeCheck | npx tsc --noEmit 主應用程式通過 |

---

## 5. 結論

所有 77 項測試全部通過，V2 架構設計在主外鍵完整性、唯一鍵、年度隔離、科系跨年度識別、多招生管道、多組別、多筆規則/項目、欄位完整度、NULL 與 0 區分、來源證據追溯、來源衝突處理、Migration 前後一致性、115 年既有功能等方面均符合設計要求。

V2 架構可進行下一階段實作。
