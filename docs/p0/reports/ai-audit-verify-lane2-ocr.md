# AI 稽核複驗：sieve_standard_ocr 內容級逐格目視（2026-12-31）

## 判定：確認核心主張，修正點估計

原主張（lane2）方向與量級成立：general 列正式欄錯誤是四至五成列級、主型 mul/chk 漏值、tiebreak_star 系統性假陽性。但原「pending 39.2% < accepted general 56.7%」的差距在新樣本不成立（pending 48.8%、accepted general 43.8%，CI 大幅重疊）；較可信的合併估計是 general 兩狀態都在約 43–49%。other 正式欄錯誤比原報告高（27.5% vs 10%），主因 extra_fields.instrument 樂器名亂碼（9/40 列）；扣除 instrument 後 other 僅 5%，與原結論一致。APCS 乾淨（5%）。

唯讀複驗，未改 DB。DB 僅 SELECT（`scripts/neon_exec.py`）；原圖唯讀裁切。

## 方法（與原稽核獨立）

- 新種子 `verify2-20261231-b`（`md5(id||seed)` 排序），且**排除原稽核 255 列全部 id**，樣本與原樣本零重疊。
- 分層隨機 220 列：pending general/hope/youth 80（111–114 各 20，實抽全 general）、accepted general 80（各年 20）、accepted other 40（各年 10）、accepted APCS 20（各年 5）。覆蓋 53/64 校。
- 每列以 `source_file`+`row_y0/row_y1` 裁 repo `data/research/p610/tesseract-{111..114}/preprocessed/` 原圖整列，DB 值印於裁切上方，逐格目視比對全部欄位：dept_code、gender、dept_name_ocr、quota、chk×7、mul×7、sieve_1–6、tiebreak_star；other/APCS 另查 extra_fields（tech/apcs chk+mul、instrument、sieve_7_11、name_reocr）。
- 220 列裁切存 `reports/audit-verify-crops/id{id}_{year}_{school}_{dept_code}.png`，下文證據列皆可對照該檔。
- 口徑同原稽核以便比較：正式欄＝除 dept_name_ocr 外全部（含 extra_fields）；sieve 等價格式（緊縮/展開、國英自縮寫、缺括號）不計錯；mul null＝原圖 `--`；chk `--` 同。非盲 diff，錯誤率為下限。
- 術科欄序經表頭原圖確認：檢定/倍率下層依序素描/彩繪技法/創意表現/水墨書畫/美術鑑賞（音樂：主修/副修/樂理/聽寫/視唱），DB extra 對應正確，先前疑似「創意/彩繪互換」不成立（id2836、6339、951 皆正確對應）。

## 列級錯誤率（正式欄至少一欄錯）

| 層 | 本複驗 n | 有錯列 | 率 | Wilson 95% CI | 外推母體 | 原稽核 |
|---|---:|---:|---:|---|---:|---|
| pending | 80 | 39 | 48.8% | 38.1–59.5% | ≈2,542 / 5,215 | 39.2%（47/120） |
| accepted general | 80 | 35 | 43.8% | 33.4–54.7% | ≈1,173 / 2,682 | 56.7%（34/60） |
| accepted other | 40 | 11 | 27.5% | 16.1–42.8% | ≈407 / 1,481 | 10.0%（4/40） |
| accepted APCS | 20 | 1 | 5.0% | 0.9–23.6% | ≈11 / 220 | 15.0%（3/20） |
| general 合併（pending+acc） | 160 | 74 | 46.2% | 38.7–54.0% | — | — |
| accepted 加權（general/other/APCS） | — | — | 36.3% | — | ≈1,592 / 4,383 | 38.9% |

兩次抽樣合併（樣本不重疊）：pending 86/200＝43.0%、accepted general 69/140＝49.3%。原外推「pending 約 2,043 列、accepted general 約 1,532 列有錯」量級正確，合併估計約 pending 2,240 列、accepted general 1,320 列。

分年列級（pending / accepted general，各 n=20）：111 年 14、9；112 年 8、6；113 年 10、11；114 年 7、9——四年皆有、無單一年份異常，年度間差異在抽樣噪音內。other 各年 3/3/3/2（n=10）；APCS 0/0/0/1（n=5）。

學校覆蓋 53/64 校；n≥5 的校錯誤列數分散（如 001 校 1/10、042 校 7/7、051 校 6/9、032 校 0/6），單校 n 太小不能判定校級品質，僅能說錯誤非集中單校。

## 欄位級錯誤（格）

general 160 列（pending 52 格＋accepted 56 格＝108 格，0.68 格/列）：

| 欄位群 | 錯誤格 | 格錯誤率 | 型態 |
|---|---:|---:|---|
| mul×7 | 49 | 49/1,120＝4.4% | 漏值 46、假值/誤讀 3 |
| chk×7 | 21 | 21/1,120＝1.9% | **全為漏值**（真值存 `--`） |
| tiebreak_star | 25 | 25/160＝15.6%/列 | **全為假陽性**（DB=`*`、原圖=`--`），假陰性 0 |
| sieve×6 | 10 | 10/960＝1.0% | 數字黏連/尾數漏、科目漏 |
| quota | 3 | 3/160＝1.9% | 尾數漏讀 |
| dept_code / gender | 0 / 0 | 0% | gender 樣本 220 列全「無」（母體男 26、女 37 列未被抽中，男/女欄未受檢驗） |

子欄集中：chk_chinese 漏 13/160 列（8.1%，chk 錯誤的 62%）、mul_chinese 漏 11、mul_social 10、mul_combo 8、mul_math_a 7、mul_science 7、mul_english 5。第一欄（國文）chk/mul 是漏讀熱區。

年度×欄位（general，每年 n=40，錯誤格）：

| 年 | 有錯列 | chk | mul | sieve | tie | quota | name 錯列 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 111 | 23 | 9 | 20 | 5 | 2 | 1 | 11 |
| 112 | 14 | 3 | 9 | 0 | 8 | 0 | 11 |
| 113 | 21 | 2 | 13 | 1 | 9 | 1 | 12 |
| 114 | 16 | 7 | 7 | 4 | 6 | 1 | 10 |

other 40 列錯誤 11 格：instrument 9、tech_mul 主修 1（id4320：16←10）、mul_social 1（id9510：16←10）；chk/mul/sieve/tie 本體 0 錯（tie 假陽性 other/APCS 合計 0/60，與 general 25/160 對比強烈，支持原報告「general ink 判定偏向 `*`」）。
APCS 20 列錯誤 2 格（同一列 id7945）：dept_code 錯置＋apcs_mul 觀念題 16←10。

dept_name_ocr 錯誤率：pending 22/80＝27.5%、accepted general 22/80＝27.5%、other 30/40＝75.0%、APCS 11/20＝55.0%。name_reocr 亦常見錯（音樂學銷、臣用凌術學系、膨育學系等），兩者皆不可作正式系名，與原結論一致。

## 爛讀模式清單（DB←原圖，裁切見 audit-verify-crops/）

1. **chk 標漏讀**（21 格全漏）：id2066（111/079/079362）chk_chinese `--`←底標；id1055（111/026/026012）`--`←頂標；id88（111/002/002142）`--`←頂標；id89（111/002/002152）chk_english `--`←頂標；id8792（114/042/042162）chk_social `--`←底標。chk_chinese 佔 13/21。
2. **mul 漏值**（46 格）：整列多欄漏 id5632（113/017/017132）mul 國文6/社會3 全存 null；id2224（111/108/108172）mul 數A5/自然3/組合4 全漏且 quota 3←6；id5894（113/023/023102，inferred code 本身正確）mul 國文3/社會6 漏；id6203（113/035/035032）mul 國文3/社會10 漏。mul_combo 漏 8 格（id1667、3592、2535、8616、8265、4160 等）。
3. **mul 假值/誤讀**（3 格）：id3951（112/042/042072）mul_social=1、原圖 `--`（疑錯位）；id5941（113/027/027012）mul_combo 16←10；id9510（114/130/130292）mul_social 16←10（0→6 型，other 亦有 id4320 tech_mul 主修 16←10）。
4. **tiebreak 假陽性**（25 列，假陰性 0）：pending id981、4457、3263、3236、4728、3959、6709、5841、7110、5102、8991、9520（12/80＝15.0%）；accepted general id175、3954、4106、4252、6872、6385、6462、5843、6710、9212、8792、9488、8795（13/80＝16.3%）。原報告 accepted general 約 20%、pending 7.5%；本複驗兩狀態相近，合併 general 15.6%/列。母體 DB 星號率 general 91.7–91.8%、other 14.7%、APCS 31.8%，與假陽性集中 general 一致。
5. **sieve 數字黏連/尾數漏**（10 格）：id392（111/008/008312）國文196←國文10；id1055 (國文+英)2030←(國文+英文)30；id1667 (國文+社會)220←20；id6597 國文16←國文10；id9075、8526 國文1←國文10/11；id7798 國文2←國文12；id231 (英文+數學A+自然)1←41。
6. **sieve 科目漏**：id569（111/013/013142）自然)39←(英文+數學A+自然)39；id8920（114/046/046502）自然24←國英自24。
7. **quota 尾數漏**：id7880（114/013/013452）1←11；id4900（113/001/001412）30←39；id2224 3←6。
8. **dept_code 錯置**：id7945（114/014，APCS）DB 014562←原圖 014502，同列 apcs_mul 觀念題 16←10。general 160 列 code 0 錯。
9. **系名亂碼**：id9137（114/056/056112）dept_name_ocr=`rap→)`←中國音樂學系撥弦組（一）-胡琴；id2419 嘻景紅←觀景組、id2399 咖景紅←觀景組；id569 理學院科學學士學位學程乙,綱)；other 音樂學系系統性誤作隔樂學/半樂學系/陸樂學系/疝樂學系/敲樂學系/交繼學系/障繼學系/了樂學系（30/40 列 name 錯主體）；id951 若用類術學和←應用美術學系。
10. **instrument 亂碼**（9/40 other 列）：薩克斯管→了莽克斯管（id822、1182）、長笛→長苗（id465、5809）、雙簧管→雙著管（id3791、5685）、鋼琴→鋼到（id3829、5319）、琵琶→才二（id7416）。字形混淆型，非隨機。
11. **表頭當資料**：本隨機樣本 220 列 0 列（表頭列若存在於母體，比例低於抽樣可見範圍；原稽核 rejected 3 列為表頭且 reject 正確，本複驗未重查 rejected）。
12. **錯位**：general 未見確認的欄位錯位；唯一疑似 id3951 mul_social 假值 1。other 術科欄對應經表頭確認正確。

## 對原主張的逐項判定

| 原主張 | 複驗 | 判定 |
|---|---|---|
| pending 列級錯誤 39.2% | 48.8%（CI 38–60%） | 確認量級，點估計偏低；合併 43.0% |
| accepted general 56.7% | 43.8%（CI 33–55%） | 確認量級，點估計偏高；合併 49.3% |
| accepted 比 pending 差 | 兩狀態 CI 重疊、方向相反 | **不成立**，應視為同級（約四至五成） |
| tiebreak 假陽性 general 約 20% | acc 16.3%、pending 15.0%、合併 15.6%，假陰性 0 | 確認（系統性假陽性），率約 15–16% |
| mul/chk 漏值為主型 | mul 49 格（漏 46）、chk 21 格（全漏），佔 general 錯誤格 65% | 確認 |
| other/APCS 乾淨 10–15% | other 27.5%（扣 instrument 5%）、APCS 5% | 修正：other 本體乾淨但 instrument 亂碼 22.5% 列；APCS 確認 |
| flagged=0 ≠ 正確 | accepted general 43.8% 列有錯 | 確認 |

## 限制

- 非盲 diff 目視，細微數字混淆可能漏看，錯誤率為下限；name 判定含括號/異體邊界 ±1 列。
- gender 男/女（母體 63 列）、chk_listening 有值、sieve_4–6 有值等稀有型態樣本太少，未能估計。
- other/APCS 每年 n=10/5，年度率僅供參考；單校 n≤10，不能判定校級品質。
- extra_fields raw/provenance 欄位未查；rejected 3 列未重查。

## 建議（不執行，待裁決）

與原報告相同且經複驗加強：general（pending+accepted 約 7,854 列）整列重驗 chk/mul/tiebreak，重驗前 mul null/chk `--` 不得解讀為無要求、tiebreak_star 不得用於超額篩選邏輯；優先修 chk_chinese/mul_chinese 第一欄漏讀與 tiebreak ink 重判；other 另修 instrument 字形混淆（薩/長笛/雙簧/鋼琴/琵琶）；dept_name_ocr/name_reocr 維持非正式。
