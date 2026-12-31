# 殘留修復線4：116 一階權重全 null 盤點（2026-12-31）

狀態：**PARTIAL（官方值不可由 repo/DB/網路搜尋全量重建；桌面 detail 為正解）**。
本線未寫 DB（僅 SELECT，經 `scripts/neon_exec.py`）、未 commit git、未程式抓取 CAC
（robots fail-closed 沿用 repairB/laneC 先例；網路部分僅搜尋引擎結果，第三方僅交叉驗證）。
產物：`sql/residual-lane4-weight-select.sql`（13 SELECT，已實跑）、
`sql/residual-lane4-weight-select2.sql`（5 SELECT，已實跑）、
`sql/residual-lane4-weight-partial-dryrun.sql`（§1 模擬已實跑；§2 gated UPDATE 草案
預設 ROLLBACK、**未執行**；三檔 pglast 解析 PASS）。

## 結論先行

1. **根因已定位：不是官方沒給、不是 parser 沒抓，是 116 匯入鏈把欄位丟掉。**
   parser 兩種 layout 都產出 `overallFirstStageWeight`
   （`parser.ts:177,213,317`、`layout-b.ts:122,164,387`，115 路徑經
   `fromDetail/toDbRecords/loaders` 正常入庫），但 116 candidate 產生器
   `scripts/p6-quality-classification.ts:293-308` 的 candidate 物件**沒有**
   `overall_first_stage_weight` 欄位，匯入器 `scripts/p6-import-116.ts:252-254`
   的 INSERT 欄位清單也**沒有** `first_stage_weight/second_stage_weight`。
   三支腳本（candidate/import/p13-children）grep 該欄位 0 命中。
   因此桌面 detail JSON（`data/processed/.../detail/`，不在 git）應仍保有
   2,162 列的官方值，重跑 candidate+import 修復即可回填，不需重新採集這 2,162 列。
2. **repo/DB 內無官方值可直接回填**（盤點見 §2）：索引摘要無權重欄、衍生檔無權重欄、
   子表 source_text 無一階權重、115 值不可跨年套用（bridge exact 列中
   103/1,904 列 116 推導值與 115 實際值不同，逐年確實會變）。
3. **推導值可算且經 115 全量回測精確，但不得寫入官方欄位。**
   `derived = 100 − Σsecond_stage_items.weight − tech_shared.weight`
   （attributed_to_stage2 的 tech 權重已含在二階項目內，不重扣）：
   115 年 2,200/2,200 列與實際 `first_stage_weight` **逐列精確相等**（三類
   no_tech 2,141、tech_attributed 16、tech_shared 43 全數 exact，mismatch 0）。
   116 可推導 2,161 列（detail 78 + 009432 共 79 列無二階項目不可推導）。
   但推導值 provenance 是「由官方組件算出」而非「官方原文」，寫入
   `first_stage_weight` 會冒充官方值，且組件若缺漏（如 009432 型）推導會靜默高估；
   正解是獨立 derived view/欄位 + 方法標記（§5），官方欄位等桌面回填。
   唯一不可推導判定的是 **derived=0 且 rules=0 且有 tech 的 7 列**：
   115 對照顯示 explicit `0%` 288 列全 rules>0，而 null 6 列全 rules=0+tech
   （純術科、官方欄位應為空白/不適用）——這 7 列寫 0% 就是補假值，必須維持 null。
4. **READY 口徑現況（repairA+B 已執行後實測）**：116 READY 2,097 / PARTIAL 143
   （detail78 + apcs61 + quota_index_mismatch3 + secondStageItems1），
   `first_stage_weight` 2,240/2,240 null、`second_stage_weight` 全表
   （111-116 共 4,644 列）全 null，null_reason 無任何權重 token。
   嚴格 PARTIAL 標記會使 116 READY 歸零（§4），執行時點須裁決，
   建議桌面回填先行、標記殿後，或接受 API 116 全滅的止血期。

## 1. DB 現況實測（SELECT，2026-12-31）

| 年 | 列 | quality | first_w 非 null | second_w 非 null |
|---|---|---|---|---|
| 111-114 | 198 | NULL 全 | 0 | 0 |
| 115 | 2,206 | READY 全 | 2,200（null 6，純術科） | 0 |
| 116 | 2,240 | READY 2,097 / PARTIAL 143 | **0** | 0 |

- 116 provenance：layout-B 2,161（parser v0.1.0、sha 全有、READY 2,096）+
  layout-A 1（v0.2.0、READY）+ 索引摘要 78（無 sha/parser、PARTIAL 全）。
  即 detail 已採集 2,162 列，權重缺失與 detail 缺失無關，純匯入鏈遺漏。
- 二階子表：116 有二階項目 2,161 列 / 4,089 項目，weight 全非 null、全可解析
  （`N%` 格式）、0% 項目 6 個；權重和 =100 者 283 列、<100 者 1,878 列、>100 者 0。
  tech group 60 列（shared 42、attributed 18、unstated 0）。
  115 對照：二階 2,206/2,206 列、tech 65 列（shared 47、attributed 18）。
- 權重欄位全庫僅四處：`department_admissions.first/second_stage_weight`、
  `second_stage_items.weight`、`tech_screening_groups.weight`（+ view 投影，
  `v_admission_wide` 116 first 非 null = 0，僅透傳不推導；學生偏好表 weight 無關）。
- 子表原文無藏值：116 screening rules source_text 含 % 者 0/5,798；
  notices/review 含 % 或「佔…比例」者各 4 列（審查原文，非一階權重）；
  second_stage source_text 的 % 即二階權重本身。
- 115 一階權重值分布：0% 288、5% 11、10% 250、15% 14、20% 294、25% 33、
  30% 455、35% 42、37% 2、40% 423、45% 37、50% 351、null 6。
  116 推導分布形狀一致（0:287、10:243、20:298、30:439、40:414、50:340、
  60:1、null:79 等），無異常值域（min 0、max 60、越界 0）。

## 2. 來源盤點（逐項判定）

| 來源 | 含一階權重？ | 判定 |
|---|---|---|
| repo 索引摘要 `116-school-data-manual-capture.md`（2,240 碼） | 否（權重/佔總 0 命中；欄位僅系名/quota/性別/外加/費用/日期等） | 不可用 |
| repo `115-116-admission-rate-calculation.json`（4,368 列） | 否（weight/first_stage 0 命中） | 不可用 |
| repo `116-children-dryrun.json` | 否（僅計數/樣本） | 不可用 |
| repo detail HTML / detail JSON / candidate JSON | 不在 git（`.gitignore` 排除 data/raw、data/processed）；candidate 本身就沒這欄 | **桌面 detail JSON/HTML 為正解**（2,162 列） |
| DB second_stage_items + tech 權重 | 組件齊（2,161 列可推導） | 僅可產 derived，不得冒充官方（§3） |
| 115 同系值（bridge exact_unique 1,957） | 1,951 列有 115 值 | 不可套用：116 推導與 115 值不同者 103 列（5.4%），二階和改變 104 列；base_only 124/none 159 無配對 |
| 官方網路來源（CAC 簡章/校系分則） | 存在（簡章 2026-11-03 公告、64 校 2,240 系組，搜尋結果與 DB 母體一致） | 程式抓取 fail-closed（robots 抓取失敗先例）；桌面人工/CDP 採集 78+1 列，2,162 列不需重抓 |
| 各大學系網（如臺大森林系 116 頁） | 逐系有「學科能力測驗佔總成績比例」 | 官方但逐系分散、格式不一，僅抽樣交叉驗證，不作全量來源 |
| 第三方整理（御藍教育、TKB、1111 等） | 有統計與逐系例 | 僅交叉驗證，不進正式表（使用者指示） |

網路交叉驗證（provenance/信心標記）：

- **官方抽樣 1 列**：國立臺灣大學森林環境暨資源學系系網 116 個人申請頁
  （https://www.fo.ntu.edu.tw/zh_tw/recruit/recruit1/b1 ，搜尋結果，信心：官方系網、
  頁面自註「僅供參考，實際以本校公告為準」）載學測佔 50%、審查 20%、口試 30%；
  DB 001412 二階 = 審查資料 20% + 口試 30%，推導 50，與官方頁一致。✔
- **第三方抽樣 1 列**：御藍教育以 001012 中國文學系 116 分則為例載
  學測 40%、審查 25%、語文測驗筆試 20%、寫作筆試 15%
  （https://www.royalblue-education.com/guides/columns/personal-application-stage2-portfolio ，
  信心：第三方整理自甄選會分則）；DB 二階 25+20+15=60，推導 40，一致。✔
- **第三方聚合**：同站稱 116 一般校系 1,995 個（不含術科/APCS 等特殊條件）、
  學測佔 0% 者 238 個；DB 推導 0 者全體 287 列，差額 49 列落在特殊條件集合
  （2,240−1,995=245）內，量級相容，無矛盾。信心：聚合級，僅作合理性檢查。
- CAC 官方頁本身搜尋引擎無索引結果（site:cac.edu.tw 0 命中），且 robots
  fail-closed 先例未解除，本線未直連 CAC；官方簡章存在性由高中/大學公告
  交叉確認（2026-11-03 公告、12-01 紙本發售）。

## 3. 推導值驗證細節（derived，非官方）

- 公式：`100 − Σsecond_stage − (tech_status='shared' ? tech_weight : 0)`。
  attributed_to_stage2 時 tech 權重已作為二階項目入列（layout-b.ts:184-185
  歸屬規則），重扣會少算；115 回測證明此式三類全 exact。
- 115 回測：2,200 列有官方值者 exact 2,200、mismatch 0；
  6 列官方 null 者推導皆 0 且 rules=0+tech（純術科空白型）。
  即推導誤差在 115 為零，條件是二階/tech 組件完整。
- 116 覆蓋：可推導 2,161（READY 2,097 全可推導；PARTIAL 中 apcs61+
  quota3 可推導，detail78+009432 不可）；derived=0 共 287
  （rules>0 者 280，依 115 型態應為 explicit 0%；rules=0+tech 者 7，
  應為來源空白，derived 必須回 null）；has_zero_weight_item 6 列
  （二階 0% 門檻型項目）不影響總和公式。
- 風險：116 二階組件完整性未逐列以官方原文驗證（APCS 61 列二階是否含
  APCS 權重組件未知——APCS 為篩選條件非總成績組件，115 型態支持不含）；
  因此 derived 信心標記為「115 回測精確、116 待桌面原文 diff 定案」，
  桌面回填時應先跑 derived vs overallFirstStageWeight 全量 diff，
  預期差異僅 7 列空白型；若出現其他差異，以官方原文為準並追查組件缺漏。

## 4. PARTIAL 標記方案（null_reason token + quality v4 影響）

Token 設計（沿用既有 camelCase 欄位型 token，如 secondStageItems）：

- `firstStageWeightMissing`：官方值應存在但 DB 缺失（116 共 2,233 列，
  含 detail78——其官方值存在性未證，但缺失原因已由 detail_not_captured 涵蓋，
  此 token 為補充揭露）。
- `firstStageWeightSourceBlankUnverified`：純術科空白型 7 列
  （derived=0、rules=0、tech 存在）；來源確認空白後應轉為
  not-applicable 語義（需新欄位/旗標，如 `first_stage_weight_status`），
  在此之前不得寫 0%、不得宣稱已驗證完整。
- quality v4 preserved 條件：token 僅在 `first_stage_weight IS NULL` 時保留
  （比照 repairA 對 identity_mismatch/apcsRequirementsMissing 的保留要求）；
  v4 computed reason 應加入 firstStageWeightMissing 判斷，否則重跑 v3
  會把標記洗掉。source-blank 型在 not-applicable 旗標建立前維持 PARTIAL。
- `second_stage_weight` 全表 null：115/116 皆然，parser 本就產 null
  （fromDetail.ts:187 overallWeight:null），屬未建模欄位而非缺漏，
  建議文件化為「不使用，二階權重以 second_stage_items 為準」，
  不加 token、不補值（100−一階同樣是推導）。

影響筆數（§1 模擬實跑）：

| 情境 | 116 READY | 116 PARTIAL | 說明 |
|---|---|---|---|
| 現況 | 2,097 | 143 | 權重缺失未揭露 |
| 嚴格標記（全 2,240 加 token） | **0** | 2,240 | READY 2,090 加 Missing、7 加 SourceBlankUnverified、PARTIAL 143 加 Missing |
| 同規則套 115 | 2,200 | 6 | 6 列純術科空白型；規則須明示年度範圍或接受 115 同步降級 |
| 桌面回填後（預期） | ≈2,090 | ≈150 | 2,162 列回填官方值（含 explicit 0%）、7 列空白型維持 PARTIAL 待旗標、detail78 補採後另評、009432 待 detail 修復 |

執行建議：嚴格標記使只回 READY 的列表/詳情 API 116 全滅，屬止血級動作；
若桌面回填可在短期完成，先回填再標記殘餘（7+79 列）衝擊最小；
若回填時程不明，應先標記或至少在 API/文件揭露「READY 不含一階權重完整性」，
不得維持現況宣稱。草案 SQL §2 已備 guard（pre-state 2097/143/2240 不符即 abort）
與 ROLLBACK，執行須 coordinator 裁決 + 備份 branch 確認。

## 5. 桌面待辦清單（依序）

1. **修 candidate/import 遺漏（根因修復，防再犯）**：
   `p6-quality-classification.ts` candidate 加
   `overall_first_stage_weight: record.overallFirstStageWeight ?? null`；
   `p6-import-116.ts` INSERT/UPDATE 加 `first_stage_weight` 欄；
   加 regression test（116 fixture 或合成 record 斷言權重不遺失，
   比照 laneC APCS regression 模式）。驗收：candidate JSON 2,162 列
   權重非 null 數與 detail JSON 一致（預期約 2,155，差額為空白型）。
2. **由既有 detail JSON 產回填 VALUES SQL（不重新採集）**：
   讀 `data/processed/official/116/application/detail/*.json` 的
   `departmentCode + overallFirstStageWeight`，與 DB 以系碼對帳
   （2,162 碼、sha 一致性抽查），先跑 derived diff（§3，預期僅空白型差異），
   dry-run 後經裁決 UPDATE `first_stage_weight`（僅現 null 列、保留 audit before 值）。
   驗收：116 first 非 null = 回填實測值；explicit `0%` 與 null 空白型分開計數；
   權重和三表聯算 =100 者與 115 同口徑報告。
3. **detail 78 + 009432 補採/修復**：78 列依 laneC §5 步驟 4 CDP 人工監督採集，
   解析時一併取得一階權重；009432（音樂學系演奏唱組，二階/tech/rules 皆 0）
   查 detail 原文確認是否純術科空白型或解析遺漏。
   驗收：79 列逐列有官方值或空白型證據，不得以推導/115 值填充。
4. **空白型旗標裁決**：7 列（+115 的 6 列）確認來源空白後，
   建 `first_stage_weight_status`（official / source_blank_not_applicable /
   missing）或等效旗標，quality v4 據此放行 READY；在此之前維持 PARTIAL+token。
5. **quality v4 納入**：computed reason 加 firstStageWeightMissing、
   preserved token 條件（§4）、guard 重定基線；文件同步 READY 定義
   （含一階權重）與 116/115 分布數字。
6. **derived view（可選，演算法急需時）**：依草案 §3 建
   `v_first_stage_weight_derived`（derived 值 + derivation_method +
   derived_status，空白型回 null），消費端必須揭露推導 provenance，
   桌面回填完成後 derived 僅作對帳、官方欄位為準。

## 6. 完成 / 部分 / BLOCKED

- 完成：根因定位（candidate+import 雙遺漏，檔案行號實證）；DB 全量盤點
  （現況/子表/原文藏值/115 回測/bridge 對照/quality 影響模擬，SELECT 實跑）；
  repo 來源盤點（索引摘要/衍生檔/dryrun 皆無權重）；網路官方/第三方交叉驗證
  抽樣 2 列 + 聚合 1 項（provenance/信心已標）；token 設計與 gated 草案 SQL。
- 部分：derived 2,161 列可用但未以 116 官方原文逐列驗證（待桌面 diff）；
  空白型 7 列為型態推論（115 型態 + parser 行為），未見 116 原文。
- BLOCKED：官方值全量回填（待桌面 detail JSON，2,162 列）；
  detail78+009432 權重（待補採/查原文）；嚴格 PARTIAL 標記執行
  （待裁決時點，READY 歸零衝擊）；CAC 程式抓取維持 fail-closed，
  未因網路搜尋授權而解除（搜尋結果 ≠ robots 許可）。
- DB 修改 0、repo 修改 0（產物僅本報告 + 3 支 SQL 草案於 admission-ai-p0-work）。
