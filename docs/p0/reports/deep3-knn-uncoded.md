# deep3 線2：106 格 kNN 差歸因＋73 uncoded 編碼判斷＋8 格 25/2.5 與 2 列表頭 junk（2026-12-31）

紅線不變、fail-closed、不猜值。**本線 DB 寫入 0**：三項皆無「證據明確可修」之格，故不產修正 SQL、不執行 `neon_exec.py --batch`（無修正即不產空 SQL）；before/audit 機制未啟用，理由逐項如下。AI 目視：25/2.5 放大裁切 19 格（旗標 8＋對照 11）＋整列裁切 6 列；73 uncoded 全文逐列 AI 判讀；106 格以集合代數逐格歸因（11,170 格覆蓋清單），未覆蓋 0 格，故無新增目視格。

## 1. 106 格 kNN 差：定義差，未覆蓋 0 格

母體 U＝repairC predictions 中 sieve unverified **11,170 格**，三個互斥集合恰好分割全體（程式集合運算，證據 `knn106-set-algebra.json`）：

| 集合 | 定義 | 格 | 覆蓋方式 |
|---|---|---:|---|
| L | lane3 AI 集重建（sieve_disag/disag2/domain hash verdict、group_manifest 960 格、accept 64 列、lane3 corrections） | 1,314 | lane3 AI 目視 |
| D | deep-lane1 sieve-manifest | 5,732 | deep-lane1 AI 逐格目視 |
| C | U−L−D | 4,124 | deep2 hash-A AI 逐 hash 目視（tier `sieve_knn_agree`，與 hash-A targets 逐格相等已驗） |
| 合計 | L∩D＝L∩C＝D∩C＝0 | **11,170** | 全覆蓋 |

與 lane3 報告分割（AI 1,328＋kNN-agree（AI 重疊外）4,230＋殘餘 5,612＝11,170）對照：AI 差 **+14**、kNN 差 **+106**、殘餘差 **−120**，14+106=120 恰閉合。即 lane3 計為「已確認」的 120 格（14 AI＋106 kNN）在 deep-lane1 被納入目視超集 D（deep-lane1 報告明言 5,732＝殘餘 5,612＋120 程式層重查），其餘 kNN 格 4,124 全在 C 並經 hash-A 目視。deep-lane1 公式亦閉合：knn2-agree 總計 4,449−與 L 重疊 325＝4,124＝C。

歸因結論：**106 格屬定義/計數差**（lane3 第一/二輪模板 kNN 分割口徑 vs knn2-agree∖L 口徑，且 lane3 AI 計數 1,328 與證據檔重建 1,314 差 14），不是未覆蓋格。lane3 原始 kNN 逐格清單未保存，無法指出「哪 106 格」，但逐格覆蓋歸因已產出（`knn106-coverage-attribution.jsonl`，11,170 格各標 lane3/deep-lane1/hash-A 三者之一）：U 中每一格都已被 AI 目視（hash 層或逐格），**未覆蓋 0 格、需修正 0 格**，program_rule 殘留在此母體內為 0。限制同前：hash 層目視定字形不定欄位歸屬。

## 2. 73 uncoded review：可編碼 0 列，全數維持 uncoded

DB 實測 review_requirements 44,301 列（coded 44,228＋uncoded 73；115 年 38、116 年 35；世新 37、南華 15、元智 8、中教 7、北教 5、聯合 1）。AI 逐列讀完全文（`uncoded73-source.json` 原文＋`uncoded73-ai-verdicts.jsonl` 逐列 verdict）：

- **73/73 全文為面試評分項目/指定項目說明**（＋低收入戶優先錄取、繳費、甄試日期、聯絡方式），無一列含審查資料項目清單（修課紀錄(A)…學習歷程自述(O、P、Q)、其他(R/S/T) 型式）。
- 文中「讀書計畫、就讀動機」「自我學習歷程論述」「書面審查資料提問」「對書面審查資料內容進行了解」是面試題材/評量方式，不是該校系要求繳交的審查項目；將其編碼為 P/Q/A 等屬猜值造假，**不編碼**。
- 73 個 DA 的 coded 兄弟列皆為 0，但 second_stage_items 皆有「審查資料」項目（30–45%）——即官方審查項目確實存在，只是 parser 把指定項目說明誤置入 review 表、真項目清單未入庫。正確修法是桌面以 `department_admissions.source_url` 官方分則重採「審查資料項目」欄後以既有 parser 展開，不是就現有文字編碼。
- 附帶發現（待核對、不修）：9 列 116 文字疑似列錯位——世新 047132/047182/047192/047202/047212/047232/047242 之面試文字型態與 115 同碼不同、反與其他系 115 型態相同（如 047232 企管組文字為「一般英語表達能力」英語型、047242 為日文型）；中教 116 031092 文字與 115 031082 相同而與 115 同碼不同；中教 116 031202 國際企業文字含「資訊相關知識」。可能為 parser 列對齊錯誤或校方真改版，須官方分則核對後定案（逐列 flag 見 verdicts 檔）。

待裁決清單：73 DA 官方重採審查項目（清單即 verdicts 檔全表）；在此之前維持 uncoded blob，UI 已標「未編碼原文」（deep2 去重 overlay），不得以面試文字冒充審查項目。DB 寫入 0。

## 3. 8 格「25 vs 2.5」與 2 列表頭 junk：證據不足以改值，維持現值待裁決

### AI 目視（放大 6x 裁切，`sheet-25vs25.png`）

旗標 8 格（id3811 mul_math_b、3826/6267/3827/6268 mul_combo、4003/6438 mul_chinese、6885 mul_social，DB 皆 2.5）字形皆印「25」、無小數點（ink w=14–15），與真 25 對照格（id3807 mul_english DB 25）字形不可區分；與寬字形真 2.5（id7291/7304，w=19，小數點清晰）明顯不同。同型窄字形 DB 2.5 對照格（111 年 id1391/1406、114 年 id8670/8831、id4004/9066）亦皆印「25」——即此歧義不限 8 格，全表 pred=2.5 窄字形共 17 格（8 旗標＋9 格在 111/114 或 hash_majority 層），原圖字形本身無法定值。

### 語意分析（倍率合理值域、同系跨年）

- 值域：篩選倍率全表 2–30，25 與 2.5 皆為合法印刷值（DB mul=25 共 9 格、2.5 共 186 格）；stage4 R16 已證 20/30 為真值，ocr-method-validation 記小數點遺失還原 `25→2.5` 亦為既有 snap 規則——兩方向都有先例。
- 同系跨年：036282/036292 mul_combo 111–113 皆 DB 2.5（114 年 036282 為 30、036292 為 2.5）；044092 mul_chinese 111 年 10、112–114 皆 2.5；036132 僅 112 年有 mul_math_b 2.5；079092 僅 113 年 mul_social 2.5。跨年一致性支持維持 2.5，但同源 snap 規則可能同錯，不能作獨立證據。
- 結構合理性：mul_combo 全表 2,519 格中 >15 僅 13 格、=25 為 0 格，眾數 3；036282/292 組合倍率若為 25 將遠高於單科 15/15/6（組合篩選最鬆、近乎無作用），2.5 則為最緊篩選，結構上合理。3811 mul_math_b 2.5 對 mul_english 5 同理。單科型 4003/6438（quota 2、僅國文倍率）與 6885（quota 2、僅社會）2.5 與 25 皆結構可行（通過上限 5 人 vs 50 人），無判別力。

結論：**維持 DB 2.5 不改**（與 lane3/deep2 保留裁決一致）。建議選項供裁決：(A) 維持 2.5 並標記 ambiguity（推薦，結構與跨年證據偏向 2.5）；(B) 以官方簡章/甄選會篩選倍率原始資料逐校系核對 17 格窄字形全集後定值（唯一可定案路徑）；(C) 改 25——無證據支持，不推薦。DB 寫入 0。

### 2 列表頭 junk（id4166、id4919）

整列裁切目視（`row-4166.png`、`row-4919.png`）：兩列 row_y 區間涵蓋表頭列＋次一資料列（4166 次列 050212、4919 次列 001612），DB 值為表頭/次列混合 junk（4166 dept_code/quota 為 null、mul_chinese 3/mul_science 2；4919 dept_code 001602 與圖面 001612 不符、quota null、chk_listening A、mul_science 8/mul_combo 4）。兩列 review_status 已為 `rejected`（全表 rejected 共 3 列，另 id4223 不在本線範圍）。建議選項：(A) 維持 rejected 並確保消費端一律過濾 review_status（推薦，保留稽核痕跡）；(B) 刪除 2 列（須 before 快照＋audit，屬資料清理裁決）；(C) 修正為次列資料——次列已有自身列，屬重複造列，不推薦。DB 寫入 0。

## 量化總表

| 項 | 結果 | DB 修改 |
|---|---|---:|
| 106 格 kNN 差 | 定義差（14+106=120 閉合）；11,170 格逐格歸因，未覆蓋 0 | 0 |
| 73 uncoded | AI 逐列判讀，可編碼 A–T 0 列、維持 uncoded 73；9 列疑似文字錯位待核 | 0 |
| 8 格 25/2.5 | AI 目視 8 旗標＋11 對照，字形不可判；語意偏向 2.5，維持現值待裁決（全集 17 格） | 0 |
| 2 列表頭 junk | 目視確認表頭＋次列混合，已 rejected；建議維持過濾或裁決刪除 | 0 |

證據：`reports/deep3-knn-uncoded-evidence/`（knn106-set-algebra.json、knn106-coverage-attribution.jsonl、uncoded73-source.json、uncoded73-ai-verdicts.jsonl、visual-sheet-manifest.json、sheet-25vs25.png、row-*.png）。程式僅輔助：`scripts/deep3-prepare.py`（集合運算、裁切、渲染），未代判任何值。
