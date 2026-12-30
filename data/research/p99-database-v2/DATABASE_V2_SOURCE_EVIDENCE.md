# DATABASE_V2_SOURCE_EVIDENCE.md

# 資料庫 V2 來源證據鏈設計

> 階段：P9.9 歷史資料庫 V2 架構定稿、正規化與遷移設計
> 生成時間：2026-11-04
> 狀態：最終定稿 (可實作)
> 限制：禁止 Neon 寫入，僅產生本機設計

---

## 1. 現況問題 (P9.8 發現)

| 問題 | 說明 | 嚴重度 |
|------|------|--------|
| source_records 空表 | P5.17 來源證據鏈表建立但無資料 | 嚴重 |
| row_source_links 空表 | 資料行與來源連結表無資料 | 嚴重 |
| 細項規則表無 source_id | screening_subject_rules 等無欄位級來源欄位 | 嚴重 |
| source_text 僅保留原始文字 | 無法關聯到具體來源檔案、頁碼、區域 | 中 |
| 無欄位級來源追溯 | 無法知道某個倍率來自哪張圖片的哪個區域 | 嚴重 |

---

## 2. 設計目標

每個重要招生欄位都應能追溯：
1. 來源文件 (原始 PNG / 官方 PDF / 大學網頁)
2. 文件類型 (photo / official_doc / university_doc)
3. 官方或第三方來源 (source tier)
4. 原始檔案 SHA-256 (完整驗證)
5. 文件年度 (111-115)
6. 頁碼 (若可判定)
7. 圖片識別 (image_id 如 114_001)
8. OCR 執行版本 (psm 3 / psm 6 等)
9. 原始辨識文字 (original_text，永不被覆蓋)
10. 原始座標 (bbox_x, y, width, height)
11. 解析結果 (standardized_value)
12. 人工修正紀錄 (verified_by, verified_at)
13. 驗證狀態 (field_status 8 種)
14. 驗證方式 (cross_checked / primary_verified / none)

**關鍵原則**：
- 來源證據不應只綁定整筆 department_admissions，必須能追蹤到具體欄位或具體規則
- 同一欄位可能存在多個來源證據，必須保留來源衝突及版本歷史
- 不得因為人工修正而覆蓋原始 OCR 結果 (original_text 永不修改，standardized_value 分開)
- NULL = 缺漏，不等於 0 或未知

---

## 3. 資料表設計

### 3.1 historical_source_evidence (新增)

欄位級來源證據表，一筆代表一個欄位在特定來源圖片中的證據記錄。

```sql
CREATE TABLE IF NOT EXISTS historical_source_evidence (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_year  INTEGER NOT NULL CHECK (admission_year BETWEEN 100 AND 200),
  school_code     TEXT NOT NULL,
  department_code TEXT NOT NULL,
  field_name      TEXT NOT NULL,
  source_image_id TEXT NOT NULL,        -- 如 114_001
  source_hash     TEXT NOT NULL,        -- 圖片 SHA-256 (完整 64 碼)
  source_type     TEXT NOT NULL CHECK (source_type IN ('photo','official_doc','university_doc')),
  source_url      TEXT,
  page_number     INTEGER,
  bbox_x          INTEGER,
  bbox_y          INTEGER,
  bbox_width      INTEGER,
  bbox_height     INTEGER,
  ocr_confidence  NUMERIC CHECK (ocr_confidence >= 0 AND ocr_confidence <= 100),
  extraction_method TEXT,               -- 如 'ocr_column_based', 'tsv_column_based', 'manual_transcription'
  original_text   TEXT,                 -- OCR 原始文字，永不被人工修正覆蓋
  standardized_value TEXT,              -- 標準化後的值，與 original_text 分開
  field_status    TEXT NOT NULL CHECK (field_status IN (
    'verified','extracted','missing_source','not_collected',
    'ocr_failed','manual_review','not_applicable','unknown'
  )),
  verified_by     TEXT,
  verified_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (admission_year, school_code, department_code, field_name, source_image_id)
);

CREATE INDEX IF NOT EXISTS idx_hse_year ON historical_source_evidence (admission_year);
CREATE INDEX IF NOT EXISTS idx_hse_school ON historical_source_evidence (school_code);
CREATE INDEX IF NOT EXISTS idx_hse_dept ON historical_source_evidence (department_code);
CREATE INDEX IF NOT EXISTS idx_hse_field ON historical_source_evidence (admission_year, school_code, department_code, field_name);
CREATE INDEX IF NOT EXISTS idx_hse_hash ON historical_source_evidence (source_hash);
CREATE INDEX IF NOT EXISTS idx_hse_status ON historical_source_evidence (field_status);
```

**一筆資料單位**：一個欄位在特定來源圖片中的證據記錄。

**關鍵設計**：
- `original_text` 永不被人工修正覆蓋；人工修正僅寫入 `standardized_value`
- `field_status` 8 種狀態嚴格區分，不可混為一談
- `source_hash` 完整 SHA-256，用於圖片去重與完整性驗證
- `bbox_*` 欄位支援精確定位 OCR 詞級區域

---

### 3.2 historical_source_evidence_link (新增)

將證據與資料行 (或欄位) 連結的中間表。

```sql
CREATE TABLE IF NOT EXISTS historical_source_evidence_link (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id      UUID NOT NULL REFERENCES historical_source_evidence(id) ON DELETE CASCADE,
  table_name       TEXT NOT NULL CHECK (table_name IN (
    'department_admissions','screening_subject_rules','second_stage_items',
    'screening_sequences','apcs_requirements','review_requirements',
    'special_requirements','tech_screening_items','historical_admission_results'
  )),
  row_id           UUID NOT NULL,                          -- 目標資料行 ID
  field_name       TEXT,                                   -- 具體欄位名稱 (NULL = 整行)
  verification_level TEXT NOT NULL CHECK (verification_level IN (
    'none','structural','cross_checked','primary_verified'
  )),
  linked_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes            TEXT,
  UNIQUE (evidence_id, table_name, row_id, field_name)
);

CREATE INDEX IF NOT EXISTS idx_hsel_row ON historical_source_evidence_link (row_id, table_name);
CREATE INDEX IF NOT EXISTS idx_hsel_evidence ON historical_source_evidence_link (evidence_id);
CREATE INDEX IF NOT EXISTS idx_hsel_field ON historical_source_evidence_link (table_name, row_id, field_name);
```

**一筆資料單位**：一個來源證據與一個資料行 (或欄位) 的連結。

**關鍵設計**：
- `field_name` 為 NULL 時表示整行證據；有值時表示特定欄位證據
- `verification_level` 記錄驗證深度：none / structural / cross_checked / primary_verified
- 支援同一資料行的不同欄位有不同來源證據

---

### 3.3 現有表現狀 (保留不刪除)

| 表 | 現狀 | V2 處理 |
|----|------|---------|
| source_records | 空表 (0 筆) | 標記為 deprecated，由 historical_source_evidence 取代職能 |
| row_source_links | 空表 (0 筆) | 標記為 deprecated，由 historical_source_evidence_link 取代職能 |
| data_sources | 5 筆 | 保留，作為批次來源登錄 (source_id FK 繼續使用) |

---

## 4. 與業務表的關聯路徑

```
historical_source_evidence (1:N) historical_source_evidence_link (N:1) {目標業務表}

目標業務表包括：
- department_admissions (招生主紀錄)
- screening_subject_rules (一階檢定規則)
- screening_sequences (超額篩選/同分參酌)
- second_stage_items (二階甄試項目)
- apcs_requirements (APCS 要求)
- review_requirements (審查要求)
- special_requirements (特殊資格)
- tech_screening_items (術科細項)
- historical_admission_results (歷史錄取結果)
```

**關聯範例**：
- 證據：114_001 圖片的 "倍率 3" 欄位 (bbox_x=927, y=258)
- 連結：evidence_id → department_admissions.row_id，field_name="multiplier"
- 這樣可查詢：「哪張圖片的哪個區域提供了 001012 系所的倍率 3？」

---

## 5. 原始文字 vs 標準化值

| 欄位 | 說明 | 可否被人工修正 | 範例 |
|------|------|--------------|------|
| original_text | OCR 原始辨識文字 | ❌ 否，永不修改 | "前楷" (OCR 錯誤辨識) |
| standardized_value | 人工或程式標準化後的值 | ✅ 是 | "前標" (修正後) |

**驗證流程**：
1. OCR 產出 original_text = "前楷"，field_status = "extracted"
2. 人工確認後，standardized_value = "前標"，field_status = "verified"，verified_by = "人工審核員"
3. original_text 保持 "前楷" 不變，作為審計線索

---

## 6. 欄位狀態 (8 種) 與來源證據的對應

| field_status | 中文 | 來源證據需求 | 範例 |
|-------------|------|------------|------|
| verified | 已驗證 | 必須有 historical_source_evidence，verification_level = cross_checked/primary_verified | 114_001 Ground Truth |
| extracted | 已擷取 | 必須有 historical_source_evidence，verification_level = structural | P9.7 照片解析結果 |
| missing_source | 來源缺失 | 無 historical_source_evidence (圖片根本無此欄位) | 照片不包含錄取結果 |
| not_collected | 未採集 | 無 historical_source_evidence (來源存在但未擷取) | 官方簡章未下載 |
| ocr_failed | OCR 失敗 | 有 historical_source_evidence，original_text 有文字但無法解析 | 字形損傷導致辨識失敗 |
| manual_review | 待人工審核 | 有 historical_source_evidence，verified_by = NULL | OCR 信心分數低 |
| not_applicable | 不適用 | 無 historical_source_evidence (欄位不適用於該科系) | 某科系無英聽要求 |
| unknown | 未知 | 可能有 historical_source_evidence，但無法判定 | 資料損毀 |

---

## 7. 來源衝突處理

當同一欄位有多個來源證據且標準化值不同時：

| 情況 | 處理方式 |
|------|---------|
| 兩個來源標準化值相同 | 保留兩筆證據，field_status = verified，verification_level = cross_checked |
| 兩個來源標準化值不同 | 保留兩筆證據，field_status = manual_review，記錄在 notes 中說明衝突 |
| 一個來源 verified，一個來源 extracted | 以 verified 為準，extracted 作為參考，field_status = verified |
| 原始文字不同但標準化值相同 | 保留兩筆原始文字，standardized_value 相同，field_status = verified |

**禁止**：直接覆蓋其中一筆證據，導致資料遺失。

---

## 8. 查詢範例 (本機 SQL，禁止連 Neon)

### 查詢 1：找出 001012 系所 114 年倍率的來源證據

```sql
SELECT 
  hse.source_image_id,
  hse.source_hash,
  hse.page_number,
  hse.bbox_x,
  hse.bbox_y,
  hse.original_text,
  hse.standardized_value,
  hse.field_status,
  hse.ocr_confidence,
  hse.extraction_method
FROM historical_source_evidence hse
WHERE hse.admission_year = 114
  AND hse.school_code = '001'
  AND hse.department_code = '001012'
  AND hse.field_name = 'multiplier';
```

### 查詢 2：找出所有 OCR 失敗的欄位 (需要人工審核)

```sql
SELECT 
  hfc.admission_year,
  hfc.school_code,
  hfc.department_code,
  hfc.field_name,
  hfc.field_status,
  hfc.confidence,
  hfc.source_image_id
FROM historical_field_completeness hfc
WHERE hfc.field_status IN ('ocr_failed', 'manual_review', 'unknown')
ORDER BY hfc.admission_year, hfc.school_code, hfc.department_code;
```

### 查詢 3：找出來源衝突的欄位 (同一欄位多個標準化值不同)

```sql
SELECT 
  hse.admission_year,
  hse.school_code,
  hse.department_code,
  hse.field_name,
  COUNT(DISTINCT hse.standardized_value) as distinct_values,
  COUNT(*) as evidence_count
FROM historical_source_evidence hse
WHERE hse.standardized_value IS NOT NULL
GROUP BY hse.admission_year, hse.school_code, hse.department_code, hse.field_name
HAVING COUNT(DISTINCT hse.standardized_value) > 1
ORDER BY distinct_values DESC;
```

---

## 9. 與 P9.8 設計的差異

| 項目 | P9.8 | P9.9 最終 | 說明 |
|------|------|----------|------|
| 來源證據表 | 1 張 (historical_source_evidence) | 2 張 (evidence + link) | P9.9 更細緻，支援欄位級連結 |
| source_records / row_source_links | 沿用 (空表) | 標記 deprecated，新表取代職能 | 不刪除現有空表 |
| original_text vs standardized_value | 提及 | 明確定義 (原始不覆蓋，標準化分開) | P9.9 強化 |
| 8 種 field_status | 提及 | 完整定義與來源證據對應 | P9.9 對應更精確 |
| 來源衝突處理 | 未詳述 | 完整處理規則 | P9.9 新增 |

---

## 10. 結論

V2 來源證據鏈設計在 P9.8 基礎上：
1. **分為 2 張表**：historical_source_evidence (證據本體) + historical_source_evidence_link (證據與資料行連結)
2. **支援欄位級追溯**：能追溯到具體欄位、頁碼、區域 (bbox)、SHA-256
3. **原始文字不被覆蓋**：original_text 永不修改，standardized_value 分開儲存
4. **支援來源衝突**：同一欄位多個證據可並存，記錄衝突並標記 manual_review
5. **8 種 field_status 與來源證據對應**：每種狀態都有明確的證據需求
