# P7.7 人工複核佇列建置報告

來源異常檔：data/research/p75/p75-anomalies-5abb3ee5222c.json
輸出目錄：data/research/p77
研究性質：research_only，唯讀，不修改正式招生資料

## 彙總

| 項目 | 數量 |
|------|------|
| 原始異常筆數 | 72211 |
| 去重後唯一異常 | 68521 |
| 需要人工複核 | 5296 |

### 依類別

| 類別 | 數量 |
|------|------|
| insufficient_evidence | 62812 |
| ocr_suspected_error | 2501 |
| identity_mapping_issue | 2123 |
| cross_year_rule_change | 663 |
| missing_or_invalid_value | 375 |
| internal_consistency_issue | 47 |

### 依優先級

| 優先級 | 數量 |
|--------|------|
| high | 102 |
| medium | 5607 |
| low | 62812 |

### 依初始狀態

| 狀態 | 數量 |
|------|------|
| pending | 68517 |
| confirmed_valid | 2 |
| needs_more_evidence | 1 |
| confirmed_issue | 1 |

## 第一批：校系身分衝突（identity_conflict，高優先級）

共 89 筆，每筆均為 115 與歷史年份非 null 名稱確實不同的識別碼衝突候選，須人工確認後才能作為跨年 join 鍵。

| Review ID | 年度 | 學校 | 系所代碼 | 欄位 | 差異 | 來源 SHA |
|-----------|------|------|----------|------|------|----------|
| p75:5a2229859160db19 | 115 | 030 | 030232 | department_code | code reuse suspected: department code 030232 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:acb4ddd4e31f3b54 | 115 | 031 | 031132 | department_code | code reuse suspected: department code 031132 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:eb7f4e656e0a7fb5 | 115 | 031 | 031192 | department_code | code reuse suspected: department code 031192 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:753567be6bf5e901 | 115 | 031 | 031232 | department_code | code reuse suspected: department code 031232 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:1e60b399dda1b7d4 | 115 | 032 | 032022 | department_code | code reuse suspected: department code 032022 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:8a19f20907e7e607 | 115 | 032 | 032032 | department_code | code reuse suspected: department code 032032 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:d02491466d3b6499 | 115 | 032 | 032052 | department_code | code reuse suspected: department code 032052 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:8660ec27d135a231 | 115 | 032 | 032072 | department_code | code reuse suspected: department code 032072 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:800db369f59a2f12 | 115 | 032 | 032082 | department_code | code reuse suspected: department code 032082 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:878f0d33a41cf642 | 115 | 032 | 032102 | department_code | code reuse suspected: department code 032102 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:3d0b5d95ab19aca0 | 115 | 032 | 032122 | department_code | code reuse suspected: department code 032122 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:4e183a812f7e5026 | 115 | 032 | 032162 | department_code | code reuse suspected: department code 032162 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:ddcbf4bb42674f32 | 115 | 032 | 032252 | department_code | code reuse suspected: department code 032252 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:453628f7317a2b63 | 115 | 032 | 032272 | department_code | code reuse suspected: department code 032272 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:4944d2a420777dbe | 115 | 032 | 032282 | department_code | code reuse suspected: department code 032282 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:bd723fa94e32f9a0 | 115 | 032 | 032292 | department_code | code reuse suspected: department code 032292 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:40c4b870d080c42b | 115 | 035 | 035112 | department_code | code reuse suspected: department code 035112 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:d254c8abddc46b12 | 115 | 035 | 035142 | department_code | code reuse suspected: department code 035142 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:4399d1d0e105c09d | 115 | 035 | 035182 | department_code | code reuse suspected: department code 035182 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:0247c918b45d6a4c | 115 | 035 | 035232 | department_code | code reuse suspected: department code 035232 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:96ffd11e25f9ea58 | 115 | 035 | 035302 | department_code | code reuse suspected: department code 035302 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:4356e4a28abee664 | 115 | 040 | 040022 | department_code | code reuse suspected: department code 040022 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:9eaff3c9147ce864 | 115 | 040 | 040032 | department_code | code reuse suspected: department code 040032 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:e8fc442d2dc7a47f | 115 | 040 | 040042 | department_code | code reuse suspected: department code 040042 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:ca39aca928c3fb31 | 115 | 040 | 040052 | department_code | code reuse suspected: department code 040052 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:354a92638053799c | 115 | 046 | 046012 | department_code | code reuse suspected: department code 046012 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:8ee23cba3daf508e | 115 | 046 | 046022 | department_code | code reuse suspected: department code 046022 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:8dabb38084032322 | 115 | 046 | 046032 | department_code | code reuse suspected: department code 046032 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:86dbde34e31ddf60 | 115 | 046 | 046042 | department_code | code reuse suspected: department code 046042 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:0196c38b3d96ada0 | 115 | 046 | 046052 | department_code | code reuse suspected: department code 046052 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:72fd67a6359aaee2 | 115 | 046 | 046062 | department_code | code reuse suspected: department code 046062 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:b2a2a3251408b221 | 115 | 046 | 046072 | department_code | code reuse suspected: department code 046072 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:23a0d508c169b5ae | 115 | 046 | 046082 | department_code | code reuse suspected: department code 046082 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:510ae36c6f4906c0 | 115 | 046 | 046092 | department_code | code reuse suspected: department code 046092 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:8f602eb37e73de54 | 115 | 046 | 046102 | department_code | code reuse suspected: department code 046102 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:affcb173495907fa | 115 | 046 | 046112 | department_code | code reuse suspected: department code 046112 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:1f98458878b27a70 | 115 | 046 | 046122 | department_code | code reuse suspected: department code 046122 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:062fd8aa26d23e34 | 115 | 046 | 046132 | department_code | code reuse suspected: department code 046132 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:04c1d99bbccdaf5c | 115 | 046 | 046142 | department_code | code reuse suspected: department code 046142 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
| p75:8a51d98751dd4a95 | 115 | 046 | 046152 | department_code | code reuse suspected: department code 046152 maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key | b47537547bc501b800a30443895f873460cf9127274fade055524ff34f55fd74 |
（... 共 89 筆，僅顯示前 40 筆）

## 第二批：年度內部一致性問題（internal_consistency，高優先級）

共 13 筆，須逐筆檢查觸發規則與來源證據。

| Review ID | 年度 | 學校 | 系所代碼 | 欄位 | 觸發規則 | 差異 |
|-----------|------|------|----------|------|--------|------|
| p75:0d90cd8377bbd84e | 115 | 036 | 036392 | rates.國文.multiplier | multiplier out of plausible range [0,20] | implausible multiplier 30 for 國文 |
| p75:274427481ead3856 | 115 | 038 | 038192 | rates.國文.multiplier | multiplier out of plausible range [0,20] | implausible multiplier 30 for 國文 |
| p75:fe785147569c3713 | 115 | 044 | 044082 | rates.國文.multiplier | multiplier out of plausible range [0,20] | implausible multiplier 25 for 國文 |
| p75:e2eb7d0fc0baf64a | 115 | 044 | 044092 | rates.國文.multiplier | multiplier out of plausible range [0,20] | implausible multiplier 25 for 國文 |
| p75:7aa4cbe2fa643240 | 115 | 051 | 051572 | rates.國文.multiplier | multiplier out of plausible range [0,20] | implausible multiplier 25 for 國文 |
| p75:c6fe54289a5f1811 | 115 | 051 | 051582 | rates.國文.multiplier | multiplier out of plausible range [0,20] | implausible multiplier 25 for 國文 |
| p75:6f240fa00d675363 | 115 | 065 | 065012 | rates.國文.multiplier | multiplier out of plausible range [0,20] | implausible multiplier 25 for 國文 |
| p75:2c1e3868c1607009 | 115 | 079 | 079022 | rates.國文.multiplier | multiplier out of plausible range [0,20] | implausible multiplier 25 for 國文 |
| p75:b1b7f1fdf324e531 | 115 | 079 | 079032 | rates.國文.multiplier | multiplier out of plausible range [0,20] | implausible multiplier 25 for 國文 |
| p75:814014c7215e097f | 115 | 079 | 079032 | rates.社會.multiplier | multiplier out of plausible range [0,20] | implausible multiplier 25 for 社會 |
| p75:d29f2347c8376472 | 115 | 079 | 079042 | rates.社會.multiplier | multiplier out of plausible range [0,20] | implausible multiplier 25 for 社會 |
| p75:97ea9defe99f777a | 115 | 108 | 108162 | rates.英文.multiplier | multiplier out of plausible range [0,20] | implausible multiplier 25 for 英文 |
| p75:a601735ba2f11d5f | 115 | 108 | 108202 | rates.自然.multiplier | multiplier out of plausible range [0,20] | implausible multiplier 25 for 自然 |

## 第三批：疑似 OCR 誤辨（ocr_suspected_error）

共 2501 筆，須回查原始照片或判定為解析格式差異。

| Review ID | 年度 | 學校 | 系所代碼 | 欄位 | 差異 | 來源 SHA |
|-----------|------|------|----------|------|------|----------|
| p75:159821989aad187e | 111 | 001 | 001042 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="國=13" vs ocr_filter_1="國交13" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:c48c5ce4c40338e1 | 111 | 001 | 001052 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="國+英+數B+社=56" vs ocr_filter_2="國英數B社56" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:1598c64e1c108ac6 | 111 | 001 | 001062 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="國+英+社=40" vs ocr_filter_1="國英社40" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:2826dfb23ac41ddf | 111 | 001 | 001072 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="國+英+數B+社=54" vs ocr_filter_1="國英數B社54" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:cace0c3283983a61 | 111 | 001 | 001082 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="數B=8" vs ocr_filter_2="數學B8" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:7917714f9287e264 | 111 | 001 | 001082 | raw_fields.filter_3 vs ocr_filter_3 | filter_3="國+英+數B+社=45" vs ocr_filter_3="國英數B社45" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:26676cc46624c7e9 | 111 | 001 | 001092 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="自=14" vs ocr_filter_1="自然14" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:5f9cf0d1e4170aed | 111 | 001 | 001092 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="數A=14" vs ocr_filter_2="數學A14" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:b18520293a42561e | 111 | 001 | 001102 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="自=14" vs ocr_filter_1="自然14" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:cc6f0ebf13b2f65a | 111 | 001 | 001102 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="數A=13" vs ocr_filter_2="數學A13" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:4444701afd7e4741 | 111 | 001 | 001112 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="自=14" vs ocr_filter_1="自然14" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:6dce841b28351c14 | 111 | 001 | 001112 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="數A=11" vs ocr_filter_2="數學A11" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:859164185e127403 | 111 | 001 | 001122 | raw_fields.filter_3 vs ocr_filter_3 | filter_3="數A=7" vs ocr_filter_3="數學A7" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:29a1df257289a2d4 | 111 | 001 | 001122 | raw_fields.filter_4 vs ocr_filter_4 | filter_4="自=14" vs ocr_filter_4="自然14" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:c0a6639276b37f4d | 111 | 001 | 001142 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="英+數A+社=36" vs ocr_filter_1="英數A社36" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:5104004d8fb05c11 | 111 | 001 | 001142 | raw_fields.filter_3 vs ocr_filter_3 | filter_3="數A=9" vs ocr_filter_3="數學A9" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:f63c649489abfad2 | 111 | 001 | 001192 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="社+自=26" vs ocr_filter_1="社自26" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:2c21c0bf5e4bc9f1 | 111 | 001 | 001192 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="數A=11" vs ocr_filter_2="數學A11" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:704fce4ef30e4773 | 111 | 001 | 001202 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="自=13" vs ocr_filter_1="自然13" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:a25ec58b3010395e | 111 | 001 | 001202 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="數A=12" vs ocr_filter_2="數學A12" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:2bbc87a4db60f549 | 111 | 001 | 001212 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="數A=12" vs ocr_filter_2="數學A12" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:ab83e42bf825fd87 | 111 | 001 | 001242 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="國=13" vs ocr_filter_1="國交13" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:81ab4ac91c5ca8de | 111 | 001 | 001242 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="國+英+數A+自=58" vs ocr_filter_2="國英數A自58" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:047d17557809f560 | 111 | 001 | 001252 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="國+英+數A+自=55" vs ocr_filter_2="國英數A自55" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:9918e623955ddfc8 | 111 | 001 | 001262 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="國+英+數A+自=58" vs ocr_filter_1="國英數A自58" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:e1e0600d356e28b0 | 111 | 001 | 001272 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="自=14" vs ocr_filter_1="自然14" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:b0ee4a90c24d3230 | 111 | 001 | 001272 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="數A=13" vs ocr_filter_2="數學A13" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:e1fbc77653b39d57 | 111 | 001 | 001272 | raw_fields.filter_3 vs ocr_filter_3 | filter_3="國+英+數A+自=54" vs ocr_filter_3="國英數A自54" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:6d2f90db6a538966 | 111 | 001 | 001312 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="國=12" vs ocr_filter_2="國交12" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:b8e8cd4690d7035a | 111 | 001 | 001312 | raw_fields.filter_3 vs ocr_filter_3 | filter_3="數A+自=22" vs ocr_filter_3="數學A+自然）22" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:bbbd692575039dde | 111 | 001 | 001352 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="英+數A+自=34" vs ocr_filter_1="英數A自34" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:521d08f4bf449e2d | 111 | 001 | 001352 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="自=14" vs ocr_filter_2="自然14" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:26d22b8379816ac5 | 111 | 001 | 001352 | raw_fields.filter_3 vs ocr_filter_3 | filter_3="數A=13" vs ocr_filter_3="數學A13" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:06b5984129ab91e5 | 111 | 001 | 001382 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="國+英+數A+自=49" vs ocr_filter_1="國英數A自49" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:4d80127354429e45 | 111 | 001 | 001392 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="自=14" vs ocr_filter_2="自然14" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:a4998edce6374467 | 111 | 001 | 001392 | raw_fields.filter_3 vs ocr_filter_3 | filter_3="數A=10" vs ocr_filter_3="數學A10" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:27060a37bac26c9d | 111 | 001 | 001402 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="國+英+數A+自=44" vs ocr_filter_1="國英數A自44" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:c15bff87be7e2a4d | 111 | 001 | 001402 | raw_fields.filter_2 vs ocr_filter_2 | filter_2="數A=10" vs ocr_filter_2="數學A10" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:54f4527529d93efc | 111 | 001 | 001402 | raw_fields.filter_3 vs ocr_filter_3 | filter_3="自=14" vs ocr_filter_3="自然14" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
| p75:d71b4f79a22b2224 | 111 | 001 | 001412 | raw_fields.filter_1 vs ocr_filter_1 | filter_1="自=14" vs ocr_filter_1="自然14" | d11e6468570bddbd6cffbc2e688e55979cbb61313856da8cc3a086388261574b |
（... 共 2501 筆，僅顯示前 40 筆）

## 第四批：跨年度規則差異（cross_year_rule_change）

共 663 筆，皆為 114 與 115 年的合理年度規則變動候選，不得自動判錯。

| Review ID | 年度 | 學校 | 系所代碼 | 欄位 | 差異 | 來源 SHA |
|-----------|------|------|----------|------|------|----------|
| p75:77c10033e5f1735d | 114 | 001 | 001162 | screening_subjects | subject 數學B: requirement 114=均標 vs 115=前標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:2b7f3c844b41af19 | 114 | 001 | 001172 | screening_subjects | subject 數學B: requirement 114=均標 vs 115=前標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:f534ca0dddba33ce | 114 | 001 | 001182 | screening_subjects | subject 數學B: requirement 114=均標 vs 115=前標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:4f69e577897f117b | 114 | 001 | 001222 | screening_subjects | subject 數學A: requirement 114=null vs 115=均標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:aea60b52670215ca | 114 | 001 | 001242 | screening_subjects | subject 社會: requirement 114=null vs 115=頂標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:f71dca1bb88cdf6e | 114 | 001 | 001242 | screening_rates | multiplier 國文: 114=4 vs 115=6 (delta=2) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:e74b4acf65834979 | 114 | 001 | 001242 | screening_rates | multiplier 數學A: 114=2 vs 115=3 (delta=1) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:2372df6d1feb5c4f | 114 | 001 | 001252 | screening_subjects | subject 社會: requirement 114=null vs 115=頂標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:9e64446e1c86b51c | 114 | 001 | 001252 | screening_rates | multiplier 國文: 114=4 vs 115=6 (delta=2) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:8348e2cc96430fa0 | 114 | 001 | 001252 | screening_rates | multiplier 數學A: 114=2 vs 115=3 (delta=1) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:dcf4fb955f584131 | 114 | 001 | 001372 | screening_rates | multiplier 國文: 114=3 vs 115=4 (delta=1) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:1b46e5953c725a0a | 114 | 001 | 001382 | screening_subjects | subject 數學A: requirement 114=null vs 115=均標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:7e2bceefa4eb54e8 | 114 | 001 | 001382 | screening_rates | multiplier 英文: 114=3.5 vs 115=3 (delta=-0.5) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:de0d7027e8568a5e | 114 | 001 | 001382 | screening_rates | multiplier 數學A: 114=3.5 vs 115=3 (delta=-0.5) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:d70565a203892dd4 | 114 | 001 | 001492 | screening_rates | multiplier 英文: 114=6 vs 115=5 (delta=-1) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:b7099f53fcfaeb5e | 114 | 001 | 001512 | screening_subjects | subject 數學A: requirement 114=頂標 vs 115=前標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:8d79def767cc2726 | 114 | 001 | 001672 | screening_subjects | subject 數學A: requirement 114=前標 vs 115=均標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:ae4c80a84b4575b4 | 114 | 001 | 001732 | screening_subjects | subject 社會: requirement 114=null vs 115=頂標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:d130834c79eaf7e6 | 114 | 001 | 001732 | screening_rates | multiplier 國文: 114=4 vs 115=6 (delta=2) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:04e989c340cc179b | 114 | 001 | 001732 | screening_rates | multiplier 數學A: 114=2 vs 115=3 (delta=1) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:4436d9d1be37bd5e | 114 | 002 | 002152 | screening_subjects | subject 社會: requirement 114=null vs 115=均標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:8137a2a753ea2ac9 | 114 | 002 | 002392 | screening_rates | multiplier 英文: 114=8 vs 115=10 (delta=2) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:bde3f8fc0b2e2826 | 114 | 003 | 003062 | screening_subjects | subject 數學A: requirement 114=null vs 115=均標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:bedaba5dd7dd57ed | 114 | 003 | 003062 | screening_rates | multiplier 英文: 114=10 vs 115=8 (delta=-2) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:1d618be4f24e1f4d | 114 | 003 | 003222 | screening_rates | multiplier 英文: 114=7 vs 115=9 (delta=2) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:a14c81684111b558 | 114 | 003 | 003222 | screening_rates | multiplier 數學A: 114=5 vs 115=5.5 (delta=0.5) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:a032b048bdaf4339 | 114 | 003 | 003312 | screening_rates | multiplier 數學A: 114=4 vs 115=3 (delta=-1) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:db7cb17b2ff349e8 | 114 | 003 | 003372 | screening_rates | multiplier 英文: 114=8 vs 115=3 (delta=-5) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:70f162059b724b1e | 114 | 003 | 003382 | screening_rates | multiplier 英文: 114=3 vs 115=4 (delta=1) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:c93ccc49e278b359 | 114 | 004 | 004092 | screening_rates | multiplier 數學A: 114=3 vs 115=3.5 (delta=0.5) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:7b86e8e10ac8e2a6 | 114 | 004 | 004152 | screening_rates | multiplier 數學A: 114=4 vs 115=5 (delta=1) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:4967b61d7eee650e | 114 | 004 | 004192 | screening_rates | multiplier 數學A: 114=5 vs 115=6 (delta=1) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:11e2939714c4f11e | 114 | 004 | 004212 | screening_subjects | subject 英文: requirement 114=前標 vs 115=均標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:81291bbd9f452626 | 114 | 004 | 004312 | screening_subjects | subject 數學A: requirement 114=null vs 115=均標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:aae89d85b33a531c | 114 | 004 | 004382 | screening_subjects | subject 英文: requirement 114=前標 vs 115=均標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:946da13e86b39274 | 114 | 004 | 004412 | screening_subjects | subject 國文: requirement 114=前標 vs 115=均標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:723c56874ccb335c | 114 | 004 | 004412 | screening_subjects | subject 英文: requirement 114=前標 vs 115=均標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:4b458cedca6e0cc6 | 114 | 004 | 004412 | screening_subjects | subject 社會: requirement 114=前標 vs 115=均標 | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:5d7b7be5b0b3b108 | 114 | 004 | 004472 | screening_subjects | subject 英文: requirement 114=均標 vs 115=null | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
| p75:79950b8e3d0a3e71 | 114 | 004 | 004562 | screening_rates | multiplier 國文: 114=10 vs 115=12 (delta=2) | 511c15ce2c64c0e53c28931115fc94db4f27b66f2aa13b1c31639e7960fb5cfd |
（... 共 663 筆，僅顯示前 40 筆）

## 複核狀態與後續

- 所有項目初始狀態為 `pending`，使用 `start_review` 進入 `in_review`。
- 複核結論為 `confirm_issue`、`confirm_valid`、`needs_evidence`、`mark_superseded` 之一。
- 複核結論不得直接等同於正式資料修改；`confirmed_issue` 僅產生待核准修正建議。
- 正式校系 mapping、招生規則、歷史招生資料在此流程中完全不變。

## 原始異常明細檔

完整可追溯異常清單（含歷史年度原值、115 對照值、證據、驗證狀態）：data/research/p75/p75-anomalies-5abb3ee5222c.json

## 政策聲明
- 來源缺漏、年度規則變動、格式差異不直接當成錯誤。
- 不靠科系名稱相似度單獨判定兩個校系相同。
- 115 年規則不是 111–114 年的標準答案。
- 不連接 Neon，不執行資料庫寫入。
- 所有新增判定保留來源、理由、證據及審查狀態。
