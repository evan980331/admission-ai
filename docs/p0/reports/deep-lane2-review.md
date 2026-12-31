# 深度盤查線2：review_requirements 結構欄回填（2026-12-31）

唯讀盤查（SELECT 經 scripts/neon_exec.py）+ 官方來源搜尋，**未寫 DB、未 commit git**。
產出 SQL：`sql/deep-lane2-review-backfill.sql`（預設 ROLLBACK dry-run，coordinator 統一執行）。

## 結論先行

| 欄位 | 可否回填 | 依據 |
|---|---|---|
| category_code | **可，全量** | source_text 即甄選會分則原文，程式解析 44,156 代碼 / 4,295 DA，0 壞 token |
| category_name | **可，全量** | A–Q 官方簡章對照表；R/S/T 分則自訂名（原文 token） |
| required | 不可（維持 null） | 分則未逐項標必備/選備；嚴格句型僅 2 DA，116 說明段 DB 全缺 |
| minimum/maximum_count | 不可（維持 null） | 只有大項件數上限（課程成果 3 件、多元 10 件），非逐代碼值，填入即造假 |
| description | 選配（SQL 內註解段） | 115 說明段可填（2,168 DA）；116 說明段缺，跨年不一致，待裁決 |
| restriction | 不可（維持 null） | 限制散在說明段自由文字，無逐項結構，拆分需逐列判讀 |

**關鍵語意變更**：現況 1 列/DA 原文 blob，結構欄是單值欄，一列裝不下約 10 個代碼。
回填必須展開為 **1 列/審查項目**（4,368 → 44,229 列）。這與 schema 設計意圖一致
（`types.ts` 註解 "Structured codes (A-S) when a future parser splits them"），
但列數、文件、parser、app 顯示都受影響，須 coordinator 裁決後執行（§6）。

## 1. 現況（DB 實測）

- 4,368 列（115: 2,206 / 116: 2,162；116 detail 78 無列），每 DA 恰 1 列 position=1。
- category_code/category_name/required/minimum_count/maximum_count/description/restriction
  **全部 0/4,368**；source_text 4,368/4,368 有值（115 平均 165 字、116 平均 93 字）。
- 本表**無 source_url/provenance 欄**；逐列官方 URL 在 `department_admissions.source_url`
  （4,368/4,368 有值，cac.edu.tw 分則頁），以 admission_id join 回溯。
- 無 FK 指向本表 id；UNIQUE(admission_id, position)。
- 根源：`fromDetail.ts` parser 明文寫死單列 blob + 結構欄 null（非資料缺失，
  與 residual-lane5 定性一致）。`validation.ts` 甚至對非 null categoryCode 發 warn，
  回填後須同步改 parser/validation，否則未來匯入會回歸 blob 形狀。

## 2. 官方來源（官方優先，第三方僅交叉）

1. **逐校系代碼**：DB source_text 本身即甄選會分則「審查資料項目」原文，
   例：`修課紀錄(A)、課程學習成果(B、C)、多元表現(F、J、K、N)、學習歷程自述(O、P、Q)`
   + `※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表`。
   不需再抓網路；逐列 provenance = da.source_url。
2. **A–Q 名稱**：115 學年度大學申請入學招生簡章「貳、分則 乙、審查資料項目內容對照表」
   全表取得（官方簡章，學校轉載件
   https://www.ksvs.khc.edu.tw/var/file/4/1004/img/2/653313300.pdf ）：
   A 修課紀錄；B 書面報告、C 實作作品、D 自然科學領域探究與實作成果（或特殊類型班級…）、
   E 社會領域探究活動成果（或…）；F 高中自主學習計畫與成果、G 社團活動經驗、
   H 擔任幹部經驗、I 服務學習經驗、J 競賽表現、K 非修課紀錄之成果作品、L 檢定證照、
   M 特殊優良表現證明、N 多元表現綜整心得；O 高中學習歷程反思、P 就讀動機、
   Q 未來學習計畫與生涯規劃；R/S/T「請詳閱校系分則內容」（校系自訂）。
   簡章總則十同時規定：課程學習成果勾選至多 3 件、多元表現至多 10 件 + 綜整心得
   800 字；「除校系訂有必須繳交之項目外，學生可不須全備」。
3. **116 對照表**：未取得官方 PDF（CAC 直連抓取 network error，fail-closed 未硬抓，
   與 residual-lane5 同一通道限制）。第三方整理（御藍教育，稱依 116 簡章）與 115
   逐項一致，且 116 source_text 自引對照表（第 21 頁，115 為第 20 頁）；
   僅作交叉驗證，未入正式表。執行前建議桌面開甄選會 116 簡章乙表再核一次。
4. research_only / 第三方校系資料**未使用**於任何回填值。

## 3. 解析驗證（全量，非抽樣）

文法：head = source_text 第一行、`※` 之前；四組 `大項(代碼、…)` 以 `[^)]*` 抓，
「其他」組貪婪抓到行尾 `)`——**必要修正**：R/S/T 名稱含巢狀括號
（如 `S.自傳(學生自述)`、`T.學系志願表(E組)`），用 `[^)]*` 會截斷並漏後續
S/T token，實測漏 23 列。「其他」恆為最後一組（2,024/2,024）、無重複組。

| 指標 | 115 | 116 |
|---|---|---|
| DA 列 | 2,206 | 2,162 |
| 含代碼 DA | 2,168 | 2,127 |
| 代碼 token | 22,161 | 21,995 |
| 壞 token / 組別-代碼不一致 / 同 DA 重複代碼 | 0 / 0 / 0 | 0 / 0 / 0 |
| 無代碼列 | 38 | 35 |

代碼分布（兩年合計）：A 4,232、B 3,593、C 2,057、D 1,605、E 1,218、F 3,748、
G 2,123、H 834、I 1,160、J 1,657、K 943、L 1,312、M 2,302、N 4,238、O 3,191、
P 3,945、Q 3,511、R 2,024、S 386、T 77。合計 **44,156**。

**無代碼 73 列**（115:38 / 116:35）：全文為面試評分項目/低收入戶優先錄取等
非審查項目文字（73/73 含「面試」），疑 parser 把指定項目說明誤置入 review 表。
SQL 原樣保留 blob（category 維持 null），不刪除、不猜類別；建議另案裁決
移至 second_stage/notices 或標記。116 detail 78 則整列缺席，待桌面補採集後
以同一 parser 展開。

## 4. 不能回填欄位（逐類原因與所需來源）

- **required**：分則項目列不標必備/選備，僅說明段偶有。嚴格句型
  「X…必備，其餘選備」全表僅 2 DA（115_001012、115_058012）；含「必備」字樣
  16 列多為「必備科目」等無關語境。只填 2 DA 會使 null 語意更混亂
  （null ≠ 選備），fail-closed 全維持 null。所需來源：116 說明段補採集 +
  說明段逐列判讀規則（必備/選備/至少 N 項屬組別約束，非單項屬性，
  可能需要約束表而非本欄）。
- **minimum/maximum_count**：官方件數上限是大項層級（課程學習成果至多 3 件、
  多元表現至多 10 件），逐代碼填 3/10 會被誤讀為每項可交 3/10 件，屬造假。
  說明段「選備至少 2 項至多 3 項」「BC 至少 1 項」是組別約束，同理不可拆到單列。
  維持 null，null 不補 0。所需來源：無官方逐項件數，欄位本身可能應廢棄或改義，
  待 schema 裁決。
- **description**：115 說明段存在（2,172 列含「說明：」，其中含代碼 DA 2,168），
  可複製到該 DA 每列；但 116 說明段 **0/2,162**——116 原文只剩項目列+對照表參照，
  疑 parser 截斷（第三方 116 分則節錄有說明段；未取得官方頁原文，標未驗證）。
  跨年一有一無，SQL 以註解選配段提供，預設不填，adapter fallback source_text
  全文仍可用。所需來源：桌面以 da.source_url 重採 116 分則說明欄（2,162 頁，
  與 detail 78 同一通道），補齊後再一併填 description/required 約束。
- **restriction**：字數上限、限文史哲、勿附學測成績等散在說明段自由文字，
  無逐項對應結構；程式拆分錯誤率不可控，維持 null，原文保留在 source_text。
  所需來源：說明段逐列人工/AI 判讀 + 抽驗，成本高、收益低，建議不做，
  UI 直接呈現 source_text 說明段。

## 5. SQL 產出（dry-run diff）

`sql/deep-lane2-review-backfill.sql`，pglast 文法驗證 PASS，未執行：

1. 守衛：列數 =4,368、category 全 null、position 全 1，否則 abort。
2. before 快照表 `review_requirements_before_deep_lane2`。
3. 解析 INSERT 44,156 列（position+100 暫存）→ 刪已展開 DA 的 blob 列 →
   position 歸位 1..n（依原文組別/順序）；73 無代碼列不動。
   source_text 全文複製每列；required/min/max/description/restriction = NULL。
4. 欄位 COMMENT 寫 provenance 與 null 語意。
5. 驗收 SELECT：預期 total 44,229、coded 44,156、DA 覆蓋 4,368；
   115 = 22,199 列（coded 22,161）、116 = 22,030 列（coded 21,995）。
6. 預設 `ROLLBACK`；coordinator 核准後改 `COMMIT`（執行前先建 backup branch）。

回滾：before 快照表整表還原（或 backup branch）。

## 6. 執行前須同步事項（coordinator 裁決清單）

1. **列數口徑**：文件/驗收腳本中 review_requirements 4,368 的宣稱全數失效
   （→44,229；116 detail 78 補齊後再增）。quality 存在性檢查不受影響。
2. **parser**：`fromDetail.ts` 單列 blob 與 `validation.ts` warn 須改為同一展開邏輯，
   否則下次匯入回歸；`types.ts` 註解 A-S 更新為 A-T。
3. **app**：evidence adapter 由 1 列 blob 變逐項列（名稱不再是 fallback
   「審查資料項目（名稱缺漏）」），屬預期修復；但與 second_stage_items 的
   「審查資料」項目串接重複計項問題（ai-audit-lane4 已指出）會放大，
   建議同批處理去重。詳情頁列數約 10 倍，UI 需分組呈現。
4. **116 對照表**：桌面核官方 116 簡章乙表與 115 一致後再 COMMIT（或接受
   第三方交叉 + source_text 自引的證據等級，明文記錄）。
5. **description 選配**與 **73 無代碼列歸屬**、**notices 116 review_items
   雙真源**（2,162 列與本表原文重複）一併裁決；展開後 notices 複本更顯冗餘。

## 未驗證聲明

- 116 分則說明段存在性與內容未取得官方原文（CAC 抓取通道受限），
  「parser 截斷」為推論（依據：115 同欄有說明、116 平均長度驟降、
  第三方節錄有說明），非已驗證事實。
- source_text 本身與官方分則頁逐字一致性未逐列重讀（沿用既有採集信任鏈，
  provenance 為 da.source_url + source_html_sha256）。
