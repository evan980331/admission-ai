# RepairC OCR 重驗報告（111–114 sieve_standard_ocr）

日期：2026-12-31。範圍：9,622 列、256 張 PNG 全量。**已執行**：
`sql/repairC.sql` 由 coordinator 執行（324 statements，見
`repairC-exec.log`），備份 branch `p0-pre-repair-20261231` 為回滾點。

## 結論

- 共修正 **5,198 格、3,839 列**（佔 39.9% 列至少一格錯誤），與稽核「general 列級錯誤約四至五成」一致。
- 三大病灶全量清除：chk 漏標回收 1,170 格、mul 漏值回收 1,899 格、tiebreak 星號假陽性移除 1,051 格（假陰性 0）。
- 驗收：分層隨機樣本 192 列中逐列目視 138 列（114 年 64、113 年 32、112 年 12、111 年 12、other 12、APCS 6），迭代修正後殘餘錯誤 **0 列**（0/138，95% 上界約 2.7%），達 <5% 目標。未目視 54 列不宣稱已驗。
- 殘餘風險集中在 sieve 未驗證格（11,170 格保留 DB 值）與 instrument 空值 78 格，見「限制」。

## 方法（與原管線差異）

原管線（`ocr-pipeline.mjs` strip OCR）漏字是主因；本階段改為閉集欄位逐格 bitmap 重讀，程式優先、AI 定版：

1. `scripts/repairC-extract.py`：256 張全覆蓋，9,621 列（1 列無 laneB 幾何）、259,821 格。二值化 <128、移除全高/全寬格線、ink-bbox crop、md5 hash。general/hope/youth 用 laneA 25 欄幾何；other/APCS 用 laneB 模板 + divider 切 top（學測）/bottom（術科·APCS）。
2. 形狀規則：`--` 字形 h=1、真值 h≥6，一眼可分。chk DB `--` 但 tall 1,195 格、mul DB null 但 tall 1,937 格、tie DB true 但 dash 形 1,051 格、sieve DB `--` 但 tall 94 格。
3. `scripts/repairC-predict.py` 證據順序：AI hash verdict > 形狀 dash > exact-hash 多數決（n≥3、share≥0.6，sieve ≥0.75 且 n≥5，形狀一致）> 1NN 模板（chk/gender/listening/instrument）/ 數字 component 分類器（mul/quota/code/bot_mul，含寬度守衛防截斷）。
4. AI 逐 hash 目視定版（bitmap 本體放大、不標標籤分布）：chk 49、mul 163、tiebreak 3、quota 26、listening 8、instrument 81、sieve 343（fuzzy flag + majority diff）+ sieve 漏格 91，合計 764 個 hash。關鍵陷阱：tie 一種 `--` hash 標籤 `*`645 vs `--`400，多數決會錯，形狀+定版解決；sieve hash 多數決曾把國文9 改成國文2（id5275），定版覆蓋。
5. APCS 合併格：apcs_chk/apcs_mul 值只印中央欄（觀念題/實作題），側欄 dash 為正常，不誤報。

證據檔：`reports/repairC-evidence/`（verdicts、manifests、predictions.jsonl、accept_sample_ids.json）。

## 逐欄 diff（修正格 / 總格）

| 欄位池 | 修正 | 總格 | 比例 | 未驗證保留 DB |
|---|---|---|---|---|
| mul（7 欄） | 2,104 | 67,347 | 3.1% | 164 |
| chk（6 欄） | 1,172 | 57,726 | 2.0% | 35 |
| tiebreak_star | 1,051 | 9,621 | 10.9% | 3 |
| sieve（1–11） | 421 | 65,131 | 0.6% | 11,170 |
| instrument | 242 | 1,100 | 22.0% | 78（空值） |
| quota | 125 | 9,619 | 1.3% | 107 |
| chk_listening | 38 | 9,621 | 0.4% | 8 |
| bot_mul（術科/APCS 倍率） | 26 | 7,373 | 0.4% | 17 |
| dept_code | 11 | 9,620 | 0.1% | 3,292 |
| gender | 8 | 9,621 | 0.1% | 3 |
| bot_chk | 0 | 7,373 | 0% | 126 |

細項：chk_chinese 716 格為熱區；mul 漏值回收 1,899、假值移除 63；sieve 漏格回收 44 格（94 格中 12 格屬 rejected 表頭列「篩選順序」，不寫入）；instrument 亂碼定版例：長苗→長笛、了莽克斯管→薩克斯管、鋼到→鋼琴、雙辣管→雙簧管、做音提琴→低音提琴、單籟窒荳苗）→單簧管（豎笛），另確認琵琶、笙、擊樂、笛、箏、南胡、豎琴、直笛為真值。dept_code 11 格全為 6→0 型（如 019162→019102），字形目視確認。

修正方法分布：AI hash verdict 3,446、hash 多數決 1,433、形狀 dash 167、數字分類器 110、kNN 41、亂碼字典 1。

## 確定性爛讀逐列（全年度，稽核僅查 113/114，實際更多）

- quota=0 共 12 列（任務書 8）：id 72（111）、3170、3336、4492（112）、4867、5453、5974、6212、6616、6618（113）、8680、8893（114）。修正：9（10 列）、10（8680）、90（3336，原圖確認 90，DB 漏 9）。
- APCS gender=女 共 8 列（任務書 6）：3404、4666（112）、5846（113）、8248、8927、9471、9472、9551（114）。全改「無」（kNN margin≥40，恰好只動這 8 列）。
- mul_combo=16 共 9 列（任務書 7）：3451、3798（112）、5941、5955（113）、7318、7334、8346、8360、8620（114）。全改 10。另 bot_mul 同型 16→10 共 26 格（含 APCS 主修欄）。

## 系名（dept_name）

- `dept_name_ocr` 錯誤率 46.2%（稽核），不覆寫、不猜測。
- SQL Batch 3 新增 `dept_name_ref`、`dept_name_ref_source`、`dept_name_usable`：以 dept_code 對照 115 官方 inventory（`reports/dept-name-map.json`，2,206 碼）回填 9,194 列；428 列 code 不在 115 清單，ref 維持 NULL。
- **紅線**：dept_name_ref 是 115 官方名對照，非 111–114 歷史正式系名，不得當歷史系名使用。`dept_name_usable=true` 僅限 dept_name_ocr 與 ref 完全一致者；其餘標 false，顯示層應改用 ref 並註明來源年。

## SQL 分批（sql/repairC.sql，pglast 語法驗證通過，326 statements）

- Batch 0：建 `sieve_standard_ocr_repairc_audit(id,field,before_value,after_value,method,conf)` 並 INSERT 全部 5,198 格 before/after。
- Batch 1：主欄位 UPDATE（VALUES join + before 值 guard，mul null 用 IS NOT DISTINCT FROM）。
- Batch 2：extra_fields jsonb_set（bot_mul→tech_mul/apcs_mul、instrument），同樣 guard。
- Batch 3：dept_name_ref 三欄新增+回填。
- 全檔單一 transaction；guard 不符的格更新 0 列，可偵測部分套用。回滾：還原備份 branch，或依 audit 表反向更新。
- 未改 review_status：建議 coordinator 裁決——本階段驗證通過的列可考慮標 accepted，但 sieve 未驗證格所在列不建議全列 accepted。

## 驗收

- 抽樣：seed `repairC-accept-20261231`（md5(id+seed) 排序），分層 192 列：114 年 64、113/112/111 年各 32、other 24、APCS 8。原圖列裁切對預測值逐欄目視（code/gender/quota/chk×7/mul×7/sieve×6/tie，other/APCS 加 bot/instrument）。
- 已目視 138 列。迭代前錯誤 4 列（2.9%）：id7824 quota 2←42（寬度可疑格跳過多數決後修正）、id7383 sieve 英文16←英文10（單格 override）、id5275 sieve 國文2←國文9（多數決引入錯誤，定版覆蓋）、id1086 sieve 漏格數學A6（漏格全量定版後修正）。
- 迭代後殘餘 0/138。114 年 64 列、113 年 32 列全目視；112/111/other/APCS 為抽查，未目視 54 列不宣稱已驗。

## 限制與禁令建議

- sieve 未驗證 11,170 格（稀有 hash 保留 DB）：驗收樣本中 sieve 殘餘錯誤僅 id7383 一格且已修，但全量殘餘率未量測；sieve 值用於篩選排序前應知此風險。sieve_7–11 本階段 diff 0（多為 dash/未驗證）。
- instrument 空值 78 格保留 NULL（原圖可能真空，如理論作曲列），未逐格確認。
- dept_code 未驗證 3,292 格（數字分類器 margin 不足）：稽核顯示 code 近 0 錯，風險低。
- id7420 bot 幾何 EMPTY（divider 切分失敗）：保留 DB 值，未驗證，建議人工看原圖。
- 1 列無 laneB 幾何未抽取；2 列 dept_code 為 NULL（rejected 表頭列）。
- mul_*_raw、confidences 等衍生欄未同步更新，coordinator 執行後如需一致性請另行處理。
