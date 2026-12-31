# AI 稽核線1：115/116 department_admissions

日期：2026-12-31。DB 唯讀（僅 SELECT，查詢檔在 `sql/audit/01–29*.sql`，經 `scripts/neon_exec.py` 執行）。未改 DB。

## 結論（先講）

1. **116 READY 2,100 不可信，存在系統性「校系代碼／名稱／detail 對齊錯位」**（推論，內部證據強；官方頁面本次抓取失敗，未能外部核對，見「限制」）。跨年同 department_id 共 2,162 對，名額比 ≥3 倍或 ≤1/3 者 **392 對（18.1%）**、≥2 倍者 561 對（25.9%）；同名額僅 753 對（34.8%）、差 ≤2 僅 1,181 對（54.6%）。樣本 116 READY 中名額比 ≥3 者 48/262（18.3%），與全量一致。
2. **115 內部一致性高**（檢定欄位 vs rules 0 不一致；first_stage_weight＋second_stage 權重和＋tech 權重＝100，43 列表面不一致全由 tech_screening shared 權重解釋），但有 APCS 子表內容全錯、review 結構化欄位全 null 等系統性缺陷，READY 口徑過寬。
3. **PARTIAL 140 的原因分類不可靠**：detail 78 大致正確但其中 48 列是與 115 同名的新代碼（舊代碼的 116 READY 列反而疑似錯位）；APCS 61 分類與系名／115 APCS 集合大量不符；secondStage 1 列原因不完整。
4. **quota=0 的 12 列不在 department_admissions**（115/116 及全表皆 0 列 quota=0、0 列 quota null），而在 `sieve_standard_ocr` 111–114（1+3+6+2），其中 6 列 review_status=accepted 仍 quota=0，應改 null 並 flag，不可當 0 使用（紅線：null 不補 0 的反面）。

## 範圍與樣本

- 母體：115 READY 2,206；116 READY 2,100＋PARTIAL 140（detail 78＝76＋2 含 apcs、apcsRequirementsMissing 61、secondStageItems 1）。與停止點整理一致。
- 分層抽樣逐列檢視 **623 列**：115 共 315 列、116 共 308 列（READY 262＋PARTIAL 46，PARTIAL 過抽）。分層：學校（64 校全覆蓋）× 名額帶（≤2／3–9／10–29／≥30）× quality，層內以 md5(dept_code‖year) 排序系統抽樣（115 每 7 取 1、116 READY 每 8 取 1、PARTIAL 每 3 取 1）。逐列欄位：dept_code、系名、quota 與跨年 quota、7 科檢定、first/second/tech 權重、rules 科目與倍率、second_stage 筆數、review source 長度、screening_sequences 筆數（over_quota/tie_break）、apcs 筆數、quality/null_reason（`sql/audit/24_sample_rows.sql`）。
- 另做全量（census）一致性檢查：檢定 vs rules、子表筆數/孤兒/重複、權重和、日期順序、跨年名額、特殊組別名額合理性、PARTIAL 原因 vs 實際缺漏、null_reason 口徑。
- 樣本旗標率：名額比 ≥3：115 樣本 50/315（15.9%，與 116 同對）、116 READY 48/262（18.3%）、116 PARTIAL 9/46（19.6%）；名額差 >10：115 68/315、116 READY 63/262；特殊組別名額不合理（公費>5／青年儲蓄>10／普渡>10）：116 READY 樣本 7/262、115 樣本 1/315（醫學系公費生，合理）。

## 問題清單

嚴重度：C=critical（資料錯誤且標 READY）、H=high、M=medium、L=low。

### C1. 116 代碼／名稱／detail 對齊錯位（疑似整列位移）

證據（全量）：
- 特殊小名額組別在 116 名額暴增，115 則合理：公費 quota>5：115 有 2 列（045342 醫學系(公費生) q27、108022 q8，合理）、116 有 **23 列**；青年儲蓄 quota>10：115 **0**、116 **35**；普渡 quota>10：115 **0**、116 **6**；APCS quota>20：115 **0**、116 **14**。任一成立者 116 共 **78 列**。
- 例：004102 機械工程學系 q 115=69→116=6，004112 機械工程學系(普渡雙聯組) q 5→69；004112 的 116 second_stage（審查30＋認識本系與筆試30）與 004102 的 115 相同，而非自身 115（20＋30）。011332 電機甲 q 5→57、011352 資工甲 q 5→86、011362 資工乙 q 44→5、015262 資工(APCS組) q 5→99、040252 電機甲(APCS組) q 5→69、020552 資管(APCS組) q 4→72、018112 財務工程 q 72→1、040162 資工 q 90→3。
- 位移檢驗：116 quota 等於「同校前一 dept_code 的 115 quota」者全量 295 對，高於等於後一者 244 對；13 校此數大於同系同名額數。最嚴重：004 成大 40/65（同系相同僅 5）、021 海洋 17/30、022 高師 13/24、006 政大 21/47、015 逢甲 24/53。004 的檢定與 second 權重和亦是「像前一系」多於「像自己」（英文檢定相同：前一系 54 vs 自己 40；second 權重和：50 vs 35）。
- 同名新舊代碼：同校同系名重複共 48 組，116 涉及 96 列。例：017502 戲劇學系 115 q82、116 READY q43，另有 017682 戲劇學系 116 PARTIAL(detail) q80；018082 生態人文 115 q35、116 READY q89，018412 同名 detail q34；011562 藝術與設計創作組 115 q23、116 READY q7，011582 同名 detail q23；003502 興翼E組 115 q10、116 READY q4，003522 同名 detail q10。detail 78 中 48 列在 115 有同名舊代碼、40 列 quota 與同名 115 差 ≤2——即 detail 列的 quota 反而較可信，舊代碼 READY 列疑似承載別系 detail。
- 替代解釋：116 官方代碼重編、DB 的 departments.name 沿用 115 對照而未更新。兩種解釋下「名稱—代碼—名額—detail」至少一項錯位，READY 標記皆不成立；修復方向不同，須以官方 116 索引逐校核對代碼—系名後再決定是重抓 detail 還是重建 identity。department_year_identity 對 115/116 的 code/name 與 departments 完全相同（mismatch 0）、identity_confidence 全 null，屬複製而非獨立驗證，不能作為對齊證據；116 identity 僅 2,162 列，detail 78 無 identity。

估計影響：至少 392 對（18.1%）名額量級錯誤；若以名額差 >2 計，上限 981 對（45.4%，含真實調整）。受影響學校至少上述 13 校，其餘學校亦有零星個案（如 050 實踐同名額僅 5/88、011 清大 8/57，但前一系檢驗不顯著，錯位模式可能不同）。

### C2. APCS 分類與內容雙重錯誤

- `apcs_requirements` 全表 387 列、63 個 admission，全部屬 115，內容不是 APCS：subject 只有「第一階段／校系代碼／原住民外加名額／離島外加名額／指定項目甄試費／指定項目甄試日期」各 63 列，另 9 列 subject 是學校系名全稱。115 的 63 系集合本身合理（54 系名含 APCS＋9 資安組），但子表內容 100% 無效。
- 116 apcs_requirements 為 0 列，卻只有 61＋2 列標 PARTIAL：系名含 APCS 的 116 共 56 列，其中 **27 列 READY**（如 003272、006432、011382、015262、018262、020552、021232、040252、058222、153132 等）、29 列 PARTIAL。反之 apcsRequirementsMissing 61 列中系名含 APCS 僅 27、含資安 10、**兩者皆無 24**（如 003092 會計學系、011412 生命科學系、011422 醫學科學系、015282 電子工程學系、006222 財務管理學系、153112 觀光管理學系(青年儲蓄帳戶組)）。
- 115 有 APCS 子表的 63 系，116 中 32 列 PARTIAL(apcs)、31 列 READY。分類與 C1 錯位一致（旗標落在鄰系）。
- 嚴重度 C：APCS 需求在兩年皆不可用，且 116 quality 因此誤標至少 27＋24 列。

### H1. 116 first_stage_weight 全 null 卻標 READY；null_reason 口徑不一致

- 116 first_stage_weight 2,240/2,240 null、second_stage_weight 兩年全 null；115 first_stage_weight 有值 2,200/2,206。116 second 權重和分布與 115 相近（=100 者 283 列），第一階段權重可由 100−second−tech 推得，但 DB 未存、null_reason 未提，READY 與 115 口徑不同。
- 兩年皆全 null 的欄位：screening_ratio_1/2/3、screening_score_1/2/3、final_quota、admission_result_type、superscreen_marker/subjects。倍率實際存在 screening_subject_rules.multiplier（3/5/6…），ratio 欄位屬未使用 schema；但 null_reason 全 null，等於宣稱無缺漏，與 PARTIAL 列逐欄列舉缺漏的口徑矛盾。
- null_reason 命名混雜：`detail_not_captured`（snake）與 `sourceHtmlSha256,parserVersion,screeningSubjectRules,…`（camel）混用；APCS 缺漏有 `apcsRequirementsMissing`（61）與 `apcsRequirements`（detail 2 列）兩種寫法。

### H2. review_requirements 只有原文、無結構化內容；116 原文疑似截斷

- 兩年每 admission 恰 1 列（115: 2,206、116: 2,162、detail 78 為 0），但 category_code/category_name/required/minimum_count/maximum_count/description/restriction **全 null**，只有 source_text。READY 不代表審查資料項目可機讀。
- source_text 長度：115 平均 165 字（中位 163）、含換行 123 列；116 平均 93 字（中位 89）、含換行僅 6 列。116 疑似只存第一段（項目代碼列），說明段遺失。樣本逐列亦見 116 rev 多在 75–110、115 多在 90–260。

### H3. PARTIAL 原因正確性（逐類）

- detail 78：缺漏屬實（rules/second/review/seq 皆 0、sha/parser null、chk 全 null、quota 有值但標 quotaIndexSummaryUnverified，正確）。但如 C1，其中 48 列是同名新代碼，問題不在「detail 未抓」而在 identity 未重建；且 admission_schedule 仍有 1 列（application_fee 有值、日期 null），null_reason 寫 admissionScheduleDates 正確、未提 fee 已存在（小）。
- APCS 61：見 C2，至少 24 列原因不成立、27 列 APCS 系反而 READY。
- secondStage 1：009432 音樂學系(演奏唱組) 116，second_stage 0 列屬實，但 rules 亦 0、tech 0（115 有 tech 1、rules 0），null_reason 只寫 `secondStageItems`，漏列 screeningSubjectRules（及 first_stage_weight）。原因不完整。
- 反向漏標：116 READY 中 7 列 rules=0（008432、020672、023292、031242、033222、044102、050772，多為術科系且有 tech group，可能是真無學測篩選，但與 009432 標 PARTIAL 的標準不一致）；115 READY 中 6 列 rules=0 且 first_stage_weight null（008432、009432、020672、023292、031222、050752）。

### M1. 116 英聽檢定值域錯誤 3 列

011352、013012、015012（皆 manual-local 來源）english_listening_requirement=「頂標」（英聽應為 A/B/C 級），rules 中英聽 requirement=頂標、multiplier=0.5，國/英文 multiplier=1.5——全表 multiplier<2 僅此 3 系 9 條 rules。此 3 列同時全科頂標、quota 大跳（5→86、7→60、64→80），屬 C1 錯位或 manual 擷取錯誤，READY 不成立。

### M2. 116 檢定欄位與 rules 不一致 2 列

004012 中國文學系：主表國/英/數B=頂/頂/均，rules=前/均/null。004332 醫學系（manual-local）：主表國/英/數B=null，rules=均/前/均。115 此項全量 0 不一致；116 有 rules 者 2,154 列中 2 列不一致。manual-local 共 7 列（001242、001572、004332、009432、011352、013012、015012），其中至少 4 列有上述問題，應全數複核。

### M3. 子表結構化欄位系統性 null

- second_stage_items：item_type、description 兩年全 null（4,178＋4,089 列）；requirement 有值僅 337/312 列。權重和本身一致（sw+tech>100 者 0 列）。
- screening_sequences：subjects 全 null（11,796＋11,267 列），只有 description 文字；over_quota 每系 1–4 列、tie_break 2–4 列；無 tie_break 者 115 有 74 列、116 READY 68 列（多為青年儲蓄/特殊組，樣本 seq=x/0 者皆此類，未必錯誤，但 READY 未註記）。
- screening_subject_rules：multiplier null 115 有 2,588/5,965（43.4%）、116 有 2,543/5,798（43.9%）；requirement 與 multiplier 皆 null 者 1,054/1,023 列，涉及 745/727 個 admission。查 source_text 為 `--|--|*1.00` 型，即只採計加權、無檢定無倍率，屬合法型態；但 score_method（*1.00 等）與 multiplier 語意未在 schema 註明，易誤讀。倍率值域除 M1 外合理（2–30，眾數 3）。
- 子表孤兒 0、rules 科目重複 0、second position 重複 0；116 無「審查資料」second item 者 82 列＝detail 78＋secondStage 1＋其餘 3 列（待查，未逐一列名）。

### M4. quota=0 十二列（sieve_standard_ocr 111–114）

department_admissions 無 quota=0。sieve 12 列：111: 001722；112: 016322、020462、079422；113: 001082（女）、013342、027342、035122、050392、050412；114: 038012、046222。其中 accepted 6 列（079422、027342、035122、050392、050412、046222）、pending 6 列。多列系名 OCR 損壞（「希革組庚組」「屯划-管理組」「蔭用物理友化學系」「行負流通管理組」）或附帶 grammar/mul_implausible reasons（如 mul_math_a=535、mul_chinese=53），quota=0 應視為 OCR 未讀到，改 null＋flag；accepted 者不應以 quota=0 通過。001082 gender=女 quota=0，疑性別分列未正確拆分。

### L1. 其他

- admission_schedule：fee=0 兩年各 19 列，集中學校 007（9）、108（3）、113（7），兩年一致，疑真免甄試費，非錯誤（未外部核對）。fee 值域 0–1,500 合理。日期順序：115 有 1 列 material_deadline 早於 notification_date；116 無。second_stage_date 有值 115 僅 794/2,206、116 有 1,749/2,240，語意口徑兩年不同（115 疑只存部分），未註記。
- 115 layout_version：layout-B 1,197、null 1,009；extraction_method 全 null。116 extraction_method 有值。來源追溯口徑兩年不同（115 sha/parser 皆有值）。
- departments.name「屯蒙-…」9 列（013332–013412）疑為專有招生名稱，未核對，不列錯誤。
- 116 quota 總和 50,738 vs 115 的 50,450、校級總額大致穩定，支持「校內錯位」而非總量錯誤。

## 估計錯誤率

| 範圍 | 指標 | 估計 |
|---|---|---|
| 116 READY 2,100 | 名額/對齊量級錯誤（跨年比 ≥3） | ≥18.3%（樣本 48/262；全量對 392/2,162=18.1%） |
| 116 READY | 特殊組別名額不合理（全量任一） | 78 列（3.7%，為 C1 子集下限） |
| 116 | APCS quality 誤標 | ≥51 列（27 READY 應 PARTIAL＋24 PARTIAL 原因不成立） |
| 116 全部 | first_stage_weight 缺漏未標 | 100%（2,240 列） |
| 115 READY 2,206 | 內部一致性錯誤 | 低：檢定不一致 0、權重和不一致 0（tech 解釋後）；但 APCS 子表內容錯誤 63 系（2.9%）、review 結構化缺漏 100% |
| 兩年 | review/seq/second 結構化欄位 null | 100%（schema 未填，非逐列錯誤，但 READY 語意過寬） |
| sieve 111–114 | quota=0 | 12/9,622（0.12%），其中 accepted 6 列 |

樣本整體：623 列中，116 列（308）至少 57 列有量級名額異常或 APCS 誤標（18.5%）；115 列（315）除系統性結構化 null 與 APCS 內容外，未見逐列量級錯誤，名額異常皆可歸因於 116 對照列。

## 建議（不執行，待裁決）

1. 116 READY 先降級為未驗證，逐校以官方 116 索引核對代碼—系名—名額，重建 department_year_identity（identity_confidence 不可全 null 複製），再決定重抓 detail 或修正對照；優先 004、006、011、015、021、022、050 及同名重複 48 組。
2. APCS：115 子表內容作廢重抓；116 以系名＋官方標記重判 PARTIAL 集合。
3. quality 口徑：READY 應要求 first_stage_weight、review 結構化、APCS（適用者）齊備，否則 PARTIAL 並在 null_reason 列明；null_reason 統一命名。
4. sieve quota=0 改 null＋flag，accepted 6 列退回 pending。
5. manual-local 7 列全數複核來源。

## 限制

- 本次為 DB 內部一致性＋跨年對照稽核，未逐列對官方簡章；C1 為強推論（特殊組別名額、位移檢驗、同名新舊代碼三重證據），但「官方代碼重編 vs parser 位移」需官方 116 索引確認。本次嘗試抓取一官方 detail 頁失敗（網路錯誤），未再重試。
- 樣本逐列檢視欄位為主表＋子表彙總（筆數/權重和/倍率），未逐列讀 second_stage/review/seq 全文；全文僅抽查個案（004102/004112、001012、011352 等）。
- 115 本身若有與官方不符但內部一致的錯誤，本方法無法發現。
