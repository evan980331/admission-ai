# P8.2-B 114 年官方驗證報告

生成時間: 2026-11-01T09:16:34.193Z

## 驗證摘要

| 項目 | 數量 |
|------|------|
| GT 列數 | 12 |
| TSV 記錄數 | 2674 |
| 完全匹配 | 0 |
| 名稱不符 | 0 |
| 名額不符 | 2 |
| 篩選條件不符 | 6 |
| 超篩不符 | 0 |
| 總差異數 | 21 |
| 匹配率 | 0.0% |

## 逐筆驗證結果

| 學校 | 系所代碼 | GT 名稱 | TSV 名稱 | 名稱匹配 | GT 名額 | TSV 名額 | 名額匹配 | 差異 |
|------|--------|--------|--------|--------|--------|--------|--------|------|
| 001 | 001012 | 中國文學系 | 中國文學系 | ✓ | 23 | 23 | ✓ | filter_1: GT="社會13" vs TSV="社=13"; excess: TSV missing (NULL) |
| 001 | 001022 | 外國語文學系 | 外國語文學系 | ✓ | 49 | 49 | ✓ | filter_1: GT="英文15" vs TSV="英=15"; excess: TSV missing (NULL) |
| 001 | 001032 | 歷史學系 | 歷史學系 | ✓ | 23 | 23 | ✓ | filter_1: GT="社會13" vs TSV="國=13"; excess: TSV missing (NULL) |
| 001 | 001042 | 哲學系 | 哲學系 | ✓ | 20 | 20 | ✓ | filter_1: GT="國文13" vs TSV="國=13"; excess: TSV missing (NULL) |
| 001 | 001052 | 人類學系 | 人類學系 | ✓ | 11 | 11 | ✓ | filter_1: GT="英文14" vs TSV="英=14"; excess: TSV missing (NULL) |
| 001 | 001242 | 醫學系 | 醫學系 | ✓ | 51 | 51 | ✓ | filter_1: GT="國文14" vs TSV="國=14"; excess: TSV missing (NULL) |
| 001 | 001592 | 資訊工程學系 | NULL | ✗ | 57 | NULL | ✗ | name: TSV missing (NULL); quota: TSV missing (NULL); filter_1: TSV missing (NULL); excess: TSV missing (NULL) |
| 001 | ? | 資訊工程學系(APCS組) | NULL | ✗ | 4 | NULL | ✗ | name: TSV missing (NULL); quota: TSV missing (NULL); excess: TSV missing (NULL) |
| 001 | 001322 | 土木工程學系 | 土木工程學系 | ✓ | 55 | 55 | ✓ | 無 |
| 001 | 001372 | 醫學工程學系 | 醫學工程學系 | ✓ | 13 | 13 | ✓ | 無 |
| 001 | 001402 | 農業化學系 | 農業化學系 | ✓ | 29 | 25 | ✗ | quota: GT=29 vs TSV=25 |
| 001 | 001412 | 森林環境暨資源學系 | 森林環境暨資源學系 | ✓ | 14 | 39 | ✗ | quota: GT=14 vs TSV=39 |

## 結論

- 114 年第三方 TSV 與官方圖片 ground truth 的比對結果如上
- 名稱、名額、篩選條件、超篩四個欄位皆進行逐筆比對
- 不匹配的欄位保留為 NULL，不自行補值
- 需要官方完整簡章才能將 114 年升級為已驗證