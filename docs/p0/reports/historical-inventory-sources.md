# 同年度 inventory 來源盤點 111–114（線4，2026-12-30）

## 結論

**repo（origin/main 2c8fce8）內沒有 111–114 任一年的完整同年度官方系碼/系名清單。**
最接近的 p80 跨年對映，其 111–113 系名經實測為 115 名回填（見 §2.2），
正是線3b 證明的系統性誤植來源，不可作正式系名。正式系名只能以
「同年 OCR dept_code + 同年 OCR 系名證據 + 跨年對映 + 人工 review」自建（§3），
或另行取得 CAC 歷年 collegeList（repo 內政策記為 robots fail-closed，未取得）。

官方母體（p0l 盤點，CAC member_statistics 彙總）：111 未查證、112=2,229、
113=2,208、114=2,168、115=2,206。以下逐來源對照此母體。

## 1. 逐年可用性總表

| 年 | 官方母體 | 同年系碼清單（最佳） | 同年系名清單 | 可作正式系名？ |
|---|---|---|---|---|
| 111 | unknown | sieve TSV 2,115 碼（第三方，檔不在 repo） | 無（TSV emptyName=2,356/2,356） | 否 |
| 112 | 2,229 | sieve TSV 2,203 碼（第三方，檔不在 repo） | 無（emptyName=2,455/2,455） | 否 |
| 113 | 2,208 | sieve TSV 2,186 碼（第三方，檔不在 repo） | 無（emptyName=2,428/2,428） | 否 |
| 114 | 2,168 | UTW TSV 2,673 碼/118 校（第三方超集，檔不在 repo） | UTW 名 2,673（第三方） | 否（research_only，promotion forbidden） |

## 2. 候選來源逐項（git show 實測，scripts/inventory-sources-probe.py）

### 2.1 p5r sieve acquired（manifest/coverage only）
`data/research/p5r/acquired/{cac-111,cac-112,cac-113}-sieve-results/`、
`university-tw-114-results/`：僅 manifest+coverage，**TSV 本體不在 repo**。
111: 2,356 列/2,115 碼/multiVariant 26；112: 2,455/2,203/25；
113: 2,428/2,186/22；114 UTW: 2,674 列/2,673 碼、emptyName 0、emptyEnrollment 204。
tier 自標 `third_party (never official; promotion forbidden)`，來源
gsat.fingertipsuniverse.com。用途：系碼存在性交叉驗證（research 層），不可入正式表。
`sieve-111-115-matrix.json` 明載 motherPopulation unknown、無 verified collegeList。

### 2.2 p80 cross-year mapping（系名=115 回填，禁用）
`data/research/p80/cross-year-mapping-p80.json`：2,989 identities
（confirmed 2,245、unresolved 744）；逐年碼數與 sieve 完全相同
（111=2,115、112=2,203、113=2,186、114=2,673），即碼集合繼承自 §2.1。
系名實測（與 reports/dept-name-map.json 115 名比對）：

| 年 | named | 在 115 表內 | 名稱與 115 名完全相同 |
|---|---|---|---|
| 111 | 1,852 | 1,852（100%） | 1,769（95.5%） |
| 112 | 1,956 | 1,956（100%） | 1,870（95.6%） |
| 113 | 1,973 | 1,973（100%） | 1,886（95.6%） |
| 114 | 2,673 | 2,072 | 1,983（UTW 名，非回填） |

111–113 無一筆系名來自同年來源（TSV 本就無名），mappingBasis 為
`stable_code_and_name_across_years`——與線3b 的位移證據（694 列系名掛不同系碼）
直接衝突。此檔只能作對映假設清單，系名欄必須視為未驗證。

### 2.3 p85 identity / extracted（子集 + mapping 名）
`p85-dataset/historical_department_identity-*.json`：2,474 identities，
逐年 111=322、112=766、113=759、114=627（母體的 15–35%）；
departmentNameSource: mapping 2,448、ground_truth 6、none 20；
humanConfirmed 全 False。`p85-extracted-v4` 為其上游（256 圖、2,474 系、
nameCoverage 99.2% 皆 mapping 名）。p89-dataset 為同型新版（未逐欄比對）。
用途：部分系的 quota/gender 交叉驗證；系名不可用。

### 2.4 p610 normalized / tesseract（舊 OCR 衍生）
`normalized-{111,112,113}` 各 64 檔、`normalized-114` 67 檔 standardized.json；
`tesseract-{111..114}/ocr` 各 64 檔。抽樣：111/113/114 首檔 standardized 為
空陣列 `[]`，112 首檔 17 列（含 departmentCode/departmentName/research_only）。
`candidate-dataset-*.jsonl` 最新版僅 119 列（全 111、73 碼）。
全量聚合未做：partial clone 逐檔 promisor fetch 259 檔成本過高（>4 分鐘未完，
已中止）；且其系名為舊管線 OCR（幾何錯誤世代），即使聚合完整也不可作正式名。
用途：至多作 OCR 名的第二意見。

### 2.5 p10-official NCHU（單校、同年、有 provenance）
`p10-official/nchu-{111,112,113,114}.json`：48/49/…/51 列（114=51），
欄位含 departmentCode/departmentName/quota/applicants/outcome，附 sourceUrl/sha256，
但有 `codeDerived` 旗標（部分系碼為推導）。僅中興一校，覆蓋率約 2%。
用途：該校同年系名可作 review 證據（codeDerived 列除外）。

### 2.6 其餘（無系名清單）
- `p12-vision/inventory.json`：256 張圖 metadata（64/年），無系碼/系名。
- `p5r/history/{111..114}/{arbitration,gaps-vs-115}.json`：與 115 的碼差異計數
  （missingVs115 259/156/134/134、extraVs115 168/153/114/601），無系名。
- `historical-sources/*.md`：候選來源清單，historical_results 僅 1 筆 TEST。
- `acquisition/inventory.md`：114 年 3 校（001/002/008）盤點。
- `115-116-admission-rate-calculation.json`：僅 115（2,206）/116（2,162）。
- `p64-department-mapping`：NCHU 跨年對映提案，非全校清單。

## 3. 自建同年 inventory 方案（OCR + 對映 + review）

前提：OCR 全量 256 檔完成（約 12,200 列，線3b 外推），dept_code 為錨
（code/gender/quota 真值正確率 100%，見 checkpoint），系名 OCR 不可靠
（build-dept-name-map 註記約 76.9%）。

1. **同年碼集合**：逐年取 OCR dept_code 唯一集合（general+apcs+hope+youth；
   other 區塊共用碼另列），與 sieve 碼集合（§2.1，research 層）做存在性比對：
   OCR 有/sieve 無 → 疑誤讀或 sieve 缺漏，進 review；sieve 有/OCR 無 →
   疑漏列（other 區塊、折行列），回查原圖 interval。
2. **系名證據分級**（每列保留 name_source 與證據鏈，禁止覆寫）：
   - A 同年確認：OCR 名與跨年對映候選名 sim≥0.85 且對映唯一 → 採 OCR 名
     （同年字面），對映僅作佐證。
   - B 對映推定：OCR 名 garbled（sim<0.6）但序列位置+前後碼位移量一致
     （線3b 位移分布 +10/+20/+30 為主）且候選唯一 → 採候選名，
     標 `cross_year_aligned`，強制人工抽驗。
   - C 未決：候選不唯一/位移不一致/other 區塊 → 保留 OCR 名 + review queue，
     正式系名留 null（null ≠ 猜測）。
3. **跨年對映建立**：以 (school_code, 系名正規化) 為鍵串 111→112→113→114→115，
   允許碼位移；每校做序列對齊（碼序 vs 名序），插入點（公費/青年儲蓄/特殊組）
   顯式標記。114 另以 UTW 名（§2.1）作第二意見，衝突進 review。
4. **人工 review 規模估計**：以 partial 比例外推，分歧列約 57%×12,200≈7,000 列
   需分級處理；其中 B 級（sim≥0.85 他系命中）約 31%≈3,800 列可批次抽驗，
   C 級與 other 區塊（約 2,200 列）需逐列看原圖裁切。先做 A/B 自動分級，
   review 只看 C + B 抽驗失敗校。
5. **入庫形狀**：`department_identity(year, dept_code, dept_name, name_source,
   evidence jsonb, review_status)`，逐年獨立、永不以他年名覆寫；
   115 表僅作存在性交叉驗證（線3b 結論）。

## 4. 風險

- **碼重用/位移誤判**：插入點偵測錯誤會使整段 B 級名集體錯位一格；
  緩解：每校對齊後以 quota 連續性與 sieve 存在性做段級驗證，段級失敗整段降 C。
- **OCR 名 garble 假分歧**：sim<0.6 中混有純 OCR 錯誤（chk「標」型態），
  誤判為改名會製造假歷史；緩解：B/C 分級前先以 name strip 重 OCR 或原圖裁切確認。
- **other 區塊共用碼**：音樂/美術/體育列 dept_code 為子表共用碼、名稱欄為主修組別，
  不可套用一般對映；須獨立 identity 模型（block 隔離已在 staging 設計）。
- **第三方污染**：sieve/UTW 為 research_only、promotion forbidden；
  只能作存在性/第二意見，證據鏈須標 tier，正式名來源不得為第三方。
- **母體未知**：111 官方總數未查證、collegeList 未取得，完整率不可宣稱；
  只能報告「OCR 碼集合 vs sieve 碼集合」一致率。
