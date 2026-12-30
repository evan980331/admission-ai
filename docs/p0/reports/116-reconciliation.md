# 115/116 母體對帳（P0-A，2026-12-30）

來源：repo origin/main 2c8fce8 之 `docs/research/116-reconciliation-report.md`（P6.2）、
`docs/research/116-manual-review.csv`（122 筆逐筆）、`data/research/p13-completion/baseline.md`、
`p13-report.md`、`gate-115/*.json`（64 校彙總）。DB 數字為任務給定凍結基線，未連 DB 驗證。

## 116 母體口徑對帳：2240 vs 2284 已解

| 口徑 | 數字 | 意義 |
|---|---|---|
| P5-A 官方索引 | 2240 | CAC 116 索引頁列出的校系碼 |
| P5-C 採集嘗試 | 2251（報告值）／磁碟 htm 2206 | 含 44 個 404 頁；2251 與 2206 差 45 未在 repo 說明（推論：含重複/編碼修復檔，未驗證） |
| 聯集 | **2284** = 2240 + 44 | 2240 索引碼 ∪ 44 個不在索引、採集得 404 的碼 |
| DB department_admissions 116 | 2162 | 索引 ∩ 成功採集 ∩ 解析入庫 |
| 差異 | 2284 − 2162 = **122** = 78 未採集 + 44 個 404 | 逐筆清單見下 |

結論：2240 是官方索引母體，2284 是索引∪404嘗試碼的聯集，兩者都不是「應入庫數」。
應入庫上限 = 2240（索引內）；其中 78 未採集需補採集後才能入庫；44 個 404 碼不在官方索引，
不可推論招生不存在、也不可直接入庫（P6.2 處理原則），維持 QUARANTINE/人工審查。
無「取消/改碼」證據：repo 內無任何一筆被標記 cancelled/recoded，122 筆原因碼僅
`not_captured`（78）與 `http_404_not_in_index`（44）兩種。

### 78 未採集（在官方索引、無 detail HTML）逐筆

未採集校分布：003校 2筆, 004校 4筆, 005校 1筆, 006校 1筆, 007校 1筆, 008校 1筆, 011校 2筆, 012校 1筆, 015校 1筆, 017校 19筆, 018校 7筆, 021校 2筆, 022校 1筆, 026校 6筆, 030校 1筆, 031校 2筆, 038校 1筆, 045校 3筆, 050校 1筆, 058校 15筆, 100校 3筆, 112校 1筆, 151校 1筆, 152校 1筆。

| 系碼 | 校碼 | 學校 | 系所 | 原因碼 |
|---|---|---|---|---|
| 003522 | 003 | 國立中興大學 | 興翼招生E組(生物資源暨農業科技) | not_captured |
| 003532 | 003 | 國立中興大學 | 興翼招生F組(生物科技暨獸醫) | not_captured |
| 004662 | 004 | 國立成功大學 | 成星招生丙組(理) | not_captured |
| 004672 | 004 | 國立成功大學 | 成星招生丁組(工) | not_captured |
| 004682 | 004 | 國立成功大學 | 成星招生戊組(生醫) | not_captured |
| 004692 | 004 | 國立成功大學 | 成星招生己組(醫學系公費) | not_captured |
| 005262 | 005 | 東吳大學 | 音樂學系 | not_captured |
| 006482 | 006 | 國立政治大學 | 政星招生(乙組) | not_captured |
| 007332 | 007 | 高雄醫學大學 | 薪火招生F組(口衛、公衛與醫管資系) | not_captured |
| 008442 | 008 | 中原大學 | 商業設計學系產品設計組甲類 | not_captured |
| 011582 | 011 | 國立清華大學 | 藝術與設計學系創作組 | not_captured |
| 011592 | 011 | 國立清華大學 | 藝術與設計學系設計組 | not_captured |
| 012182 | 012 | 中國醫藥大學 | 醫療資訊學系(APCS組) | not_captured |
| 015542 | 015 | 逢甲大學 | 人工智慧技術與應用學士學位學程(資安組) | not_captured |
| 017552 | 017 | 中國文化大學 | 財務金融學系數位金融組(A組) | not_captured |
| 017562 | 017 | 中國文化大學 | 財務金融學系數位金融組(B組) | not_captured |
| 017572 | 017 | 中國文化大學 | 行銷學士學位學程 | not_captured |
| 017582 | 017 | 中國文化大學 | 新聞學系(影音紀實與跨平台傳播組) | not_captured |
| 017592 | 017 | 中國文化大學 | 新聞學系(永續、運健與策略傳播組) | not_captured |
| 017602 | 017 | 中國文化大學 | 廣告學系(行銷科技與策略企劃組) | not_captured |
| 017612 | 017 | 中國文化大學 | 廣告學系(創意表現與品牌內容組) | not_captured |
| 017622 | 017 | 中國文化大學 | 資訊傳播學系 | not_captured |
| 017632 | 017 | 中國文化大學 | 大眾傳播學系(創意媒體與影音製作組) | not_captured |
| 017642 | 017 | 中國文化大學 | 大眾傳播學系(公共傳播與媒體產業組) | not_captured |
| 017652 | 017 | 中國文化大學 | 教育與學習科技學系 | not_captured |
| 017662 | 017 | 中國文化大學 | 心理輔導學系 | not_captured |
| 017672 | 017 | 中國文化大學 | 保健營養學系 | not_captured |
| 017682 | 017 | 中國文化大學 | 戲劇學系 | not_captured |
| 017692 | 017 | 中國文化大學 | 音樂學系(西樂組) | not_captured |
| 017702 | 017 | 中國文化大學 | 音樂學系(應用組) | not_captured |
| 017712 | 017 | 中國文化大學 | 音樂學系(國樂組) | not_captured |
| 017722 | 017 | 中國文化大學 | 美術學系 | not_captured |
| 017732 | 017 | 中國文化大學 | 棒球產業管理學士學位學程 | not_captured |
| 018382 | 018 | 靜宜大學 | 教育科技與語言應用學士學位學程 | not_captured |
| 018392 | 018 | 靜宜大學 | 智慧媒體與創新科技應用學士學位學程 | not_captured |
| 018402 | 018 | 靜宜大學 | 智慧媒體與創新科技應用學士學位學程(青年儲蓄帳戶組) | not_captured |
| 018412 | 018 | 靜宜大學 | 生態人文學系 | not_captured |
| 018422 | 018 | 靜宜大學 | 生態人文學系(青年儲蓄帳戶組) | not_captured |
| 018432 | 018 | 靜宜大學 | 永續環境與智慧科技學士學位學程 | not_captured |
| 018442 | 018 | 靜宜大學 | 永續環境與智慧科技學士學位學程(青年儲蓄帳戶組) | not_captured |
| 021312 | 021 | 國立臺灣海洋大學 | 海洋法政學士學位學程 | not_captured |
| 021322 | 021 | 國立臺灣海洋大學 | 海洋法政學士學位學程(青年儲蓄帳戶組) | not_captured |
| 022252 | 022 | 國立高雄師範大學 | 體育學系 | not_captured |
| 026272 | 026 | 中山醫學大學 | 公共衛生學系(B組) | not_captured |
| 026282 | 026 | 中山醫學大學 | 醫學社會暨社會工作學系 | not_captured |
| 026292 | 026 | 中山醫學大學 | 醫學社會暨社會工作學系(連江公費生) | not_captured |
| 026302 | 026 | 中山醫學大學 | 醫學資訊學系 | not_captured |
| 026312 | 026 | 中山醫學大學 | 醫學資訊學系(APCS組) | not_captured |
| 026322 | 026 | 中山醫學大學 | 醫療產業科技管理學系 | not_captured |
| 030312 | 030 | 長庚大學 | 數位金融科技學系(乙組) | not_captured |
| 031262 | 031 | 國立臺中教育大學 | 美術學系 | not_captured |
| 031272 | 031 | 國立臺中教育大學 | 體育學系運動專長組 | not_captured |
| 038242 | 038 | 國立臺東大學 | 體育學系 | not_captured |
| 045362 | 045 | 義守大學 | 醫學系(公費生) | not_captured |
| 045372 | 045 | 義守大學 | 電影與電視學系 | not_captured |
| 045382 | 045 | 義守大學 | 視覺藝術與設計學系 | not_captured |
| 050892 | 050 | 實踐大學 | 休閒產業管理學系遊憩運動企劃組(高雄校區) | not_captured |
| 058312 | 058 | 國立暨南國際大學 | 應用化學系 | not_captured |
| 058322 | 058 | 國立暨南國際大學 | 應用化學系（展翼組） | not_captured |
| 058332 | 058 | 國立暨南國際大學 | 應用材料及光電工程學系 | not_captured |
| 058342 | 058 | 國立暨南國際大學 | 應用材料及光電工程學系（展翼組） | not_captured |
| 058352 | 058 | 國立暨南國際大學 | 科技學院半導體學士班 | not_captured |
| 058362 | 058 | 國立暨南國際大學 | 科技學院半導體學士班（資安組） | not_captured |
| 058372 | 058 | 國立暨南國際大學 | 科技學院半導體學士班（展翼組） | not_captured |
| 058382 | 058 | 國立暨南國際大學 | 護理學系 | not_captured |
| 058392 | 058 | 國立暨南國際大學 | 健康福祉科技學士學位學程 | not_captured |
| 058402 | 058 | 國立暨南國際大學 | 半導體工程與智慧科技學系 | not_captured |
| 058412 | 058 | 國立暨南國際大學 | 智慧車輛學系 | not_captured |
| 058422 | 058 | 國立暨南國際大學 | 智慧電能科技學系 | not_captured |
| 058432 | 058 | 國立暨南國際大學 | 智慧製造與系統管理學系精實智慧製造組 | not_captured |
| 058442 | 058 | 國立暨南國際大學 | 智慧製造與系統管理學系產業智慧管理組 | not_captured |
| 058452 | 058 | 國立暨南國際大學 | 智慧機械學系 | not_captured |
| 100502 | 100 | 國立嘉義大學 | 視覺藝術學系 | not_captured |
| 100512 | 100 | 國立嘉義大學 | 視覺藝術學系(青年儲蓄帳戶組) | not_captured |
| 100522 | 100 | 國立嘉義大學 | 體育與健康休閒學系 | not_captured |
| 112032 | 112 | 康寧大學 | 嬰幼兒保育學系(台北校區．青年儲蓄帳戶組) | not_captured |
| 151242 | 151 | 國立聯合大學 | 文化創意與數位行銷學系 | not_captured |
| 152132 | 152 | 馬偕醫學大學 | 視光學系(青年儲蓄帳戶組) | not_captured |

### 44 個 404（不在官方索引、採集回 404）逐筆

學校/系所名稱在來源 CSV 為 unknown（404 頁無內容），下表保留原值不臆造。

| 系碼 | 校碼 | 學校 | 系所 | 原因碼 |
|---|---|---|---|---|
| 014532 | 014 | 學校014 | unknown | http_404_not_in_index |
| 014542 | 014 | 學校014 | unknown | http_404_not_in_index |
| 014552 | 014 | 學校014 | unknown | http_404_not_in_index |
| 014562 | 014 | 學校014 | unknown | http_404_not_in_index |
| 019112 | 019 | 學校019 | unknown | http_404_not_in_index |
| 032352 | 032 | 學校032 | unknown | http_404_not_in_index |
| 032362 | 032 | 學校032 | unknown | http_404_not_in_index |
| 035302 | 035 | 學校035 | unknown | http_404_not_in_index |
| 036392 | 036 | 學校036 | unknown | http_404_not_in_index |
| 036402 | 036 | 學校036 | unknown | http_404_not_in_index |
| 042472 | 042 | 學校042 | unknown | http_404_not_in_index |
| 042482 | 042 | 學校042 | unknown | http_404_not_in_index |
| 042492 | 042 | 學校042 | unknown | http_404_not_in_index |
| 044112 | 044 | 學校044 | unknown | http_404_not_in_index |
| 046552 | 046 | 學校046 | unknown | http_404_not_in_index |
| 046562 | 046 | 學校046 | unknown | http_404_not_in_index |
| 046572 | 046 | 學校046 | unknown | http_404_not_in_index |
| 046582 | 046 | 學校046 | unknown | http_404_not_in_index |
| 047262 | 047 | 學校047 | unknown | http_404_not_in_index |
| 047272 | 047 | 學校047 | unknown | http_404_not_in_index |
| 047282 | 047 | 學校047 | unknown | http_404_not_in_index |
| 051592 | 051 | 學校051 | unknown | http_404_not_in_index |
| 051602 | 051 | 學校051 | unknown | http_404_not_in_index |
| 056182 | 056 | 學校056 | unknown | http_404_not_in_index |
| 056192 | 056 | 學校056 | unknown | http_404_not_in_index |
| 056202 | 056 | 學校056 | unknown | http_404_not_in_index |
| 056212 | 056 | 學校056 | unknown | http_404_not_in_index |
| 059512 | 059 | 學校059 | unknown | http_404_not_in_index |
| 059522 | 059 | 學校059 | unknown | http_404_not_in_index |
| 059532 | 059 | 學校059 | unknown | http_404_not_in_index |
| 059542 | 059 | 學校059 | unknown | http_404_not_in_index |
| 079182 | 079 | 學校079 | unknown | http_404_not_in_index |
| 079192 | 079 | 學校079 | unknown | http_404_not_in_index |
| 079202 | 079 | 學校079 | unknown | http_404_not_in_index |
| 079212 | 079 | 學校079 | unknown | http_404_not_in_index |
| 079222 | 079 | 學校079 | unknown | http_404_not_in_index |
| 079232 | 079 | 學校079 | unknown | http_404_not_in_index |
| 079242 | 079 | 學校079 | unknown | http_404_not_in_index |
| 079252 | 079 | 學校079 | unknown | http_404_not_in_index |
| 110182 | 110 | 學校110 | unknown | http_404_not_in_index |
| 110192 | 110 | 學校110 | unknown | http_404_not_in_index |
| 130222 | 130 | 學校130 | unknown | http_404_not_in_index |
| 153242 | 153 | 學校153 | unknown | http_404_not_in_index |
| 153252 | 153 | 學校153 | unknown | http_404_not_in_index |

### 004332 狀態
P6 匯入時 116 入庫 2161（004332 雙重 UTF-8 編碼異常）；修復後 baseline 為 2162，
rules 5795→5798、stage2 4087→4089，差額與 004332 一列相符（推論，未逐列驗證）。
p13-report 另稱「004332 頁面存在但無校系代碼等可用內容，維持未入庫」與 baseline
2162 並存，兩說法矛盾，入庫前須以 DB 查詢 `department_code='004332' AND year=116` 定奪。

## 115 完整性（2206）

- 母體：64 校 PDF inventory = 2206；磁碟 2206 htm + 2206 meta；DB 凍結基線 2206
  （baseline 時 2207 = 2206 官方 + 1 TEST-CS，TEST 列現已不在基線計數或已移除，未驗證）。
- gate-115 逐校重驗：63/64 校 PASS；001 校 FAIL（db-raw-drift）。
- **001012 drift**：DB second_stage_items 55 列 vs 官方 HTML 重解析 3 列（重複匯入）。
  p13 處置：001 全校 73 列標 PARTIAL（null_reason=secondStageRowCountDrift），未刪列。
  子表重建若以官方 HTML 重解析為源，001012 只會產 3 列——這是正確官方值，
  但與凍結前 DB 的 55 列不同，載入前須明確裁決（建議：採官方 3 列，001 恢復 READY 判定）。
- gate childTotals 彙總 vs DB baseline 差異（未解，載入驗證時對）：
  rules 5963 vs 5965（−2）、stage2 4228 vs 4231（−3）、review 2205 vs 2206（−1，
  落在 101 校：27 列中 1 列無 review/schedule，系碼未知）、special 13230 vs 13236（−6）、
  tech groups 65=65、apcs 387=387。gate 總數來源（DB canonical 或重解析）在 repo 未明示，
  故 stage2 重建預期有兩種讀法：4228（gate）或 4176（4228−52 drift 修正）或 4231（DB）。
- 008432/009432：二階權重不完整（40%+20%／10%+90%），gate 未報錯，仍待人工核對。

## 子表來源與可重建性

關鍵事實：**子表原始資料不在 git**。`.gitignore` 排除 `data/raw/*`、`data/processed/*`；
115 detail HTML/meta 與 116 candidate JSON 只在桌面（D:\\落點）。repo 內只有計數、
gate 報告、dry-run 樣本（116-children-dryrun.json 僅 sample 列）。因此本環境無法產出
含真實 VALUES 的 SQL；已產出產生器 + template，於桌面跑產生器即得真實分批 SQL。

| 表 | 115 來源 | 116 來源 | 預期 115 | 預期 116 | 可重建 |
|---|---|---|---|---|---|
| screening_subject_rules | raw HTML 重解析→toDbRecords.subjects | candidate.subject_requirements | 5963（DB 5965） | 5798 | 桌面產生器 |
| second_stage_items | 同上 .secondStage | candidate.second_stage_items | 4228（DB 4231） | 4089 | 桌面產生器 |
| review_requirements | 同上 .review | candidate.review_items（1列/系） | 2205（DB 2206） | 2162 | 桌面產生器 |
| screening_sequences | 同上 .sequences | candidate over_quota+tie_breaking | 11789 | 11259+ | 桌面產生器 |
| apcs_requirements | 同上 .apcs | **不可**：candidate.apcs 實為甄試時程（parser 缺陷） | 387 | 0（維持） | 僅 115 |
| special_requirements | 同上 .special | candidate gender/offshore | 13230（DB 13236） | 213 | 桌面產生器 |
| tech_screening_groups/items | 同上 .techGroup | candidate.tech_screening | 65/170 | 60/148 | 桌面產生器 |
| admission_schedule | 同上 .schedule | candidate fee+5 日期 | 2205 | 2162 | 桌面產生器 |
| admission_notices | 同上 .notices | candidate.review_items（type=review_items，非官方備註） | 6662 | 2162 | 桌面產生器 |
| department_year_identity | DB 衍生 | DB 衍生 | 2206 | 2162 | **SQL 可直接貼** |
| classification_evidence | DB 衍生（stage2 後） | DB 衍生 | =stage2 | =stage2 | **SQL 可直接貼** |
| row_source_links | DB 衍生（需 official source_record） | 同左 | 2206 | 2162 | **SQL 可直接貼（有 guard）** |
| historical_field_completeness | OCR pipeline（111-114，非本任務） | — | — | — | 不在本任務重建 |

Join key：year + school_code + department_code + program_type='application'
（department_code 僅在校內唯一，UNIQUE(school_id, department_code)，故必帶 school_code）。
