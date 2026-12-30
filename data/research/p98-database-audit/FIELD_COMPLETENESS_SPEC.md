# FIELD_COMPLETENESS_SPEC.md

# P9.8 欄位級資料完整度管理設計規格

> 階段：P9.8 歷史資料庫全面架構稽核與資料模型重整規劃
> 生成時間：2026-11-04
> 適用範圍：111～115 年歷史招生資料
> 狀態：設計規格 (未實作於 Neon)

---

## 1. 完整度管理單位

完整度以 **年度 × 學校 × 科系 × 招生管道 × 欄位** 為最小計算單位。

```
完整度鍵 = admission_year + school_code + department_code + program_type + field_name
```

每個欄位的狀態必須區分以下 8 種，不可混為一談：

| 狀態 | 中文 | 意義 | 範例 |
|------|------|------|------|
| verified | 已驗證 | 與官方來源交叉驗證一致 | 114_001 Ground Truth |
| extracted | 已擷取 | 從原始來源擷取但未驗證 | P9.7 照片解析結果 |
| missing_source | 來源缺失 | 原始檔案中根本不存在該欄位 | 照片不包含錄取結果 |
| not_collected | 未採集 | 來源存在但未執行擷取 | 官方簡章未下載 |
| ocr_failed | OCR 失敗 | 原始圖片有該欄位但 OCR 未辨識出來 | 字形損傷導致辨識失敗 |
| manual_review | 待人工審核 | 需要人工確認正確性 | OCR 信心分數低 |
| not_applicable | 不適用 | 該科系不適用此欄位 | 某科系無英聽要求 |
| unknown | 未知 | 無法判定狀態 | 資料損毀 |

---

## 2. 資料表設計 (概念層)

### 2.1 現有表分析

Neon 中 **無 `historical_data_quality` 表**。P8.6-P9.0 報告提及此表為概念層，未實際建立。

需要建立或沿用的表：

| 表 | 現狀 | 建議 |
|----|------|------|
| data_sources | 有資料 (5 筆) | 沿用，作為批次來源登錄 |
| source_records | 空表 | 沿用 P5.17 設計，作為來源證據鏈 |
| row_source_links | 空表 | 沿用 P5.17 設計，作為欄位級來源連結 |
| historical_data_quality | **不存在** | **需新建**，作為欄位級完整度追蹤 |
| data_import_runs | 有資料 (4 筆) | 沿用，記錄匯入執行 |

### 2.2 建議新增: historical_field_completeness

```sql
CREATE TABLE IF NOT EXISTS historical_field_completeness (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_year  INTEGER NOT NULL CHECK (year BETWEEN 100 AND 200),
  school_code     TEXT NOT NULL,
  department_code TEXT NOT NULL,
  program_type    TEXT NOT NULL,
  field_name      TEXT NOT NULL,
  field_status    TEXT NOT NULL CHECK (field_status IN (
    'verified','extracted','missing_source','not_collected',
    'ocr_failed','manual_review','not_applicable','unknown'
  )),
  confidence      NUMERIC CHECK (confidence >= 0 AND confidence <= 100),
  source_text     TEXT,           -- 原始 OCR/文字
  standardized_value TEXT,        -- 標準化後的值
  source_image_id TEXT,           -- 來源圖片 ID (如 114_001)
  source_hash     TEXT,           -- 圖片 SHA-256 前 16 碼
  bbox_x          INTEGER,        -- OCR 詞級 x 座標
  bbox_y          INTEGER,        -- OCR 詞級 y 座標
  verification_source TEXT,       -- 驗證來源 (如 'ground_truth_114_001')
  verified_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (admission_year, school_code, department_code, program_type, field_name)
);
CREATE INDEX IF NOT EXISTS idx_hfc_year ON historical_field_completeness (admission_year);
CREATE INDEX IF NOT EXISTS idx_hfc_school ON historical_field_completeness (school_code);
CREATE INDEX IF NOT EXISTS idx_hfc_dept ON historical_field_completeness (department_code);
CREATE INDEX IF NOT EXISTS idx_hfc_status ON historical_field_completeness (field_status);
```

**一筆資料單位**：一個欄位在特定年度×學校×科系×管道下的完整度狀態。

---

## 3. 自動完整度計算機制

### 3.1 完整度分數計算

每個欄位的完整度分數 (0-100)：

```
完整度分數 = 基礎分 × 來源權重 × 驗證權重 × 信心係數
```

| 因子 | 權重 | 說明 |
|------|------|------|
| 基礎分 | 100 | 欄位存在即得 100 |
| 來源權重 | 1.0 (official), 0.8 (university), 0.6 (third_party), 0.3 (research_only) | 來源可信度 |
| 驗證權重 | 1.0 (verified), 0.7 (extracted), 0.3 (manual_review), 0.0 (missing_source/ocr_failed/not_applicable/unknown) | 驗證程度 |
| 信心係數 | 0-1 | OCR 信心分數或解析信心 |

### 3.2 年度欄位完整度統計

```sql
-- 每年度各欄位完整度
SELECT 
  admission_year,
  field_name,
  COUNT(*) as total_fields,
  COUNT(*) FILTER (WHERE field_status = 'verified') as verified_count,
  COUNT(*) FILTER (WHERE field_status = 'extracted') as extracted_count,
  COUNT(*) FILTER (WHERE field_status = 'missing_source') as missing_source_count,
  COUNT(*) FILTER (WHERE field_status = 'ocr_failed') as ocr_failed_count,
  COUNT(*) FILTER (WHERE field_status = 'manual_review') as manual_review_count,
  ROUND(AVG(confidence), 2) as avg_confidence
FROM historical_field_completeness
GROUP BY admission_year, field_name
ORDER BY admission_year, field_name;
```

### 3.3 缺漏科系自動找出

```sql
-- 找出特定欄位缺漏的科系
SELECT admission_year, school_code, department_code, field_name, field_status
FROM historical_field_completeness
WHERE field_status IN ('missing_source', 'ocr_failed', 'unknown')
ORDER BY admission_year, school_code, department_code, field_name;
```

### 3.4 OCR 失敗自動辨識

| 條件 | 判定 | 欄位狀態 |
|------|------|---------|
| OCR 文字中無關鍵字 | 且圖片中應有該欄位 | ocr_failed |
| OCR 文字有關鍵字但 parser 失敗 | 且信心分數 < 閾值 | manual_review |
| 圖片根本無該欄位 | 人工確認 | missing_source |
| 欄位不適用於該科系 | 人工確認 | not_applicable |

---

## 4. 自動驗收門檻

### 4.1 欄位級驗收規則

| 欄位類別 | 最低完整度要求 | 低於門檻的處理 |
|---------|--------------|--------------|
| 系所代碼 | 100% | 阻止匯入，標記 unresolved |
| 系所名稱 | 95% | 允許匯入，標記 manual_review |
| 招生名額 | 90% | 允許匯入，缺漏記為 NULL |
| 檢定標準 | 70% | 允許匯入，缺漏記為 NULL |
| 倍率 | 50% | 允許匯入，缺漏記為 NULL |
| 超篩順序 | 30% | 允許匯入，缺漏記為 NULL |
| 錄取結果 | 0% (非必填) | 允許匯入，缺漏記為 NULL |

### 4.2 匯入前自動檢查清單

在執行 Neon 匯入前，必須通過以下檢查：

1. [ ] 256 張照片皆有處理紀錄
2. [ ] 所有系所代碼有對應的 schools/departments 記錄
3. [ ] 無跨年度重複資料 (同 year|school|department 不可超過 1 筆)
4. [ ] 招生名額不為負數
5. [ ] 檢定標準值在允許集合內 (前標/頂標/均標/後標/底標/--/A)
6. [ ] 倍率在合理範圍內 (1-20)
7. [ ] 超篩記號僅為 * 或 --
8. [ ] 無 NULL 被錯誤填入 0

### 4.3 阻止條件

任何以下情況發生時，**阻止匯入**：

- 系所代碼無法映射到 departments 表
- 同一年度同一系系代碼出現重複
- 招生名額為負數或超過合理範圍 (>1000)
- 檢定標準值不在允許集合內且非 NULL

---

## 5. 與現有 historical_data_quality 的關係

| 比較項目 | historical_data_quality (概念) | historical_field_completeness (建議) |
|---------|------------------------------|-----------------------------------|
| 粒度 | 資料集層級 | 欄位層級 (年度×學校×科系×管道×欄位) |
| 狀態 | 0-100 分數 | 8 種明確狀態 |
| 來源追溯 | 無 | 有 (source_image_id, source_hash, bbox) |
| OCR 失敗區分 | 無 | 有 (ocr_failed vs missing_source) |
| 自動驗收 | 無 | 有 (欄位級門檻) |
| 現狀 | 概念層，未建立 | 建議新建 |

**建議**：優先沿用 `historical_data_quality` 概念，但實作時應建立 `historical_field_completeness` 表以支援欄位級管理。兩者可並存，前者作為資料集彙統計，後者作為欄位級追蹤。

---

## 6. 完整度更新流程

```
1. 新 OCR/資料來源完成
    ↓
2. 解析器產生結構化結果 (含信心分數、來源位置)
    ↓
3. 寫入 historical_field_completeness (UPSERT by unique key)
    ↓
4. 自動重新計算年度欄位完整度
    ↓
5. 檢查自動驗收門檻
    ↓
6. 通過 → 允許匯入 Neon
   不通過 → 標記 manual_review，等待人工確認
    ↓
7. 人工確認後更新狀態 (verified/manual_review)
    ↓
8. 重新計算完整度
```

---

## 7. 每個欄位的完整度管理定義

### 7.1 招生名額 (enrollment_quota)

| 屬性 | 值 |
|------|-----|
| 所屬表 | department_admissions.quota |
| 必要性 | Required |
| 適用年度 | 111-115 |
| 缺漏狀態管理 | OCR 數字識別失敗 → ocr_failed；照片無名額欄位 → missing_source |
| 模型可用 | 是 |
| 驗證方式 | 與官方簡章交叉驗證 |

### 7.2 檢定標準 (7 科目)

| 屬性 | 值 |
|------|-----|
| 所屬表 | screening_subject_rules.requirement |
| 必要性 | Optional |
| 適用年度 | 111-115 |
| 缺漏狀態管理 | OCR 字形損傷 → ocr_failed；官方簡章未取得 → missing_source |
| 允許值 | 前標、頂標、均標、後標、底標、--、A |
| 模型可用 | 是 |
| 驗證方式 | 與 CEEC 五標對照 |

### 7.3 倍率 (screening_multiplier)

| 屬性 | 值 |
|------|-----|
| 所屬表 | screening_subject_rules.multiplier |
| 必要性 | Optional |
| 適用年度 | 111-115 |
| 缺漏狀態管理 | 範圍超出 (1-20) → ocr_failed；無此欄位 → missing_source |
| 合理範圍 | 1 <= multiplier <= 20 |
| 模型可用 | 是 |
| 驗證方式 | 與官方簡章交叉驗證 |

### 7.4 超篩順序 (eq / superscreen_marker)

| 屬性 | 值 |
|------|-----|
| 所屬表 | 需新增表或欄位 |
| 必要性 | Optional |
| 適用年度 | 111-114 (照片), 115 (未解析) |
| 缺漏狀態管理 | OCR 未辨識 → ocr_failed；照片無此欄位 → missing_source |
| 允許值 | *、-- |
| 模型可用 | 是 |
| 驗證方式 | 人工核對 |

### 7.5 錄取結果 (admitted_count 等)

| 屬性 | 值 |
|------|-----|
| 所屬表 | historical_results |
| 必要性 | Optional |
| 適用年度 | 111-115 |
| 缺漏狀態管理 | 照片不包含 → missing_source；官方文件未取得 → not_collected |
| 模型可用 | 是 (作為預測標籤) |
| 驗證方式 | 與官方錄取結果公告交叉驗證 |

---

## 8. 實作優先級

| 優先級 | 項目 | 說明 |
|--------|------|------|
| P0 | 建立 historical_field_completeness 表 | 支援欄位級完整度追蹤 |
| P1 | 實作自動完整度計算 SQL | 每次資料更新後自動重算 |
| P2 | 實作 OCR 失敗 vs 來源不存在區分 | 防止誤判 |
| P3 | 實作匯入前自動驗收門檻 | 防止低品質資料進入 Neon |
| P4 | 建立 complete dashboard | 可視化完整度矩陣 |
