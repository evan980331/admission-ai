# P10.0 欄位完整度管理報告

> 階段：P10.0 歷史招生資料欄位完整度系統實作
> 生成時間：2026-11-04T15:19:22.264Z
> 版本：p10-field-completeness-v1
> 環境：本機處理，禁止 Neon 寫入
> 115 年資料：完全凍結，未受影響

---

## 1. 執行摘要

| 項目 | 數值 |
|------|--------|
| 總完整度紀錄數 | 69690 |
| 唯一校系×欄位組合數 | 69690 |
| 可匯入欄位數 | 31940 |
| 禁止匯入欄位數 | 6969 |
| 待人工確認欄位數 | 4591 |

## 2. 各年度完整度統計

| 年度 | 總紀錄 | 已驗證 | 已擷取 | 來源缺失 | 未採集 | OCR失敗 | 待人工確認 | 不適用 | 未知 | 平均信心 |
|------|--------|--------|--------|----------|--------|---------|------------|--------|------|----------|
| 111年 | 11100 | 0 | 279 | 9797 | 0 | 0 | 1024 | 0 | 0 | 40.62 |
| 112年 | 20160 | 0 | 768 | 17486 | 0 | 0 | 1906 | 0 | 0 | 40.62 |
| 113年 | 20970 | 0 | 964 | 18104 | 0 | 0 | 1902 | 0 | 0 | 40.62 |
| 114年 | 17460 | 0 | 777 | 15037 | 0 | 0 | 1646 | 0 | 0 | 40.62 |

## 3. 各欄位完整度統計

| 欄位 | 總紀錄 | 已驗證 | 已擷取 | 來源缺失 | 未採集 | OCR失敗 | 待人工確認 | 不適用 | 未知 |
|------|--------|--------|--------|----------|--------|---------|------------|--------|------|

## 4. P8.5/P8.6 vs P9.7 資料筆數差異調查

| 項目 | 數值 |
|------|--------|
| P8.5/P8.6 總筆數 | 2474 |
| P9.7 總筆數 | 2323 |
| 差異 | 151 |
| 兩者皆有 | 2063 |
| 僅在 P8.6 | 411 |
| 僅在 P9.7 | 260 |

### 4.1 僅在 P8.6 不在 P9.7 (按年度)

| 年度 | 筆數 |
|------|--------|
| 111年 | 50 |
| 112年 | 137 |
| 113年 | 88 |
| 114年 | 136 |

### 4.2 僅在 P8.6 不在 P9.7 (按學校)

| 學校代碼 | 筆數 |
|------|--------|
| 134 | 128 |
| 130 | 53 |
| 108 | 42 |
| 153 | 35 |
| 100 | 33 |
| 099 | 14 |
| 110 | 13 |
| 150 | 13 |
| 151 | 12 |
| 065 | 7 |
| 079 | 7 |
| 109 | 6 |
| 101 | 5 |
| 003 | 5 |
| 007 | 5 |
| 008 | 4 |
| 011 | 4 |
| 002 | 3 |
| 046 | 3 |
| 035 | 2 |

### 4.3 僅在 P9.7 不在 P8.6 (按年度)

| 年度 | 筆數 |
|------|--------|
| 111年 | 98 |
| 112年 | 43 |
| 113年 | 28 |
| 114年 | 91 |

### 4.4 欄位層級差異數: 4488

## 5. 匯入資格評估

| 項目 | 數值 |
|------|--------|
| 總欄位紀錄數 | 69690 |
| 可直接匯入 | 31940 |
| 禁止匯入 | 6969 |
| 待人工確認 | 4591 |

## 6. 嚴重缺失欄位清單 (OCR失敗 + 來源缺失 + 未知)

| 年度 | 學校 | 系所代碼 | 欄位 | 狀態 | 信心分數 | 來源圖片 |
|------|------|----------|------|------|----------|----------|
| 111 | 001 | 001012 | school_code | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | school_name | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | group_name | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | program_type | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | quota | missing_source | 31 | 111_001 |
| 111 | 001 | 001012 | applicants_count | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | first_stage_pass_count | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | second_stage_registered_count | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | admitted_count | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | regular_admission_count | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | waitlist_count | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | final_admission_count | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | minimum_admission_score | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | chinese_requirement | missing_source | 31 | 111_001 |
| 111 | 001 | 001012 | english_requirement | missing_source | 31 | 111_001 |
| 111 | 001 | 001012 | math_b_requirement | missing_source | 31 | 111_001 |
| 111 | 001 | 001012 | social_requirement | missing_source | 31 | 111_001 |
| 111 | 001 | 001012 | science_requirement | missing_source | 31 | 111_001 |
| 111 | 001 | 001012 | english_listening_requirement | missing_source | 31 | 111_001 |
| 111 | 001 | 001012 | screening_multiplier | missing_source | 31 | 111_001 |
| 111 | 001 | 001012 | screening_order | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | superscreen_marker | missing_source | 31 | 111_001 |
| 111 | 001 | 001012 | superscreen_subjects | missing_source | 31 | 111_001 |
| 111 | 001 | 001012 | gender_requirement | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | second_stage_items | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | second_stage_weight | missing_source | 0 | 111_001 |
| 111 | 001 | 001012 | second_stage_requirements | missing_source | 0 | 111_001 |
| 111 | 001 | 001192 | school_code | missing_source | 0 | 111_001 |
| 111 | 001 | 001192 | school_name | missing_source | 0 | 111_001 |
| 111 | 001 | 001192 | department_name | missing_source | 31 | 111_001 |
| 111 | 001 | 001192 | group_name | missing_source | 0 | 111_001 |
| 111 | 001 | 001192 | program_type | missing_source | 0 | 111_001 |
| 111 | 001 | 001192 | applicants_count | missing_source | 0 | 111_001 |
| 111 | 001 | 001192 | first_stage_pass_count | missing_source | 0 | 111_001 |
| 111 | 001 | 001192 | second_stage_registered_count | missing_source | 0 | 111_001 |
| 111 | 001 | 001192 | admitted_count | missing_source | 0 | 111_001 |
| 111 | 001 | 001192 | regular_admission_count | missing_source | 0 | 111_001 |
| 111 | 001 | 001192 | waitlist_count | missing_source | 0 | 111_001 |
| 111 | 001 | 001192 | final_admission_count | missing_source | 0 | 111_001 |
| 111 | 001 | 001192 | minimum_admission_score | missing_source | 0 | 111_001 |
| 111 | 001 | 001192 | english_requirement | missing_source | 31 | 111_001 |
| 111 | 001 | 001192 | math_a_requirement | missing_source | 31 | 111_001 |
| 111 | 001 | 001192 | math_b_requirement | missing_source | 31 | 111_001 |
| 111 | 001 | 001192 | social_requirement | missing_source | 31 | 111_001 |
| 111 | 001 | 001192 | science_requirement | missing_source | 31 | 111_001 |
| 111 | 001 | 001192 | english_listening_requirement | missing_source | 31 | 111_001 |
| 111 | 001 | 001192 | screening_multiplier | missing_source | 31 | 111_001 |
| 111 | 001 | 001192 | screening_order | missing_source | 0 | 111_001 |
| 111 | 001 | 001192 | superscreen_marker | missing_source | 31 | 111_001 |
| 111 | 001 | 001192 | superscreen_subjects | missing_source | 31 | 111_001 |

## 7. 建議後續工作

1. **P0 優先級**：實作 historical_field_completeness 表並進行本機測試
2. **P1 優先級**：建立 historical_source_evidence + link 表，支援欄位級來源追溯
3. **P2 優先級**：建立 department_year_identity 表與部門 identity 映射
4. **P3 優先級**：補回官方文件中的歷史錄取結果（作為模型標籤）
5. **P4 優先級**：改善倍率解析覆蓋率、建立 OCR 字形映射表
6. **P5 優先級**：重新評估模型可行性

## 8. 合規性確認

- [x] Neon 寫入：0
- [x] 115 年資料：完全未受影響
- [x] 原始 PNG / OCR JSON / TSV：未修改
- [x] NULL ≠ 0：嚴格區分
- [x] 招生規則 ≠ 歷史錄取結果 ≠ 考生個別資料
