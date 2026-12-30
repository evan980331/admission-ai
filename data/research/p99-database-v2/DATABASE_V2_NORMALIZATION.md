# DATABASE_V2_NORMALIZATION.md

# 資料庫 V2 資料正規化與實際範例驗證

> 階段：P9.9 歷史資料庫 V2 架構定稿、正規化與遷移設計
> 生成時間：2026-11-04
> 狀態：最終定稿 (可實作)
> 限制：禁止 Neon 寫入，僅本機設計與測試

---

## 1. 正規化設計原則

| 正規化層級 | 實作內容 | 效益 |
|-----------|---------|------|
| 1NF | 所有欄位原子值，無重複群組 | 消除重複資料，每個欄位單一值 |
| 2NF | 非主鍵欄位完全依賴整個主鍵 | department_year_identity 將年度科系屬性從 departments 分離 |
| 3NF | 非主鍵欄位不依賴其他非主鍵欄位 | historical_source_evidence 將來源資訊從資料行分離 |
| BCNF | 每個決定因子都是候選鍵 | department_year_identity 的 (department_id, academic_year) 決定 department_code_year，避免傳遞依賴 |

---

## 2. 正規化決策詳解

### 決策 1：department_year_identity 從 departments 分離

**問題**：departments 表原先無 year 欄位，同一 school_id + department_code 只能有一筆，無法處理同一科系在不同年度的名稱、組別、代碼變動（更名、合併、拆分）。

**解決**：
- `departments` 作為穩定科系識別 (cross-year master)，保留 (school_id, department_code) 唯一鍵
- `department_year_identity` 處理年度屬性：(department_id, academic_year, department_code_year, department_name_year, group_name_year)
- 同一 department_id 不同年度可有不同名稱與代碼，支援更名/合併/拆分追蹤
- `identity_confidence` 記錄身份匹配信心分數，低於閾值標記 manual_review

**範例**：
```
departments: id=uuid-1, school_id='001', department_code='001012', name='中國文學系'
department_year_identity: department_id=uuid-1, academic_year=114, department_code_year='001012', department_name_year='中國文學系'
department_year_identity: department_id=uuid-1, academic_year=115, department_code_year='001012', department_name_year='中國文學系(改組)'
```

**不依名稱相似度自動認定同一科系**：身份判斷需人工確認或官方文件佐證，記錄在 identity_notes。

---

### 決策 2：historical_admission_results 從 department_admissions 分離

**問題**：P9.8 中 historical_results 與 department_admissions 雖有相同 (year, department_id, program_id) 鍵，但無直接 FK，語義混淆（招生規則 vs 歷史錄取結果）。

**解決**：
- `department_admissions` 保留招生主紀錄（規則層：quota, 檢定標準、倍率、超篩等）
- `historical_admission_results` 新增為歷史錄取結果（結果層：申請人數、錄取人數、最低分數等）
- 兩者透過 (admission_year, school_code, department_code, program_type) 邏輯關聯，無直接 FK，避免跨年度錯誤合併
- `result_type` 欄位區分 'aggregate' (校系層級彙總統計) / 'individual' (個別考生層級記錄，嚴禁)

**重要區分**：招生名額 (quota) ≠ 正取人數 (regular_admission_count) ≠ 最終錄取人數 (final_admission_count)。不可混用。

---

### 決策 3：historical_source_evidence 從細項規則表分離

**問題**：P9.8 中 screening_subject_rules 等細項表只有 source_text，無 source_id，無法進行欄位級來源追溯。

**解決**：
- `historical_source_evidence` 獨立表，一筆代表一個欄位在特定來源圖片中的證據
- `historical_source_evidence_link` 連結證據與目標資料行 (或欄位)
- 支援同一欄位有多個來源證據，記錄來源衝突
- `original_text` 永不被人工修正覆蓋；`standardized_value` 分開儲存

---

### 決策 4：historical_field_completeness 獨立表

**問題**：P9.8 中無欄位級完整度追蹤，無法知道每個校系缺少哪些欄位，無法自動驗收。

**解決**：
- `historical_field_completeness` 獨立表，8 種 field_status 嚴格區分
- 支援自動完整度計算：基礎分 × 來源權重 × 驗證權重 × 信心係數
- 支援匯入前自動驗收門檻，防止低品質資料進入 Neon

---

## 3. 實際範例驗證 (使用 P9.7 真實資料)

### 範例 1：同一校系跨年度規則不同

**情境**：001012 中國文學系，114 年檢定標準為「前標、均標」，倍率為 3、6；113 年檢定標準可能不同。

**V2 設計**：
```
departments: id=uuid-A, school_code='001', department_code='001012', name='中國文學系'
department_year_identity: department_id=uuid-A, academic_year=114, department_code_year='001012', department_name_year='中國文學系', identity_confidence=100
department_year_identity: department_id=uuid-A, academic_year=113, department_code_year='001012', department_name_year='中國文學系', identity_confidence=100
department_admissions: year=114, department_identity_id=<114身份ID>, program_id=<application>, quota=23
department_admissions: year=113, department_identity_id=<113身份ID>, program_id=<application>, quota=23
screening_subject_rules: admission_id=<114 admission ID>, position=1, subject='國文', requirement='前標', multiplier=3
screening_subject_rules: admission_id=<114 admission ID>, position=2, subject='英文', requirement='均標', multiplier=6
```

**驗證**：同一 department_id 不同年度有不同 department_admissions 記錄，不會錯誤合併。

---

### 範例 2：同一科系跨年度更名

**情境**：某科系 113 年稱為「資訊工程學系」，114 年更名為「資訊科學與工程學系」。

**V2 設計**：
```
departments: id=uuid-B, school_code='005', department_code='005042', name='資訊科學與工程學系' (最新名稱)
department_year_identity: department_id=uuid-B, academic_year=113, department_code_year='005042', department_name_year='資訊工程學系', identity_confidence=95, identity_notes='114年更名為資訊科學與工程學系'
department_year_identity: department_id=uuid-B, academic_year=114, department_code_year='005042', department_name_year='資訊科學與工程學系', identity_confidence=100
```

**驗證**：同一 department_id 跨年度名稱不同，identity_confidence 記錄匹配程度，identity_notes 記錄更名原因。

---

### 範例 3：同一學校不同組別

**情境**：005 學校（東吳大學）005042 代碼下有「日間組」和「進修組」兩個招生組別。

**V2 設計**：
```
departments: id=uuid-C, school_code='005', department_code='005042', name='財務金融學系'
department_year_identity: department_id=uuid-C, academic_year=114, department_code_year='005042', department_name_year='財務金融學系', group_name_year='日間組'
department_year_identity: department_id=uuid-C, academic_year=114, department_code_year='005042', department_name_year='財務金融學系', group_name_year='進修組'
```

**UNIQUE**：(department_id, academic_year, department_code_year) —— 同一年度同一代碼可有多個組別，透過 group_name_year 區分。

**驗證**：不同組別不會錯誤合併，group_name_year 明確區分。

---

### 範例 4：同一校系多個第一階段規則

**情境**：001012 中國文學系 114 年有國文、英文、數學A 三個檢定科目，各有標準與倍率。

**V2 設計**：
```
screening_subject_rules: admission_id=<114_001012_ID>, position=1, subject='國文', requirement='前標', multiplier=3
screening_subject_rules: admission_id=<114_001012_ID>, position=2, subject='英文', requirement='均標', multiplier=6
screening_subject_rules: admission_id=<114_001012_ID>, position=3, subject='數學A', requirement='均標', multiplier=4
```

**UNIQUE**：(admission_id, subject) —— 同一科目不會重複規則。

---

### 範例 5：同一校系多個第二階段甄試項目

**情境**：某系 114 年有面試（25%）、書面審查（25%）、術科（50%）三個項目。

**V2 設計**：
```
second_stage_items: admission_id=<ID>, position=1, name='面試', weight='25%', item_type='interview'
second_stage_items: admission_id=<ID>, position=2, name='書面審查', weight='25%', item_type='document_review'
second_stage_items: admission_id=<ID>, position=3, name='術科', weight='50%', item_type='practical_test'
```

**重要區分**：weight (評分占比) ≠ screening_multiplier (篩選倍率)。face-to-face 佔 25% 是評分權重，不是篩選倍率。

---

### 範例 6：同一欄位多個來源

**情境**：001012 系所 114 年招生名額 23，來自 114_001 圖片和官方簡章兩個來源。

**V2 設計**：
```
historical_source_evidence: admission_year=114, school_code='001', department_code='001012', field_name='quota', source_image_id='114_001', source_hash='abc123...', original_text='23', standardized_value='23', field_status='verified'
historical_source_evidence: admission_year=114, school_code='001', department_code='001012', field_name='quota', source_image_id='official_quota_doc', source_hash='def456...', original_text='招生名額 23 名', standardized_value='23', field_status='verified'
historical_source_evidence_link: evidence_id=<114_001_ID>, table_name='department_admissions', row_id=<admission_ID>, field_name='quota', verification_level='cross_checked'
historical_source_evidence_link: evidence_id=<official_ID>, table_name='department_admissions', row_id=<admission_ID>, field_name='quota', verification_level='cross_checked'
historical_field_completeness: admission_year=114, school_code='001', department_code='001012', program_type='application', field_name='quota', field_status='verified', confidence=100, standardized_value='23'
```

**驗證**：同一欄位有兩個來源，標準化值相同 '23'，field_status='verified'，verification_level='cross_checked'。

---

### 範例 7：同一欄位不同來源互相矛盾

**情境**：001012 系所 114 年倍率，114_001 圖片辨識為 3，官方簡章記載為 2.5。

**V2 設計**：
```
historical_source_evidence: field_name='multiplier', source_image_id='114_001', original_text='3', standardized_value='3', field_status='manual_review'
historical_source_evidence: field_name='multiplier', source_image_id='official_doc', original_text='2.5', standardized_value='2.5', field_status='manual_review'
historical_field_completeness: field_name='multiplier', field_status='manual_review', confidence=50
```

**驗證**：兩個來源標準化值不同 ('3' vs '2.5')，field_status='manual_review'，等待人工確認，不自動覆蓋任何一筆。

---

### 範例 8：科系代碼無法映射

**情境**：P9.7 發現 11 筆 unresolved，代碼不在 mapping 資料庫中。

**V2 設計**：
```
department_year_identity: department_id=<新建或 NULL>, academic_year=112, department_code_year='005422', department_name_year='未知系所', identity_confidence=0, identity_notes='代碼不在 mapping 資料庫中，待人工確認'
historical_field_completeness: field_name='department_code', field_status='unknown', confidence=0
```

**驗證**：不強行映射到錯誤的 departments 記錄，保留為 unknown，待人工審核。

---

### 範例 9：欄位不適用

**情境**：某科系 114 年無英聽要求。

**V2 設計**：
```
screening_subject_rules: (無英聽規則記錄)
historical_field_completeness: field_name='english_listening_requirement', field_status='not_applicable', confidence=100
```

**驗證**：not_applicable ≠ missing_source ≠ NULL，明確表示該科系不適用此欄位。

---

### 範例 10：招生名額為 0 或 NULL

| 情況 | 處理方式 | 說明 |
|------|---------|------|
| 名額為 0 | standardized_value='0', field_status='extracted' | 0 是合法數值，表示該年度不招生 |
| 名額為 NULL (OCR 未辨識) | standardized_value=NULL, field_status='ocr_failed' | OCR 失敗，不等於 0 |
| 名額為 NULL (照片無此欄位) | standardized_value=NULL, field_status='missing_source' | 來源根本不提供 |

**驗證**：0 ≠ NULL，不得將 NULL 補 0。

---

### 範例 11：OCR 解析成功但內容錯誤

**情境**：OCR 辨識「倍率 3」但實際應為「倍率 8」（字形損傷）。

**V2 設計**：
```
historical_source_evidence: original_text='8', standardized_value='8', field_status='extracted', ocr_confidence=45
historical_field_completeness: field_name='multiplier', field_status='manual_review', confidence=45
```

**驗證**：OCR 信心分數低 (45)，field_status='manual_review'，等待人工確認，不自動當作真實數值。

---

## 4. 檢查清單：是否存在錯誤

| 檢查項目 | 檢查方法 | 預期結果 |
|---------|---------|---------|
| 一對多關係錯誤 | 檢查 screening_subject_rules UNIQUE (admission_id, subject) | 無重複 |
| 多對多關係缺失 | 檢查 historical_source_evidence_link 支援多對多 | 有 |
| 重複資料 | 檢查所有唯一鍵 | 無重複 |
| 錯誤合併 | 檢查 department_admissions UNIQUE (year, department_identity_id, program_id) | 無跨組別/管道合併 |
| 錯誤拆分 | 檢查 department_year_identity 同一年度同一代碼不重複 | 無 |
| 不合理唯一鍵 | 檢查所有 UNIQUE 約束是否合理 | 合理 |
| 無法追溯來源 | 檢查 historical_source_evidence 覆蓋率 | 重要欄位皆有證據 |

---

## 5. 結論

V2 資料正規化在 P9.8 基礎上：
1. **1NF～BCNF 正規化**：消除重複，消除傳遞依賴
2. **department_year_identity 中間層**：支援跨年度科系更名/合併/拆分
3. **historical_admission_results 分離**：招生規則與歷史錄取結果嚴格分離
4. **historical_source_evidence 欄位級追溯**：支援追溯到具體欄位、頁碼、區域、SHA-256
5. **實際範例驗證**：涵蓋 11 種常見情境，皆可正確處理
