# deep-lane1：sieve 未驗證格 AI 逐格目視確認（2026-12-31）

## 結論

- AI 目視確認 **9,691 格**（原圖裁切逐格判斷），發現錯誤 **241 格**待修正（SQL 已產、未執行，coordinator 統一執行）。
- 任務範圍 8,965 格全數覆蓋且超集：sieve 目視 5,732（lane3 殘餘 5,612 之超集，含 120 格程式層重查）、code 3,292（殘餘 3,244＋抽樣外 48）、instrument 78、碎片列 109 格（056 之 20 列＋id7420）、程式確認層抽樣重查 480。
- 修正 241 格：sieve 201（3.51%）、code 7（0.21%）、碎片 33。instrument 修正 0（78 格全真空，NULL 正確）。
- 程式確認層抽樣重查推翻 0/480，殘餘錯誤率估計 <0.63%（95% 上界，rule of three）。

## 口徑更正

- 任務書「碎片 26」應為筆誤：lane3 全表覆蓋表碎片合計 31 格（chk 5＋mul 16＋chk_listening 1＋bot_chk 4＋bot_mul 5），8,965＝5,612＋3,244＋78＋31。本線以原圖列裁切複核 056 general 20 列＋id7420 共 109 格，涵蓋該 31 格且超出——發現的 33 格修正中有部分不在 lane3 未驗證清單內（幾何串列使 hash/kNN 標籤同錯）。
- sieve 殘餘精確子集無法由證據檔完全重建（lane3 kNN 篩選不可精確複製），故目視超集 5,732 格（repairC 未驗證 11,170 − lane3 AI 目視集 1,314 − kNN-agree 4,449 ＋重疊 325），確保殘餘 5,612 全含。

## 方法（AI 目視，程式僅輔助）

使用者硬性要求：每格確認須 AI 實際目視原圖裁切逐格判斷，程式只能抓取/裁切/量化/入庫。

- 程式輔助範圍（不定值）：由 PNG 原圖依 geometry 座標裁切每格、依 DB 現值排序分組、拼成 sheet（每格標 DB 現值紅字＋id 藍字，240 格/張）、manifest 量化、SQL 產出與 guard 驗證。
- AI 判斷：逐張 sheet 逐格讀裁切字形與 DB 現值比對；同值相鄰排列輔助 outlier 辨識，但每格均實際目視。記法差異（原圖縮寫「國數A10」vs DB 展開「(國文+數學A)10」）語意一致不計錯；漏字（國9→國文9、國社39→國英社39）、錯科（國文15→國英15）、漏首位（主修7→主修79、(國文+英文+社會)1→41）計錯並修正為原圖印字。
- 先前程式代替判斷部分之標明與重查：本線前期曾跑模板 kNN、tesseract OCR、peer 距離作為分層工具，**未**以其結果定值或計入確認；依新要求全數改 AI 目視。lane3 之 kNN-agree 層（程式確認）與 repairC digit_comp code 層各隨機抽 240 格 AI 目視重查，推翻 0/480。
- 每批判斷紀錄：`reports/deep-lane1-evidence/ai-visual-verdicts.jsonl`（42 批：sheet 名、格數、錯誤格 idx/id/field/DB 值/目視讀值）；格位對照 `sieve-manifest.json`、`code-manifest.json`、抽樣 manifest。Sheet 圖檔原在 /tmp 已被系統清除，可由 `scripts/deep-lane1-sheets.py`＋`scripts/deep-lane1-sample.py` 依 manifest 決定性重產。

## 量化

| 池 | AI 目視格數 | 錯誤格數 | 錯誤率 |
|---|---|---|---|
| sieve（殘餘超集） | 5,732 | 201 | 3.51% |
| code（dept_code） | 3,292 | 7（＋表頭列 id4919 維持 rejected，不修正） | 0.21% |
| instrument | 78 | 0 | 0% |
| 碎片列（056 20 列＋7420） | 109 | 33 | —（列級串列錯誤） |
| 程式層抽樣重查（sieve kNN-agree 240＋code digit_comp 240） | 480 | 0 推翻 | 0% |
| 合計 | 9,691 | 241 修正 | |

sieve 錯誤欄位分布：sieve_1 145、sieve_2 35、sieve_3 16、sieve_4 4、sieve_5 1。
主要錯誤型態：漏「英」字（國社XX→國英社XX、國自XX→國英自XX）、漏「文」（國9→國文9、英12→英文12）、漏首位數字（主修/組合值）、錯科（國文→國英）、數字誤讀（16→10、29→25、53→55）。
code 錯誤：0/9 混淆為主（004002→004092、019612→019012、032002→032092 等 7 格）。

## 驗收與殘餘錯誤率

- 目視池本身即全量確認，殘餘風險為 AI 目視漏檢。程式層抽樣 480 格推翻 0，估該層殘餘錯誤率 <0.63%（95% 上界）。
- 疑義格放大複核 1 格（sieve-013 idx138 國英11 放大確認 DB 正確，已自錯誤清單移除）。
- 未目視部分：lane3 AI 目視集 1,314 格（前線已目視）、kNN-agree 層其餘約 3,884 格（抽樣驗收如上）、repairC 已驗證層（抽樣驗收如上）。不宣稱全表 259,821 格已驗。

## Pending／保留

- id4919、id4166 表頭列維持 rejected（目視確認為「校系代碼」表頭，非資料列）。
- mul「25」字形（DB 2.5，lane3 保留 9 格）維持不改，本線未推翻。
- instrument 78 格真空不回填（系名含樂器名亦不猜值，null 不補）。
- 記法差異（縮寫 vs 展開）不批量正規化，待 parser 層決定。

## SQL

- `sql/deep-lane1/deep-lane1-corrections.sql`：單一 transaction，241 組 INSERT audit＋UPDATE，before guard（null 用 IS NOT DISTINCT FROM），audit 表 `sieve_standard_ocr_deep_lane1_audit`（id/field/before/after/method）。
- 執行前唯讀 SELECT 驗證：241 格 before 值與 DB 現值全數吻合（6 格 numeric 格式 1 vs 1.0 之差，guard 以 numeric 比較無礙）。
- pglast 語法驗證通過（485 statements，241 UPDATE）。**未執行寫入**，待 coordinator。
- 限制：mul_*_raw、confidences 等衍生欄未同步（同 repairC/lane3）；dept_code 修正後 dept_name_ref 對照可能需重算（7 格，coordinator 注意）。
- 修正清單：`reports/deep-lane1-evidence/corrections-all.json`（241 格）。

## 證據檔

- `reports/deep-lane1-evidence/ai-visual-verdicts.jsonl` — 42 批 AI 判斷紀錄
- `reports/deep-lane1-evidence/{sieve,code,sample-sieve-prog,sample-code-prog}-manifest.json` — sheet 格位對照（idx/id/field/DB 值）
- `reports/deep-lane1-evidence/corrections-{all,sieve,code,frag}.json` — 修正清單
- `scripts/deep-lane1-sheets.py`、`scripts/deep-lane1-sample.py`、`scripts/deep-lane1-sql.py` — 裁切/抽樣/SQL 產出（程式僅輔助）
