# dept-name-map 回填驗證（structured × 115 系名對照表）

- 輸入：`ocr-out/post-partial/structured.jsonl` 2244 列；對照表 `reports/dept-name-map.json` 2206 碼（115 名，source_year=115）。
- 命中 = dept_code 在對照表內，可回填正式校名+系名；未命中分類為程式啟發式證據，**非裁決、不可自動修正**。
- 注意：對照表只有 115 名。111–114 已停招/改碼/改名系組本來就不在表內，未命中不等於 OCR 錯誤；命中但系名分歧也可能是跨年改名或系碼位移。

## 1. 命中率

- 列級命中：2179/2244 = 97.10%；以格式正確 code 為分母：2179/2241 = 97.23%。
- 唯一 code 命中：1343/1375 = 97.67%（唯一未命中碼 32 個，另 code_null 列 3）。
- 命中列 OCR 名 vs 對照表名相似度：exact 541、sim≥0.6 352、sim<0.6 分歧 1286；median sim 0.444。

| 年 | 列 | 命中 | 命中率 |
|---|---|---|---|
| 111 | 1573 | 1512 | 96.12% |
| 113 | 198 | 198 | 100.00% |
| 114 | 473 | 469 | 99.15% |

| block | 列 | 命中 | 命中率 |
|---|---|---|---|
| apcs | 53 | 52 | 98.11% |
| general | 1806 | 1791 | 99.17% |
| hope | 16 | 13 | 81.25% |
| other | 355 | 311 | 87.61% |
| youth_savings | 14 | 12 | 85.71% |

## 2. 分類總計（列）

| 分類 | 列 | 佔比 |
|---|---|---|
| hit_name_divergent | 1286 | 57.31% |
| hit_name_exact | 541 | 24.11% |
| hit_name_similar | 352 | 15.69% |
| miss_suspected_historical | 40 | 1.78% |
| miss_suspected_recoded | 14 | 0.62% |
| miss_suspected_misread_1digit | 4 | 0.18% |
| miss_prefix_mismatch_suspected_misread | 3 | 0.13% |
| miss_code_null | 3 | 0.13% |
| miss_unresolved_miss | 1 | 0.04% |

## 3. 未命中碼清單（依列數）

| dept_code | 分類 | 列 | 年 | block | OCR 名（最常見） | 證據 |
|---|---|---|---|---|---|---|
| 009512 | suspected_historical | 18 | [111] | ['other'] | 隔樂學 | seq_fit=False rows_with_code=18 |
| 017572 | suspected_historical | 14 | [111] | ['other'] | 隔樂學 | seq_fit=True rows_with_code=14 |
| None | code_null | 3 | [111] | ['general', 'other'] | 隱衣學 |  |
| 004002 | suspected_recoded | 1 | [111] | ['general'] | 光電科學與工程學系 | name~004092 光電科學與工程學系 sim 1.00 |
| 005282 | prefix_mismatch_suspected_misread | 1 | [111] | ['general'] | 財務金融學系 | prefix 005!=009; 009282 in map (政治學系, name sim 0.40) |
| 005382 | prefix_mismatch_suspected_misread | 1 | [111] | ['general'] | 社會學系 | prefix 005!=009; 009382 in map (工業設計學系(B組), name sim 0.29) |
| 009462 | suspected_historical | 1 | [111] | ['general'] | 工業設計學銷(B旨) | seq_fit=True rows_with_code=1 |
| 009472 | suspected_recoded | 1 | [111] | ['general'] | 景觀學系 | name~009392 景觀學系 sim 1.00 |
| 009482 | suspected_recoded | 1 | [111] | ['general'] | 法律學系 | name~009402 法律學系 sim 1.00 |
| 009492 | suspected_recoded | 1 | [111] | ['general'] | 國際學院國際經營管理學位學程 | name~009412 國際學院國際經營管理學位學程 sim 1.00 |
| 009502 | suspected_recoded | 1 | [111] | ['general'] | 永續科學與管理學士學位學程 | name~009422 永續科學與管理學士學位學程 sim 1.00 |
| 009522 | suspected_historical | 1 | [111] | ['other'] | 陸術學和 | seq_fit=True rows_with_code=1 |
| 014582 | suspected_misread_1digit | 1 | [111] | ['youth_savings'] | 法國語文學系(青年儲蓄帳戶組) | ~014542 會計學系(青年儲蓄帳戶組) sim 0.79 |
| 014572 | suspected_recoded | 1 | [111] | ['apcs'] | 資訊管理學系(APCS組) | name~014522 資訊管理學系(APCS組) sim 1.00 |
| 017552 | suspected_recoded | 1 | [111] | ['general'] | 戲劇學系 | name~017502 戲劇學系 sim 1.00 |
| 017562 | suspected_misread_1digit | 1 | [111] | ['general'] | 中國戲劇學系 | ~017502 戲劇學系 sim 0.80 |
| 017582 | suspected_historical | 1 | [111] | ['other'] | 隊抽學 | seq_fit=True rows_with_code=1 |
| 017592 | suspected_historical | 1 | [111] | ['other'] | 隱育學人 | seq_fit=True rows_with_code=1 |
| 017602 | suspected_historical | 1 | [111] | ['other'] | 隱動與健康全人學和 | seq_fit=True rows_with_code=1 |
| 019122 | suspected_recoded | 1 | [111] | ['youth_savings'] | 電機工程學系(青年儲蓄帳戶組) | name~019102 電機工程學系(青年儲蓄帳戶組) sim 1.00 |
| 023322 | suspected_historical | 1 | [111] | ['other'] | 運動學銷競技運動組 | seq_fit=True rows_with_code=1 |
| 023332 | suspected_recoded | 1 | [111] | ['other'] | 運動學系運動健康組 | name~023312 運動學系(運動健康組) sim 0.90 |
| 032002 | suspected_recoded | 1 | [111] | ['general'] | 心理與詳商學系 | name~032112 心理與諮商學系 sim 0.86 |
| 032372 | suspected_misread_1digit | 1 | [111] | ['other'] | 藝術與造形設計學銷蒜術組 | ~032332 藝術與造形設計學系設計組 sim 0.75 |
| 032382 | suspected_recoded | 1 | [111] | ['other'] | 體育學系 | name~032352 體育學系 sim 1.00 |
| 032392 | suspected_misread_1digit | 1 | [111] | ['other'] | 體育學系〈《雙語教學組》 | ~032362 體育學系（雙語教學組） sim 0.78 |
| 035002 | unresolved_miss | 1 | [111] | ['general'] | 英語教學系(公費生乙組) | best name match 035272 sim 0.67 |
| 038242 | suspected_historical | 1 | [111] | ['other'] | 陸術產業學和 | seq_fit=True rows_with_code=1 |
| 038252 | suspected_historical | 1 | [111] | ['other'] | 隱育學和 | seq_fit=True rows_with_code=1 |
| 061712 | prefix_mismatch_suspected_misread | 1 | [114] | ['hope'] | 希望組丁組(生盞) | prefix 061!=001; 001712 in map (希望組己組(經管), name sim 0.67) |
| 001742 | suspected_recoded | 1 | [114] | ['hope'] | 希望組庚組(生上農) | name~001722 希望組庚組(生農) sim 0.95 |
| 001752 | suspected_recoded | 1 | [114] | ['hope'] | 希望組辛組(醫牙) | name~001732 希望組辛組(醫牙) sim 1.00 |
| 007622 | suspected_recoded | 1 | [114] | ['general'] | 運動醫學系 | name~007022 運動醫學系 sim 1.00 |

## 4. 命中但系名分歧（sim<0.6，疑改名/系碼位移/code 誤讀至他系）

共 1286 列；其中 OCR 名與同校另一系 sim≥0.85（強疑位移/誤讀）694 列。前 40 列（依 sim 升冪）：

| 年 | code | block | OCR 名 | 對照表名 | sim | 最像的他系 | 他系 sim |
|---|---|---|---|---|---|---|---|
| 111 | 002452 | other | 隔蟬和 | 企業管理學系 | 0.0 | None None | 0.0 |
| 111 | 002472 | other | hisAMaitt | 晨光招生(學習科學學士學位學程) | 0.0 | 002342 資訊工程學系(APCS組) | 0.091 |
| 111 | 004302 | general | 醫昌太 | 統計與資料科學學系 | 0.0 | 004332 醫學系 | 0.333 |
| 111 | 004532 | general | 成星招生甲組(文社 | 都市計劃學系 | 0.0 | 004612 成星招生甲組(文社) | 0.947 |
| 111 | 004542 | general | 成星招生乙組(當理) | 工業設計學系 | 0.0 | 004622 成星招生乙組(管理) | 0.9 |
| 111 | 005242 | other | 隔蟬和 | 資料科學系 | 0.0 | None None | 0.0 |
| 111 | 005242 | other | 聘呈和 | 資料科學系 | 0.0 | None None | 0.0 |
| 111 | 011522 | other | 隔蟬和 | 藝術學院學士班(科技藝術組) | 0.0 | None None | 0.0 |
| 111 | 011522 | other | 聘呈和 | 藝術學院學士班(科技藝術組) | 0.0 | None None | 0.0 |
| 111 | 013312 | general | 旋坤揚帆招生乙組(工程) | 傳播與科技學系 | 0.0 | 013022 電機工程學系乙組(電機工程組) | 0.444 |
| 111 | 016352 | general | 向日葵聯合招生乙組(商管) | 法律與政府學系 | 0.0 | 016392 向日葵聯合招生乙組(商管) | 1.0 |
| 111 | 020642 | other | 聘尋素說十音樂組 | 天主教研修學士學位學程 | 0.0 | 020672 音樂學系器樂組 | 0.4 |
| 111 | 022192 | other | 隔拉蟬和 | 軟體工程與管理學系(APCS組) | 0.0 | None None | 0.0 |
| 111 | 022192 | other | 聘呈和 | 軟體工程與管理學系(APCS組) | 0.0 | None None | 0.0 |
| 111 | 022212 | other | PenrsA | 音樂學系 | 0.0 | 022142 工業設計學系(A組) | 0.125 |
| 111 | 027352 | other | 隔蟬和 | 護理學系 | 0.0 | None None | 0.0 |
| 111 | 031052 | general | 語文教育學系 | 柳川招生組 | 0.0 | 031072 語文教育學系 | 1.0 |
| 111 | 031172 | other | 隔蟬和 | 資訊工程學系 | 0.0 | None None | 0.0 |
| 111 | 031172 | other | 聘呈和 | 資訊工程學系 | 0.0 | None None | 0.0 |
| 111 | 033222 | other | 隔蟬和 | 戲劇創作與應用學系 | 0.0 | None None | 0.0 |
| 111 | 033242 | other | Mapteauita | 經營與管理學系 | 0.0 | None None | 0.0 |
| 111 | 036312 | other | 隔拉蟬和 | 電腦科學與人工智慧學系(資安組) | 0.0 | None None | 0.0 |
| 111 | 036312 | other | 聘呈和 | 電腦科學與人工智慧學系(資安組) | 0.0 | None None | 0.0 |
| 111 | 041322 | general | 嘉星招生甲組二) | 犯罪防治學系 | 0.0 | 041342 嘉星招生甲組(工) | 0.824 |
| 111 | 041332 | general | 嘉星招生乙組(管) | 紫荊不分系學士學位學程 | 0.0 | 041352 嘉星招生乙組(管) | 1.0 |
| 111 | 042372 | other | 眶時如和 | 設計學系(工業設計組) | 0.0 | None None | 0.0 |
| 113 | 013312 | general | 屯莫-電機資訊組 | 傳播與科技學系 | 0.0 | 013332 屯蒙-電機資訊組 | 0.875 |
| 113 | 013322 | general | 屯昔-工程組 | 人文社會學系 | 0.0 | 013342 屯蒙-工程組 | 0.833 |
| 114 | 001662 | general | 生化科技學系 | 希望組甲組(文社法) | 0.0 | 001642 生化科技學系 | 1.0 |
| 114 | 001672 | general | 國際體育運動事務學士學位學程 | 希望組乙組(地理及生傳) | 0.0 | 001652 國際體育運動事務學士學位學程 | 1.0 |
| 114 | 002452 | other | 了和 | 企業管理學系 | 0.0 | None None | 0.0 |
| 114 | 002452 | other | 了和 | 企業管理學系 | 0.0 | None None | 0.0 |
| 114 | 002452 | other | 了和 | 企業管理學系 | 0.0 | None None | 0.0 |
| 114 | 002452 | other | 了和 | 企業管理學系 | 0.0 | None None | 0.0 |
| 114 | 002452 | other | 了和 | 企業管理學系 | 0.0 | None None | 0.0 |
| 114 | 002452 | other | 了和 | 企業管理學系 | 0.0 | None None | 0.0 |
| 114 | 002452 | other | 了和 | 企業管理學系 | 0.0 | None None | 0.0 |
| 114 | 002452 | other | 了和 | 企業管理學系 | 0.0 | None None | 0.0 |
| 114 | 002452 | other | 了和 | 企業管理學系 | 0.0 | None None | 0.0 |
| 114 | 002472 | other | ga | 晨光招生(學習科學學士學位學程) | 0.0 | None None | 0.0 |

## 4b. 分歧列結構（系碼位移證據）

- 分歧 1286 列中，OCR 名與同校另一系 sim≥0.85 者 694 列（30.9% of all rows）：系名在 115 表存在、但掛在不同系碼下。
- 位移量（115 碼 − OCR 碼）分布：[(20, 151), (10, 134), (30, 102), (50, 47), (-10, 42), (40, 33), (70, 25), (60, 24), (80, 23), (90, 19), (-20, 18), (-30, 17)]；以 +10/+20/+30 為主，符合逐年插入公費生/青年儲蓄/特殊招生組別後後續系碼整體後移的型態（例：111 年 002 校自 002082 起逐步位移，至 002442 已差 +30 以上）。
- 分歧依年/block：[((111, 'general'), 773), ((111, 'other'), 244), ((114, 'general'), 103), ((113, 'general'), 80), ((114, 'other'), 45), ((111, 'apcs'), 24), ((111, 'youth_savings'), 9), ((114, 'apcs'), 4), ((114, 'hope'), 2), ((113, 'youth_savings'), 1), ((113, 'apcs'), 1)]
- other（音樂等）區塊列的 dept_code 為該子表共用碼、名稱欄為主修/組別（OCR 多 garbled，如「隔樂學」），與 115 表該碼系名本就不對應；此類列不可用系名相似度判讀，也不可回填 115 系名。

## 5. 判讀

- **命中率會誤導**：系碼存在於 115 表 ≠ 115 系名適用於該歷史列。位移列若以 115 名回填將系統性誤植系名；歷史列正式系名必須來自同年度官方 inventory，115 表只能作存在性交叉驗證。
- 回填只可用於命中且系名一致/相似列；未命中與分歧列須保留 OCR 名 + review，不得以啟發式分類自動改碼或補名。
- 全量完成後重跑本程式，逐年比較命中率；111 年命中率預期最低（距 115 最遠、停招/改碼累積最多），若 114 反而低於 111 才是管線異常訊號。
- 若要提高歷史年回填率，需另建逐年官方系名表（111–114 各年 inventory），115 表回填歷史列會有改名誤植風險，分歧列即為量化指標。
