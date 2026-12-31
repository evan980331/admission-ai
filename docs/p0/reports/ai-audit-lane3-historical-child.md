# AI 稽核線3：111–114 NULL 198、historical、子表一致性（2026-12-31，DB 唯讀 SELECT）

## 結論先行

1. **198 不是 001 校、也不是 111–114 母體**：是**單一學校 003 國立中興大學**四年的完整系所（48+49+50+51），即 p10-official NCHU 單校官方資料。對照同年 OCR 碼集合（111:2,146／112:2,185／113:2,176／114:2,137 碼、64 校），DA 111–114 覆蓋率僅約 **2.2%**。任何「111–114 完整性」宣稱若以 198 為分母都是口徑錯誤；正確口徑是「中興單校完整、全國母體未建」。
2. **historical 三表在正確 join 下完全一致，但 join 鍵是陷阱**（見 §2）：以系名身分（department_year_identity）橋接時 HR↔HAR 198/198 全欄相等；以 department_code 直 join 111–113 會產生 115/141 列 quota 假矛盾。嚴重度不在資料本身，在**消費端若用錯鍵會靜默算錯且無報錯**。
3. **子表結構完整性良好**（孤兒 0、重複 0、position 無缺口、權重和無 >100），真正的問題是**語義層**：review_requirements 結構欄全 null 只剩原文 blob、116 notices 與 review 全量重複、second_stage_date 跨年萃取語義不同、apcs_requirements 內容根本不是 APCS 要求、null 在不同表/年度代表相反意思。

## 1. 111–114 DA 198 口徑

| 年 | DA 列 | quality | 學校 | quota | 檢定欄（7 科） | 一階權重 | null_reason | 子表 |
|---|---|---|---|---|---|---|---|---|
| 111 | 48 | NULL 全 | 003 中興 | 全有 | **全 null** | 全 null | 全 null | **全無** |
| 112 | 49 | NULL 全 | 003 | 全有 | 全 null | 全 null | 全 null | 全無 |
| 113 | 50 | NULL 全 | 003 | 全有 | 全 null | 全 null | 全 null | 全無 |
| 114 | 51 | NULL 全 | 003 | 全有 | 全 null | 全 null | 全 null | 全無 |
| 115 | 2,206 | READY 全 | 64 校 | 全有 | 部分有值 | 2,200/2,206 | 全 null | 近全 |
| 116 | 2,240 | READY 2,100／PARTIAL 140 | 64 校 | 全有 | 部分有值 | **全 null** | PARTIAL 140 全有 | 見 §3 |

判斷：

- **【高】null 語義衝突**：115/116 檢定欄 null =「該科無檢定要求（--）」（115 國文 null 1,197/2,206 為正常分布）；111–114 檢定欄 null =「未蒐集」。同一欄位、同一 null、相反意思，唯一區分器是 `quality_status IS NULL`。演算法若查歷史年趨勢而未過濾 quality，會把中興 111–114 解讀為「無任何檢定門檻」，落點判斷系統性偏寬。null_reason 本可承載此區分，但 198 列全 null——**這是 198 列最該補的欄位**（標記如 `historical_quota_only`），成本低、防呆價值高。
- **【中】quality NULL 與 PARTIAL 不對稱**：116 缺 detail 的 78 列標 PARTIAL+null_reason，111–114 缺得更多（檢定/權重/全部子表）卻是 NULL 未評級。評級體系對「已知不完整」有兩種表示法，消費端須同時處理，漏一種就誤判。建議政策裁決：歷史列 either 補 PARTIAL+reason，or 明文定義 NULL=歷史未評級且查詢層強制排除。
- 198 列本身品質不差：quota 全有、source_url 全有、與 OCR quota 經 identity 橋接比對僅 1 列不合（112 年 003292 水土保持：HAR/DA quota 29 vs OCR 20，待查哪邊錯——OCR 97.7% 正確率下此列屬預期誤差量級，但因是官方 NCHU 來源 vs OCR，應以官方為準並標記）。
- final_quota、admission_result_type 全年全 null（111–116 皆然）：死欄位，不影響現行演算法，但 schema 文件若宣稱有此資料即為假。

## 2. historical 三表一致性

### 2.1 historical_results（198）↔ historical_admission_results（1,405）↔ identity

- HR 198 = DA 198 同一集合（同年同系 quota 差異 0、無 DA 對應 0），來源標記完整（result_source =「NCHU S4-B{年} 個人申請錄取標準」、aggregate、result_year 對齊）。
- **【高】系碼位移陷阱（已實證）**：111 年會計學系當年碼 003082、主檔（115）碼 003092；111–113 共 126/147 列當年碼 ≠ 主檔碼（114 起對齊，差異 0）。identity 表正確記錄此映射（198 列 confidence=100），經 identity 橋接 HR↔HAR：**198/198 quota/applicants/screened/admitted/waitlisted 全相等**。但若消費端以 `departments.department_code = har.department_code` 直 join（最直覺的寫法），111–113 僅 join 到 141 列且其中 **115 列 quota 不合、120 列 applicants 不合**，且 join 不到的 6 列與多出的 6 列（003082/003182/003282 等）不會報錯——是典型的靜默錯位。緩解：查詢層/view 必須封裝 identity 橋接，禁止裸 code join 跨年；此規則應寫入 AGENTS.md 紅線級別。
- identity 覆蓋本身即瓶頸：111–114 identity 僅 198 列/1 校（其餘 63 校無橋），115 全 2,206、116 僅 2,162（缺 78 = detail 缺漏列，與 PARTIAL 78 對齊）。confidence 僅 198 列有值（=100），其餘 4,368 列 null——信心欄位實際未運作，不能用於過濾。
- HR 欄位缺口：average_score 全 null；second_stage 僅 111 年有值（112–114 全 null，與 HFC 中 second_stage_applicants 112 起 missing_source 互證，屬來源缺，非萃取漏）；waitlisted 每年恰 1 列 null（與 HFC waitlist missing_source 每年 1 列對齊，推測同系無備取，屬真值缺口已正確標記）。

### 2.2 historical_admission_results（1,405）：碎片而非母體

| 年 | 列 | 學校 | 有 applicants/admitted | 僅 quota |
|---|---|---|---|---|
| 111 | 454 | 48 | 48（中興） | 406 |
| 112 | 268 | 30 | 49 | 219 |
| 113 | 315 | 30 | 50 | 265 |
| 114 | 368 | 33 | 51 | 317 |

- **【高】結果欄覆蓋 = 中興單校**：applicants/first_stage/admitted/minimum_score 僅 198 列有值，其餘 1,207 列只有 quota。任何以 HAR 訓練/回測錄取機率，樣本 = 單校四年的自選擇樣本，泛化宣稱不成立；這與「未回測不稱準確率」紅線直接相關——目前連回測母體都不存在，只有中興 pilot。
- final_admission_count 全 null（1,405/1,405）；second_stage_registered 僅 111 年 48 列。
- quota=0 共 25 列（111:4／112:5／113:7／114:9，集中 015/021/099 等校）：與停止點文件「quota=0 共 12 列待審」數字不一致（該 12 應為另一口徑，如 DA 116）。quota=0 在個人申請多為外加/特殊組或萃取把「--」讀成 0，違反 null≠0 紅線的嫌疑未清，**在裁決前應視為不可信值**，演算法須排除或標記。
- 邏輯檢查乾淨：admitted>applicants 0、screened>applicants 0、碼格式異常 0、學校碼皆在 schools 內。

### 2.3 historical_field_completeness（21,194）

- 覆蓋碼數 3,690（111:1,181／112:767／113:779／114:963，學校 57/41/42/44），**遠大於 HAR 的 1,405**：HFC 有而 HAR 無的碼 2,285 個，HAR 全部被 HFC 涵蓋（反向 0）。即 HFC 是舊 OCR 萃取宇宙的欄位狀態表，HAR 是其中被提升的碎片。兩表分母不同，**不可用 HFC 完整率推論 HAR 完整率**。
- field_status：extracted 17,572／manual_review 2,825（13.3%）／missing_source 599／verified 198（=中興 quota，與 HR 來源一致）。manual_review 逾一成未清，代表 HFC 標記的欄位值有 13% 未經人工確認；quota 欄經比對與 HAR 0 差異（1,405 列），此欄可信，其餘欄位（dept_name/gender/check_*）的 manual_review 集中處不可直接入正式表。
- confidence：verified 與 missing_source 全 null，extracted 僅 15,399/17,572 有值——信心欄位不可作統一過濾器。

## 3. 子表一致性（115/116；111–114 子表全空）

覆蓋總覽（distinct DA）：second_stage_items 8,267 列/4,367 DA；review_requirements 4,368/4,368；screening_subject_rules 11,763/4,354；admission_schedule 4,446/4,446；admission_notices 8,902/4,445；screening_sequences 23,063/4,368；special_requirements 13,497/2,461；apcs_requirements 387/63。
**孤兒列五表皆 0；(admission_id,position) 重複皆 0；position 缺口皆 0；同 DA 同名 item 重複 0。** 結構層無問題，以下皆語義層。

### 3.1 second_stage_items（8,267）

- 權重全為 `N%` 文字、name/source_text 全有；item_type、description **全 null（8,267/8,267）**——分類欄死掉，演算法若需區分面試/審查/術科只能靠 name 字串比對（審查資料 4,364、面試 2,954、口試 216…名稱未標準化，口試/面試/面談並存）。
- **權重和 ≠100 多數為正常**：二階項目和 <100 是因一階權重佔 remainder。115 年 first_stage_weight + 二階和 =100 者 2,157/2,206；不合 49 列**全為音樂/美術/設計術科系且全有 tech_screening_groups**——缺的份額在術科表（125 組，weight_status shared/attributed_to_stage2 兩種語義並存）。判斷：不是資料錯誤，但**權重完整性驗證必須三表聯算**（DA 一階 + second_stage + tech），只驗二階和會誤報 3,794 列（<100 者）或漏報術科系。
- **【中】116 年一階權重全 null**（2,240/2,240），second_stage_weight 更是全表全 null（4,644/4,644）。116 READY 2,100 列的權重完整性因此**無法驗證**——READY 標記在此欄位上無證據。消費端若以 100−二階和推一階權重，是把 null 補成推論值，須明文禁止或標記為推定。
- weight=0% 11 列（體育百分等級 7、主修原始成績 2、職能治療概論 2）：推測為門檻型/原始分項目，0% 不等於不重要，演算法若按權重排序會把門檻項目沉底。低嚴重，需語義標記。
- 116 有 1 列 DA 有 review 無 second_stage（009432 音樂學系演奏唱組，PARTIAL/null_reason=secondStageItems）——標記正確，屬已知缺口。
- requirement 僅 649/8,267 有值（60分/70分等門檻），null = 無門檻或未萃取不可分，同 §1 問題但影響較小。

### 3.2 review_requirements（4,368）【高】

- **結構欄全滅**：category_code/category_name/required/minimum_count/maximum_count/description/restriction **全部 4,368/4,368 null**，每 DA 恰 1 列，僅 source_text 有值（115 平均 165 字、116 平均 93 字，內容為「修課紀錄(A)、多元表現(F、G…)」原文）。
- 影響：學習歷程證據模組若要做「該系要求哪些類別/必備選備/件數上下限」的結構化比對，**此表目前零可用結構**，只能即時 parse 原文或回 null。表名與列數（4,368）會給人「審查要求已結構化」的假象，是本線最容易誤導後續開發的一張表。建議文件明標「原文存放表，結構化未做」，或排入 A–Q 代碼 parse（原文格式高度規則，parse 可行性高）。
- 116 admission_notices type=review_items 2,162 列與本表 source_text **逐字相同 2,162/2,162**：同一內容雙表存放。任何跨表計數/全文搜尋會 double count；且更新時兩處易漂移。應裁決單一真源。

### 3.3 screening_subject_rules（11,763）

- 無重複科目、position 無缺口；status 全 active（無歷史版本語義）。
- multiplier（篩選倍率）null 5,131（43.6%）、score_method（採計加權 *1.00–*2.00）null 1,770、兩者皆 null 1,195 且該 1,195 列 requirement 全有值——即「僅檢定、不篩選不採計」科目，語義自洽。**但 multiplier 與 score_method 名稱相近、數值域重疊（1.5/2 兩邊都有）**，兩者同時有值的 6,057 列數值全不相等（本就不同概念）；開發者若誤用 multiplier 當採計權重，篩選分數全錯且不易察覺。建議欄位文件/命名澄清（screening_ratio vs score_weight）。
- 與 DA 檢定欄交叉：國文 requirement 不合僅 2 列（116 年 004012 中國文學系 rule=前標 vs DA=頂標；004332 醫學系 rule=均標 vs DA=null）——雙寫入路徑已出現漂移，雖僅 2/3,253，但證明 DA 檢定欄與 rules 表是**兩份可獨立漂移的副本**，應裁決真源（建議 rules 為真源、DA 欄為唯讀投影或廢棄）。
- 115 年 6 列 DA 無任何 screening rule 且 first_stage_weight null（008432、009432、020672、023292、031222、050752，全音樂/美術/設計）卻標 READY：術科系不採學測篩選屬合理，但 READY 定義未區分「不適用」與「已驗證完整」，同 §3.1 權重問題——**READY 目前是「detail 已取得」而非「每欄已驗證」**，文件與 API 應如此明示。
- 116 無 rule 者 86 列 = detail 78 + APCS/術科 8，與 PARTIAL 口徑大致對齊。

### 3.4 admission_schedule（4,446）

- 115：fee/material/result/recheck 全有，notification 2,185/2,206（21 null 且 source 亦 null，真缺口未標 reason）。
- 116：READY 全欄齊；PARTIAL 中 62 列（APCS/secondStage 型）日期齊，78 列（detail 型）僅 fee + second_stage_date（來源 official-index-summary）——與 null_reason 分型一致，標記誠實。
- **【中】second_stage_date 跨年語義不同**：115 年日期僅 794/2,206 有值，但 source 有 1,878 列——區間日期（如「115.5.15至115.5.16」785 列）被存成 date=null+source 原文；116 年 date 有 1,749 列但 source 僅 78 列（index 型），READY 列 source 全 null——區間被壓成單日且原文丟棄。後果：跨年比較「二階日期覆蓋率」115 的 36% vs 116 的 78% 是萃取策略差異而非資料完整度差異；116 單日究竟是區間起日或唯一日無從查證。提醒/行事曆功能若用此欄，115 會漏 64% 系所、116 可能日期偏移。
- 日期倒置：material<notification 僅 1 列（115 社會工作學系兒少組 notification=2026-05-31，source「115.5.31」疑為放榜日誤植入通知欄，result=05-28 亦在其前）——單點錯誤，低嚴重，值得修。recheck<result 171 列：複查多為二階成績複查、期限可早於放榜，推測多數為真，惟 source 全為裸日期無欄位標籤，未逐列驗證前標「未驗證」不標錯誤。
- fee=0 共 38 列（115/116 各 19）：免甄試費系所存在屬合理，但與「未蒐集填 0」不可分；fee 全表無 null，代表 null≠0 原則在此欄未被使用，0 的真偽需抽驗。

### 3.5 admission_notices（8,902）

- **【中】type 語義按年切換**：115 全為 other（6,662 列，約 3/DA，平均 66 字）；116 全為 review_items（2,162）+ index_summary（78），每 DA 恰 1 列。前者是注意事項、後者是審查原文複本（§3.2）與索引摘要——同表同欄、年度不同義。跨年查詢 notices 必須帶 year+type 條件，否則把審查要求當注意事項呈現。
- 115 有 1 列 DA 無 notices（101022 運動健康與休閒學系）卻 READY：單點缺口，低嚴重。
- 無重複、無 position 缺口。

### 3.6 附帶：apcs_requirements / special_requirements / schools / departments

- **【高】apcs_requirements（387 列/63 DA，僅 115）內容不是 APCS 要求**：subject 值為「校系代碼/第一階段/指定項目甄試費/指定項目甄試日期/原住民外加名額/離島外加名額」各 63 列 + 9 列系名，multiplier/note 全 null。即 parser 把 APCS 組系所的整張分則表誤灌入此表，真正的 APCS 級分要求不在結構欄內。116 年此表 0 列與「APCS 61 PARTIAL」對照，代表 APCS 要求目前**兩年皆無結構化資料**；fit-check 若讀此表判斷 APCS 資格，會讀到甄試費當門檻。應標記為污染表、禁止消費，待 parser 修復後重建（與桌面 BLOCKED 的 APCS parser 項目同源）。
- special_requirements：115 年每 DA 固定 6 kind 列（value null = 無此限制，語義自洽）；116 僅有值者建列（261 列）。**同一「無限制」115 用 null-value 列、116 用無列表示**——跨年 join 計數會得出「116 限制大幅減少」的假結論。english_listening kind 116 年完全消失（115 有 2,206 列/27 有值），英聽要求改存 DA 欄（116 有 30 列），雙軌已分叉。
- schools：location/short_name/school_type **64/64 全 null**。影響：適合程度模組若含地區偏好、學校類型篩選，此三欄零資料，必須回 null/不可用，不得以校名猜測地區（校名含地名者如臺北大學不在本母體、且分校區問題）。補齊成本低（64 列公開資訊），但屬新資料蒐集需裁決來源。
- departments：group_name/academic_year 2,284/2,284 全 null，is_active 全 true。主檔是「115/116 聯集快照」而非逐年主檔，歷史系名只能靠 identity（僅中興）。departments 無 DA 者 0、schools 無系者 0，主檔無孤兒。

## 4. 嚴重度排序與建議（不執行寫入，待裁決）

| # | 問題 | 嚴重度 | 建議 |
|---|---|---|---|
| 1 | 跨年裸 code join 靜默錯位（111–113 115/141 假矛盾） | 高 | view/查詢層封裝 identity 橋接；AGENTS.md 明文禁止裸 join |
| 2 | 198 口徑誤讀（單校 vs 母體 2.2%）+ 檢定 null 語義衝突 | 高 | 198 補 null_reason/quality 政策裁決；文件分母明示 |
| 3 | HAR 結果欄僅中興 198，機率/回測母體不存在 | 高 | 模組文件明示 pilot 性質；不得以 HAR 宣稱泛化 |
| 4 | review_requirements 結構全 null + 116 notices 全量複本 | 高 | 明標原文表；裁決單一真源；評估 A–Q parse |
| 5 | apcs_requirements 污染（非 APCS 內容） | 高 | 標記禁用；parser 修復後重建 |
| 6 | READY = detail 已取得，非逐欄驗證（116 一階權重全 null、115 術科 6 列無 rule 仍 READY） | 中 | READY 定義文件化；API 回傳欄位級完整性 |
| 7 | second_stage_date 跨年萃取語義差（區間 null vs 壓單日丟原文） | 中 | 統一存區間起訖+原文；116 補 source |
| 8 | DA 檢定欄 vs screening rules 雙副本漂移（2 列） | 中 | 裁決真源，另一方投影/廢棄 |
| 9 | quota=0 25 列（HAR）真偽未清；fee=0 38 列 | 中 | 逐列裁決 null vs 0；演算法先排除 |
| 10 | schools location/type 全 null；notices/special 跨年表示法切換 | 中 | 地區功能先回不可用；跨年查詢強制 year 條件 |
| 11 | 單點：notification 誤植 1 列、115 無 notices 1 列、112 quota 29 vs OCR 20 | 低 | 逐列修/標記 |

## 5. 方法與限制

- 唯讀 SELECT 經 neon_exec.py 執行，未做任何寫入。數字為 2026-12-31 當下 Neon production 快照。
- 未驗證：recheck<result 171 列逐列真偽、fee=0/quota=0 逐列真偽、116 second_stage_date 壓縮規則（起日或唯一日）、HFC manual_review 內容正確性。以上標「未驗證」，非判定錯誤。
- 本線未查：sieve_standard_ocr 內部品質（另線）、115/116 DA 本體欄位（另線）、app 消費端實際 join 寫法（建議另線 grep 裸 code join）。
