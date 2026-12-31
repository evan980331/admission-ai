# admission-ai 方法稽核：AI 判斷 vs 程式代替判斷（2026-12-31）

稽核對象：`deep-lane2-review.md`、`deep-lane3-bridge-quota.md`、
`deep-lane4-quality056.md`、`deep-lane5-detail78.md`、
`residual-lane1..5`、`residual-integration.md`、`repairA/B/C.md`，
及證據檔 `repairC-evidence/`、`residual-lane3-evidence/`、
`deep-lane4-evidence/`、`residual-lane2-bridge.csv`。
唯讀，未改 DB。`deep-lane1` 無報告（evidence 目錄空），不在本次範圍；
受稽報告中未出現名為 snap 的方法，等價物為模板 kNN／hash 多數決／
數字分類器／canon 正規化，一併分類。

## 分類定義

| 類 | 定義 |
|---|---|
| **A AI 目視/閱讀定值** | AI 實際看 bitmap/原圖裁切，或讀官方原文，逐 hash/列/項給 verdict。同一 hash 傳播到多格是程式複製，但判斷本身是 AI 的（前提：切格幾何正確，AI 未逐格看上下文） |
| **B AI 判斷 + 程式輔助** | AI 讀證據摘要/來源做分類或裁決，程式負責抽取、計數、join、產生 SQL。證據本身多為程式產出 |
| **C 程式代替判斷** | parser/regex/規則/多數決/kNN/分類器/shape 規則/exact 比對/公式推導直接定值或定狀態，AI 只設計規則、看彙總或抽樣，未逐項看該格/列。抽樣驗證與回測不改變此分類 |
| **D 未判斷** | 保留 DB 值、維持 null、證據不足保留。誠實標示者不算誤判，但不得宣稱已盤點確認 |

程式計數、對帳、guard、SQL 產生本身是正當輔助；問題只在「內容正確/
完整」的結論由 C 類方法得出、卻以「已確認/已盤點」表述。

## 總結論

使用者判斷成立：**多數「全量確認」是程式規則代替判斷，AI 逐項判斷
只集中在少數區塊。**

- 真 A 類：OCR hash verdict（repairC 764 hash、lane3 各批 verdict）、
  056 校 20 列原圖目視、detail78 中 7 列官方原文 manual-parse、
  驗收抽樣目視（repairC 138 列、lane3 64 列）。
- B 類：bridge 283 筆逐筆裁決（讀程式產出的系名/名額/指紋摘要，
  非官方原文）、merge/regroup 集合、不能回填欄位的否定裁決、
  insufficient 9 保留、OCR 禁令分級解除決策。
- C 類（最大宗）：OCR 254,152 格中 AI 目視僅 13,811 格（5.4%），
  shape dash 161,862 + 程式確認 65,284 + 模板 kNN 4,230 =
  **231,376 格（91.0%）程式定值**，未驗證 8,965 格（3.5%）。
  其次：identity 1,112 列系名複製、bridge exact 1,957 列自動配對、
  review 44,156 代碼 regex 解析、derived 一階權重 2,154 列公式、
  quality 狀態 4,446 列規則判定、APCS 126 列與 schools 64 列轉錄。
- D 類誠實保留：sieve 未驗證 5,612 格、code 3,244 格、detail 64 列、
  insufficient 9、required/restriction 等欄位。這些報告有明標，
  問題不在隱瞞，而在整合層表述（如 `usable_reverified`、
  「閉集池已確認」）把 C 類講成已驗證。

## 逐報告分類

### deep-lane2（review_requirements）

| 項目 | 類 | AI 判斷證據 | 程式輔助/代替範圍 | 需 AI 重查 |
|---|---|---|---|---|
| A–Q 代碼名稱對照 | A | AI 讀 115 簡章乙表（ksvs 轉載 PDF，逐項列 A–Q）；116 以第三方+source_text 自引交叉，未讀官方 116 表 | 無 | 116 乙表 1 表（桌面） |
| category_code/name 展開 44,156 token／4,295 DA | **C** | 無逐列閱讀證據；AI 只設計文法並發現巢狀括號漏 23 列 | regex 解析定值；「0 壞 token」是程式自洽檢查，非原文核對；R/S/T 名稱 token 複製 | AI 逐列讀 source_text **4,368 列**（含 73 無代碼列），非 44,156 格逐格 |
| 73 無代碼列定性（面試文字誤置） | B/C | 無逐列 ID 清單；結論由「73/73 含面試」程式旗標 + AI 語意推論 | 字串比對計數 | 73 列逐列讀 |
| required/min/max 不回填 | B | AI 讀簡章總則（3 件/10 件上限、必備語意）；嚴格句型 2 DA 有 ID（115_001012、115_058012） | 句型 regex 計數（必備 16 列） | 不需；屬正確的 D |
| description 115 可填、116 缺失推論 | C | 無逐列閱讀 | 程式計數（115 說明 2,172 列、116 0/2,162、平均長度）；「parser 截斷」明標推論 | 116 說明段 2,162 頁原文（桌面） |
| source_text 與官方逐字一致 | D | 報告明言未逐列重讀，沿用採集信任鏈 | provenance join | 4,368 列對 source_url（與上同批） |

### deep-lane3（bridge + quota）

| 項目 | 類 | AI 判斷證據 | 程式範圍 | 需 AI 重查 |
|---|---|---|---|---|
| merge 18 + regroup 12 前身集合、63 邊 | B | 沿用 residual-lane2 逐筆裁決 + 長榮系主任公開說明；本線網搜逐校查無官方明載（負證據有列校名） | 名額合計、邊產生、群組總量 view、guard | 跨系 3 組（051562/051572、110092、017392–422）+ 大葉 042442/52 低信心 2 列，待 MOE ODS |
| 個別 1:1 對應不配、matched 維持 NULL | B | AI 裁決（正確的 D） | — | 不需 |
| insufficient 9 保留 | B/D | 逐筆表（017262/72、018042、045132、059292、059462/72、110032、113032）+ 網搜紀錄 | 候選名額合計 | 9 列待 MOE ODS，非 AI 可定 |
| quota 3 列定值 23/7/64 | **C/B** | 未讀官方分則頁（CAC 抓取受限，明標證據等級） | 索引檔對帳 + 總量閉合（50,738−132=50,606）程式證明；AI 推論索引值為真 | **3 列**官方頁逐列讀（011352/013012/015012） |
| 英聽「頂標」→NULL、ssr 規則刪除 | B | AI 值域判斷（A/B/C 級） | 分布計數（27+3） | 隨上 3 列 |
| 三列其餘 detail 為模板污染、維持 PARTIAL | B | AI 判讀指紋全同的意涵 | 指紋比對程式產出 | 3 列 detail 全欄桌面重採 |

### deep-lane4（quality v4 + 056）

| 項目 | 類 | AI 判斷證據 | 程式範圍 | 需 AI 重查 |
|---|---|---|---|---|
| 056 校 20 列全欄定版、33 格修正 | **A** | 8 張原圖裁切 `deep-lane4-evidence/056_{111..114}_{L,R}.png`；逐列 ID 1906–1910、4305–4309、6741–6745、9107–9111，chk/mul/sieve/tiebreak/quota/系名全欄 | DB 取值、裁切、SQL guard | 不需；此為全專案方法最完整的區塊 |
| quality v4 token 規則設計（preserved/條件清除） | B | AI 讀 schema 與歷線報告設計規則 | — | 不需 |
| quality 狀態逐列判定（115 2,206 + 116 2,240） | **C** | 無逐列閱讀；dry-run 分布為程式輸出 | 規則引擎定 READY/PARTIAL 與 token；v3 洗白證明亦為程式重跑 | 例外列 AI 審：preserved 81、空白型 13（116 七列+115 六列，ID 已列）、009432、quota 3、APCS 宿主 63+63；其餘屬規則執行，不逐列目視 |
| 同型串列波及其他校 general 列 | D | 未擴查，明標 | 建議程式掃描候選 | 範圍未定：須先掃描「chk 均標但 mul 串欄」特徵定候選數，上限為 112/113 general 列（報告未給分年數） |

### deep-lane5（detail78）

| 項目 | 類 | AI 判斷證據 | 程式範圍 | 需 AI 重查 |
|---|---|---|---|---|
| 中山醫 6 列（026272–026322）全欄 | A/B | AI 讀校方官方 PDF 全文，逐列行號 L3125–L3813，檢定/SSR/權重/審查逐列列出 | PDF 文字擷取（3,813 行）；token 位移對齊以同校 READY 列 parser 規則驗證——欄位對齊部分是規則輔助；名額/費/日期程式對帳 | 嚴格目視原版面複核 **6 列** SSR 欄位對齊（現為擷取文字閱讀，非版面目視） |
| 海大 021322 | A | AI 讀 CAC 官方快取全文（70 行，crawled 2026-12-05） | 擷取、對帳 | 同上 1 列版面（低優先） |
| 靜宜 7 列三日期（21 格） | B | AI 讀校方共通說明 PDF（103 行） | 校級日期程式套用到 7 個系所列；系所層級無逐列證據（青年儲蓄組二階日正確未推填） | 7 列分則頁確認日期適用 |
| 64 列未補採、無官方 PDF | B/D | 逐校搜尋紀錄 + 78 列逐列狀態表 | 清單產生 | 64 列桌面採集後 AI 讀（非重查，是未做） |
| 第三方交叉值不入庫 | B | 逐例列來源（017552、058312、017702） | — | 不需 |

### residual-lane1（app join）

| 項目 | 類 | AI 判斷證據 | 程式範圍 | 需 AI 重查 |
|---|---|---|---|---|
| 系名顯示查詢盤點（13 檔 overlay） | B | AI 讀程式碼改寫查詢 | grep 盤點、join 覆蓋計數（116 命中 2,240、改名 1,112） | grep 可能漏動態 SQL；AI 讀 route 全集複核（檔案級，非列級） |
| 116 系名正確性抽樣 31/31 | **C** | 無逐碼閱讀紀錄；與索引採集檔程式比對 | 確定性抽樣（每 97 列）+ 字串比對；比對對象是人工採集檔非官方頁 | 2,240 列系名對官方（與 repairB 同批，見下） |
| 111–114 fallback 198 列標源 | B | AI 語意裁決 | join + COALESCE 定值 | 不需（已明標非歷史系名） |

### residual-lane2（bridge 283）

| 項目 | 類 | AI 判斷證據 | 程式範圍 | 需 AI 重查 |
|---|---|---|---|---|
| 283 筆分類（配 81/拆 79/併 18/重組 12/新 84/不足 9） | B | 逐筆 CSV + 附錄 A 理由；官方來源僅約 15 筆有明載（淡江 014042/52、靜宜 018012/018382 ColleGo、彰師 023222/32、暨南五系+健康福祉、市北護理、長榮 051562/72），其餘為系名結構+名額+指紋推論 | 候選集、名額合計、指紋同/異（檢定/倍率/二階/審查）皆程式產出；理由文字高度模板化（特殊組 70 筆、拆組 72 筆、正規化 24 筆同句型），顯示證據組裝為程式、分類為 AI | 中/低信心 **62 筆**（中 51+低 11）；detail 缺指紋 15 筆；推定更名（pair 中信心 27 筆）待 MOE ODS |
| 正規化同名 24 筆 | **C/B** | AI 認可正規化規則 | 全/半形括號、異體字正規化後字串相等定配 | 24 筆逐筆讀名（低風險） |
| 指紋區分（淡江 A/B 權重、長榮素描等） | B | AI 判讀指紋差異意涵，個案有述 | 指紋本身來自 parser 產出 detail；detail 錯則指紋錯（015012 已知衝突，正確未用） | 指紋依賴的 detail 2,162 列未逐列核（見 lane5） |
| 115 側停招候選 72 筆 | **C/B** | AI 解讀集合差 | 程式集合差（249−177）；無逐筆官方停招證據 | 72 筆，待 MOE ODS |
| exact 1,957 列（前置，repairB） | **C** | 無逐筆閱讀 | 同校系名完全相等+唯一自動配對 | 見 repairB |

### residual-lane3（sieve）

| 項目 | 類 | AI 判斷證據 | 程式範圍 | 需 AI 重查 |
|---|---|---|---|---|
| 207 格修正 | **A** | corrections.json 207 格 method 全為 ai_*；verdict 檔：sieve_disag 65 hash、domain 82、disag2 26、pool_disag 134、unv_other 335、group sheets 20 張/960 格目視找 outlier（11 格）、驗收 64 列 | kNN/領域規則/分組只負責挑候選，定值皆 AI 目視 bitmap | 不需（056 五格 ai_row056 已被 deep-lane4 全欄定版取代） |
| sieve 已確認 5,558 格中 kNN 4,230 格 | **C** | 無；留一法 98.0% 是程式統計 | 模板 kNN d≤20 定值，與 DB 一致即算「確認」 | **4,230 格**，以 hash 分組目視（hash 數報告未給，估數百至千餘） |
| 全表「程式確認」65,284 格 | **C** | 僅分歧 hash（134）AI 定版；其餘未逐 hash 目視，報告有明言 | 多數決/數字分類/kNN/canon 定值 | 見 repairC 項（同批，不重複計） |
| shape dash 161,862 格 | **C** | AI 設計 h=1 規則並驗證型態 | 幾何規則定值；切格串列時 dash 形狀正確但欄位錯誤（056 型）無法由 shape 發現 | distinct hash 僅 46 個，hash 目視易；但欄位歸屬需列裁切抽查，範圍同 deep-lane4 串列候選 |
| 未驗證 sieve 5,612 + code 3,244 + instrument 78 | D | 明標，估爛讀 60–100 格 | 保留 DB | sieve 約 4,800 hash 逐 hash 目視，或分組掃描每批 960 格；code 3,244 格（抽樣 96/96 已目視） |
| 驗收殘餘 1.8% <5% | B/C | 64 列原圖裁切目視 178 格（id7089、8128 真爛讀；id1549、1001 驗收誤讀已放大複核） | 錯誤率外推為統計，非逐格判斷 | 不需；但不得以此宣稱未抽樣格已驗 |

### residual-lane4（一階權重）

| 項目 | 類 | AI 判斷證據 | 程式範圍 | 需 AI 重查 |
|---|---|---|---|---|
| 根因定位（candidate/import 漏欄） | A/B | AI 讀 parser.ts/layout-b.ts/p6 腳本並引行號 | grep 0 命中計數 | 不需 |
| derived 值 2,161 列可推導（整合後 view 非 null 2,154） | **C** | 僅抽樣讀 2 列（001412 官方系網、001012 第三方）+ 聚合 1 項 | 公式 100−Σ二階−tech 定值；115 回測 2,200/2,200 精確為程式比對。報告正確標 derived_non_official、未寫官方欄 | 官方值 2,162 列桌面 detail diff（程式對帳 + AI 讀差異列）；derived 本身不得當盤點結果 |
| 空白型 7 列（+115 六列）判 null | B/C | 無 116 原文閱讀；115 型態推論 | 規則旗標 derived=0+rules=0+tech 程式篩出 | **13 列**原文確認空白 |
| 115 值不可跨年套用 | B | AI 解讀 | 程式 diff 103/1,904 列不同 | 不需 |

### residual-lane5（網路解 BLOCKED + 內容盤查）

| 項目 | 類 | AI 判斷證據 | 程式範圍 | 需 AI 重查 |
|---|---|---|---|---|
| APCS 63 系 126 列入庫值 | B/C | AI 讀甄選會官方一覽表（高中轉載 PDF）；第三方抽樣 2 系（001592、100352） | 逐系名額與 DB 程式對帳；126 列 requirement/multiplier 轉錄方式報告未述（parser 或人工未明），無逐格證據清單 | **126 列**對官方表逐列讀（252 值格） |
| schools location/type 64 列 | **C** | AI 讀名錄來源說明；馬偕改名對照 | CSV join + 縣市區擷取 + type 字串組裝定值 128 格 | 64 列讀名錄原文 |
| detail78 存在性、021322 全文 | A/B | 021322 AI 讀快取全文；其餘搜尋負證據 | URL 盤點計數 | 見 deep-lane5 |
| 115/116 內容級盤查 §2（值域/總量/日期序/跨表） | **C** | AI 解讀異常清單並排序 | 全量規則檢查定「合理/異常」；報告明言 detail 4,368 列未逐格對官方頁 | 異常項逐列讀原文：權重和≠100 的 115 年 47 列、da/ssr 不一致 2 列、fee=0 共 38 列、tie_break 缺 142 列（115:74+116:68）、倍率極端 33+35 列 |
| quota 總量差 +132 定位 3 列 | B/C | AI 推論 | 程式加總閉合（同 deep-lane3） | 3 列官方頁（同批） |

### residual-integration

| 項目 | 類 | AI 判斷證據 | 程式範圍 | 需 AI 重查 |
|---|---|---|---|---|
| 五線 SQL 執行與對帳 | B | AI 審 guard/before 後執行 | 程式執行、計數 | 不需 |
| APCS quality 解除 61 列、旗標 view | **C** | AI 設計規則 | token 清除與 presence 判定程式定狀態；over-flag 27 列程式修正 | 隨 APCS 126 列重查 |
| derived view 建置 | **C** | 同 lane4 | 公式定值 2,154 列 | 同 lane4 |
| OCR 禁令分級解除、`chk_mul_tiebreak_use_status=usable_reverified` | B（表述過強） | AI 依 repairC+lane3 統計裁決 | chk/mul/tiebreak 多數格為 shape/多數決/kNN 定值（見下表），「reverified」不等於 AI 逐格目視；sieve 明標 usable-with-risk 是正確表述 | 表述應改為分級揭露；格級重查同 OCR 項 |
| review_status 不批量改 | B | AI 正確裁決（pending 5,215 列含未驗證格） | — | 不需 |
| app overlay 組裝、SHA 比對、測試 | B/C | AI 讀 diff | blob SHA、vitest/tsc 程式驗證 | 不需 |

### repairA

| 項目 | 類 | AI 判斷證據 | 程式範圍 | 需 AI 重查 |
|---|---|---|---|---|
| identity_mismatch 1,113 列標記 | **C** | AI 解讀 27/24 反轉（彙總層級）；未逐列讀 1,112 個系名，未讀官方頁 | DB 系名/名額 vs 索引採集檔字串比對定標記；索引檔本身為人工採集、官方即時驗證未做 | **1,112 列**系名對官方索引（或先 AI 讀採集檔 2,240 列驗轉錄，再桌面抽官方） |
| APCS 旗標 view（token/host presence） | B/C | AI 語意裁決（不用系名判） | presence 規則定旗標 63+63 系 | 隨 APCS 官方表重查 |
| OCR 禁令遮罩、placement 子組 67 組/1,016 列 | B/C | AI 設計禁令與子組語意 | 程式分組計數、遮罩 | 子組歸屬抽查列裁切（未做） |
| bridge matched 198 / unmatched 1,207 | **C** | 無逐列閱讀 | join 定配對狀態 | 198 列配對逐列讀（歷史結果跨年） |

### repairB

| 項目 | 類 | AI 判斷證據 | 程式範圍 | 需 AI 重查 |
|---|---|---|---|---|
| identity116 系名修正 1,112 + 補列 78 + provenance 1,050 | **C** | 無逐列閱讀；confidence=85 為 AI 全體賦值，非逐列信心 | 程式複製索引採集檔定值 | 同 repairA 1,112 列（同批）；78 列系名隨 detail 採集核 |
| bridge exact 1,957 自動配對 | **C** | 無逐筆閱讀（residual-lane2 只裁決非 exact 283 筆） | 同校系名完全相等+唯一規則定配；115 系名本身未經官方索引對帳（2,206 列僅內部一致） | **1,957 列**名對逐筆讀（同名風險低，主要風險在 115 名真值）；115 系名 2,206 列對官方索引 |
| base_only 124 / none 159 分類 | **C** | 後由 residual-lane2 AI 逐筆裁決取代 | regex 基底名分類 | 已由 B 類裁決覆蓋 |
| detail78 分類 48/15/15 | **C** | 無逐列閱讀 | regex 基底名口徑（與 lane1 差 2 列） | 78 列（僅分類用途，低優先） |
| quality 重判 READY 2,097 | **C** | AI 設計規則 | token 規則定狀態 | 例外列同 deep-lane4 |

### repairC（OCR 重驗，C 類最大宗）

全表 254,152 格（predictions.jsonl 實算）方法分布：

| 方法 | 類 | 格數 | 其中修正格 | AI 證據 |
|---|---|---:|---:|---|
| ai_hash_verdict | **A** | 11,001 | 3,446 | 764 hash 逐 hash 目視放大 bitmap（chk 49、mul 163、tie 3、quota 26、listening 8、instrument 81、sieve 343+漏格 91）；verdicts.json 等證據檔齊全 |
| shape_dash | C | 162,192 | 167 | 規則 h=1；distinct hash 46 |
| hash_majority | C | 47,701 | 1,433 | 多數決標籤定值；已知錯例：tie `--` hash 標籤 *645 vs --400、sieve 國文9→2（id5275） |
| knn（模板） | C | 9,848 | 41 | 1NN 模板比對（gender 9,618 格全由此定值，修正 8 格未逐格目視） |
| digit_comp（數字分類器） | C | 7,627 | 110 | component 分類（code 5,172、quota 1,896、mul/bot_mul 559） |
| canon | C | 779 | 0 | instrument 名稱正規化字典 |
| garbled_dict | C | 1 | 1 | 亂碼字典 |
| unverified_keep_db | D | 15,003 | 0 | sieve 11,170、code 3,292、instrument 78 等，後 lane3 部分處理 |

修正 5,198 格中 AI 定值 3,446 格（66.3%），程式定值 1,752 格
（多數決 1,433 + shape 167 + 數字分類 110 + kNN 41 + 字典 1，33.7%）。

其他項目：

| 項目 | 類 | 說明 | 需 AI 重查 |
|---|---|---|---|
| dept_name_ref 9,194 列回填 | C | 程式以 dept_code join 115 inventory 定值；usable 為字串相等判定。紅線明標非歷史系名，表述正確 | 428 列 code 不在 115 清單維持 null（D）；歷史系名需同年 inventory，非重查可解 |
| 驗收 138 列目視、殘餘 0/138 | A/B | 原圖列裁切逐欄目視（accept_sample_ids 192 列中 138 列）；54 列未目視明標 | 54 列補目視（抽樣完整性） |
| quota=0 十二列、gender 女八列、mul_combo=16 九列 | A/C 混合 | quota 原圖確認（id3336=90）；gender 8 列為 kNN margin 定值未目視；mul 16→10 為型態規則+定版 | gender 8 列 bitmap 目視 |
| instrument 亂碼定版 | A | 81 hash 目視（長苗→長笛等個案列出） | canon 779 格字典正規化未逐格目視，273 hash |

## 去重後 AI 重查清單（依優先序）

重疊項只計一次（repairC→lane3→deep-lane4 為同一 OCR 母體；
repairA/B/residual-lane1 系名為同一母體；quota 3 列三線同批）。

| # | 範圍 | 規模估計 | 重查方式 |
|---|---|---|---|
| 1 | OCR 程式定值格（shape 除外）：多數決+ kNN+數字分類+canon，扣 lane3 已定版分歧/未驗證 hash（134+335） | 約 65,284 格（lane3 表「程式確認」）+ 模板 kNN 4,230 格；以 distinct pool-hash 計約 8,400 個 hash（repairC 實算：多數決 2,334、kNN 260、digit 5,969、canon 273，扣已定版） | 逐 hash 目視 bitmap 定版（同 repairC 流程）；digit 類 hash 多為唯一數字，接近逐格 |
| 2 | OCR 未驗證格 | sieve 5,612（約 4,800 hash）+ code 3,244 + instrument 78 + 其他 31 = 8,965 格 | 逐 hash 目視；sieve 可分組掃描（每批 960 格）先行 |
| 3 | OCR shape dash 欄位歸屬 | 161,862 格、46 hash | hash 目視定字形（易）；串列候選列（112/113 general）列裁切目視，候選數待程式掃描定 |
| 4 | 116 系名真值（identity 1,112 修正列 + exact 配對依賴） | 2,240 列（116）+ 2,206 列（115 從未官方對帳） | AI 讀官方索引逐列；exact 1,957 名對隨同批讀 |
| 5 | review source_text 與代碼展開 | 4,368 列 | AI 逐列讀 source_text 核代碼（含 73 無代碼列）；官方逐字核對需桌面開 source_url |
| 6 | detail 原文未逐格核（115/116） | 4,368 列 detail（其中 116 已採 2,162、115 2,206） | AI 讀官方分則逐列核檢定/倍率/二階/審查；異常子集先行：47+2+38+142 列（lane5 清單） |
| 7 | APCS 官方表轉錄 | 126 列（252 值格） | AI 逐列讀官方一覽表 |
| 8 | schools location/type | 64 列（128 格） | AI 讀 MOE 名錄列 |
| 9 | bridge 中/低信心 + 停招候選 | 62 + 72 = 134 筆 | 待 MOE ODS 後 AI 逐筆讀核定類別；ODS 未到前無法定版 |
| 10 | quota 3 列 + detail 污染簇 | 3 列全欄 | 桌面官方頁 AI 讀 |
| 11 | 一階權重官方值與空白型 | 2,162 列 diff + 空白 13 列原文 | 桌面 detail JSON 程式 diff，AI 讀差異列與空白列原文 |
| 12 | detail78 未採 64 列、靜宜 7 列日期適用、中山醫/海大 7 列版面 | 64 + 7 + 7 列 | 桌面採集後 AI 讀；版面目視複核 SSR 對齊 |
| 13 | quality 例外列、repairC 驗收未目視 54 列、gender 8 列 | 約 81+13+54+8 列/格 | AI 逐列審/目視 |

## 結論表述建議

1. 現況可宣稱「AI 已逐項判斷」的只有：OCR hash verdict 覆蓋格
   （13,811 格）、056 二十列、bridge 283 筆分類（證據為 DB 摘要）、
   detail 7 列、驗收抽樣列、以及各線否定/保留裁決。
2. 其餘全量數字（OCR 91% 格、系名 2,240 列、exact 1,957、
   review 44,156 token、derived 2,154、quality 狀態）應表述為
   「程式規則定值 + AI 抽樣/彙總驗證」，不得表述為 AI 盤點確認。
3. `usable_reverified` 等整合層標籤建議改為分級揭露
   （ai_visual / program_rule / unverified 三級），與本稽核分類對齊，
   避免消費端誤讀為逐格認證。
