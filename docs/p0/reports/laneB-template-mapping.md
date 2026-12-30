# 線B other/apcs 專用模板映射（2026-12-31）

- 輸入：stage4 `pending_template` 1,701 列（`ocr-out/post/stage4-adjudication.jsonl`）
  ＋ `structured.jsonl` ＋ 原圖 `png/`。
- 程式：`scripts/laneB-prepare.py`（幾何擬合＋欄位條＋ink/bitmap）、
  `scripts/laneB-ocr.mjs`（tesseract.js 雙 PSM pass）、
  `scripts/laneB-parse.py`（組裝/驗證/裁決）、`scripts/gen-laneB-sql.py`。
- 產物：`ocr-out/post/laneB-results.jsonl`（逐列映射＋decision＋reasons）、
  `sql/laneB-writeback.sql`（草案，未執行）、本報告。
- 原則：程式優先、不猜值。雙 OCR pass 一致（或模板比對一致）且文法/值域
  通過才 accept；其餘保留 pending 並附原因。未寫 DB、未 commit/push。

## 1. 模板結構（原圖目視＋幾何量測）

`pending_template` 組成：音樂 1,100（other 1,098＋unknown 2）、
美術 263（259＋4）、體育 118、APCS 220，合計 1,701。
（other 1,476 列中 1 列為 stage4 `reject_header` 音樂表頭誤抓，不在此列；
體育含 4 列標題 OCR garbled 者，目視確認為【體育校系】：
112_039 039082、112/113_113 113072、114_056 056212 舞蹈學系。）

四種模板共同結構：`chk`/`mul` 為**雙層格**——上層學測科目、下層術科/APCS
項目；篩選順序欄音樂/美術/體育有 **11 欄**、APCS 6 欄。

| 模板 | 總欄數 | chk 欄（上/下） | mul 欄（上/下） | sieve | 其他 |
|---|---:|---|---|---:|---|
| 音樂 | 30 | 6：國/主修、英/副修、數A/樂理、數B/視唱、社/聽寫、自/英聽 | 7：同上（自下層空白）＋學測科目組合 | 11 | 多「主修樂器」欄（quota 後） |
| 美術 | 29 | 6：國/素描、英/彩繪技法、數A/創意表現、數B/水墨書畫、社/美術鑑賞、自/英聽 | 7：同上＋組合 | 11 | — |
| 體育 | 29 | 6：國/體育百分等級、英/（空）、數A/（空）、數B/（空）、社/（空）、自/英聽 | 7：同上＋組合 | 11 | — |
| APCS | 25 | 7：國英數A數B社自（下層合併：APCS觀念題跨國英數A、APCS實作題跨數B社自）、英聽（單層） | 7：同上合併＋組合（單層） | 6 | 111 版欄寬不同（見下） |

與 general 25 欄的差異（即 raw_fields 不可沿用的原因）：

- 欄寬/位置不同：美術/體育 chk 欄寬 79px（general 40px）、sieve 97px
  （general 116px）、表寬 2,826px（general 2,006px）；音樂 chk 40px 但
  起點右移約 115px（主修樂器欄），sieve 起點 1,392px。general 欄位條
  切在真實格子中間，chk/mul/sieve 值多為滲漏碎片，不可映射，須以正確
  幾何重 OCR（本線做法）。code/gender/name/quota 位置大致相同。
- 語意不同：chk/mul 下層（術科檢定/倍率、APCS 等級/倍率）、sieve
  7–11、主修樂器，無 general 對應欄位 → 存 `extra_fields` JSONB。
- 語意相同、可映射 general 欄位：dept_code、gender、quota、
  chk/mul **上層**（學測科目檢定/倍率）、chk_listening（chk 最後欄下層；
  APCS 為 chk6 單層）、mul_combo、sieve_1–6（篩選順序，值可含術科
  token，如 `主修84.67`、`(素描+彩繪技法)48`）、tiebreak_star。
- 111 年版式：音樂/美術/體育欄位整體 +2px；APCS 111 欄寬不同
  （chk 區塊 608–917、sieve 起點 1,225，112–114 為 615–910/1,206），
  另建 111 APCS 模板。擬合採模板 scale＋dx 搜尋（表頭區 dark fraction）。
- sieve 順序一可為 `--` 而順序二有值（美術實印型態，抽樣目視確認），
  不視為 sequence gap 錯誤，僅記錄 `extra_fields.sieve_sequence_gap`。
- sieve_7–11 全量皆 `--`（0 個非 dash 值）：欄位存在但 111–114 未使用。

unknown 6 列判定（113/114_028，`segment_tables` 未偵測到表頭故 no_table）：
028012 音樂與影像跨域學士學位學程＝【音樂校系】（主修樂器空白）、
028022 劇場設計學系、028032 新媒體藝術學系＝【美術校系】，兩年相同。
SQL 草案對此 6 列一併修正 `block_category='other'`、標題與
`block_evidence='visual_laneB'`。

## 2. 解析方法

1. 幾何：依 subtype 模板欄位 x 座標擬合（scale 0.994–1.012、dx −5..6），
   411 個表群組。去除格線與殘留直線（dx 差 1px 的直線條會破壞
   tesseract 行分割，實測 sieve/gender 整欄漏讀）。
2. ink 判定 dash/空白：子格 ink 高度 h≤3 為 `--`、h≥11 為真值、
   n=0 為合併/空白格（APCS 下層合併、mul 自然下層等），分離乾淨
   （原型量測 dash h=1、真值 h≥11）。全 dash 欄位條跳過 OCR。
   tiebreak 以 ink 判定（`*` h≈6、n≈20–29；`--` h=1）。
3. OCR：欄位條 3x 放大，chk/mul/sieve 雙 pass（PSM6＋PSM11，實測
   PSM6 漏 mul 下層、PSM11 漏 chk 下層/單字），白名單含術科 token；
   chk5/chk6（英聽）PSM6 改 eng `ABC-`（chi_tra 讀不到 C，實測）。
   共 6,355 條次。
4. 模板比對（bitmap 最近鄰，原型取自同字體已知值）：
   gender（原型 general 已知 gender；美術/體育 gender OCR 全漏，
   模板距離 無中位數 8、margin 中位數 173）、chk 等級/英聽
   （原型 general 已知 chk；111 音樂 chk 首字漏讀「標」靠此修復）、
   數字（原型校系代碼數字；mul/quota/APCS 檢定 fallback 與 OCR
   一致性檢查，312 欄以模板定值、203 列）。
5. 確定性 token 修復（封閉詞彙）：`A8觀念題→APCS觀念題`、
   `美術鑑實→美術鑑賞`、`墨水書畫/水書畫→水墨書畫`、`術鑑賞→美術鑑賞`、
   `體育百分等→體育百分等級`、`APCS作題→APCS實作題`、
   sieve 小數點誤讀 `主修81-89→主修81.89`、缺右括號補 `)` 等。
6. 文法/值域：chk 等級封閉集、英聽 A/B/C、APCS 檢定 1–5、
   mul 0<值≤30（35 為 3.5 小數點漏讀，抽樣目視確認後收緊）、
   sieve token 文法＋分數上限（學測 ≤15/科、術科 ≤100/項、APCS ≤5/項）。

## 3. 結果

| subtype | 列數 | accept_mapped | pending | accept 率 |
|---|---:|---:|---:|---:|
| 音樂 | 1,100 | 1,025 | 75 | 93.2% |
| 美術 | 263 | 202 | 61 | 76.8% |
| 體育 | 118 | 84 | 34 | 71.2% |
| APCS | 220 | 144 | 76 | 65.5% |
| 合計 | 1,701 | 1,455 | 246 | 85.5% |

逐年 accept/pending：111=339/107、112=397/37、113=373/49、114=346/53
（111 APCS 僅 14/47 accept，為 pending 最大宗；111 版式字體/欄寬差異）。
unknown 6 列：4 accept、2 pending（113_028022 mul OCR 與模板不一致
`2vs9/16vs10`，模板值經原圖目視為真 9/10，但規則不自動採模板覆寫
OCR 一致值，保留 pending 附原因；114_028022 sieve2 分數 16 超值域）。
dept_code 以數字模板補回 6 列（前綴與校碼一致才採）。
gender 分布：無 1,670、女 20、男 10、未判 1。
主修樂器非空 1,022/1,100 列（其餘為中國音樂學系等無主修樂器列，實印空白）。

pending 246 列原因（欄次，可重疊）：sieve 未讀/低信心/雙 pass 不一致
約 190 欄（主因 sieve 換行格分數在第二行漏讀，如
`(國文+英文)11` 只讀到第一行；111 音樂最嚴重）、
mul OCR 與模板不一致 31 欄、dept_code 缺失 13＋前綴不符 3、
quota 未讀 5、其餘 chk/mul 未讀約 20 欄。
pending 列的已解析欄位仍完整輸出於 results 的 fields/extra_fields，
僅 decision 標 pending，SQL 不寫 general 欄位。

## 4. 抽樣目視驗證（seed 42，分層隨機 34 列 accept）

音樂 12、美術 8、體育 6、APCS 8 列，逐列裁切原圖對照全部欄位。

- 正式欄位（gender/quota/chk×7/mul×7/術科或 APCS chk+mul/sieve/tiebreak）
  共 1,156 欄，錯誤 4 欄，**欄位正確率 99.65%**；整列全對 30/34（88.2%）。
- 4 個錯誤：音樂 tech_mul 主修 16（真值 10，0→6）、音樂 sieve
  `主修76.3`（真值 76.5）、音樂 sieve `國8`（真值 `國文8`，token 截斷
  仍通過文法）、體育 mul_combo 35（真值 3.5；已以 mul≤30 值域收緊，
  該列現為 pending，3 列同型一併轉 pending）。
- 主修樂器 1 欄 garbled（`單簧管（薩管）` 誤讀），name_reocr 誤讀常見；
  兩者皆非正式欄位（name 正式值應以 dept_code 回填），僅存 extra_fields
  供參，不回寫 `dept_name_ocr`。
- 驗證中發現並修正：英聽 C 模板比對會誤判 B（目視抓到，改 eng OCR
  後正確）、mul_combo 35 值域、sieve sequence gap 為實印型態。

## 5. 回寫 SQL 草案與 schema 關係

- `sql/laneB-writeback.sql`（2.30 MB）：BEGIN；ALTER 加
  `extra_fields jsonb`、`laneB_decision text`、`laneB_adjudication jsonb`、
  `laneB_at timestamptz`（皆 IF NOT EXISTS）；1,701 支 UPDATE 以
  `(academic_year, school_code, source_file, row_y0)` 定位且守衛
  `review_status='flagged'`；accept 1,455 列寫 general 語意欄位＋
  extra_fields 並轉 `accepted`；pending 246 列只寫 laneB 裁決＋
  extra_fields、維持 `flagged`、general 欄位不動；unknown 6 列修正
  block_category/title。末尾驗證 SELECT 後 COMMIT。
- pglast 真文法驗證 PASS：1,705 statements（UpdateStmt 1,701、
  AlterTableStmt 1、TransactionStmt 2、SelectStmt 1），
  `PYTHONPATH=~/workspace/admission-ai-p0-work/pylibs`。
- 前置條件：ocr-full insert 已載入且此 1,701 列為 flagged（stage4 草案
  對 pending_template 維持 flagged，兩草案執行順序不拘，守衛防重複套用）。
  coordinator 執行前應先在測試 branch 試跑並核對驗證 SELECT 計數。
- extra_fields 結構：`tech_chk/tech_mul/tech_mul_raw`（術科項目→值）、
  `apcs_chk/apcs_mul`（觀念題/實作題）、`sieve_7_11`、`instrument`、
  `name_reocr`、`gender_template`、`numeric_template_used`、
  `dept_code_template`、`sieve_sequence_gap`。後續正式表整合時，
  tech/apcs 項目可對應 `tech_screening_items`/`apcs_requirements`
  子表（position/subject/requirement/multiplier），本草案不直接寫子表。

## 6. 狀態

- 完成：四模板結構量測與映射表、1,701 列專用解析（accept 1,455 /
  pending 246）、unknown 6 列判定、34 列抽樣目視驗證（欄位正確率
  99.65%）、results JSONL、回寫 SQL 草案＋pglast 驗證。
- 部分：pending 246 列主因 sieve 換行分數漏讀（111 最嚴重）與
  OCR/模板不一致，需 sieve 格裁切重 OCR 或人工看原圖；原因與
  已解析欄位皆已附於 results，不猜值。
- 未修改 DB、未 commit/push。中間產物（欄位條/OCR 結果）在
  `laneB-work/`，可由三支 laneB 腳本重現。
