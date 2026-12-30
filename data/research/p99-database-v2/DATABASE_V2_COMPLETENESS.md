# DATABASE_V2_COMPLETENESS.md

# 資料庫 V2 欄位級完整度管理設計

> 階段：P9.9 歷史資料庫 V2 架構定稿、正規化與遷移設計
> 生成時間：2026-11-04
> 狀態：最終定稿 (可實作)
> 限制：禁止 Neon 寫入，僅產生本機設計

---

## 1. 完整度管理單位

完整度以 **年度 × 學校 × 科系 × 招生管道 × 欄位** 為最小計算單位。

```
完整度鍵 = admission_year + school_code + department_code + program_type + field_name
```

每個欄位的狀態必須區分以下 8 種，**不可混為一談**：

| 狀態 | 中文 | 意義 | 來源證據需求 | 範例 |
|------|------|------|------------|------|
| verified | 已驗證 | 與官方來源交叉驗證一致 | 必須有 historical_source_evidence，verification_level = cross_checked/primary_verified | 114_001 Ground Truth |
| extracted | 已擷取 | 從原始來源擷取但未驗證 | 必須有 historical_source_evidence，verification_level = structural | P9.7 照片解析結果 |
| missing_source | 來源缺失 | 原始檔案中根本不存在該欄位 | 無 historical_source_evidence (圖片根本無此欄位) | 照片不包含錄取結果 |
| not_collected | 未採集 | 來源存在但未執行擷取 | 無 historical_source_evidence (來源存在但未下載) | 官方簡章未取得 |
| ocr_failed | OCR 失敗 | 原始圖片有該欄位但 OCR 未辨識出來 | 有 historical_source_evidence，original_text 有文字但無法解析 | 字形損傷 (標→楷) |
| manual_review | 待人工審核 | 需要人工確認正確性 | 有 historical_source_evidence，verified_by = NULL | OCR 信心分數低 |
| not_applicable | 不適用 | 該科系不適用此欄位 | 無 historical_source_evidence (人工確認不適用) | 某科系無英聽要求 |
| unknown | 未知 | 無法判定狀態 | 可能有證據但無法判定 | 資料損毀 |

**重要**：NULL = 缺漏，永不補 0；0 是合法數值；不同狀態不可合併。

---

## 2. 資料表設計

### 2.1 historical_field_completeness (新增)

```sql
CREATE TABLE IF NOT EXISTS historical_field_completeness (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_year  INTEGER NOT NULL CHECK (admission_year BETWEEN 100 AND 200),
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
CREATE INDEX IF NOT EXISTS idx_hfc_program ON historical_field_completeness (program_type);
CREATE INDEX IF NOT EXISTS idx_hfc_field ON historical_field_completeness (field_name);
CREATE INDEX IF NOT EXISTS idx_hfc_status ON historical_field_completeness (field_status);
CREATE INDEX IF NOT EXISTS idx_hfc_confidence ON historical_field_completeness (confidence);
CREATE INDEX IF NOT EXISTS idx_hfc_unique ON historical_field_completeness (
  admission_year, school_code, department_code, program_type, field_name
);
```

**一筆資料單位**：一個欄位在特定年度×學校×科系×管道下的完整度狀態。

**與 historical_source_evidence 的關係**：
- historical_field_completeness 是「彙總狀態表」，每個 (年, 校, 系, 管道, 欄位) 只有一筆
- historical_source_evidence 是「證據明細表」，同一欄位可有多個來源證據
- 兩者透過 (admission_year, school_code, department_code, field_name, source_image_id) 關聯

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
| 驗證權重 | 1.0 (verified), 0.7 (extracted), 0.3 (manual_review), 0.0 (missing_source/not_collected/ocr_failed/not_applicable/unknown) | 驗證程度 |
| 信心係數 | 0-1 | OCR 信心分數或解析信心 (ocr_confidence / 100) |

**計算範例**：
- 官方來源 (1.0) + verified (1.0) + 信心 0.95 = 100 × 1.0 × 1.0 × 0.95 = 95 分
- 研究來源 (0.3) + extracted (0.7) + 信心 0.8 = 100 × 0.3 × 0.7 × 0.8 = 16.8 分

### 3.2 年度欄位完整度統計 (本機 SQL)

```sql
-- 每年度各欄位完整度
SELECT 
  admission_year,
  field_name,
  COUNT(*) as total_fields,
  COUNT(*) FILTER (WHERE field_status = 'verified') as verified_count,
  COUNT(*) FILTER (WHERE field_status = 'extracted') as extracted_count,
  COUNT(*) FILTER (WHERE field_status = 'missing_source') as missing_source_count,
  COUNT(*) FILTER (WHERE field_status = 'not_collected') as not_collected_count,
  COUNT(*) FILTER (WHERE field_status = 'ocr_failed') as ocr_failed_count,
  COUNT(*) FILTER (WHERE field_status = 'manual_review') as manual_review_count,
  COUNT(*) FILTER (WHERE field_status = 'not_applicable') as not_applicable_count,
  COUNT(*) FILTER (WHERE field_status = 'unknown') as unknown_count,
  ROUND(AVG(confidence), 2) as avg_confidence
FROM historical_field_completeness
GROUP BY admission_year, field_name
ORDER BY admission_year, field_name;
```

### 3.3 缺漏科系自動找出 (本機 SQL)

```sql
-- 找出特定欄位缺漏的科系
SELECT admission_year, school_code, department_code, field_name, field_status, confidence
FROM historical_field_completeness
WHERE field_status IN ('missing_source', 'ocr_failed', 'unknown')
ORDER BY admission_year, school_code, department_code, field_name;
```

### 3.4 OCR 失敗 vs 來源不存在自動辨識

| 檢查條件 | 判定邏輯 | 欄位狀態 |
|---------|---------|---------|
| OCR 文字中無關鍵字 | 且圖片中應有該欄位 (基於 table_layout 定義) | ocr_failed |
| OCR 文字有關鍵字但 parser 失敗 | 且信心分數 < 閾值 (如 0.7) | manual_review |
| 圖片根本無該欄位 | 人工確認 (基於表格版面分析) | missing_source |
| 欄位不適用於該科系 | 人工確認 (基於科系類型) | not_applicable |
| 原始文字存在但無法標準化 | 且無官方來源交叉驗證 | manual_review |

---

## 4. 自動驗收門檻

### 4.1 欄位級驗收規則

| 欄位類別 | 最低完整度要求 | 低於門檻的處理 | 阻止匯入 |
|---------|--------------|--------------|---------|
| 系所代碼 (department_code) | 100% verified | 標記 unresolved，不得匯入 | ✅ 是 |
| 系所名稱 (department_name) | 95% verified+extracted | 允許匯入，標記 manual_review | 否 |
| 招生名額 (quota) | 90% verified+extracted | 允許匯入，缺漏記為 NULL | 否 |
| 檢定標準 (check_standards) | 70% verified+extracted | 允許匯入，缺漏記為 NULL | 否 |
| 篩選倍率 (multiplier) | 50% verified+extracted | 允許匯入，缺漏記為 NULL | 否 |
| 超篩記號 (superscreen_marker) | 30% verified+extracted | 允許匯入，缺漏記為 NULL | 否 |
| 超篩科目 (superscreen_subjects) | 30% verified+extracted | 允許匯入，缺漏記為 NULL | 否 |
| 錄取結果 (admitted_count 等) | 0% (非必填) | 允許匯入，缺漏記為 NULL | 否 |

### 4.2 匯入前自動檢查清單 (本機 SQL)

在執行 Neon 匯入前，必須通過以下檢查：

```sql
-- 1. 256 張照片皆有處理紀錄
SELECT COUNT(DISTINCT source_image_id) as photo_count
FROM historical_source_evidence
WHERE source_type = 'photo';

-- 2. 所有系所代碼有對應的 departments 記錄
SELECT DISTINCT hfc.department_code
FROM historical_field_completeness hfc
LEFT JOIN departments d ON hfc.department_code = d.department_code
WHERE d.id IS NULL;

-- 3. 無跨年度重複資料 (同 year|school|department 不可超過 1 筆)
SELECT admission_year, school_code, department_code, COUNT(*) as cnt
FROM historical_field_completeness
GROUP BY admission_year, school_code, department_code
HAVING COUNT(*) > 1;

-- 4. 招生名額不為負數
SELECT * FROM historical_field_completeness
WHERE field_name = 'quota' AND standardized_value::INTEGER < 0;

-- 5. 檢定標準值在允許集合內
SELECT * FROM historical_field_completeness
WHERE field_name LIKE '%requirement' 
  AND standardized_value NOT IN ('前標','頂標','均標','後標','底標','--','A', NULL);

-- 6. 倍率在合理範圍內 (1-20)
SELECT * FROM historical_field_completeness
WHERE field_name = 'multiplier' 
  AND (standardized_value::NUMERIC < 1 OR standardized_value::NUMERIC > 20);

-- 7. 超篩記號僅為 * 或 --
SELECT * FROM historical_field_completeness
WHERE field_name = 'superscreen_marker'
  AND standardized_value NOT IN ('*','--', NULL);

-- 8. 無 NULL 被錯誤填入 0
-- (應用層檢查：NULL 保持為 NULL，不得轉換為 0)
```

### 4.3 阻止條件 (強制)

任何以下情況發生時，**阻止匯入**：

1. 系所代碼無法映射到 departments 表
2. 同一年度同一系系代碼出現重複資料
3. 招生名額為負數或超過合理範圍 (>1000)
4. 檢定標準值不在允許集合內且非 NULL
5. 結果類型為 'individual' (個別考生資料，嚴禁)

---

## 5. 完整度更新流程

```
1. 新 OCR/資料來源完成
    ↓
2. 解析器產生結構化結果 (含信心分數、來源位置、original_text)
    ↓
3. 寫入 historical_source_evidence (證據明細)
    ↓
4. 計算 field_status 與 confidence，寫入 historical_field_completeness (UPSERT by unique key)
    ↓
5. 自動重新計算年度欄位完整度統計
    ↓
6. 檢查自動驗收門檻 (4.1 節規則)
    ↓
7. 通過 → 允許匯入 Neon
   不通過 → 標記 manual_review，等待人工確認
    ↓
8. 人工確認後更新狀態 (verified/manual_review)，設定 verified_by/verified_at
    ↓
9. 重新計算完整度
```

---

## 6. 每個欄位的完整度管理定義

### 6.1 招生名額 (quota)

| 屬性 | 值 |
|------|-----|
| 所屬表 | department_admissions.quota, historical_field_completeness |
| 必要性 | Required (department_admissions) |
| 適用年度 | 111-115 |
| 缺漏狀態管理 | OCR 數字識別失敗 → ocr_failed；照片無名額欄位 → missing_source |
| 模型可用 | 是 |
| 驗證方式 | 與官方簡章交叉驗證；1 <= quota <= 1000 |

### 6.2 檢定標準 (7 科目: chinese/english/math_a/math_b/social/science/english_listening)

| 屬性 | 值 |
|------|-----|
| 所屬表 | screening_subject_rules.requirement, historical_field_completeness |
| 必要性 | Optional |
| 適用年度 | 111-115 |
| 缺漏狀態管理 | OCR 字形損傷 → ocr_failed；官方簡章未取得 → missing_source；某科系不適用 → not_applicable |
| 允許值 | 前標、頂標、均標、後標、底標、--、A |
| 模型可用 | 是 |
| 驗證方式 | 與 CEEC 五標對照 |

### 6.3 倍率 (multiplier)

| 屬性 | 值 |
|------|-----|
| 所屬表 | screening_subject_rules.multiplier, historical_field_completeness |
| 必要性 | Optional |
| 適用年度 | 111-115 |
| 缺漏狀態管理 | 範圍超出 (1-20) → ocr_failed；無此欄位 → missing_source |
| 合理範圍 | 1 <= multiplier <= 20 |
| 模型可用 | 是 |
| 驗證方式 | 與官方簡章交叉驗證 |

**重要區分**：倍率 ≠ 招生名額。不可將倍率當名額。

---

### 6.4 超篩記號 (superscreen_marker)

| 屬性 | 值 |
|------|-----|
| 所屬表 | department_admissions.superscreen_marker (V2 新增), historical_field_completeness |
| 必要性 | Optional |
| 適用年度 | 111-114 (照片資料), 115 (未解析) |
| 缺漏狀態管理 | OCR 未辨識 → ocr_failed；照片無此欄位 → missing_source |
| 允許值 | *、-- |
| 模型可用 | 是 |
| 驗證方式 | 人工核對；值限定為 '*' 或 '--' |

---

### 6.5 超篩科目 (superscreen_subjects)

| 屬性 | 值 |
|------|-----|
| 所屬表 | department_admissions.superscreen_subjects (V2 新增), historical_field_completeness |
| 必要性 | Optional |
| 適用年度 | 111-114 |
| 缺漏狀態管理 | OCR 未辨識 → ocr_failed；照片無此欄位 → missing_source |
| 驗證方式 | 科目名稱+數字格式 (如 社會13, 英文15, 數學A14) |

**重要區分**：倍率 與 超篩順序 是兩個獨立欄位，不可混為同一欄位。

---

### 6.6 報名人數 (applicants_count)

| 屬性 | 值 |
|------|-----|
| 所屬表 | historical_admission_results.applicants_count |
| 必要性 | Optional |
| 適用年度 | 111-115 |
| 缺漏狀態管理 | 照片不包含 → missing_source；官方文件未取得 → not_collected |
| 模型可用 | 是 |
| 驗證方式 | applicants_count >= regular_admission_count + waitlist_count |

---

### 6.7 錄取結果 (admitted_count 等)

| 屬性 | 值 |
|------|-----|
| 所屬表 | historical_admission_results |
| 必要性 | Optional |
| 適用年度 | 111-115 |
| 缺漏狀態管理 | 照片不包含 → missing_source；官方文件未取得 → not_collected |
| 模型可用 | 是 (作為預測標籤) |
| 驗證方式 | 與官方錄取結果公告交叉驗證 |

**重要區分**：admitted_count (錄取人數) ≠ regular_admission_count (正取人數) ≠ waitlist_count (備取人數) ≠ final_admission_count (最終錄取人數)。不可混用。

---

## 7. 與現有 historical_data_quality 的關係

| 比較項目 | historical_data_quality (P9.8 概念) | historical_field_completeness (V2 最終) |
|---------|----------------------------------|----------------------------------------|
| 粒度 | 資料集層級 | 欄位層級 (年度×學校×科系×管道×欄位) |
| 狀態 | 0-100 分數 | 8 種明確狀態 |
| 來源追溯 | 無 | 有 (historical_source_evidence 關聯) |
| OCR 失敗區分 | 無 | 有 (ocr_failed vs missing_source vs not_collected) |
| 自動驗收 | 無 | 有 (欄位級門檻 + 匯入前檢查清單) |
| NULL vs 0 区分 | 不明確 | 強制：NULL = 缺漏，0 = 合法數值 |
| 現狀 | 概念層，未建立 | V2 最終設計，可實作 |

**建議**：historical_data_quality 概念可作為資料集彙統計（維護），historical_field_completeness 作為欄位級追蹤（實作）。兩者可並存，不衝突。

---

## 8. 實作優先級

| 優先級 | 項目 | 說明 |
|--------|------|------|
| P0 | 建立 historical_field_completeness 表 | 支援欄位級完整度追蹤 (P9.8 P0, P9.9 繼承) |
| P1 | 實作自動完整度計算 SQL | 每次資料更新後自動重算 (本機 SQL) |
| P2 | 實作 OCR 失敗 vs 來源不存在區分 | 防止誤判 (ocr_failed vs missing_source) |
| P3 | 實作匯入前自動驗收門檻 | 防止低品質資料進入 Neon (本機檢查清單) |
| P4 | 建立完整度監控面板 | 可視化完整度矩陣 (後續階段) |

---

## 9. 結論

V2 欄位級完整度管理設計在 P9.8 基礎上：
1. **8 種 field_status 嚴格區分**：verified/extracted/missing_source/not_collected/ocr_failed/manual_review/not_applicable/unknown，不可混為一談
2. **自動完整度計算**：基礎分 × 來源權重 × 驗證權重 × 信心係數，0-100 分
3. **匯入前自動驗收**：欄位級門檻 + 匯入前檢查清單，防止低品質資料進入 Neon
4. **OCR 失敗 vs 來源不存在**：明確區分 ocr_failed (圖片有但 OCR 未辨識) 與 missing_source (圖片根本無此欄位)
5. **NULL vs 0 区分**：強制 NULL = 缺漏，0 = 合法數值，不得將 NULL 補 0
