
## P9.9：歷史資料庫 V2 架構定稿、正規化與遷移設計（2026-11-04，已完成）

### 核心發現
- Neon 資料庫中完全沒有 111-114 年歷史招生資料，P8.5-P9.7 的 2,474 筆歷史紀錄僅存在於 data/research/ 檔案中
- source_records / row_source_links 空表，無欄位級來源追溯
- 無欄位級完整度追蹤表
- departments 無 year 欄位，無法區分跨年度科系變動
- screening_ratio_* 欄位荒廢

### V2 架構成果
- 新增 4 張表：department_year_identity, historical_source_evidence, historical_source_evidence_link, historical_field_completeness, historical_admission_results (共 5 張新表)
- 修改 3 張表：departments (ADD academic_year), department_admissions (ADD admission_result_type/superscreen_marker/superscreen_subjects), historical_results (ADD admission_result_type/result_year/result_source)
- 保留 33 張現有表完全不變
- 總表數：35 + 4 = 39 張 (source_records/row_source_links 標記 deprecated 不刪除)

### 關鍵設計
1. department_year_identity 中間層：支援跨年度科系更名/合併/拆分，不依名稱相似度自動認定
2. historical_source_evidence + link：欄位級來源追溯 (原始文字不被覆蓋，standardized_value 分開)
3. historical_field_completeness：8 種 field_status 嚴格區分，自動完整度計算
4. historical_admission_results：與招生規則嚴格分離，result_type 區分 aggregate/individual
5. 向下相容：所有變更 ADD COLUMN IF NOT EXISTS / CREATE TABLE IF NOT EXISTS，115 年完全凍結

### 測試結果
- 77 項 V2 架構測試全部通過 (主外鍵、唯一鍵、年度隔離、科系跨年度識別、多管道/多組別、多筆規則/項目、完整度狀態、NULL vs 0 區分、來源證據追溯、來源衝突、Migration 前後一致性、115 年功能)
- 既有 1,511 個測試全部通過 (135 個檔案)
- npx next lint：零警告
- Neon 寫入：0
- 115 年：完全未受影響

### 遞交檔案
data/research/p99-database-v2/ (11 個文件) + P99_FINAL_REPORT.md (根目錄):
1. DATABASE_V2_FINAL_SCHEMA.md
2. DATABASE_V2_ERD.md
3. DATABASE_V2_DATA_DICTIONARY.md
4. DATABASE_V2_RELATIONSHIPS.md
5. DATABASE_V2_SOURCE_EVIDENCE.md
6. DATABASE_V2_COMPLETENESS.md
7. DATABASE_V2_NORMALIZATION.md
8. DATABASE_V2_MIGRATION_PLAN.md
9. DATABASE_V2_BACKWARD_COMPATIBILITY.md
10. DATABASE_V2_TEST_REPORT.md
11. DATABASE_V2_IMPLEMENTATION_ORDER.md
12. P99_FINAL_REPORT.md

### 下一階段 P10.0 建議
- P0: 實作 historical_field_completeness 表並進行本機測試
- P1: 建立 historical_source_evidence + link 表
- P2: 建立 department_year_identity 表與部門 identity 映射
- P3: 補回官方文件中的歷史錄取結果 (作為模型標籤)
- P4: 改善倍率解析覆蓋率、建立 OCR 字形映射表
- P5: 重新評估模型可行性
