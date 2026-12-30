# P7.5 跨年度參照與歷史招生資料交叉稽核報告

產生時間：2026-10-28T16:28:34.591Z
分析器版本：cross-year-rule-diff-v0.1.0
參照年度：115
研究性質：research_only，唯讀，不寫入正式資料表

## 1. 年度及來源資料覆蓋率

| 年度 | 筆數 | 具名額 | 具檢定 | 具倍率 | 具超額篩選 | 具同分參酌 | 具二階項目 | 解析失敗 | 來源類型 |
|------|------|--------|--------|--------|------------|------------|------------|----------|----------|
| 111 | 2356 | 0 | 0 | 0 | 0 | 0 | 0 | 1286 | — |
| 112 | 2455 | 0 | 0 | 0 | 0 | 0 | 0 | 1299 | — |
| 113 | 2428 | 0 | 0 | 0 | 0 | 0 | 0 | 1301 | — |
| 114 | 2674 | 0 | 1891 | 1891 | 0 | 0 | 0 | 783 | — |
| 115 | 2206 | 2206 | 2200 | 1775 | 2206 | 2132 | 2206 | 0 | — |

## 2. 校系配對狀況

| 項目 | 數量 |
|------|------|
| 歷史總筆數 (111-114) | 9913 |
| 確定配對 (matched) | 83 |
| 高可信候選 | 83 |
| 多重候選/歧義 | 0 |
| 找不到對應 (no_match) | 804 |
| 識別碼衝突 (identifier_conflict) | 2123 |
| 無法直接比較 | 0 |

## 3. 異常彙總（依類別）

| 類別 | 數量 | 優先級高 |
|------|------|----------|
| source_mismatch | 0 | 0 |
| ocr_suspected_error | 5569 | 0 |
| field_mapping_error | 0 | 0 |
| missing_or_invalid_value | 375 | 0 |
| cross_year_rule_change | 663 | 0 |
| identity_mapping_issue | 2927 | 2123 |
| internal_consistency_issue | 51 | 13 |
| insufficient_evidence | 71819 | 0 |

### 依優先級

| 優先級 | 數量 |
|--------|------|
| high | 2136 |
| medium | 7449 |
| low | 71819 |

### 依年度

| 年度 | 異常數 |
|------|--------|
| 111 | 16350 |
| 112 | 17420 |
| 113 | 17422 |
| 114 | 27234 |
| 115 | 2978 |

## 4. 高優先級異常明細

| 異常 ID | 年度 | 學校 | 系所 | 欄位 | 類別 | 差異內容 | 驗證狀態 |
|---------|------|------|------|------|------|----------|----------|
| p75:d5da2057fef6c0ac | 115 | 001 | 001012 | department_code | identity_mapping_issue | code reuse suspected: department code 001012 maps to different names across years | unconfirmed |
| p75:81fba10647099c69 | 115 | 001 | 001022 | department_code | identity_mapping_issue | code reuse suspected: department code 001022 maps to different names across years | unconfirmed |
| p75:9bf0b977543dd10f | 115 | 001 | 001032 | department_code | identity_mapping_issue | code reuse suspected: department code 001032 maps to different names across years | unconfirmed |
| p75:052b68307771b3b8 | 115 | 001 | 001042 | department_code | identity_mapping_issue | code reuse suspected: department code 001042 maps to different names across years | unconfirmed |
| p75:517310cb7978997e | 115 | 001 | 001052 | department_code | identity_mapping_issue | code reuse suspected: department code 001052 maps to different names across years | unconfirmed |
| p75:4681d95035e761c7 | 115 | 001 | 001062 | department_code | identity_mapping_issue | code reuse suspected: department code 001062 maps to different names across years | unconfirmed |
| p75:a2b983f1223131b9 | 115 | 001 | 001072 | department_code | identity_mapping_issue | code reuse suspected: department code 001072 maps to different names across years | unconfirmed |
| p75:4c2fa113af8fba0f | 115 | 001 | 001082 | department_code | identity_mapping_issue | code reuse suspected: department code 001082 maps to different names across years | unconfirmed |
| p75:79a478d74241bf05 | 115 | 001 | 001092 | department_code | identity_mapping_issue | code reuse suspected: department code 001092 maps to different names across years | unconfirmed |
| p75:05c49da025774234 | 115 | 001 | 001102 | department_code | identity_mapping_issue | code reuse suspected: department code 001102 maps to different names across years | unconfirmed |
| p75:f478b9a85a0dadac | 115 | 001 | 001112 | department_code | identity_mapping_issue | code reuse suspected: department code 001112 maps to different names across years | unconfirmed |
| p75:b631f770007d0794 | 115 | 001 | 001122 | department_code | identity_mapping_issue | code reuse suspected: department code 001122 maps to different names across years | unconfirmed |
| p75:b742d8c0ffa4315a | 115 | 001 | 001132 | department_code | identity_mapping_issue | code reuse suspected: department code 001132 maps to different names across years | unconfirmed |
| p75:7ca1dd21e89c4d75 | 115 | 001 | 001142 | department_code | identity_mapping_issue | code reuse suspected: department code 001142 maps to different names across years | unconfirmed |
| p75:7a6a13cd3f657b12 | 115 | 001 | 001152 | department_code | identity_mapping_issue | code reuse suspected: department code 001152 maps to different names across years | unconfirmed |
| p75:24ae748ee414a7a4 | 115 | 001 | 001162 | department_code | identity_mapping_issue | code reuse suspected: department code 001162 maps to different names across years | unconfirmed |
| p75:e989abbadda3d2d9 | 115 | 001 | 001172 | department_code | identity_mapping_issue | code reuse suspected: department code 001172 maps to different names across years | unconfirmed |
| p75:80e444285ead9a80 | 115 | 001 | 001182 | department_code | identity_mapping_issue | code reuse suspected: department code 001182 maps to different names across years | unconfirmed |
| p75:99ae96b129034d8d | 115 | 001 | 001192 | department_code | identity_mapping_issue | code reuse suspected: department code 001192 maps to different names across years | unconfirmed |
| p75:e39f060b4d76a363 | 115 | 001 | 001202 | department_code | identity_mapping_issue | code reuse suspected: department code 001202 maps to different names across years | unconfirmed |
| p75:aaa27797aaa3a81c | 115 | 001 | 001212 | department_code | identity_mapping_issue | code reuse suspected: department code 001212 maps to different names across years | unconfirmed |
| p75:74540c487e609a8f | 115 | 001 | 001222 | department_code | identity_mapping_issue | code reuse suspected: department code 001222 maps to different names across years | unconfirmed |
| p75:209b8392ba2afa57 | 115 | 001 | 001232 | department_code | identity_mapping_issue | code reuse suspected: department code 001232 maps to different names across years | unconfirmed |
| p75:2bec99408d3dc841 | 115 | 001 | 001242 | department_code | identity_mapping_issue | code reuse suspected: department code 001242 maps to different names across years | unconfirmed |
| p75:6e87fcf1b0dc2d7f | 115 | 001 | 001252 | department_code | identity_mapping_issue | code reuse suspected: department code 001252 maps to different names across years | unconfirmed |
| p75:a25b44182e0bf419 | 115 | 001 | 001262 | department_code | identity_mapping_issue | code reuse suspected: department code 001262 maps to different names across years | unconfirmed |
| p75:6c5a78b1d26ab183 | 115 | 001 | 001272 | department_code | identity_mapping_issue | code reuse suspected: department code 001272 maps to different names across years | unconfirmed |
| p75:f3fa0281cc7eefd2 | 115 | 001 | 001282 | department_code | identity_mapping_issue | code reuse suspected: department code 001282 maps to different names across years | unconfirmed |
| p75:223b4d517c835f11 | 115 | 001 | 001292 | department_code | identity_mapping_issue | code reuse suspected: department code 001292 maps to different names across years | unconfirmed |
| p75:f64da7f3f50776b6 | 115 | 001 | 001302 | department_code | identity_mapping_issue | code reuse suspected: department code 001302 maps to different names across years | unconfirmed |
| p75:d9db583f0af2b4d6 | 115 | 001 | 001312 | department_code | identity_mapping_issue | code reuse suspected: department code 001312 maps to different names across years | unconfirmed |
| p75:b4fd40fc6032615f | 115 | 001 | 001322 | department_code | identity_mapping_issue | code reuse suspected: department code 001322 maps to different names across years | unconfirmed |
| p75:20589d74b37570bd | 115 | 001 | 001332 | department_code | identity_mapping_issue | code reuse suspected: department code 001332 maps to different names across years | unconfirmed |
| p75:9cbd5894d778cf85 | 115 | 001 | 001342 | department_code | identity_mapping_issue | code reuse suspected: department code 001342 maps to different names across years | unconfirmed |
| p75:37edf84e8bf8663c | 115 | 001 | 001352 | department_code | identity_mapping_issue | code reuse suspected: department code 001352 maps to different names across years | unconfirmed |
| p75:3390e7a017c4a4c3 | 115 | 001 | 001362 | department_code | identity_mapping_issue | code reuse suspected: department code 001362 maps to different names across years | unconfirmed |
| p75:57a14882650df593 | 115 | 001 | 001372 | department_code | identity_mapping_issue | code reuse suspected: department code 001372 maps to different names across years | unconfirmed |
| p75:cedb65b7eb1b1b2b | 115 | 001 | 001382 | department_code | identity_mapping_issue | code reuse suspected: department code 001382 maps to different names across years | unconfirmed |
| p75:37e350d2f6d92c35 | 115 | 001 | 001392 | department_code | identity_mapping_issue | code reuse suspected: department code 001392 maps to different names across years | unconfirmed |
| p75:04e63e329e7312f2 | 115 | 001 | 001402 | department_code | identity_mapping_issue | code reuse suspected: department code 001402 maps to different names across years | unconfirmed |
| p75:f1b689829abcb9a8 | 115 | 001 | 001412 | department_code | identity_mapping_issue | code reuse suspected: department code 001412 maps to different names across years | unconfirmed |
| p75:f088d6eefe062171 | 115 | 001 | 001422 | department_code | identity_mapping_issue | code reuse suspected: department code 001422 maps to different names across years | unconfirmed |
| p75:25340bef62123f52 | 115 | 001 | 001432 | department_code | identity_mapping_issue | code reuse suspected: department code 001432 maps to different names across years | unconfirmed |
| p75:f6100b9d0ea02d5a | 115 | 001 | 001442 | department_code | identity_mapping_issue | code reuse suspected: department code 001442 maps to different names across years | unconfirmed |
| p75:359f9ac9f8ffba80 | 115 | 001 | 001452 | department_code | identity_mapping_issue | code reuse suspected: department code 001452 maps to different names across years | unconfirmed |
| p75:849e7741902ea83a | 115 | 001 | 001462 | department_code | identity_mapping_issue | code reuse suspected: department code 001462 maps to different names across years | unconfirmed |
| p75:e8d9c89efaa0d557 | 115 | 001 | 001472 | department_code | identity_mapping_issue | code reuse suspected: department code 001472 maps to different names across years | unconfirmed |
| p75:665d45a4645d6e11 | 115 | 001 | 001482 | department_code | identity_mapping_issue | code reuse suspected: department code 001482 maps to different names across years | unconfirmed |
| p75:fe0e1ef7b2a43756 | 115 | 001 | 001492 | department_code | identity_mapping_issue | code reuse suspected: department code 001492 maps to different names across years | unconfirmed |
| p75:35d7df0940bc1990 | 115 | 001 | 001502 | department_code | identity_mapping_issue | code reuse suspected: department code 001502 maps to different names across years | unconfirmed |
| p75:8a602c33675e6414 | 115 | 001 | 001512 | department_code | identity_mapping_issue | code reuse suspected: department code 001512 maps to different names across years | unconfirmed |
| p75:e1b260d42e657bc6 | 115 | 001 | 001522 | department_code | identity_mapping_issue | code reuse suspected: department code 001522 maps to different names across years | unconfirmed |
| p75:2809a2081f48ab52 | 115 | 001 | 001532 | department_code | identity_mapping_issue | code reuse suspected: department code 001532 maps to different names across years | unconfirmed |
| p75:5b015de401a001d4 | 115 | 001 | 001542 | department_code | identity_mapping_issue | code reuse suspected: department code 001542 maps to different names across years | unconfirmed |
| p75:844e02d4e73e68cd | 115 | 001 | 001552 | department_code | identity_mapping_issue | code reuse suspected: department code 001552 maps to different names across years | unconfirmed |
| p75:2372a6a398ee2bcb | 115 | 001 | 001562 | department_code | identity_mapping_issue | code reuse suspected: department code 001562 maps to different names across years | unconfirmed |
| p75:2371b0690f6ff053 | 115 | 001 | 001572 | department_code | identity_mapping_issue | code reuse suspected: department code 001572 maps to different names across years | unconfirmed |
| p75:e34768f8014e8316 | 115 | 001 | 001582 | department_code | identity_mapping_issue | code reuse suspected: department code 001582 maps to different names across years | unconfirmed |
| p75:3daf7b5d02fc6e88 | 115 | 001 | 001602 | department_code | identity_mapping_issue | code reuse suspected: department code 001602 maps to different names across years | unconfirmed |
| p75:342c971ba99d1b98 | 115 | 001 | 001612 | department_code | identity_mapping_issue | code reuse suspected: department code 001612 maps to different names across years | unconfirmed |
（... 共 2136 筆，僅顯示前 60 筆）

## 5. 合理規則變更 vs 疑似 OCR 錯誤

| 類別 | 數量 | 說明 |
|------|------|------|
| cross_year_rule_change | 663 | 歷年招生規則變更（合理年度變動，非錯誤，待來源確認） |
| ocr_suspected_error | 5569 | 疑似 OCR 誤辨（需回查原始照片） |

## 6. 115 年參照資料自身品質問題

| 項目 | 數量 |
|------|------|
| 115 參照總筆數 | 2206 |
| 115 internal_consistency_issue | 51 |
| 115 source_mismatch | 0 |
| 115 missing_or_invalid_value | 375 |

## 7. 需要人工回查的原始照片清單

共 5569 筆疑似 OCR/來源不一致，建議回查原始照片（詳見全異常清單 p75-anomalies-c34a69b435d3.json）：

| 異常 ID | 年度 | 學校 | 系所 | 欄位 | OCR 原文 | 結構化值 | 差異 |
|---------|------|------|------|------|----------|----------|------|
| p75:c2db5da58432b6ae | 111 | 001 | 001012 | raw_fields.filter_1 vs ocr_filter_1 | 社會11 | 社=11 | filter_1="社=11" vs ocr_filter_1="社會11" |
| p75:65aa6dd5e25d47ff | 111 | 001 | 001012 | raw_fields.filter_3 vs ocr_filter_3 | 國文15 | 國=15 | filter_3="國=15" vs ocr_filter_3="國文15" |
| p75:da3b063df9939bec | 112 | 001 | 001012 | raw_fields.filter_1 vs ocr_filter_1 | 社會13 | 社=13 | filter_1="社=13" vs ocr_filter_1="社會13" |
| p75:baabe78e9853bba8 | 112 | 001 | 001012 | raw_fields.filter_2 vs ocr_filter_2 | 英文11 | 英=11 | filter_2="英=11" vs ocr_filter_2="英文11" |
| p75:de5c618d64122ff2 | 112 | 001 | 001012 | raw_fields.filter_3 vs ocr_filter_3 | 國文15 | 國=15 | filter_3="國=15" vs ocr_filter_3="國文15" |
| p75:fd25b91641fa328c | 113 | 001 | 001012 | raw_fields.filter_1 vs ocr_filter_1 | 社會12 | 社=12 | filter_1="社=12" vs ocr_filter_1="社會12" |
| p75:800765759deaf799 | 113 | 001 | 001012 | raw_fields.filter_2 vs ocr_filter_2 | 英文10 | 英=10 | filter_2="英=10" vs ocr_filter_2="英文10" |
| p75:bf466c289a40be11 | 113 | 001 | 001012 | raw_fields.filter_3 vs ocr_filter_3 | 國文15 | 國=15 | filter_3="國=15" vs ocr_filter_3="國文15" |
| p75:148c3279410a7c00 | 111 | 001 | 001022 | raw_fields.filter_1 vs ocr_filter_1 | 英文15 | 英=15 | filter_1="英=15" vs ocr_filter_1="英文15" |
| p75:0d6919b82ee074a0 | 112 | 001 | 001022 | raw_fields.filter_1 vs ocr_filter_1 | 英文15 | 英=15 | filter_1="英=15" vs ocr_filter_1="英文15" |
| p75:189a00f1155ff157 | 113 | 001 | 001022 | raw_fields.filter_1 vs ocr_filter_1 | 英文15 | 英=15 | filter_1="英=15" vs ocr_filter_1="英文15" |
| p75:db78c302cdddd106 | 111 | 001 | 001032 | raw_fields.filter_1 vs ocr_filter_1 | （國文＋英文＋社 會）43 | 國+英+社=43 | filter_1="國+英+社=43" vs ocr_filter_1="（國文＋英文＋社 會）43" |
| p75:48a336e2aef4236e | 112 | 001 | 001032 | raw_fields.filter_1 vs ocr_filter_1 | 國文13 | 國=13 | filter_1="國=13" vs ocr_filter_1="國文13" |
| p75:caf02b8c9c6f36bc | 112 | 001 | 001032 | raw_fields.filter_2 vs ocr_filter_2 | 英文13 | 英=13 | filter_2="英=13" vs ocr_filter_2="英文13" |
| p75:3981723562809e95 | 112 | 001 | 001032 | raw_fields.filter_3 vs ocr_filter_3 | 社會14 | 社=14 | filter_3="社=14" vs ocr_filter_3="社會14" |
| p75:ed7a0d755712bb2f | 113 | 001 | 001032 | raw_fields.filter_1 vs ocr_filter_1 | 國文13 | 國=13 | filter_1="國=13" vs ocr_filter_1="國文13" |
| p75:18b041240526f918 | 113 | 001 | 001032 | raw_fields.filter_2 vs ocr_filter_2 | 英文13 | 英=13 | filter_2="英=13" vs ocr_filter_2="英文13" |
| p75:ef48f1dd2e94bddc | 113 | 001 | 001032 | raw_fields.filter_3 vs ocr_filter_3 | 社會15 | 社=15 | filter_3="社=15" vs ocr_filter_3="社會15" |
| p75:34d0825289d71070 | 111 | 001 | 001042 | raw_fields.filter_1 vs ocr_filter_1 | 國交13 | 國=13 | filter_1="國=13" vs ocr_filter_1="國交13" |
| p75:d017ab1c140afce5 | 111 | 001 | 001042 | raw_fields.filter_2 vs ocr_filter_2 | 英文14 | 英=14 | filter_2="英=14" vs ocr_filter_2="英文14" |
| p75:8c33c93c18c6e7d4 | 112 | 001 | 001042 | raw_fields.filter_1 vs ocr_filter_1 | 國文13 | 國=13 | filter_1="國=13" vs ocr_filter_1="國文13" |
| p75:f426ddc7a8c7721d | 112 | 001 | 001042 | raw_fields.filter_2 vs ocr_filter_2 | 英文14 | 英=14 | filter_2="英=14" vs ocr_filter_2="英文14" |
| p75:fdf1d507633a3114 | 113 | 001 | 001042 | raw_fields.filter_1 vs ocr_filter_1 | 國文12 | 國=12 | filter_1="國=12" vs ocr_filter_1="國文12" |
| p75:180753684c95f3ff | 113 | 001 | 001042 | raw_fields.filter_2 vs ocr_filter_2 | 英文14 | 英=14 | filter_2="英=14" vs ocr_filter_2="英文14" |
| p75:b30746df7603eae4 | 111 | 001 | 001052 | raw_fields.filter_1 vs ocr_filter_1 | 英文14 | 英=14 | filter_1="英=14" vs ocr_filter_1="英文14" |
| p75:5aa0f791f9936a22 | 111 | 001 | 001052 | raw_fields.filter_2 vs ocr_filter_2 | 國英數B社56 | 國+英+數B+社=56 | filter_2="國+英+數B+社=56" vs ocr_filter_2="國英數B社56" |
| p75:4704e427ee399a22 | 112 | 001 | 001052 | raw_fields.filter_1 vs ocr_filter_1 | 英文13 | 英=13 | filter_1="英=13" vs ocr_filter_1="英文13" |
| p75:0daff8b8524b9df7 | 112 | 001 | 001052 | raw_fields.filter_2 vs ocr_filter_2 | 國英數B社53 | 國+英+數B+社=53 | filter_2="國+英+數B+社=53" vs ocr_filter_2="國英數B社53" |
| p75:bcff05dbfc10c570 | 113 | 001 | 001052 | raw_fields.filter_1 vs ocr_filter_1 | 英文14 | 英=14 | filter_1="英=14" vs ocr_filter_1="英文14" |
| p75:db505766ad8c5bc0 | 113 | 001 | 001052 | raw_fields.filter_2 vs ocr_filter_2 | 國英數B社53 | 國+英+數B+社=53 | filter_2="國+英+數B+社=53" vs ocr_filter_2="國英數B社53" |
| p75:f1d1f4523a2a1c44 | 111 | 001 | 001062 | raw_fields.filter_1 vs ocr_filter_1 | 國英社40 | 國+英+社=40 | filter_1="國+英+社=40" vs ocr_filter_1="國英社40" |
| p75:7de5f009bb2baaae | 111 | 001 | 001062 | raw_fields.filter_2 vs ocr_filter_2 | 國文13 | 國=13 | filter_2="國=13" vs ocr_filter_2="國文13" |
| p75:0ac0229f306639bc | 111 | 001 | 001062 | raw_fields.filter_3 vs ocr_filter_3 | 英文14 | 英=14 | filter_3="英=14" vs ocr_filter_3="英文14" |
| p75:660971feb9f4f73b | 112 | 001 | 001062 | raw_fields.filter_1 vs ocr_filter_1 | 國英社41 | 國+英+社=41 | filter_1="國+英+社=41" vs ocr_filter_1="國英社41" |
| p75:965656411ddbd7e8 | 112 | 001 | 001062 | raw_fields.filter_2 vs ocr_filter_2 | 國文14 | 國=14 | filter_2="國=14" vs ocr_filter_2="國文14" |
| p75:e8e90909d0e8e39e | 112 | 001 | 001062 | raw_fields.filter_3 vs ocr_filter_3 | 英文14 | 英=14 | filter_3="英=14" vs ocr_filter_3="英文14" |
| p75:7301ccf2142bd04a | 113 | 001 | 001062 | raw_fields.filter_1 vs ocr_filter_1 | 國英社40 | 國+英+社=40 | filter_1="國+英+社=40" vs ocr_filter_1="國英社40" |
| p75:fdf8288b22de9602 | 113 | 001 | 001062 | raw_fields.filter_2 vs ocr_filter_2 | 國文14 | 國=14 | filter_2="國=14" vs ocr_filter_2="國文14" |
| p75:a8aec920502f58e3 | 113 | 001 | 001062 | raw_fields.filter_3 vs ocr_filter_3 | 英文14 | 英=14 | filter_3="英=14" vs ocr_filter_3="英文14" |
| p75:ba7077f7280d2cf7 | 111 | 001 | 001072 | raw_fields.filter_1 vs ocr_filter_1 | 國英數B社54 | 國+英+數B+社=54 | filter_1="國+英+數B+社=54" vs ocr_filter_1="國英數B社54" |
（... 共 5569 筆，僅顯示前 40 筆；完整清單見 p75-anomalies-c34a69b435d3.json）

完整可追溯異常清單（含歷史年度原值、115 對照值、配對可信度、證據與驗證狀態）：p75-anomalies-c34a69b435d3.json

## 8. 無法自動判定的原因

- 111–113 第三方來源多為 parse_failed，結構化檢定/倍率欄位幾乎全空，屬來源結構限制而非錯誤。
- 114 年具備檢定/倍率，但無名額、超額篩選、同分參酌、二階項目，無法與 115 逐項比較。
- 代碼重編（同 6 碼代碼不同年度對應不同系名）需人工確認後才可作為跨年鍵。

## 9. 後續資料修正與模型使用的限制

- 115 年參照值不得覆寫到歷史年度。
- 與 115 不同的歷史紀錄不得一律判為錯誤。
- 篩選標準、倍率、名額與篩選結果非個別學生實際錄取標籤。
- 不得以招生規則差異直接訓練錄取機率模型；實際錄取結果需獨立驗證。

## 10. 建議

- 71819 records are insufficient_evidence: 111-113 third_party sources mostly lack structured screening rules; this is a source-structure limitation, not a data error.
- 663 cross_year_rule_change records reflect legitimate annual variation; confirm against official 115 source before treating as errors.
- 2927 identity_mapping_issue records require human confirmation (code reuse / ambiguous matching) before use as cross-year keys.
- 2136 high-priority anomalies warrant prioritized manual review.
- 115 reference values must never be overwritten onto historical years.
- No admission results / labels are derived from this analysis; do not use for acceptance-rate modeling.

## 政策聲明

- NULL / 空字串 / "--" / 0 / "*" / 未知 / 解析失敗 為六種不同語義，不合併。
- 所有異常僅為稽核發現，需人工複核後方可採用。
- 正式資料未變更（read-only）。
