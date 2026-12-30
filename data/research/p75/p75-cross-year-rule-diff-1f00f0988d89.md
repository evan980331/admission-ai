# P7.5 跨年度參照與歷史招生資料交叉稽核報告

產生時間：2026-10-28T17:14:58.302Z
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
| 歷史總列數 (111-114) | 9913 |
| 歷史唯一識別鍵數 | 3010 |
| 確定配對鍵 (matched keys) | 83 |
| 高可信候選鍵 | 83 |
| 多重候選/歧義鍵 | 0 |
| 找不到對應鍵 (no_match keys) | 804 |
| 識別碼衝突鍵 (identifier_conflict keys) | 2123 |
| 無法直接比較鍵 | 0 |

> 說明：總列數為原始歷史資料列數；配對／無法配對／衝突等為「唯一識別鍵」（學校｜系所｜管道）數，一個鍵可能跨多個年度列，因此兩者為不同統計單位，不宜直接相減。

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
| p75:f099947ecb105981 | 115 | 001 | 001012 | department_code | identity_mapping_issue | code reuse suspected: department code 001012 maps to different names across years | unconfirmed |
| p75:d28768940e589a31 | 115 | 001 | 001022 | department_code | identity_mapping_issue | code reuse suspected: department code 001022 maps to different names across years | unconfirmed |
| p75:bc422c5cec978480 | 115 | 001 | 001032 | department_code | identity_mapping_issue | code reuse suspected: department code 001032 maps to different names across years | unconfirmed |
| p75:89f680266a027d9d | 115 | 001 | 001042 | department_code | identity_mapping_issue | code reuse suspected: department code 001042 maps to different names across years | unconfirmed |
| p75:ab5c2c4b8a06ae5e | 115 | 001 | 001052 | department_code | identity_mapping_issue | code reuse suspected: department code 001052 maps to different names across years | unconfirmed |
| p75:96e5e0d6cc74c407 | 115 | 001 | 001062 | department_code | identity_mapping_issue | code reuse suspected: department code 001062 maps to different names across years | unconfirmed |
| p75:534eb5705aca780c | 115 | 001 | 001072 | department_code | identity_mapping_issue | code reuse suspected: department code 001072 maps to different names across years | unconfirmed |
| p75:0256ff33fff5dd25 | 115 | 001 | 001082 | department_code | identity_mapping_issue | code reuse suspected: department code 001082 maps to different names across years | unconfirmed |
| p75:1b063dff6843c793 | 115 | 001 | 001092 | department_code | identity_mapping_issue | code reuse suspected: department code 001092 maps to different names across years | unconfirmed |
| p75:084d66a1e86fabb2 | 115 | 001 | 001102 | department_code | identity_mapping_issue | code reuse suspected: department code 001102 maps to different names across years | unconfirmed |
| p75:e318b7f6a145ee78 | 115 | 001 | 001112 | department_code | identity_mapping_issue | code reuse suspected: department code 001112 maps to different names across years | unconfirmed |
| p75:7cb9de42e50af5e6 | 115 | 001 | 001122 | department_code | identity_mapping_issue | code reuse suspected: department code 001122 maps to different names across years | unconfirmed |
| p75:1a2c20347120dc8f | 115 | 001 | 001132 | department_code | identity_mapping_issue | code reuse suspected: department code 001132 maps to different names across years | unconfirmed |
| p75:11682d2508e3d37d | 115 | 001 | 001142 | department_code | identity_mapping_issue | code reuse suspected: department code 001142 maps to different names across years | unconfirmed |
| p75:9aa9e84e3dba66a3 | 115 | 001 | 001152 | department_code | identity_mapping_issue | code reuse suspected: department code 001152 maps to different names across years | unconfirmed |
| p75:2f77523ca500f770 | 115 | 001 | 001162 | department_code | identity_mapping_issue | code reuse suspected: department code 001162 maps to different names across years | unconfirmed |
| p75:73f5c0049172234d | 115 | 001 | 001172 | department_code | identity_mapping_issue | code reuse suspected: department code 001172 maps to different names across years | unconfirmed |
| p75:526a02f81ffde04d | 115 | 001 | 001182 | department_code | identity_mapping_issue | code reuse suspected: department code 001182 maps to different names across years | unconfirmed |
| p75:429420f05ff001bc | 115 | 001 | 001192 | department_code | identity_mapping_issue | code reuse suspected: department code 001192 maps to different names across years | unconfirmed |
| p75:04544afb22ff29f9 | 115 | 001 | 001202 | department_code | identity_mapping_issue | code reuse suspected: department code 001202 maps to different names across years | unconfirmed |
| p75:6d5da2339b7061b1 | 115 | 001 | 001212 | department_code | identity_mapping_issue | code reuse suspected: department code 001212 maps to different names across years | unconfirmed |
| p75:7fd2af9fba629cd5 | 115 | 001 | 001222 | department_code | identity_mapping_issue | code reuse suspected: department code 001222 maps to different names across years | unconfirmed |
| p75:341dcbcd5becf083 | 115 | 001 | 001232 | department_code | identity_mapping_issue | code reuse suspected: department code 001232 maps to different names across years | unconfirmed |
| p75:cfda59e3ea7f9eac | 115 | 001 | 001242 | department_code | identity_mapping_issue | code reuse suspected: department code 001242 maps to different names across years | unconfirmed |
| p75:4ea437f11aeb8fca | 115 | 001 | 001252 | department_code | identity_mapping_issue | code reuse suspected: department code 001252 maps to different names across years | unconfirmed |
| p75:b5eeb1a83d4da61a | 115 | 001 | 001262 | department_code | identity_mapping_issue | code reuse suspected: department code 001262 maps to different names across years | unconfirmed |
| p75:071c40c1cb2935ba | 115 | 001 | 001272 | department_code | identity_mapping_issue | code reuse suspected: department code 001272 maps to different names across years | unconfirmed |
| p75:28820889cd6a493f | 115 | 001 | 001282 | department_code | identity_mapping_issue | code reuse suspected: department code 001282 maps to different names across years | unconfirmed |
| p75:0257ebd9f8c802a8 | 115 | 001 | 001292 | department_code | identity_mapping_issue | code reuse suspected: department code 001292 maps to different names across years | unconfirmed |
| p75:66867fa56919448b | 115 | 001 | 001302 | department_code | identity_mapping_issue | code reuse suspected: department code 001302 maps to different names across years | unconfirmed |
| p75:b4e6a0627f5a3f72 | 115 | 001 | 001312 | department_code | identity_mapping_issue | code reuse suspected: department code 001312 maps to different names across years | unconfirmed |
| p75:4e645672043f47ff | 115 | 001 | 001322 | department_code | identity_mapping_issue | code reuse suspected: department code 001322 maps to different names across years | unconfirmed |
| p75:d8e2f4871fa6c699 | 115 | 001 | 001332 | department_code | identity_mapping_issue | code reuse suspected: department code 001332 maps to different names across years | unconfirmed |
| p75:88ec6fcef1deb61e | 115 | 001 | 001342 | department_code | identity_mapping_issue | code reuse suspected: department code 001342 maps to different names across years | unconfirmed |
| p75:0034bc2d6301b667 | 115 | 001 | 001352 | department_code | identity_mapping_issue | code reuse suspected: department code 001352 maps to different names across years | unconfirmed |
| p75:931f245044cac132 | 115 | 001 | 001362 | department_code | identity_mapping_issue | code reuse suspected: department code 001362 maps to different names across years | unconfirmed |
| p75:cf00b7cb686a295e | 115 | 001 | 001372 | department_code | identity_mapping_issue | code reuse suspected: department code 001372 maps to different names across years | unconfirmed |
| p75:5b3b345629decb34 | 115 | 001 | 001382 | department_code | identity_mapping_issue | code reuse suspected: department code 001382 maps to different names across years | unconfirmed |
| p75:5abc477bced67549 | 115 | 001 | 001392 | department_code | identity_mapping_issue | code reuse suspected: department code 001392 maps to different names across years | unconfirmed |
| p75:22bbd8767b7809ee | 115 | 001 | 001402 | department_code | identity_mapping_issue | code reuse suspected: department code 001402 maps to different names across years | unconfirmed |
| p75:204ea83e972c14ef | 115 | 001 | 001412 | department_code | identity_mapping_issue | code reuse suspected: department code 001412 maps to different names across years | unconfirmed |
| p75:03c10de9f86c490f | 115 | 001 | 001422 | department_code | identity_mapping_issue | code reuse suspected: department code 001422 maps to different names across years | unconfirmed |
| p75:46c7bd8566444846 | 115 | 001 | 001432 | department_code | identity_mapping_issue | code reuse suspected: department code 001432 maps to different names across years | unconfirmed |
| p75:8f445f6953b0d404 | 115 | 001 | 001442 | department_code | identity_mapping_issue | code reuse suspected: department code 001442 maps to different names across years | unconfirmed |
| p75:c2eda9b2d32c98ce | 115 | 001 | 001452 | department_code | identity_mapping_issue | code reuse suspected: department code 001452 maps to different names across years | unconfirmed |
| p75:d3cb6574552ff9f8 | 115 | 001 | 001462 | department_code | identity_mapping_issue | code reuse suspected: department code 001462 maps to different names across years | unconfirmed |
| p75:0eb4df33a3a185a2 | 115 | 001 | 001472 | department_code | identity_mapping_issue | code reuse suspected: department code 001472 maps to different names across years | unconfirmed |
| p75:c891861f28d3a126 | 115 | 001 | 001482 | department_code | identity_mapping_issue | code reuse suspected: department code 001482 maps to different names across years | unconfirmed |
| p75:4f4256acdba0a096 | 115 | 001 | 001492 | department_code | identity_mapping_issue | code reuse suspected: department code 001492 maps to different names across years | unconfirmed |
| p75:f909ea708460a801 | 115 | 001 | 001502 | department_code | identity_mapping_issue | code reuse suspected: department code 001502 maps to different names across years | unconfirmed |
| p75:30edaaaba103a036 | 115 | 001 | 001512 | department_code | identity_mapping_issue | code reuse suspected: department code 001512 maps to different names across years | unconfirmed |
| p75:bdf89dc80fc4d1bc | 115 | 001 | 001522 | department_code | identity_mapping_issue | code reuse suspected: department code 001522 maps to different names across years | unconfirmed |
| p75:12037c97911e8a93 | 115 | 001 | 001532 | department_code | identity_mapping_issue | code reuse suspected: department code 001532 maps to different names across years | unconfirmed |
| p75:a74a3e2108f4e54f | 115 | 001 | 001542 | department_code | identity_mapping_issue | code reuse suspected: department code 001542 maps to different names across years | unconfirmed |
| p75:e4eab4aa3fa5ee7c | 115 | 001 | 001552 | department_code | identity_mapping_issue | code reuse suspected: department code 001552 maps to different names across years | unconfirmed |
| p75:b67f86269cdc0e48 | 115 | 001 | 001562 | department_code | identity_mapping_issue | code reuse suspected: department code 001562 maps to different names across years | unconfirmed |
| p75:e8381ad68b7c6987 | 115 | 001 | 001572 | department_code | identity_mapping_issue | code reuse suspected: department code 001572 maps to different names across years | unconfirmed |
| p75:f7a276d94e7b0c00 | 115 | 001 | 001582 | department_code | identity_mapping_issue | code reuse suspected: department code 001582 maps to different names across years | unconfirmed |
| p75:5ea3f114c749a135 | 115 | 001 | 001602 | department_code | identity_mapping_issue | code reuse suspected: department code 001602 maps to different names across years | unconfirmed |
| p75:f11fe35f392ffe01 | 115 | 001 | 001612 | department_code | identity_mapping_issue | code reuse suspected: department code 001612 maps to different names across years | unconfirmed |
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

共 5569 筆疑似 OCR/來源不一致，建議回查原始照片（詳見全異常清單 p75-anomalies-1f00f0988d89.json）：

| 異常 ID | 年度 | 學校 | 系所 | 欄位 | OCR 原文 | 結構化值 | 差異 |
|---------|------|------|------|------|----------|----------|------|
| p75:50313b8fdfe6c8f3 | 111 | 001 | 001012 | raw_fields.filter_1 vs ocr_filter_1 | 社會11 | 社=11 | filter_1="社=11" vs ocr_filter_1="社會11" |
| p75:3a5c565ba42aeaa1 | 111 | 001 | 001012 | raw_fields.filter_3 vs ocr_filter_3 | 國文15 | 國=15 | filter_3="國=15" vs ocr_filter_3="國文15" |
| p75:327dec2a6572a4e4 | 112 | 001 | 001012 | raw_fields.filter_1 vs ocr_filter_1 | 社會13 | 社=13 | filter_1="社=13" vs ocr_filter_1="社會13" |
| p75:ff7615d7b55d3597 | 112 | 001 | 001012 | raw_fields.filter_2 vs ocr_filter_2 | 英文11 | 英=11 | filter_2="英=11" vs ocr_filter_2="英文11" |
| p75:9a7c6564f606b4f1 | 112 | 001 | 001012 | raw_fields.filter_3 vs ocr_filter_3 | 國文15 | 國=15 | filter_3="國=15" vs ocr_filter_3="國文15" |
| p75:dddd26e9e30cea8d | 113 | 001 | 001012 | raw_fields.filter_1 vs ocr_filter_1 | 社會12 | 社=12 | filter_1="社=12" vs ocr_filter_1="社會12" |
| p75:f5a5d48a5915c01e | 113 | 001 | 001012 | raw_fields.filter_2 vs ocr_filter_2 | 英文10 | 英=10 | filter_2="英=10" vs ocr_filter_2="英文10" |
| p75:566dfb4cb99d9ee6 | 113 | 001 | 001012 | raw_fields.filter_3 vs ocr_filter_3 | 國文15 | 國=15 | filter_3="國=15" vs ocr_filter_3="國文15" |
| p75:a1f1f9fb743260b8 | 111 | 001 | 001022 | raw_fields.filter_1 vs ocr_filter_1 | 英文15 | 英=15 | filter_1="英=15" vs ocr_filter_1="英文15" |
| p75:16ad8653e25cf98b | 112 | 001 | 001022 | raw_fields.filter_1 vs ocr_filter_1 | 英文15 | 英=15 | filter_1="英=15" vs ocr_filter_1="英文15" |
| p75:bfc625d688853f61 | 113 | 001 | 001022 | raw_fields.filter_1 vs ocr_filter_1 | 英文15 | 英=15 | filter_1="英=15" vs ocr_filter_1="英文15" |
| p75:962463220c38c7a8 | 111 | 001 | 001032 | raw_fields.filter_1 vs ocr_filter_1 | （國文＋英文＋社 會）43 | 國+英+社=43 | filter_1="國+英+社=43" vs ocr_filter_1="（國文＋英文＋社 會）43" |
| p75:374c78596498256a | 112 | 001 | 001032 | raw_fields.filter_1 vs ocr_filter_1 | 國文13 | 國=13 | filter_1="國=13" vs ocr_filter_1="國文13" |
| p75:9cde74103578952f | 112 | 001 | 001032 | raw_fields.filter_2 vs ocr_filter_2 | 英文13 | 英=13 | filter_2="英=13" vs ocr_filter_2="英文13" |
| p75:3f9f2cf2541f0366 | 112 | 001 | 001032 | raw_fields.filter_3 vs ocr_filter_3 | 社會14 | 社=14 | filter_3="社=14" vs ocr_filter_3="社會14" |
| p75:460bbb35046ed290 | 113 | 001 | 001032 | raw_fields.filter_1 vs ocr_filter_1 | 國文13 | 國=13 | filter_1="國=13" vs ocr_filter_1="國文13" |
| p75:07958df48e26bd5b | 113 | 001 | 001032 | raw_fields.filter_2 vs ocr_filter_2 | 英文13 | 英=13 | filter_2="英=13" vs ocr_filter_2="英文13" |
| p75:a8959aacf808da5a | 113 | 001 | 001032 | raw_fields.filter_3 vs ocr_filter_3 | 社會15 | 社=15 | filter_3="社=15" vs ocr_filter_3="社會15" |
| p75:9bd794e56b353487 | 111 | 001 | 001042 | raw_fields.filter_1 vs ocr_filter_1 | 國交13 | 國=13 | filter_1="國=13" vs ocr_filter_1="國交13" |
| p75:d1401cd9a958dc82 | 111 | 001 | 001042 | raw_fields.filter_2 vs ocr_filter_2 | 英文14 | 英=14 | filter_2="英=14" vs ocr_filter_2="英文14" |
| p75:6a426ab631f0e137 | 112 | 001 | 001042 | raw_fields.filter_1 vs ocr_filter_1 | 國文13 | 國=13 | filter_1="國=13" vs ocr_filter_1="國文13" |
| p75:7c5f8d253faa9a0c | 112 | 001 | 001042 | raw_fields.filter_2 vs ocr_filter_2 | 英文14 | 英=14 | filter_2="英=14" vs ocr_filter_2="英文14" |
| p75:39cc3966df528f1c | 113 | 001 | 001042 | raw_fields.filter_1 vs ocr_filter_1 | 國文12 | 國=12 | filter_1="國=12" vs ocr_filter_1="國文12" |
| p75:88c79f6aa58563e9 | 113 | 001 | 001042 | raw_fields.filter_2 vs ocr_filter_2 | 英文14 | 英=14 | filter_2="英=14" vs ocr_filter_2="英文14" |
| p75:4a3fb2d9a7a196fb | 111 | 001 | 001052 | raw_fields.filter_1 vs ocr_filter_1 | 英文14 | 英=14 | filter_1="英=14" vs ocr_filter_1="英文14" |
| p75:766a33e91af0f293 | 111 | 001 | 001052 | raw_fields.filter_2 vs ocr_filter_2 | 國英數B社56 | 國+英+數B+社=56 | filter_2="國+英+數B+社=56" vs ocr_filter_2="國英數B社56" |
| p75:d8e023f7f6221175 | 112 | 001 | 001052 | raw_fields.filter_1 vs ocr_filter_1 | 英文13 | 英=13 | filter_1="英=13" vs ocr_filter_1="英文13" |
| p75:6abd4f662a971f24 | 112 | 001 | 001052 | raw_fields.filter_2 vs ocr_filter_2 | 國英數B社53 | 國+英+數B+社=53 | filter_2="國+英+數B+社=53" vs ocr_filter_2="國英數B社53" |
| p75:f722150cab556b9d | 113 | 001 | 001052 | raw_fields.filter_1 vs ocr_filter_1 | 英文14 | 英=14 | filter_1="英=14" vs ocr_filter_1="英文14" |
| p75:68302aa9ece82d7d | 113 | 001 | 001052 | raw_fields.filter_2 vs ocr_filter_2 | 國英數B社53 | 國+英+數B+社=53 | filter_2="國+英+數B+社=53" vs ocr_filter_2="國英數B社53" |
| p75:c5804421a4d883f6 | 111 | 001 | 001062 | raw_fields.filter_1 vs ocr_filter_1 | 國英社40 | 國+英+社=40 | filter_1="國+英+社=40" vs ocr_filter_1="國英社40" |
| p75:93a743976a5c8a0c | 111 | 001 | 001062 | raw_fields.filter_2 vs ocr_filter_2 | 國文13 | 國=13 | filter_2="國=13" vs ocr_filter_2="國文13" |
| p75:ecc4ae276f084480 | 111 | 001 | 001062 | raw_fields.filter_3 vs ocr_filter_3 | 英文14 | 英=14 | filter_3="英=14" vs ocr_filter_3="英文14" |
| p75:a7dde669551608d5 | 112 | 001 | 001062 | raw_fields.filter_1 vs ocr_filter_1 | 國英社41 | 國+英+社=41 | filter_1="國+英+社=41" vs ocr_filter_1="國英社41" |
| p75:20e4b1aa53687b77 | 112 | 001 | 001062 | raw_fields.filter_2 vs ocr_filter_2 | 國文14 | 國=14 | filter_2="國=14" vs ocr_filter_2="國文14" |
| p75:53cfe0b623262dc0 | 112 | 001 | 001062 | raw_fields.filter_3 vs ocr_filter_3 | 英文14 | 英=14 | filter_3="英=14" vs ocr_filter_3="英文14" |
| p75:ca16786b4bb7bff0 | 113 | 001 | 001062 | raw_fields.filter_1 vs ocr_filter_1 | 國英社40 | 國+英+社=40 | filter_1="國+英+社=40" vs ocr_filter_1="國英社40" |
| p75:65da07daee9035da | 113 | 001 | 001062 | raw_fields.filter_2 vs ocr_filter_2 | 國文14 | 國=14 | filter_2="國=14" vs ocr_filter_2="國文14" |
| p75:28e0b652aac7721a | 113 | 001 | 001062 | raw_fields.filter_3 vs ocr_filter_3 | 英文14 | 英=14 | filter_3="英=14" vs ocr_filter_3="英文14" |
| p75:5914d67ca83f4c7a | 111 | 001 | 001072 | raw_fields.filter_1 vs ocr_filter_1 | 國英數B社54 | 國+英+數B+社=54 | filter_1="國+英+數B+社=54" vs ocr_filter_1="國英數B社54" |
（... 共 5569 筆，僅顯示前 40 筆；完整清單見 p75-anomalies-1f00f0988d89.json）

完整可追溯異常清單（含歷史年度原值、115 對照值、配對可信度、證據與驗證狀態）：p75-anomalies-1f00f0988d89.json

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
