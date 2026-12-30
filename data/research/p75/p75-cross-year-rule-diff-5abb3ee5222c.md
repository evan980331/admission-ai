# P7.5 跨年度參照與歷史招生資料交叉稽核報告

產生時間：2026-10-28T17:29:26.494Z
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
| 確定配對鍵 (matched keys) | 2117 |
| 高可信候選鍵 | 2117 |
| 多重候選/歧義鍵 | 0 |
| 找不到對應鍵 (no_match keys) | 804 |
| 識別碼衝突鍵 (identifier_conflict keys) | 89 |
| 無法直接比較鍵 | 0 |

> 說明：總列數為原始歷史資料列數；配對／無法配對／衝突等為「唯一識別鍵」（學校｜系所｜管道）數，一個鍵可能跨多個年度列，因此兩者為不同統計單位，不宜直接相減。

## 3. 異常彙總（依類別）

| 類別 | 數量 | 優先級高 |
|------|------|----------|
| source_mismatch | 0 | 0 |
| ocr_suspected_error | 2504 | 0 |
| field_mapping_error | 0 | 0 |
| missing_or_invalid_value | 375 | 0 |
| cross_year_rule_change | 663 | 0 |
| identity_mapping_issue | 2123 | 89 |
| internal_consistency_issue | 51 | 13 |
| insufficient_evidence | 66495 | 0 |

### 依優先級

| 優先級 | 數量 |
|--------|------|
| high | 102 |
| medium | 5614 |
| low | 66495 |

### 依年度

| 年度 | 異常數 |
|------|--------|
| 111 | 14282 |
| 112 | 15225 |
| 113 | 15216 |
| 114 | 25314 |
| 115 | 2174 |

## 4. 高優先級異常明細

| 異常 ID | 年度 | 學校 | 系所 | 欄位 | 類別 | 差異內容 | 驗證狀態 |
|---------|------|------|------|------|------|----------|----------|
| p75:5a2229859160db19 | 115 | 030 | 030232 | department_code | identity_mapping_issue | code reuse suspected: department code 030232 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:acb4ddd4e31f3b54 | 115 | 031 | 031132 | department_code | identity_mapping_issue | code reuse suspected: department code 031132 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:eb7f4e656e0a7fb5 | 115 | 031 | 031192 | department_code | identity_mapping_issue | code reuse suspected: department code 031192 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:1e60b399dda1b7d4 | 115 | 032 | 032022 | department_code | identity_mapping_issue | code reuse suspected: department code 032022 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:8a19f20907e7e607 | 115 | 032 | 032032 | department_code | identity_mapping_issue | code reuse suspected: department code 032032 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:d02491466d3b6499 | 115 | 032 | 032052 | department_code | identity_mapping_issue | code reuse suspected: department code 032052 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:8660ec27d135a231 | 115 | 032 | 032072 | department_code | identity_mapping_issue | code reuse suspected: department code 032072 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:800db369f59a2f12 | 115 | 032 | 032082 | department_code | identity_mapping_issue | code reuse suspected: department code 032082 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:878f0d33a41cf642 | 115 | 032 | 032102 | department_code | identity_mapping_issue | code reuse suspected: department code 032102 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:3d0b5d95ab19aca0 | 115 | 032 | 032122 | department_code | identity_mapping_issue | code reuse suspected: department code 032122 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:4e183a812f7e5026 | 115 | 032 | 032162 | department_code | identity_mapping_issue | code reuse suspected: department code 032162 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:ddcbf4bb42674f32 | 115 | 032 | 032252 | department_code | identity_mapping_issue | code reuse suspected: department code 032252 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:453628f7317a2b63 | 115 | 032 | 032272 | department_code | identity_mapping_issue | code reuse suspected: department code 032272 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:d254c8abddc46b12 | 115 | 035 | 035142 | department_code | identity_mapping_issue | code reuse suspected: department code 035142 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:4399d1d0e105c09d | 115 | 035 | 035182 | department_code | identity_mapping_issue | code reuse suspected: department code 035182 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:0247c918b45d6a4c | 115 | 035 | 035232 | department_code | identity_mapping_issue | code reuse suspected: department code 035232 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:4356e4a28abee664 | 115 | 040 | 040022 | department_code | identity_mapping_issue | code reuse suspected: department code 040022 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:9eaff3c9147ce864 | 115 | 040 | 040032 | department_code | identity_mapping_issue | code reuse suspected: department code 040032 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:e8fc442d2dc7a47f | 115 | 040 | 040042 | department_code | identity_mapping_issue | code reuse suspected: department code 040042 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:ca39aca928c3fb31 | 115 | 040 | 040052 | department_code | identity_mapping_issue | code reuse suspected: department code 040052 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:354a92638053799c | 115 | 046 | 046012 | department_code | identity_mapping_issue | code reuse suspected: department code 046012 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:8ee23cba3daf508e | 115 | 046 | 046022 | department_code | identity_mapping_issue | code reuse suspected: department code 046022 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:8dabb38084032322 | 115 | 046 | 046032 | department_code | identity_mapping_issue | code reuse suspected: department code 046032 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:86dbde34e31ddf60 | 115 | 046 | 046042 | department_code | identity_mapping_issue | code reuse suspected: department code 046042 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:0196c38b3d96ada0 | 115 | 046 | 046052 | department_code | identity_mapping_issue | code reuse suspected: department code 046052 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:72fd67a6359aaee2 | 115 | 046 | 046062 | department_code | identity_mapping_issue | code reuse suspected: department code 046062 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:b2a2a3251408b221 | 115 | 046 | 046072 | department_code | identity_mapping_issue | code reuse suspected: department code 046072 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:23a0d508c169b5ae | 115 | 046 | 046082 | department_code | identity_mapping_issue | code reuse suspected: department code 046082 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:510ae36c6f4906c0 | 115 | 046 | 046092 | department_code | identity_mapping_issue | code reuse suspected: department code 046092 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:8f602eb37e73de54 | 115 | 046 | 046102 | department_code | identity_mapping_issue | code reuse suspected: department code 046102 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:affcb173495907fa | 115 | 046 | 046112 | department_code | identity_mapping_issue | code reuse suspected: department code 046112 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:1f98458878b27a70 | 115 | 046 | 046122 | department_code | identity_mapping_issue | code reuse suspected: department code 046122 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:062fd8aa26d23e34 | 115 | 046 | 046132 | department_code | identity_mapping_issue | code reuse suspected: department code 046132 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:04c1d99bbccdaf5c | 115 | 046 | 046142 | department_code | identity_mapping_issue | code reuse suspected: department code 046142 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:8a51d98751dd4a95 | 115 | 046 | 046152 | department_code | identity_mapping_issue | code reuse suspected: department code 046152 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:200009d4820ee702 | 115 | 046 | 046162 | department_code | identity_mapping_issue | code reuse suspected: department code 046162 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:3bc8022595e29971 | 115 | 046 | 046172 | department_code | identity_mapping_issue | code reuse suspected: department code 046172 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:7a388b3845a0aac5 | 115 | 046 | 046182 | department_code | identity_mapping_issue | code reuse suspected: department code 046182 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:f2d23210895c61f8 | 115 | 046 | 046192 | department_code | identity_mapping_issue | code reuse suspected: department code 046192 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:3aa7e223a9cade45 | 115 | 046 | 046202 | department_code | identity_mapping_issue | code reuse suspected: department code 046202 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:c7eda09633f681c1 | 115 | 046 | 046212 | department_code | identity_mapping_issue | code reuse suspected: department code 046212 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:f35617f4b6b95ab6 | 115 | 046 | 046222 | department_code | identity_mapping_issue | code reuse suspected: department code 046222 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:e1ba3c279e0ac82e | 115 | 046 | 046232 | department_code | identity_mapping_issue | code reuse suspected: department code 046232 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:0da27374f7ad887e | 115 | 046 | 046242 | department_code | identity_mapping_issue | code reuse suspected: department code 046242 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:97efce70cbd7c52c | 115 | 046 | 046252 | department_code | identity_mapping_issue | code reuse suspected: department code 046252 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:7892af24fa4ec930 | 115 | 046 | 046262 | department_code | identity_mapping_issue | code reuse suspected: department code 046262 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:4f6396da07d01a3a | 115 | 046 | 046272 | department_code | identity_mapping_issue | code reuse suspected: department code 046272 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:f8713044c74ad2a0 | 115 | 046 | 046282 | department_code | identity_mapping_issue | code reuse suspected: department code 046282 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:3a104bb2898d42fb | 115 | 046 | 046292 | department_code | identity_mapping_issue | code reuse suspected: department code 046292 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:71cb7153d8cb27b4 | 115 | 046 | 046302 | department_code | identity_mapping_issue | code reuse suspected: department code 046302 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:952fde44f5fec92c | 115 | 046 | 046312 | department_code | identity_mapping_issue | code reuse suspected: department code 046312 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:623fdd8221317b37 | 115 | 046 | 046322 | department_code | identity_mapping_issue | code reuse suspected: department code 046322 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:ab6d08a9f690b494 | 115 | 046 | 046332 | department_code | identity_mapping_issue | code reuse suspected: department code 046332 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:6c739147ed681b65 | 115 | 046 | 046342 | department_code | identity_mapping_issue | code reuse suspected: department code 046342 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:31b57328ccbab552 | 115 | 046 | 046352 | department_code | identity_mapping_issue | code reuse suspected: department code 046352 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:c0b485b73a07887e | 115 | 046 | 046362 | department_code | identity_mapping_issue | code reuse suspected: department code 046362 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:0df8f1bdd43d675a | 115 | 046 | 046372 | department_code | identity_mapping_issue | code reuse suspected: department code 046372 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:3a35da53971650ad | 115 | 046 | 046382 | department_code | identity_mapping_issue | code reuse suspected: department code 046382 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:231f89655e7712ee | 115 | 046 | 046392 | department_code | identity_mapping_issue | code reuse suspected: department code 046392 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
| p75:e0511baaa824ea41 | 115 | 046 | 046402 | department_code | identity_mapping_issue | code reuse suspected: department code 046402 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | unconfirmed |
（... 共 102 筆，僅顯示前 60 筆）

## 5. 合理規則變更 vs 疑似 OCR 錯誤

| 類別 | 數量 | 說明 |
|------|------|------|
| cross_year_rule_change | 663 | 歷年招生規則變更（合理年度變動，非錯誤，待來源確認） |
| ocr_suspected_error | 2504 | 疑似 OCR 誤辨（需回查原始照片） |

## 6. 115 年參照資料自身品質問題

| 項目 | 數量 |
|------|------|
| 115 參照總筆數 | 2206 |
| 115 internal_consistency_issue | 51 |
| 115 source_mismatch | 0 |
| 115 missing_or_invalid_value | 375 |

## 7. 需要人工回查的原始照片清單

共 2504 筆疑似 OCR/來源不一致，建議回查原始照片（詳見全異常清單 p75-anomalies-5abb3ee5222c.json）：

| 異常 ID | 年度 | 學校 | 系所 | 欄位 | OCR 原文 | 結構化值 | 差異 |
|---------|------|------|------|------|----------|----------|------|
| p75:159821989aad187e | 111 | 001 | 001042 | raw_fields.filter_1 vs ocr_filter_1 | 國交13 | 國=13 | filter_1="國=13" vs ocr_filter_1="國交13" |
| p75:c48c5ce4c40338e1 | 111 | 001 | 001052 | raw_fields.filter_2 vs ocr_filter_2 | 國英數B社56 | 國+英+數B+社=56 | filter_2="國+英+數B+社=56" vs ocr_filter_2="國英數B社56" |
| p75:8246c289ce8dccb9 | 112 | 001 | 001052 | raw_fields.filter_2 vs ocr_filter_2 | 國英數B社53 | 國+英+數B+社=53 | filter_2="國+英+數B+社=53" vs ocr_filter_2="國英數B社53" |
| p75:eef6a19d95dcb42d | 113 | 001 | 001052 | raw_fields.filter_2 vs ocr_filter_2 | 國英數B社53 | 國+英+數B+社=53 | filter_2="國+英+數B+社=53" vs ocr_filter_2="國英數B社53" |
| p75:1598c64e1c108ac6 | 111 | 001 | 001062 | raw_fields.filter_1 vs ocr_filter_1 | 國英社40 | 國+英+社=40 | filter_1="國+英+社=40" vs ocr_filter_1="國英社40" |
| p75:5093b4a57e966995 | 112 | 001 | 001062 | raw_fields.filter_1 vs ocr_filter_1 | 國英社41 | 國+英+社=41 | filter_1="國+英+社=41" vs ocr_filter_1="國英社41" |
| p75:d83297af77adf36d | 113 | 001 | 001062 | raw_fields.filter_1 vs ocr_filter_1 | 國英社40 | 國+英+社=40 | filter_1="國+英+社=40" vs ocr_filter_1="國英社40" |
| p75:2826dfb23ac41ddf | 111 | 001 | 001072 | raw_fields.filter_1 vs ocr_filter_1 | 國英數B社54 | 國+英+數B+社=54 | filter_1="國+英+數B+社=54" vs ocr_filter_1="國英數B社54" |
| p75:23cbd31c4b0bc810 | 112 | 001 | 001072 | raw_fields.filter_1 vs ocr_filter_1 | 國英數B社50 | 國+英+數B+社=50 | filter_1="國+英+數B+社=50" vs ocr_filter_1="國英數B社50" |
| p75:e6f335f2e5fa01ae | 113 | 001 | 001072 | raw_fields.filter_1 vs ocr_filter_1 | 國英數B社51 | 國+英+數B+社=51 | filter_1="國+英+數B+社=51" vs ocr_filter_1="國英數B社51" |
| p75:cace0c3283983a61 | 111 | 001 | 001082 | raw_fields.filter_2 vs ocr_filter_2 | 數學B8 | 數B=8 | filter_2="數B=8" vs ocr_filter_2="數學B8" |
| p75:7917714f9287e264 | 111 | 001 | 001082 | raw_fields.filter_3 vs ocr_filter_3 | 國英數B社45 | 國+英+數B+社=45 | filter_3="國+英+數B+社=45" vs ocr_filter_3="國英數B社45" |
| p75:cace0c3283983a61 | 111 | 001 | 001082 | raw_fields.filter_2 vs ocr_filter_2 | 數學B8 | 數B=8 | filter_2="數B=8" vs ocr_filter_2="數學B8" |
| p75:7917714f9287e264 | 111 | 001 | 001082 | raw_fields.filter_3 vs ocr_filter_3 | 國英數B社45 | 國+英+數B+社=45 | filter_3="國+英+數B+社=45" vs ocr_filter_3="國英數B社45" |
| p75:5256a7f72d19dd01 | 112 | 001 | 001082 | raw_fields.filter_2 vs ocr_filter_2 | 數學B8 | 數B=8 | filter_2="數B=8" vs ocr_filter_2="數學B8" |
| p75:99418e239efcb172 | 112 | 001 | 001082 | raw_fields.filter_3 vs ocr_filter_3 | 國英數B社43 | 國+英+數B+社=43 | filter_3="國+英+數B+社=43" vs ocr_filter_3="國英數B社43" |
| p75:6e3a64d531177a3b | 112 | 001 | 001082 | raw_fields.filter_2 vs ocr_filter_2 | 數學B10 | 數B=10 | filter_2="數B=10" vs ocr_filter_2="數學B10" |
| p75:120fb4d9cc571570 | 112 | 001 | 001082 | raw_fields.filter_3 vs ocr_filter_3 | 國英數B社48 | 國+英+數B+社=48 | filter_3="國+英+數B+社=48" vs ocr_filter_3="國英數B社48" |
| p75:1d41be8e5f0b0d7d | 113 | 001 | 001082 | raw_fields.filter_2 vs ocr_filter_2 | 數學B6 | 數B=6 | filter_2="數B=6" vs ocr_filter_2="數學B6" |
| p75:5dd3856052fe6187 | 113 | 001 | 001082 | raw_fields.filter_3 vs ocr_filter_3 | 國英數B社43 | 國+英+數B+社=43 | filter_3="國+英+數B+社=43" vs ocr_filter_3="國英數B社43" |
| p75:1d41be8e5f0b0d7d | 113 | 001 | 001082 | raw_fields.filter_2 vs ocr_filter_2 | 數學B6 | 數B=6 | filter_2="數B=6" vs ocr_filter_2="數學B6" |
| p75:711b18cf9b6b84bb | 113 | 001 | 001082 | raw_fields.filter_3 vs ocr_filter_3 | 國英數B社45 | 國+英+數B+社=45 | filter_3="國+英+數B+社=45" vs ocr_filter_3="國英數B社45" |
| p75:26676cc46624c7e9 | 111 | 001 | 001092 | raw_fields.filter_1 vs ocr_filter_1 | 自然14 | 自=14 | filter_1="自=14" vs ocr_filter_1="自然14" |
| p75:5f9cf0d1e4170aed | 111 | 001 | 001092 | raw_fields.filter_2 vs ocr_filter_2 | 數學A14 | 數A=14 | filter_2="數A=14" vs ocr_filter_2="數學A14" |
| p75:bd9ae1e2f7c9bfca | 112 | 001 | 001092 | raw_fields.filter_1 vs ocr_filter_1 | 自然13 | 自=13 | filter_1="自=13" vs ocr_filter_1="自然13" |
| p75:e98055e801c2ab8c | 112 | 001 | 001092 | raw_fields.filter_2 vs ocr_filter_2 | 數學A14 | 數A=14 | filter_2="數A=14" vs ocr_filter_2="數學A14" |
| p75:326bdae96cff81e1 | 113 | 001 | 001092 | raw_fields.filter_1 vs ocr_filter_1 | 自然13 | 自=13 | filter_1="自=13" vs ocr_filter_1="自然13" |
| p75:51a113e1a5576696 | 113 | 001 | 001092 | raw_fields.filter_2 vs ocr_filter_2 | 數學A14 | 數A=14 | filter_2="數A=14" vs ocr_filter_2="數學A14" |
| p75:b18520293a42561e | 111 | 001 | 001102 | raw_fields.filter_1 vs ocr_filter_1 | 自然14 | 自=14 | filter_1="自=14" vs ocr_filter_1="自然14" |
| p75:cc6f0ebf13b2f65a | 111 | 001 | 001102 | raw_fields.filter_2 vs ocr_filter_2 | 數學A13 | 數A=13 | filter_2="數A=13" vs ocr_filter_2="數學A13" |
| p75:f7978290d65bb2fe | 112 | 001 | 001102 | raw_fields.filter_1 vs ocr_filter_1 | 自然14 | 自=14 | filter_1="自=14" vs ocr_filter_1="自然14" |
| p75:9899a12041d1de9c | 112 | 001 | 001102 | raw_fields.filter_2 vs ocr_filter_2 | 數學A14 | 數A=14 | filter_2="數A=14" vs ocr_filter_2="數學A14" |
| p75:713ad9d8ae2a5b4b | 113 | 001 | 001102 | raw_fields.filter_1 vs ocr_filter_1 | 自然14 | 自=14 | filter_1="自=14" vs ocr_filter_1="自然14" |
| p75:1892bd2ef77631b5 | 113 | 001 | 001102 | raw_fields.filter_2 vs ocr_filter_2 | 數學A14 | 數A=14 | filter_2="數A=14" vs ocr_filter_2="數學A14" |
| p75:4444701afd7e4741 | 111 | 001 | 001112 | raw_fields.filter_1 vs ocr_filter_1 | 自然14 | 自=14 | filter_1="自=14" vs ocr_filter_1="自然14" |
| p75:6dce841b28351c14 | 111 | 001 | 001112 | raw_fields.filter_2 vs ocr_filter_2 | 數學A11 | 數A=11 | filter_2="數A=11" vs ocr_filter_2="數學A11" |
| p75:9b94b5ce50f53c1c | 112 | 001 | 001112 | raw_fields.filter_1 vs ocr_filter_1 | 數學A11 | 數A=11 | filter_1="數A=11" vs ocr_filter_1="數學A11" |
| p75:ea511efbf7b3c4ca | 112 | 001 | 001112 | raw_fields.filter_2 vs ocr_filter_2 | 自然13 | 自=13 | filter_2="自=13" vs ocr_filter_2="自然13" |
| p75:ef3bed9fb3b4b932 | 113 | 001 | 001112 | raw_fields.filter_1 vs ocr_filter_1 | 數學A12 | 數A=12 | filter_1="數A=12" vs ocr_filter_1="數學A12" |
| p75:52174a15e2c22364 | 113 | 001 | 001112 | raw_fields.filter_2 vs ocr_filter_2 | 自然14 | 自=14 | filter_2="自=14" vs ocr_filter_2="自然14" |
（... 共 2504 筆，僅顯示前 40 筆；完整清單見 p75-anomalies-5abb3ee5222c.json）

完整可追溯異常清單（含歷史年度原值、115 對照值、配對可信度、證據與驗證狀態）：p75-anomalies-5abb3ee5222c.json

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

- 66495 records are insufficient_evidence: 111-113 third_party sources mostly lack structured screening rules; this is a source-structure limitation, not a data error.
- 663 cross_year_rule_change records reflect legitimate annual variation; confirm against official 115 source before treating as errors.
- 2123 identity_mapping_issue records require human confirmation (code reuse / ambiguous matching) before use as cross-year keys.
- 102 high-priority anomalies warrant prioritized manual review.
- 115 reference values must never be overwritten onto historical years.
- No admission results / labels are derived from this analysis; do not use for acceptance-rate modeling.

## 政策聲明

- NULL / 空字串 / "--" / 0 / "*" / 未知 / 解析失敗 為六種不同語義，不合併。
- 所有異常僅為稽核發現，需人工複核後方可採用。
- 正式資料未變更（read-only）。
