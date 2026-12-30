# P98_FINAL_REPORT.md

# P9.8 最終報告 — 歷史資料庫全面架構稽核與資料模型重整規劃

> 階段：P9.8 歷史資料庫全面架構稽核與資料模型重整規劃
> 生成時間：2026-11-04
> 連線方式：Neon 唯讀 (DATABASE_URL)
> 寫入操作：**0 (禁止任何 INSERT/UPDATE/DELETE/TRUNCATE/ALTER/DROP)**
> 115 年資料：**完全未受影響**

---

## 執行摘要

本階段對 admission-ai 現有資料庫架構進行了完整稽核，並釐清了 P8.5～P9.7 歷史資料處理流程的結構性問題。

**核心發現**：Neon 資料庫中 **完全沒有 111-114 年的歷史招生資料**。P8.5-P9.7 恢復的 2,474 筆歷史紀錄僅存在於 `data/research/` 檔案中，未匯入 Neon。Neon 僅有 115 年資料 (2,207 筆 department_admissions) 和 1 筆 114 年 TEST 資料。

**過去 OCR 缺漏未被發現的根本原因**：
1. 缺乏欄位級驗收機制 (只檢查 OCR 是否有文字，不檢查是否有關鍵欄位)
2. 解析器無欄位位置感知 (僅按 y-座標分組，忽略 x-座標欄位劃分)
3. 無 OCR 字形損傷容錯 (標→楷/機/椰 導致解析失效)
4. 無 Ground Truth 驗證 (僅 6 筆可驗證)
5. 無來源證據鏈 (source_records/row_source_links 空表)

---

## 十三、最終報告必須回答的問題

### 1. 現有資料庫究竟有哪些表？

Neon 資料庫共有 **35 張表** (無視圖、無觸發程序、無列舉型別)：

**核心業務表 (12 張)**：schools, departments, admission_programs, department_admissions, historical_results, score_statistics, score_distributions, admission_preferences

**細項規則表 (8 張)**：screening_subject_rules, screening_sequences, second_stage_items, apcs_requirements, review_requirements, special_requirements, tech_screening_groups, tech_screening_items

**附屬表 (3 張)**：admission_schedule, admission_notices

**來源證據與審查表 (6 張)**：data_sources, source_records (空), row_source_links (空), classification_evidence (空), other_review_decisions (空), backfill_audit (空)

**學生偏好表 (8 張)**：student_profiles 等 (全空)

**系統表 (2 張)**：schema_migrations, model_versions (空)

---

### 2. 每張表一筆資料代表什麼？

| 表 | 一筆資料單位 | 年度欄位 | 115 年筆數 | 111-114 年筆數 |
|-----|------------|---------|-----------|---------------|
| schools | 一所學校 (跨年度主檔) | 無 | 67 | 67 (跨年度) |
| departments | 一個科系 (跨年度) | 無 | 2,211 | 2,211 (跨年度) |
| admission_programs | 一個年度招生管道 | 有 | 1 | 4 (111-114 各 1) |
| department_admissions | 年度×科系×管道招生主紀錄 | 有 | 2,207 | 1 (TEST) |
| historical_results | 年度×科系歷史錄取統計 | 有 | 0 | 1 (TEST) |
| screening_subject_rules | 一階檢定科目規則 | 有 (透過 admission) | 5,965 | 0 |
| second_stage_items | 二階甄試項目 | 有 (透過 admission) | 4,231 | 0 |
| source_records | 來源證據記錄 | 有 | 0 | 0 |
| row_source_links | 資料行與來源連結 | 無 | 0 | 0 |

---

### 3. 現有架構是否適合歷史招生資料？

❌ **不適合**。主要問題：

1. **歷史資料 (111-114) 完全不在 Neon**：P8.5-P9.7 的 2,474 筆歷史紀錄僅存在於研究檔案
2. **source_records / row_source_links 空表**：無欄位級來源追溯
3. **無欄位級完整度追蹤表**：historical_data_quality 僅為概念層，未實作
4. **departments 無 year 欄位**：無法區分跨年度科系變動 (改名、合併、拆分)
5. **screening_ratio_* 欄位荒廢**：詳細倍率資料不在 header 表中
6. **historical_results 與 department_admissions 無直接關聯**：無法直接 JOIN

---

### 4. 為什麼 OCR 完成後才發現欄位缺漏？

根本原因分析 (詳見 HISTORICAL_DATA_FLOW_AUDIT.md)：

**根本原因 1：缺乏欄位級驗收機制**
P8.5 OCR 完成後僅檢查「256/256 OCR 成功」，沒有檢查 OCR 文字是否包含倍率、檢定標準、超篩順序等關鍵欄位。

**根本原因 2：解析器無欄位位置感知**
P8.6 管線使用 TSV 詞級座標，但僅按 y-座標分組 (`groupByY()`，容差 10px)，完全忽略 x-座標。同一行的所有文字（代碼、名稱、名額、倍率、檢定標準）被合併為單一字串，無法區分欄位。

**根本原因 3：單一 regex 無版本區分**
P8.5 使用單一 regex 模式解析所有年度，對 OCR 字形損傷 (標→楷/機/椰) 無容錯。僅提取 code/name/quota，不提取 check/mult/s1/eq。

**根本原因 4：無 Ground Truth 驗證**
僅 114_001 有 6 筆 Ground Truth，其他 255 張圖片無人工驗證，無法在 OCR 完成後確認解析正確性。

---

### 5. 目前各年度到底缺少哪些資料？

| 資料類別 | 111 年 | 112 年 | 113 年 | 114 年 | 總計 | 狀態 |
|---------|--------|--------|--------|--------|------|------|
| 照片可辨識校系數 | 64 | 64 | 64 | 64 | 256 | ✅ 完整 |
| 檢定標準 | 121 | 321 | 340 | 303 | 1,085 | ⚠️ 46.7% |
| 倍率 | 141 | 266 | 267 | 243 | 917 | ⚠️ 39.5% |
| 篩選順序 | - | - | - | - | 0 | ❌ 未解析 |
| 超篩順序 (eq) | 73 | 117 | 105 | 98 | 393 | ⚠️ 16.9% |
| 超篩科目 (s1) | 4 | 21 | 18 | 13 | 56 | ⚠️ 2.4% |
| 招生名額 | 209 | 395 | 449 | 366 | 1,419 | ⚠️ 61.1% |
| 報名人數 | 0 | 0 | 0 | 0 | 0 | ❌ 缺失 |
| 一階通過人數 | 0 | 0 | 0 | 0 | 0 | ❌ 缺失 |
| 二階報名人數 | 0 | 0 | 0 | 0 | 0 | ❌ 缺失 |
| 正取人數 | 0 | 0 | 0 | 0 | 0 | ❌ 缺失 |
| 備取人數 | 0 | 0 | 0 | 0 | 0 | ❌ 缺失 |
| 最終錄取統計 | 0 | 0 | 0 | 0 | 0 | ❌ 缺失 |

**關鍵發現**：照片不包含任何錄取結果統計 (正取、備取、錄取分數等)。這些資料必須從官方文件另外取得。

---

### 6. 哪些資料能從原始來源補回？

| 資料類別 | 補回來源 | 可行性 |
|---------|---------|--------|
| 檢定標準 | 各大學官方招生簡章、CEEC 檢定標準 | 高 |
| 倍率 | 各大學官方招生簡章 | 高 (照片已有部分，可透過局部 OCR 改善) |
| 超篩順序 | 各大學官方招生簡章 | 中 |
| 招生名額 | 各大學官方招生簡章 | 中 (照片已有部分) |
| 報名人數 | 各大學招生統計 | 中 |
| 一階通過人數 | 各大學招生統計 | 中 |
| 正取/備取人數 | 各大學錄取結果公告 | 高 |
| 錄取分數 | 各大學錄取結果公告 | 高 |
| 二階評分規則 | 各大學第二階段甄試須知 | 中 |

---

### 7. 哪些資料必須重新取得？

| 資料類別 | 必須重新取得的原因 |
|---------|-------------------|
| 歷史實際錄取結果 (最低分、正取、備取) | 照片不包含，Neon 無資料，必須從官方文件取得 |
| 報名人數、一階通過人數 | 照片不包含，必須從官方統計取得 |
| 二階評分規則 | 照片不包含，必須從甄試須知取得 |

---

### 8. 目前資料能否支援落點模型？

❌ **不能建立可靠的錄取機率模型。**

| 評估維度 | 結果 |
|---------|------|
| 特徵 (Features) | ⚠️ 部分 (檢定標準、倍率、招生名額有部分資料) |
| 標籤 (Target) | ❌ 缺失 (歷史實際錄取結果完全不存在) |
| 樣本數量 | ⚠️ 部分 (2,323 筆，但欄位缺失嚴重) |
| 資料品質 | ⚠️ 部分 (OCR 字形損傷，30-50% 欄位需清洗) |

**可支援功能**：初步落點分析、校系篩選規則參考
**不可支援功能**：錄取機率預測、個人化推薦

---

### 9. 資料庫應該如何調整？

詳見 PROPOSED_DATABASE_V2.md。主要建議：

| 優先級 | 調整項目 | 說明 |
|--------|---------|------|
| P0 | 建立 historical_field_completeness 表 | 欄位級完整度追蹤 |
| P1 | 建立 historical_source_evidence 表 | 欄位級來源追溯 |
| P2 | 建立 historical_admission_results 表 | 區分規則與結果 |
| P3 | departments 新增 academic_year 欄位 | 支援跨年度科系變動 |
| P4 | department_admissions 新增 superscreen 欄位 | 儲存超篩標記和科目 |

**向下相容**：所有變更使用 `ADD COLUMN IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS`，不刪除現有資料。

---

### 10. 下一階段應該先實作哪一項工作？

**P0 優先級：建立 historical_field_completeness 表**

這是最關鍵的下一步，因為：
1. 它提供欄位級完整度追蹤，解決 P8.5-P9.7 沒有欄位級驗收的問題
2. 它支援 OCR 失敗 vs 來源不存在的區分，防止誤判
3. 它支援匯入前自動驗收門檻，防止低品質資料進入 Neon
4. 它不影響現有表，向下相容，風險低

**後續工作順序**：
1. 建立 historical_field_completeness 表 (P0)
2. 建立 historical_source_evidence 表 (P1)
3. 建立 historical_admission_results 表 (P2)
4. 補回官方文件中的歷史錄取結果 (P0 for model)
5. 改善倍率解析覆蓋率 (P1)
6. 建立 OCR 字形映射表 (P2)
7. 重新評估模型可行性 (P4)

---

## Git 狀態

| 項目 | 內容 |
|------|------|
| 新增檔案 | scripts/p98-inspect-tables.ts, scripts/p98-inspect-neon.ts, scripts/p98-inspect-neon2.ts, scripts/p98-inspect-neon3.ts, inspect-neon.ts, inspect-neon2.ts, inspect-neon3.ts |
| 新增目錄 | data/research/p98-database-audit/ (12 個文件) |
| 修改檔案 | plan.md (新增 P9.8 章節) |
| 未修改 | 任何 P8.5-P9.7 原始研究成果、原始 PNG、OCR JSON、TSV 檔案 |
| Neon 寫入 | 0 |
| 115 年影響 | 0 |

---

## 測試結果

- `npm test`：135 個測試檔案，1,511 個測試全部通過 (含 P9.7 的 42 個新測試)
- `npx next lint`：零警告/錯誤
- `npx tsc --noEmit`：主應用程式 src/ 零錯誤 (standalone research scripts 有類型錯誤，與 P8.5 模式一致，不影響建置)

---

## 結論

P9.8 階段完成了對 admission-ai 資料庫架構的完整稽核，確認了：

1. **Neon 中完全沒有 111-114 年歷史資料**，所有 P8.5-P9.7 的恢復結果僅存在於研究檔案
2. **過去 OCR 缺漏未被發現的根本原因**是結構性問題 (無欄位級驗收、無欄位位置感知、無 OCR 字形容錯、無 Ground Truth)
3. **目前資料不足以建立可靠的錄取機率模型**，缺少標籤資料 (歷史實際錄取結果)
4. **建議的資料庫 V2 架構**提供了向下相容的改善方案，重點在於欄位級完整度追蹤和來源證據鏈

下一階段應優先實作 historical_field_completeness 表，建立欄位級完整度管理機制，然後補回官方文件中的歷史錄取結果。
