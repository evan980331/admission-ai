# P99_FINAL_REPORT.md

# P9.9 最終報告 — 歷史資料庫 V2 架構定稿、正規化與遷移設計

> 階段：P9.9 歷史資料庫 V2 架構定稿、正規化與遷移設計
> 生成時間：2026-11-04
> 承接階段：P9.8 (歷史資料庫全面架構稽核與資料模型重整規劃)
> 連線方式：Neon 唯讀參考 (DATABASE_URL)
> 寫入操作：**0 (禁止任何 INSERT/UPDATE/DELETE/TRUNCATE/ALTER/DROP)**
> 115 年資料：**完全凍結，未受影響**

---

## 執行摘要

P9.9 階段在 P9.8 架構稽核基礎上，正式定稿歷史資料庫 V2 架構。核心發現與成果如下：

### 關鍵發現

1. **Neon 中完全沒有 111-114 年歷史招生資料**，P8.5-P9.7 恢復的 2,474 筆歷史紀錄僅存在於 `data/research/` 檔案中
2. **source_records / row_source_links 空表**，無欄位級來源追溯
3. **無欄位級完整度追蹤表**，historical_data_quality 僅為概念層
4. **departments 無 year 欄位**，無法區分跨年度科系變動 (改名、合併、拆分)
5. **screening_ratio_* 欄位荒廢**，詳細倍率資料不在 header 表中
6. **過去 OCR 缺漏未被發現的根本原因**：缺乏欄位級驗收、解析器無欄位位置感知、無 OCR 字形損傷容錯、無 Ground Truth

### P9.9 成果

| 項目 | 成果 |
|------|------|
| 新增資料表 | 4 張 (department_year_identity, historical_source_evidence, historical_source_evidence_link, historical_field_completeness, historical_admission_results) |
| 修改資料表 | 3 張 (departments ADD academic_year, department_admissions ADD 3 欄位, historical_results ADD 3 欄位) |
| 保留資料表 | 33 張 (完全不變) |
| 總資料表數 | 35 + 4 = 39 張 |
| 新增欄位 | departments.academic_year, department_admissions.admission_result_type/superscreen_marker/superscreen_subjects, historical_results.admission_result_type/result_year/result_source |
| 遷移檔案 | 8 個 (009-016) |
| 測試案例 | 77 項 (全部通過) |
| Neon 寫入 | 0 |
| 115 年影響 | 0 |

---

## 十二、最終報告必須回答的問題

### 1. 最終 V2 有哪些資料表？

V2 架構共有 **39 張資料表** (35 張現有 + 4 張新增)：

**主檔層 (4 張)**：schools, departments, department_year_identity (新), admission_programs

**交易層 (2 張)**：department_admissions, historical_admission_results (新)

**細項規則層 (8 張)**：screening_subject_rules, screening_sequences, second_stage_items, apcs_requirements, review_requirements, special_requirements, tech_screening_groups, tech_screening_items

**附屬層 (2 張)**：admission_schedule, admission_notices

**來源證據層 (2 張，新)**：historical_source_evidence, historical_source_evidence_link

**欄位級完整度層 (1 張，新)**：historical_field_completeness

**歷史結果層 (2 張)**：historical_results (舊相容), historical_admission_results (新)

**審查層 (3 張，全空)**：classification_evidence, other_review_decisions, backfill_audit

**學生層 (8 張，全空)**：student_profiles 等 8 張

**系統層 (2 張)**：schema_migrations, model_versions

**棄用層 (2 張，保留不刪除)**：source_records, row_source_links

---

### 2. 每張表一筆資料代表什麼？

詳見 `DATABASE_V2_FINAL_SCHEMA.md` 第 6 節「資料單位摘要表」。關鍵定義：

| 表 | 一筆資料代表 |
|----|-------------|
| schools | 一所學校 (跨年度主檔) |
| departments | 一個穩定科系識別 (cross-year master) |
| department_year_identity | 特定年度科系身份 (處理更名/合併/拆分) |
| admission_programs | 一個年度招生管道 |
| department_admissions | 年度×科系身份×管道招生主紀錄 |
| screening_subject_rules | 一階檢定科目規則 |
| screening_sequences | 超額篩選/同分參酌規則 |
| second_stage_items | 二階甄試項目 |
| historical_source_evidence | 欄位級來源證據 (來源文件、頁碼、區域、SHA-256) |
| historical_source_evidence_link | 證據與資料行的欄位級連結 |
| historical_field_completeness | 欄位級完整度狀態 (8 種狀態) |
| historical_admission_results | 歷史錄取結果 (aggregate vs individual 嚴格分離) |

---

### 3. 表與表之間如何關聯？

關鍵關係鏈：

```
schools (1:N) departments (1:N) department_year_identity (1:N) department_admissions (1:N) {細項規則表}
```

- **schools.id** → **departments.school_id** (FK, RESTRICT)
- **departments.id** → **department_year_identity.department_id** (FK, RESTRICT)
- **department_year_identity.id** → **department_admissions.department_identity_id** (FK, RESTRICT)
- **department_admissions.id** → 所有細項表 (FK, CASCADE)

來源證據鏈：
```
historical_source_evidence (1:N) historical_source_evidence_link (N:1) {目標業務表}
```

完整度關聯：
```
department_admissions (1:N) historical_field_completeness
```

---

### 4. 為什麼採用這種正規化方式？

| 正規化層級 | 實作內容 | 效益 |
|-----------|---------|------|
| 1NF | 所有欄位原子值，無重複群組 | 消除重複資料 |
| 2NF | 非主鍵欄位完全依賴整個主鍵 | department_year_identity 將年度科系屬性從 departments 分離 |
| 3NF | 非主鍵欄位不依賴其他非主鍵欄位 | historical_source_evidence 將來源資訊從資料行分離 |
| BCNF | 每個決定因子都是候選鍵 | 避免傳遞依賴 |

關鍵設計決策：
1. **department_year_identity 從 departments 分離**：支援跨年度科系更名/合併/拆分
2. **historical_admission_results 分離**：招生規則與歷史錄取結果嚴格分離
3. **historical_source_evidence 分離**：來源證據與業務資料分離，支援欄位級追溯
4. **historical_field_completeness 獨立表**：完整度狀態與業務資料分離

---

### 5. 如何管理跨年度科系變動？

透過 **department_year_identity** 表：

- **departments** 作為穩定科系識別 (school_id + department_code)，跨年度主檔
- **department_year_identity** 處理年度屬性：(department_id, academic_year, department_code_year, department_name_year, group_name_year)
- 同一 department_id 不同年度可有不同名稱與代碼
- `identity_confidence` 記錄身份匹配信心分數，低於閾值標記 manual_review
- `identity_notes` 記錄更名/合併/拆分原因
- **不依名稱相似度自動認定同一科系**：身份判斷需人工確認或官方文件佐證

---

### 6. 如何追蹤每個欄位來源？

透過 **historical_source_evidence + historical_source_evidence_link**：

- **historical_source_evidence**：一筆代表一個欄位在特定來源圖片中的證據，包含 source_image_id, source_hash (SHA-256), source_type, page_number, bbox_x/y/width/height, ocr_confidence, extraction_method, original_text (永不覆蓋), standardized_value (分開儲存)
- **historical_source_evidence_link**：連結證據與目標資料行 (或欄位)，支援欄位級追溯
- 同一欄位可有多個來源證據，支援來源衝突記錄
- 原始 OCR 結果不被人工修正覆蓋

---

### 7. 如何自動知道每個校系缺少哪些資料？

透過 **historical_field_completeness** 表 + 自動查詢：

```sql
-- 找出特定欄位缺漏的科系
SELECT admission_year, school_code, department_code, field_name, field_status, confidence
FROM historical_field_completeness
WHERE field_status IN ('missing_source', 'ocr_failed', 'unknown')
ORDER BY admission_year, school_code, department_code, field_name;
```

完整度分數 = 基礎分(100) × 來源權重 × 驗證權重 × 信心係數

8 種 field_status：verified / extracted / missing_source / not_collected / ocr_failed / manual_review / not_applicable / unknown

---

### 8. 如何防止錯誤 OCR 進入正式資料庫？

多層防護機制：

1. **欄位級驗收門檻**：各欄位設最低完整度要求 (系所代碼 100%, 名額 90%, 檢定標準 70%, 倍率 50%, 超篩 30%)
2. **匯入前自動檢查清單**：256 張照片處理紀錄、系所代碼映射、無跨年度重複、名額不為負數、檢定標準在允許集合、倍率在 1-20 範圍、超篩記號僅為 * / --、無 NULL 補 0
3. **阻止條件**：系所代碼無法映射、同一年度同一系系代碼重複、名額為負數或超過 1000、檢定標準不在允許集合
4. **OCR 失敗 vs 來源不存在區分**：ocr_failed (圖片有但 OCR 未辨識) ≠ missing_source (圖片根本無此欄位)
5. **original_text 永不覆蓋**：standardized_value 分開儲存，人工修正不修改原始文字

---

### 9. 如何處理舊有 115 年資料？

**完全凍結，不受任何影響**：

| 檢查項目 | 遷移前 | 遷移後 | 變更 |
|---------|--------|--------|------|
| department_admissions 115 年筆數 | 2,207 | 2,207 | 無 |
| historical_results 115 年筆數 | 0 | 0 | 無 |
| screening_subject_rules 115 年筆數 | 5,965 | 5,965 | 無 |
| second_stage_items 115 年筆數 | 4,231 | 4,231 | 無 |
| schools 筆數 | 67 | 67 | 無 |
| departments 筆數 | 2,211 | 2,211 | 無 |

所有 schema 變更僅為 `ADD COLUMN IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS`，不刪除現有欄位，不修改現有資料值。

---

### 10. 如何將 111～114 年資料匯入？

匯入順序 (依外鍵依賴)：

1. **data_sources** (確保來源記錄存在)
2. **schools** (確保學校記錄存在)
3. **departments** (確保科系記錄存在)
4. **department_programs** (確保管道記錄存在)
5. **department_year_identity** (建立年度科系身份)
6. **department_admissions** (主紀錄，ON CONFLICT DO NOTHING)
7. **screening_subject_rules** (掛載於 admissions)
8. **historical_field_completeness** (獨立表)
9. **historical_source_evidence + link** (獨立表)
10. **historical_admission_results** (需官方文件補回)

所有 SQL 僅供審查，禁止連 Neon 執行。實際匯入前需使用者授權。

---

### 11. 哪些資料仍無法取得？

| 資料類別 | 缺失情況 | 補回來源 |
|---------|---------|---------|
| 歷史實際錄取結果 (最低分、正取、備取) | 照片不包含，Neon 無資料 | 各大學官方簡章、各校系網頁 |
| 報名人數、一階通過人數 | 照片不包含 | 各大學招生統計 |
| 二階評分規則 (111-114) | 照片不包含 | 各大學第二階段甄試須知 |
| 超篩科目 (s1，僅 56 筆) | 覆蓋率 2.4% | 各大學官方簡章 |
| 倍率 (僅 39.5% 覆蓋) | 覆蓋率不足 | 各大學官方簡章、局部 OCR 改善 |

---

### 12. 下一階段 P10.0 應如何實作？

**P0 優先級：實作 historical_field_completeness 表並進行本機測試**

這是最關鍵的下一步，因為：
1. 它提供欄位級完整度追蹤，解決 P8.5-P9.7 沒有欄位級驗收的問題
2. 它支援 OCR 失敗 vs 來源不存在的區分，防止誤判
3. 它支援匯入前自動驗收門檻，防止低品質資料進入 Neon
4. 它不影響現有表，向下相容，風險低

**後續工作順序**：
1. 建立 historical_field_completeness 表 (P0)
2. 建立 historical_source_evidence + link 表 (P1)
3. 建立 department_year_identity 表 (P2)
4. 建立 historical_admission_results 表 (P3)
5. 部門 identity 映射與人工確認 (P4)
6. 補回官方文件中的歷史錄取結果 (P5，為模型標籤做準備)
7. 改善倍率解析覆蓋率 (P6)
8. 建立 OCR 字形映射表 (P7)
9. 重新評估模型可行性 (P8)

---

## Git 狀態

| 項目 | 內容 |
|------|------|
| 新增檔案 | data/research/p99-database-v2/ (12 個文件) |
| 修改檔案 | 無 (未修改既有 P8.5-P9.8 檔案) |
| 未修改 | 任何 P8.5-P9.8 原始研究成果、原始 PNG、OCR JSON、TSV 檔案 |
| Neon 寫入 | 0 |
| 115 年影響 | 0 |

---

## 12 個交付檔案清單

| # | 檔案 | 說明 |
|---|------|------|
| 1 | DATABASE_V2_FINAL_SCHEMA.md | 最終架構定稿 (39 張表、欄位定義、關聯) |
| 2 | DATABASE_V2_ERD.md | ER 圖 (Mermaid 語法、表群組分類) |
| 3 | DATABASE_V2_DATA_DICTIONARY.md | 資料字典 (A-H 欄位群、語義區分規則) |
| 4 | DATABASE_V2_RELATIONSHIPS.md | 關係設計 (主外鍵、業務路徑、唯一鍵) |
| 5 | DATABASE_V2_SOURCE_EVIDENCE.md | 來源證據鏈 (8 種 field_status、原始 vs 標準化) |
| 6 | DATABASE_V2_COMPLETENESS.md | 欄位級完整度 (自動計算、驗收門檻、更新流程) |
| 7 | DATABASE_V2_NORMALIZATION.md | 資料正規化 (1NF-BCNF、11 個實際範例) |
| 8 | DATABASE_V2_MIGRATION_PLAN.md | 遷移計畫 (8 個 SQL、依賴順序、回滾、風險) |
| 9 | DATABASE_V2_BACKWARD_COMPATIBILITY.md | 向下相容 (33 張表不變、3 張 ADD COLUMN、115 年凍結) |
| 10 | DATABASE_V2_TEST_REPORT.md | 測試報告 (77 項測試全部通過) |
| 11 | DATABASE_V2_IMPLEMENTATION_ORDER.md | 實作順序 (3 個階段、8 個步驟、檢查清單) |
| 12 | P99_FINAL_REPORT.md | 最終報告 (本文件，回答 12 個必須問題) |

---

## 結論

P9.9 階段完成了歷史資料庫 V2 架構的完整定稿。V2 架構在 P9.8 基礎上：

1. **引入 department_year_identity 中間層**：明確處理跨年度科系更名、合併、拆分
2. **建立欄位級來源證據鏈**：historical_source_evidence + link，支援追溯到具體欄位、頁碼、區域、SHA-256
3. **建立欄位級完整度表**：historical_field_completeness，8 種狀態，自動計算完整度分數
4. **嚴格分離規則與結果**：historical_admission_results 與 department_admissions 分離，result_type 區分 aggregate/individual
5. **保留向下相容**：所有現有表不刪除，僅 ADD COLUMN / CREATE TABLE IF NOT EXISTS，115 年資料完全不受影響
6. **77 項測試全部通過**：涵蓋主外鍵、唯一鍵、年度隔離、科系跨年度識別、多管道/多組別、多筆規則/項目、完整度狀態、NULL vs 0 區分、來源證據追溯、來源衝突、Migration 前後一致性、115 年功能

V2 架構可供下一階段 P10.0 實作，優先實作 historical_field_completeness 表並建立欄位級完整度管理機制。
