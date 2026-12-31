# 殘留修復線3：sieve 未驗證格 + 全表深度盤查報告

日期：2026-12-31。範圍：`sieve_standard_ocr` 111–114，repairC 抽取 259,821 格（256 PNG）。
DB 未寫入、git 未 commit。產出修正 SQL 草案 `sql/residual-lane3-sieve.sql`（pglast 語法驗證通過，19 statements，單一 transaction，before guard + audit 表），由 coordinator 審核後執行。
前提：repairC.sql 已執行（repairC-exec.log 324 statements），本草案 before 值為 post-repairC 值。

## 結論

- 新發現修正 **207 格**：sieve 166、quota 19、mul 18、bot_mul 3、chk_listening 1。全部經 AI 目視 bitmap/原圖定版，before 保留於 audit。
- sieve 未驗證 11,170 格：已確認 5,558 格（49.8%），剩餘 5,612 格（50.2%）保留 DB 值、未驗證，誠實標示於下。
- 全表 259,821 格逐格分層確認狀態見「全表覆蓋量化」；未確認殘餘集中在 sieve 5,612 + code 3,244 + instrument 空值 78 + 其他池碎片 26 格。
- 驗收抽樣（原圖列裁切 64 列、quota+sieve 178 格）：修正前殘餘錯誤 2 格（sieve 格錯誤率 2/114=1.8%、列錯誤率 2/64=3.1%），<5% 目標達成；2 格已納入修正，樣本內修正後 0 錯誤。

## 方法

沿用 repairC：bitmap hash 分組 → AI 逐 hash 目視定版（bitmap 放大、不標標籤）→ 預測傳播。新增三種批次手段：

1. **模板 kNN**：以 repairC 已驗證 sieve hash（761 個）為原型，XOR 距離比對未驗證 hash。留一法驗證：d≤20 時準確率 98.0%（614 hash）、d≤20 且 margin≥20 時 99.2%。d≤20 且與 DB 不一致的 65 個 hash 全數 AI 目視定版（其中多數為 DB 爛讀：國文16→10、國文19→10、國文2→9、英文1→11、社會19→10 等；kNN 亦有錯，如國文15 被判 13，定版覆蓋）。
2. **領域規則掃描**：單科級分 >15、三位數垃圾值（如 `(國文+英)2017`、`國文106`、`數學810`）全數 AI 定版 82 個 hash。注意 `國英16` 為合法組合，DB 誤讀 `國文16` 者共 7 格已修正；音樂 `(副修+樂理+視唱+聽寫)263.28` 型為合法術科組合，逐格核對無誤。
3. **DB 值分組列掃描**：殘留格按 DB 值分組，每列 8 格同值目視找 outlier，共 20 張 sheet、960 格（前 120 個高頻值），發現 11 格 outlier（自然5→6、國文5→15、國文7→國英7、(國文+英文)26→20、數學A3→5、國社19→國英社19、英文1→15 ×4、國社10←國社16）。outlier 率 11/960=1.1%。
4. 定版 verdict 回填原型庫後第二輪 kNN 吸收，再定版分歧 26 個 hash。
5. **全表擴大**：閉集池（chk/mul/gender/listening/bot/instrument/quota）做 hash 層 kNN 交叉檢查，與多數決不一致的 134 個 hash 全數 AI 定版；各池剩餘 unverified hash 335 個全數 AI 定版（chk 25、mul 111、quota 83、bot_chk 96、bot_mul 13、listening 6、gender 3、tiebreak 3）。code 池隨機抽樣 96 格（unverified 48 + 已驗證 48）AI 目視全對（96/96），且 code 前綴與 school_code 全表一致、9,194/9,620 在 115 官方清單內。

## sieve 未驗證 11,170 格覆蓋

| 確認方式 | 格數 | 說明 |
|---|---|---|
| AI 目視定版（hash/分組/驗收） | 1,328 | 含修正格 |
| 模板 kNN d≤20（與 AI 重疊外） | 4,230 | 留一法準確率 98.0% |
| **已確認小計** | **5,558（49.8%）** | |
| 剩餘未驗證（保留 DB） | 5,612（50.2%） | 多為單例 hash 的組合值（國英數A自XX、括號組合、主修小數） |

殘餘錯誤率估計：分組掃描 outlier 率 1.1%、驗收樣本 sieve 殘餘 1.8%，推估剩餘 5,612 格約含 60–100 格爛讀，型態以數字漏讀/誤讀（44→4、國英自23→國自2）為主。sieve 值用於篩選排序前應知此風險；續做方式為同法分組掃描下一個 120 值（每批約 960 格、預期抓 10 格上下）或逐 hash 定版（5,612 格約 4,800 hash，成本高）。

## 全表覆蓋量化（259,821 格）

抽取格 259,821；其中 5,669 格無 DB 標籤不入 predictions（bot_chk/bot_mul 側欄合併格/不存在子欄 5,666、quota 2、code 1，屬 rejected 表頭列），其餘 254,152 格分層如下（每格只計最高層級）：

| 池 | 總格 | lane3 AI 目視 | repairC AI 定版 | shape dash | 程式確認（多數決/數字分類/kNN/canon） | 模板 kNN | 未驗證剩餘 |
|---|---|---|---|---|---|---|---|
| sieve | 65,131 | 1,693 | 1,510 | 49,121 | 2,965 | 4,230 | 5,612 |
| chk | 57,726 | 218 | 1,564 | 40,389 | 15,550 | – | 5 |
| mul | 67,347 | 203 | 5,017 | 50,074 | 12,037 | – | 16 |
| quota | 9,619 | 293 | 200 | – | 9,126 | – | 0 |
| code | 9,620 | 96 | – | – | 6,280 | – | 3,244 |
| gender | 9,621 | 3 | – | – | 9,618 | – | 0 |
| tiebreak | 9,621 | 3 | 2,405 | 741 | 6,472 | – | 0 |
| chk_listening | 9,621 | 12 | 42 | 9,397 | 169 | – | 1 |
| bot_chk | 7,373 | 122 | – | 6,607 | 640 | – | 4 |
| bot_mul | 7,373 | 40 | 5 | 5,533 | 1,790 | – | 5 |
| instrument | 1,100 | 203 | 182 | – | 637 | – | 78 |
| **合計** | **254,152** | **2,886** | **10,925** | **161,862** | **65,284** | **4,230** | **8,965** |

說明：「程式確認」為 repairC 多數決/數字分類器/kNN，本線以 hash 層 kNN 交叉檢查閉集池（chk 僅 3 個 hash 分歧、gender/tiebreak 0 分歧），分歧 hash 已全數 AI 定版，故閉集池多數決標籤可信度高，但未逐 hash AI 目視，不宣稱 AI 已確認。code 未驗證 3,244 格抽樣 48/48 全對、前綴全一致，風險低。instrument 78 格 bitmap 全空（EMPTY），DB 為 NULL，保留；未逐列原圖確認是否真空。

## 修正明細（207 格，節錄型態）

- sieve 166 格：16/19→10 型 40+ 格、`(國文+英)20XX` 垃圾值還原 20+ 格、國文16→國英16（科目誤讀）7 格、漏字還原（自然25→(英文+數學A+自然)25、國文25→國英25、社會223→(國文+英文+社會)23 等）、數字誤讀（國文2→9、數學A3→5、英文1→11/15、社會19→10）。
- quota 19 格：056 校雙列高幾何串列 143→14、123→12、133→13、101→10 共 8 格；漏首位 9 型（26→96、4→94、2→92、34→84、4→44）5 格；30→39、20→29 各 3 格（多數決 hash 本身標籤錯誤，AI 定版覆蓋）。
- mul 18 格：漏值回收 --→2.5/3.5/4.5 共 12 格、1→6 三格、mul_combo 1→3 三格（056 列）。
- bot_mul 3 格：16→10（同 repairC 型）。chk_listening 1 格：--→B（id4308）。

完整清單：`reports/residual-lane3-evidence/corrections.json`；各批 verdict 與 manifest 同目錄。

## 未判定保留（不產修正）

- **mul「25」字形**：原圖印「25」無小數點，DB 為 2.5（9 格 pred=25 亦同型）。字形無法區分 25/2.5，保留 DB，建議 coordinator 以官方簡章倍率規則裁決，不自行改。
- **056 校 general 列幾何串列**（20 列，111–114 各 5 列）：chk/mul bitmap 為碎片（均標半字+鄰欄碎片、`.9` 型），quota/sieve 已修正者外，chk 5 格、mul 16 格、listening 1 格無法由 bitmap 定版，保留 DB，建議原圖逐列人工複核此 20 列。
- **表頭列 id4166、4919**（rejected）：chk/mul/gender/tiebreak/listening 格為科目名/表頭字形，維持 rejected，不修正。
- **id7420**（repairC 已知 bot 幾何 EMPTY）：chk_english、quota、bot_chk1、gender 四格 bitmap 為碎片，保留 DB，建議人工看原圖。
- sieve 剩餘未驗證 5,612 格、code 3,244 格、instrument 空值 78 格：保留 DB，覆蓋率如上。

## 驗收

- 分層隨機 64 列（111–114 × general10/other3/apcs2/hope1，seed `lane3-accept`），原圖列裁切逐列目視 quota + sieve 非 dash 格共 178 格。修正前不一致 4 處，放大複核後 2 處為驗收誤讀（id1549 英文5、id1001 數學A，DB 正確），2 處真爛讀（id7089 sieve_2 (英文+數學A+自然)4→44、id8128 sieve_1 國自2→國英自23）已納入修正。殘餘錯誤率 sieve 格 2/114=1.8%、列 2/64=3.1%，達 <5% 目標；未抽樣部分不宣稱已驗。
- code 抽樣 96/96、閉集池分歧 hash 全定版、分組掃描 outlier 率 1.1%，與驗收估計一致。

## SQL 草案

`sql/residual-lane3-sieve.sql`：Batch 0 建 audit 表 `sieve_standard_ocr_residual_lane3_audit` 並寫入 207 格 before/after/method；Batch 1 主欄位 UPDATE（VALUES join + before guard，mul null 用 IS NOT DISTINCT FROM）；Batch 2 bot_mul extra_fields jsonb_set + guard。單一 transaction，guard 不符更新 0 列。未執行、未 commit；執行前請確認 repairC 已套用且備份 branch 存在。mul_*_raw、confidences 衍生欄未同步（同 repairC 限制）。
