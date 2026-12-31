# AI 稽核線2：sieve_standard_ocr 目視抽樣稽核（2026-12-31）

## 結論（先講）

**pending「clean」不 clean；accepted general 大量誤收。** 兩者正式欄位（排除 dept_name_ocr）至少一欄錯誤的列比例都約四成；accepted general 甚至更高（57%）。相對地，laneB/laneD 模板重 OCR 的 other/APCS accepted 正式欄明顯乾淨（10–15% 列有錯）。錯誤主型不是亂碼，而是**漏值**：mul/chk 真值被存成 null/`--`，以及 tiebreak_star 系統性假陽性（DB=`*`、原圖=`--`）。`dept_name_ocr` 錯誤率 30–85%，不可作正式系名（與既有設計一致，只能交叉驗證）。

flagged=0 只代表 review queue 清空，**不代表資料正確**：review 只修被 flag 的欄位，未 flag 的「clean」欄位從未被查，而漏值恰好不會觸發文法/值域 flag（`--`/null 本身合法）。

## 範圍與方法

- 對象：Neon `sieve_standard_ocr` 9,622 列（accepted 4,404／pending 5,215／rejected 3／flagged 0），唯讀 SELECT（`scripts/neon_exec.py`），未寫 DB。
- 先讀停止點整理與 `reports/P0-CHECKPOINT.md` OCR 段、laneA/B/D 報告確認欄位語意（other/APCS 雙層格、extra_fields、sieve 7–11）。
- 隨機分層抽樣 240 列（seed 字串 `audit2-20261231`，以 `md5(id||seed)` 排序）：
  - pending 120（111–114 各 30）
  - accepted general/hope/youth 60（各年 15）、other 40（各年 10）、APCS 20（各年 5）——other/APCS 刻意 oversample，accepted 總率以母體（general+hope+youth 2,703／other 1,481／APCS 220）加權。
  - rejected 3 列全查；另高風險定向 12 列（inferred code／quota≥100／mul≥10／double-height 等）只找問題、不併入錯誤率。
  - 合計目視 255 列。
- 每列以 `source_file`+`row_y0/row_y1` 對 repo `data/research/p610/tesseract-{111..114}/preprocessed/`（含 probe 目錄 4 列）原圖 PIL 裁切整列，放大拼 sheet，DB 值印在裁切上方逐格對照（code、gender、name、quota、chk×7、mul×7、sieve×6、tiebreak；other/APCS 另查 extra_fields 的 tech/apcs chk+mul、instrument、sieve_7_11）。
- 判定口徑：
  - **正式欄**＝除 dept_name_ocr 外全部欄位（含 extra_fields）；name 單獨統計。
  - sieve 等價格式不計錯：緊縮/展開（國數A自28 ↔ (國文+數學A+自然)28）、自↔自然縮寫、缺左括號，列為 minor（pending 6 格、accepted 1 格），不計入正式錯誤。
  - mul null 與原圖 `--` 視為等值；chk `--` 同。
  - 非盲檢：看得到 DB 值做 diff 判定，可能漏看細微數字混淆，錯誤率應視為**下限**。逐 sheet 判定紀錄保留於稽核工作檔（/tmp/audit2/notes.txt，255 列逐列）。

## 錯誤率估計（隨機樣本）

### 列級：至少一正式欄錯誤

| 層 | n | 有錯列 | 率 | Wilson 95% CI | 外推母體有錯列 |
|---|---:|---:|---:|---|---:|
| pending（全 general/hope/youth） | 120 | 47 | 39.2% | 30.9–48.1% | ≈2,043 / 5,215 |
| accepted general/hope/youth | 60 | 34 | 56.7% | 44.1–68.4% | ≈1,532 / 2,703 |
| accepted other | 40 | 4 | 10.0% | 4.0–23.1% | ≈148 / 1,481 |
| accepted APCS | 20 | 3 | 15.0% | 5.2–36.0% | ≈33 / 220 |
| accepted 加權 | — | — | 38.9% | — | ≈1,713 / 4,404 |

分年 pending 有錯列：111 年 13/30、112 年 13/30、113 年 9/30、114 年 12/30——各年都有，無單一年份問題。
accepted general 分年：111 年 10/15、112 年 5/15、113 年 9/15、114 年 10/15。

### 欄位級（正式欄錯誤格數）

| 欄位群 | pending（120列） | accepted（120列，oversample other/APCS） | 型態 |
|---|---:|---:|---|
| dept_code | 1 | 0 | pending id5411：012672←原圖 012072（0→6） |
| gender | 0 | 0 | 樣本幾乎全「無」，男/女僅 1 列（id6065 男，正確）；性別欄實際未被本抽樣有效檢驗 |
| quota | 2 | 0 | id2205：3←8；id3465：3←31（尾數漏讀） |
| chk×7 | 16（1.9%/格） | 15（全在 general） | 幾乎全為漏值：真值（多底標/後標/均標）存 `--` |
| mul×7 | 33（3.9%/格） | 25（general 約 23） | 主型漏值（null 代真值，含整列 mul 漏 3 欄）；少數假值/誤讀（見下） |
| sieve×6 | 11（1.5%/格） | 5 | 分數尾數漏/誤（自4←45、國文19←10、社5←55）、整格漏（id258 sieve_3 漏數學A6）、科目誤（id8316 國文+數學A←英文+數學A） |
| tiebreak_star | 9（7.5%/列） | 12（全 general，20%/general列） | **全為假陽性** DB=`*`、原圖=`--`，無一假陰性 |
| extra_fields | — | 3 | instrument 誤讀 2（哀著管←雙簧管、鋼到←鋼琴）、apcs_mul 觀念題 16←10（id9177） |
| 合計正式欄錯誤 | 72 格（0.60/列） | 60 格（其中 general 約 53 格、0.88/general列） | |

### dept_name_ocr（非正式欄，單獨看）

| 層 | 錯誤率 |
|---|---:|
| pending | 40/120 = 33.3% |
| accepted general | 23/60 = 38.3% |
| accepted other | 34/40 = 85.0%（音樂學系系統性誤作陸樂/痲樂/半樂/隔樂學等） |
| accepted APCS | 6/20 = 30.0% |

name_reocr（laneB）通常比 dept_name_ocr 好，但也有誤（類術學銷、言樂學系等），同樣不可直接當正式系名。

## 問題證據（代表列，DB←原圖）

嚴重度：高＝影響篩選邏輯/身分（code、chk、mul、sieve 分數、tiebreak）；中＝quota、extra；低＝name（已知非正式）。

| id | 狀態/年/區塊 | 證據 | 嚴重度 |
|---|---|---|---|
| 5411 | pending 113 general | dept_code 012672←012072 | 高（身分錯置） |
| 2205 | pending 111 general | quota 3←8；chk 4 欄均標全漏存 `--` | 高 |
| 2149 / 1170 | pending 111 | mul 整列漏 3 欄（6/8/3、10/6/4 存 null） | 高 |
| 484 | accepted 111 general | chk 國/英/數A 前標 3 欄全漏 | 高（誤收） |
| 1347 | accepted 111 general | chk_science 漏均標；mul 漏 5/8/3 | 高（誤收） |
| 9330 | accepted 114 general | chk_chinese 漏後標；mul 漏 12/8 | 高（誤收） |
| 6267 | accepted 113 general | mul_math_a 5←15、mul_combo 2.5←25（小數點誤置） | 高 |
| 4566 / 2541 | accepted general/APCS | mul_english 16←10（0→6 型） | 高 |
| 258 | accepted 111 general | sieve_3 整格漏（數學A6 存 `--`）；chk/mul_science 漏底標/4 | 高 |
| 73 | accepted 111 hope | sieve_2 國英數A自5←55；mul_combo 漏 3；tie 假陽性 | 高 |
| 8316 | accepted 114 APCS | sieve_2 (國文+數學A)17←(英文+數學A)17 | 高 |
| 9177 | accepted 113 APCS | extra apcs_mul 觀念題 16←10 | 中 |
| 6064 | 定向 accepted 113 other | sieve_1 國文2←9；tech_chk 錯位（創意表現漏底標、彩繪技法誤底標） | 高 |
| 8146 | 定向 accepted 114 general | chk_chinese 漏均標；mul 漏 3/3 | 高 |
| 3465 | pending 112 | quota 3←31 | 中 |
| 3681 / 9359 / 9337 | pending/accepted | mul 假值：7/8/8 存入原圖 `--` 欄 | 高（假倍率） |
| tiebreak 假陽性群 | pending 9 列、accepted general 12 列 | 例 id1658、4011、6393、6387、6635、9084、9234、8264、8992（pending）；id73、4027、4723、4484、7146、7115、5844、6469、6698、9230、9015、8501（accepted） | 高（超額篩選誤判） |

rejected 3 列（id4166、4223、4919）目視皆為表頭列，reject 正確；但 id4223 block_category/title 標 other/【音樂校系】、實為美術表頭，id4919 dept_code 001602 為 inferred 虛構碼——因已 rejected 且下游若確實排除 rejected 則無害，仍建議下游明確過濾並考慮刪除/隔離，避免誤用。

定向 12 列：正式欄有錯 3 列（id6588 tie 假陽性、6064、8146），name 錯 5 列；inferred code 樣本（id1477、4723、6319、7328、7909、7979、7983 等隨機+定向）目視 code 皆與原圖一致，quota≥100（101、106、107）皆正確——這兩類不是主要風險。

## 判讀

1. **pending clean 不是 clean**：39% 列正式欄有錯，主因 mul/chk 漏值。這類錯誤文法合法、低信心 soft_reasons 也未阻止入庫為「pending clean」；若下游把 pending 當可用資料，約 2,000 列帶錯。
2. **accepted 誤收集中在 general**：57% 列有錯，比 pending 更差。合理機制（推論）：accepted general 是原本被 flag 的較難列，review 只修 flag 欄，其餘欄位的漏值從未檢查；other/APCS 經 laneB 模板幾何重 OCR+laneD 目視，整列重做，故乾淨得多（10–15%）。
3. **tiebreak_star 不可信**：錯誤全為假陽性，accepted general 20%/列。母體 star 率 general 約 91.6–91.8%（pending/accepted 一致），other 僅 14.7%、APCS 31.8%——general 的 ink 形狀判定系統性偏向 `*`。下游超額篩選邏輯若用此欄，須先重判。
4. **mul/chk 漏值是最大宗**：兩狀態合計 mul 58 格、chk 31 格錯誤，絕大多數是真值→null/`--`。這會讓篩選倍率/檢定標準被低估為「無要求」，方向性偏差明確，不是隨機噪音。
5. 與既有宣稱對照：97.7%（26 列真值）與 laneB 99.65%（34 列）都是小樣本/特定區塊；本稽核 240 列隨機顯示 general 正式欄格錯誤率約 2.5%（pending）至 3.7%（accepted general），且列級錯誤率因每列 24 欄而放大到 39–57%。兩者不矛盾，但「flagged=0」不能解讀為資料品質達標。

## 建議（不執行，待裁決）

1. general（pending+accepted）整列重驗：比照 laneB 模板幾何對 chk/mul/tiebreak 做 ink 判定重跑（dash vs 真值 ink 高度分離已在 laneB 驗證），而非只查 flag 欄；或 AI 目視全量 contact sheet（9,622 列中 general 約 7,856 列）。
2. tiebreak_star 全量以 ink 形狀重判並與現值 diff，假陽性優先。
3. 在重驗完成前，下游（落點/篩選邏輯）應把 sieve_standard_ocr general 列標為未驗證，mul null/chk `--` 不得解讀為「無要求」——與紅線「null 不補 0」一致，應區分「實印 --」與「漏讀」。
4. dept_name_ocr 與 name_reocr 維持非正式，正式系名走同年 inventory（既有結論不變）；other 的 name 85% 錯誤尤其不可用。
5. rejected 3 列建議刪除或移入隔離表，避免 inferred 虛構碼（001602）被誤 join。

## 限制

- 非盲 diff 判定，細微數字誤讀可能漏看，錯誤率為下限；name 判定含括號/異體字等邊界，±1 列。
- gender 男/女、chk_listening 有值、sieve_4–6 有值等稀有型態在隨機樣本中出現太少，未能有效估計其錯誤率。
- extra_fields 只查顯示的 tech/apcs/instrument/sieve_7_11，未查 raw/provenance 欄位。
