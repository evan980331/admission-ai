# OCR 後處理 partial 分析（線3b，2026-12-30）

- 快照：`ocr-out/full` 於 14:54 UTC 的 50 檔（111×37、113×4、114×9；112 尚未產出），
  複製至 `/tmp/ocr-partial-snapshot` 後跑後處理，避免與背景 OCR 競態；輸出 `ocr-out/post-partial/`。
  背景 OCR 未受干擾（後處理以 `nice -n 19` 執行，50 檔耗時約 6 分 20 秒，CPU 競爭下）。
- 本報告數字為修正後（§4 程式修正）重跑結果；修正前對照列於 §4。
- 未連 DB、未 push、未改 repo。

## 1. 總覽

| 年 | 檔 | 列 | general | hope | youth | apcs | other | review | review 率 | grammar-bad 欄位 |
|---|---|---|---|---|---|---|---|---|---|---|
| 111 | 37 | 1,573 | 1,226 | 8 | 12 | 33 | 294 | 733 | 46.6% | 898 |
| 113 | 4 | 198 | 186 | 0 | 2 | 10 | 0 | 47 | 23.7% | 42 |
| 114 | 9 | 473 | 394 | 8 | 0 | 10 | 61 | 175 | 37.0% | 219 |
| 合計 | 50 | 2,244 | 1,806 | 16 | 14 | 53 | 355 | 955 | 42.6% | 1,159 |

- block 分布：general 80.5%、other 15.8%（音樂約 291 含標題誤讀「童樂」33、美術 40、體育 24）、
  apcs 2.4%、hope 0.7%（僅 001 校）、youth_savings 0.6%、unknown 0（表頭列剔除後）。
- 標題偵測：205 張子表（general 116、other 55、apcs 34），evidence 以 title_ocr 2,225 列為主，
  name_override 30 列（hope/youth）。標題誤讀（一般校人系、A和PCS、ACS、童樂）全數靠容錯規則正確分類。
- **youth_savings 首次有實例**：14 列（111×12、113×2），全部在【一般校系】表內以名稱
  「(青年儲蓄帳戶組)」出現，**無獨立子表**；name override 規則驗證有效。hope 同理（001 校表內 16 列）。
- dept_code：缺失 3、序列推論 19、前綴不符 4（005282/005382 應屬 009 校、061712 應為 001712 等），皆已標記未自動修正。

## 2. Review queue 原因分布（955 列，原因可重疊）

| 原因 | 次數 | 說明 |
|---|---|---|
| grammar | 1,159 欄位 | 見 §3 |
| sieve_sequence_gap | 364 | other 約 315、general 約 46；多為 other 模板錯位，general 內多伴隨 grammar |
| block_other_template_differs | 355 | other 全數（設計如此） |
| quota_invalid | 185 | other 約 155、apcs 26、general 約 4 |
| gender_invalid | 161 | general 約 84、other 52、apcs 27；general 內集中於整檔失效（見 §5） |
| mul_implausible（新） | 133 欄位 | 倍率 >15，other 約 92、apcs 27、general 14 |
| block_apcs_columns_differ | 53 | apcs 全數（設計如此） |
| dept_code_inferred / missing / prefix | 19 / 3 / 4 | |
| quota_implausible（新） | 3 | 1006、1206×2（114 年 005 校） |
| duplicate_key | 2 | 113_016 016052 兩列不同系名（數學系數學科學組／光電科學與工程學系），疑 code 誤讀 |

- general 列 review 率約 29.6%（修正中間值 539/1,809）；其中僅 grammar 一因者約 370 列、僅 gender_invalid 約 65 列。
- other+apcs 共 408 列（18.2%）依設計全數進 review；全量 review 規模主要由這兩類 + 111 年 grammar 決定。
- soft 標記：low_conf 3,032 次、snap_dash_misread（新）484 次、double_height_row 218 列、row_recovered 22 列。

## 3. 文法不合欄位（1,159）

| 欄位群 | 數 | 主要型態 |
|---|---|---|
| sieve_1 / sieve_2 | 276 / 386 | other 模板垃圾（`+英文6`、`03`、`8422-`）、general 折行截斷（`文+自然26`、`英文` 無數字、`國`） |
| sieve_3–6 | 106+25+19+34=184→修正後約 143 | 截斷與 other 錯位 |
| chk ×6 | 255 | 幾乎全為單字「標」（首字頂/前/均/後/底漏讀），general 209、other 37、apcs 9 |
| mul ×7 | 52 | `-10`/`1-10`/`1-1` 型 dash+數字（apcs/other 為主），不可 snap 猜值 |

- chk「標」：ink_w 31–37px（單字寬）、conf 0，首字確實未被 OCR 讀到，非後處理可修；
  須 pipeline 對 chk 欄位裁切重 OCR 或人工 review。111 general 131 欄、114 general 72 欄，比例相近，非單一年份問題。
- general sieve_1 不合 168 欄為最大宗：多為雙倍高折行列的組合截斷（`文+自然26` 缺「國」、
  `(學A+自然)24` 缺「數」），與 double_height_row 221 列高度相關；後處理放寬文法只能救縮寫型（已救 112 欄），
  截斷型不可猜補。

## 4. 本次程式修正（已在 partial 快照驗證）

| 修正 | 檔案 | 效果（50 檔快照） |
|---|---|---|
| sieve `1`/`1-`/`-1` → `--` snap（`--` 誤讀，尾段欄位為主） | `normalize-validate.py` | 救 409 欄 grammar；soft 標記 `snap_dash_misread`，raw 保留；若實為遺失科目的真篩選，sequence_gap 仍送 review |
| mul `.`/`1-`/`-.` → `--` snap | `normalize-validate.py` | 救 75 欄；`-10`/`1-10` 不 snap（可能為真倍率+欄位滲漏，猜值即造假） |
| sieve 文法加單字縮寫 token（國/英/數/社/自、`英[社自]`、`國[社自]`） | `ocr-postprocess.py` | 救 112 欄（`(國文+英)18`、`英自19`、`國社15` 型） |
| 表頭列剔除：code null + 名稱 `^校.名`（校系名稱誤抓為資料列） | `ocr-postprocess.py` | 剔除 18 列（重複頁首表頭），quality-report 計數 `dropped_header_rows` |
| `mul_implausible`（>15）/`quota_implausible`（>300）hard review | `ocr-postprocess.py` | 新增標記 134+3 欄；值與 raw 保留不刪。partial 合法 quota 最大 159，與 1006 間有明顯斷層 |
| quality-report 新增 per-file gender/quota invalid 與 >30% 整檔警告 | `ocr-postprocess.py` | 抓出 5 檔整欄失效（§5） |
| SQL schema：mul `numeric(4,1)`→`(8,1)`、quota `smallint`→`integer` | `gen-ocr-sql.py` | partial 有 62 欄 mul >999.9（3015 型模板滲漏），原 schema 入庫會整批 abort；改後以 flagged 值載入 |

修正前後（同 50 檔快照）：列 2,262 → 2,244（剔除表頭 18）；review 1,216（53.8%）→ 955（42.6%）；
grammar-bad 1,766 → 1,159 欄；sieve_sequence_gap 513 → 364；unknown block 7 → 0。

## 5. 全量完成後需注意的系統性問題

1. **整檔欄位失效（layout variant）**：111_008 gender 40/41 列 null、111_031 gender 35/38、111_032 gender 29/54、
   111_022 gender 17/38 + quota 15/38、111_033 quota 17/44。gender ink 量與正常列相同（median 85），
   是欄位位置/版式差異而非空白欄；pipeline 層問題，後處理只能標記。全量跑完先看 quality-report.md
   的 >30% 警告清單，逐檔確認是否同一版式家族，必要時對該版式重跑 pipeline（非後處理可救）。
2. **111 年品質明顯差於 113/114**：review 率 46.6% vs 23.7%/37.0%，grammar-bad 898 欄佔全體 77%。
   全量 112 年（未產出）品質未知；逐年比較時 111 的高 review 屬已知型態，不應誤判管線崩壞，
   但 112 若接近 111 水準需查版式。
3. **other/apcs 欄位語意不同**：355+53 列以一般 25 欄模板解析，sieve/mul/quota 大量垃圾值
   （mul 3015/1510/110 型滲漏全在此二類）。入正式表前須另建音樂/美術/體育/APCS 專用欄位映射，
   不可直接沿用 structured 的 chk/mul/sieve 語意；staging 表以 block_category 隔離是正確的。
4. **chk「標」255 欄 + general sieve 截斷 275 欄**：後處理不可修，需 pipeline 裁切重 OCR 或人工。
   全量外推約 chk「標」1,300 欄、general sieve 不合約 1,400 欄，人工 review 前應先評估重 OCR 成本效益。
5. **系碼位移使 115 系名回填系統性誤植**：見 `reports/name-backfill-check.md`（命中率 97.1% 但
   57% 命中列系名分歧、694 列系名掛在不同系碼）。正式系名必須同年度 inventory，不可用 115 表回填歷史列。
6. **後處理耗時**：50 檔約 6 分 20 秒（nice 19 + OCR 競爭）；256 檔外推約 32 分鐘（競爭下），
   OCR 全量完成後無競爭應明顯縮短。segment_tables 的 PNG 解碼與標題 OCR 為主要成本，無快取；
   若需反覆重跑後處理，建議加標題 OCR 快取（png+title bbox 為鍵）。
7. **duplicate_key 與 code 推論**：partial 僅 2 列 duplicate、19 列推論；全量後以官方 inventory
   存在性驗證收尾，推論碼不得直接入正式表。

## 6. 全量規模外推（256 檔）

- 列數：以逐年 rows/file 外推（111:42.6、113:49.5、114:52.7，112 以 46 估）≈ **12,200 列**（區間 11,500–12,700）。
- review queue：以逐年 review 率加權 ≈ 36% ≈ **4,400 列**，其中 other+apcs 依設計全數約 2,200 列。
- structured.jsonl ≈ 6.0 KB/列 → 約 73 MB；SQL 約 5.3 KB/列 → 約 65 MB、500 列/批約 25 批（見 §7 驗證）。

## 7. SQL 試產驗證（partial structured，未連 DB）

- 指令：`python3 scripts/gen-ocr-sql.py ocr-out/post-partial/structured.jsonl --out-dir sql/ocr-partial-test`
  → `00_schema.sql`（3,189 B）+ 5 批 INSERT（500/500/500/500/244 列），
  檔案大小 2,723,375 / 2,629,657 / 2,558,298 / 2,754,736 / 1,283,900 B，合計 11,949,966 B（5,325 B/列，主因 raw_fields jsonb）。
- 驗證程式 `scripts/validate-ocr-sql.py`（新）：schema 49 欄、insert 47 欄全屬 schema、
  每批 tuple 數與列數一致、tuple arity=47、引號/括號平衡、jsonb literal 可 parse、
  ON CONFLICT 子句完整、structured 唯一鍵重複 0、型別範圍（char(3)/char(6)/numeric(8,1)）無溢位 → **PASS（結構檢查）**。
- **pglast 不可用**（環境未安裝，sqlglot/sqlparse/psql 亦無），故無 PostgreSQL 文法層級證明；
  入庫前仍須在測試 DB 試跑 `00_schema.sql` + 第一批（或安裝 pglast 後重跑 validator，會自動啟用文法檢查）。
- 全量外推：約 12,200 列 → 約 25 批、約 65 MB SQL。單批 2.6 MB 對 psql 載入無壓力；
  若在意 raw_fields 體積，可考慮 staging 只存 confidences + 來源定位、raw 留在 structured.jsonl 歸檔。
