# P8.3-C 跨年度系所識別改善報告

生成時間: 2026-11-01T10:14:18.489Z

## 摘要

| 項目 | 數量 |
|------|------|
| 總建議數 | 6504 |
| 高信心 | 6107 |
| 中信心 | 397 |
| 低信心 | 0 |

## 各年度詳情

| 年度 | 總建議 | 高信心 | 中信心 | 低信心 |
|------|--------|--------|--------|--------|
| 111 | 2115 | 1986 | 129 | 0 |
| 112 | 2203 | 2065 | 138 | 0 |
| 113 | 2186 | 2056 | 130 | 0 |

## 信心等級定義

- **high**: 原始資料即有完整名稱，或與 114 年官方資料完全一致
- **medium**: 僅有原始學校名稱，或與 114 年學校名稱一致但系所名稱需推斷
- **low**: 無名稱資訊，僅有學校代碼和系所代碼

## 高信心建議 (前 20 筆)

| 年度 | 學校 | 系所代碼 | 建議學校名稱 | 建議系所名稱 | 依據 |
|------|------|--------|------------|------------|------|
| 111 | 001 | 001012 | 國立臺灣大學 | 中國文學系 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001022 | 國立臺灣大學 | 外國語文學系 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001032 | 國立臺灣大學 | 歷史學系 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001042 | 國立臺灣大學 | 哲學系 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001052 | 國立臺灣大學 | 人類學系 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001062 | 國立臺灣大學 | 圖書資訊學系 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001072 | 國立臺灣大學 | 日本語文學系 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001082 | 國立臺灣大學 | NULL | school_name_matches_114 |
| 111 | 001 | 001092 | 國立臺灣大學 | 數學系 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001102 | 國立臺灣大學 | 物理學系 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001112 | 國立臺灣大學 | 化學系 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001122 | 國立臺灣大學 | 地質科學系 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001132 | 國立臺灣大學 | 心理學系 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001142 | 國立臺灣大學 | 地理環境資源學系 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001152 | 國立臺灣大學 | 大氣科學系 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001162 | 國立臺灣大學 | 政治學系政治理論組 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001172 | 國立臺灣大學 | 政治學系國際關係組 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001182 | 國立臺灣大學 | 政治學系公共行政組 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001192 | 國立臺灣大學 | 經濟學系A組 | school_name_matches_114; department_name_matches_114 |
| 111 | 001 | 001202 | 國立臺灣大學 | 經濟學系B組 | school_name_matches_114; department_name_matches_114 |

## 重要註記
- 這些建議僅供人工審查參考，不自動寫入資料庫
- 系所名稱來自第三方 TSV 原始資料，未經官方驗證
- 111-113 年原始 TSV 的 dep_name 欄位為空，名稱推斷僅基於 school_name 欄位
- 跨年度系所識別不得只依名稱相似度合併系所