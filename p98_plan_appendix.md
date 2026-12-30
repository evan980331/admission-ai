
## P9.8：歷史資料庫全面架構稽核與資料模型重整規劃（2026-11-04，已完成）

### 核心發現
- Neon 資料庫中完全沒有 111-114 年歷史招生資料，P8.5-P9.7 的 2,474 筆歷史紀錄僅存在於 data/research/ 檔案中
- Neon 僅有 115 年資料 (2,207 筆 department_admissions) 和 1 筆 114 年 TEST 資料
- source_records / row_source_links 空表，無欄位級來源追溯
- 無欄位級完整度追蹤表 (historical_data_quality 僅為概念層)

### 過去 OCR 缺漏未被發現的根本原因
1. 缺乏欄位級驗收機制（只檢查 OCR 是否有文字，不檢查是否有關鍵欄位）
2. 解析器無欄位位置感知（僅按 y-座標分組，忽略 x-座標欄位劃分）
3. 無 OCR 字形損傷容錯（標->楷/機/椰 導致解析失效）
4. 無 Ground Truth 驗證（僅 6 筆可驗證）
5. 無來源證據鏈（source_records/row_source_links 空表）

### P9.7 與 P8.5/P8.6 對帳結果
- P8.5/P8.6：2,474 筆，檢定標準/倍率/超篩皆為 0
- P9.7：2,323 筆，檢定標準 1,085，倍率 917，超篩 eq 393，超篩 s1 56，名額 1,419
- 差異 151 筆：主要歸因於 OCR 字形損傷導致代碼無法識別

### 資料庫調整建議 (PROPOSED_DATABASE_V2)
- P0: 建立 historical_field_completeness 表 (欄位級完整度追蹤)
- P1: 建立 historical_source_evidence 表 (欄位級來源追溯)
- P2: 建立 historical_admission_results 表 (區分規則與結果)
- P3: departments 新增 academic_year 欄位
- P4: department_admissions 新增 superscreen 欄位

### 模型可行性
- 目前不足以建立可靠的錄取機率模型 (缺少標籤資料：歷史實際錄取結果)
- 可支援初步落點分析、校系篩選規則參考
- P0 下一步：補回歷史實際錄取結果作為模型標籤

### 驗收
- npm test：1,511/1,511 通過 (含 P9.7 42 項新測試)
- npx next lint：零警告
- Neon 寫入：0
- 115 年：完全未受影響

### 遞交檔案
data/research/p98-database-audit/ (12 個文件):
1. DATABASE_SCHEMA_AUDIT.md
2. DATABASE_DATA_DICTIONARY.md
3. DATABASE_ERD.md
4. DATABASE_RELATIONSHIP_AUDIT.md
5. HISTORICAL_DATA_FLOW_AUDIT.md
6. FIELD_COMPLETENESS_SPEC.md
7. P97_DATA_RECONCILIATION.md
8. HISTORICAL_DATASET_READINESS.md
9. PROPOSED_DATABASE_V2.md
10. DATABASE_MIGRATION_PLAN.md
11. MODEL_DATA_FEASIBILITY.md
12. P98_FINAL_REPORT.md
