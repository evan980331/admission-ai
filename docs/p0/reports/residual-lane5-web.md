# 線5：網路搜尋解 BLOCKED＋115/116 內容級盤查（2026-12-31）

唯讀盤查＋網路搜尋，**未寫 DB、未 commit git**。SQL 草案：`sql/residual-lane5-web-dryrun.sql`（BEGIN…ROLLBACK，含 before 保存）。
前提狀態：A→C 修復後 115 READY 2,206、116 READY 2,097/PARTIAL 143（detail78+APCS61+quota3+secondStage1，含重疊）。

## 結論先行

| BLOCKED 項 | 結果 |
|---|---|
| APCS 63 | **解**。甄選會官方「116 APCS 校系一覽表」全量取得（APCS組50+資安組13=63，與 DB 63 逐系名額相符），126 列入庫 SQL 草案已產 |
| schools.location 64/64 null | **解**。教育部大專校院校務資訊公開平台 114 學年度名錄 CSV 全量對照 64 校，location+school_type UPDATE 草案已產（short_name 仍無官方來源，維持 null） |
| 116 detail 78 | **部分解**。官方分則頁存在且 URL 已在 DB source_url（78/78），但 CAC 即時抓取 network error（fail-closed 未硬抓）；僅 021322 有快取全文、017552/058312 有第三方交叉。其餘 76 系仍待桌面 CDP 逐頁採集——路徑已證明、清單與模板已備 |
| review category/description 4,368 null | **定性**。非缺資料：每 da 恰 1 列、source_text 全有（審查項目原文），category/description 等結構欄 parser 從未填。原文可程式解析出 A–T 代碼（4,295/4,368 含代碼），不需網路 |

## 1. 網路搜尋（官方優先，第三方僅交叉）

### 1.1 官方總量對照（116 簡章 2026-11-03 公告）
來源：1111 轉載甄選會統計 https://www.1111.com.tw/news/jobns/168050 、https://tun.1111.com.tw/news/admission-strategy/147428/
- 申請入學 64 校、2,240 系、50,606 名額 → DB 系數相符；**DB 名額總和 50,738，差 +132**。
- 差額恰等於 quota_index_mismatch 3 列差額：011352（86 vs 索引23，+63）、013012（60 vs 7，+53）、015012（80 vs 64，+16），合計 +132。**即其餘 2,237 列名額總量與官方完全一致**，3 列真值應為索引值（待官方頁逐列確認後才改，現不猜改）。
- 英文檢定 1,090 系 vs DB english_requirement 1,069（detail78 未採集，差 21 在其內合理）；英聽檢定官方 27 系 vs DB 30，**多出的 3 列正是上述 quota mismatch 3 列**（english_listening_requirement='頂標'，英聽值域應為 A/B/C 級；且 ssr 英聽 multiplier=0.5 亦僅此 3 列）。三異常同源，屬同一 parser 錯置簇。
- APCS組 50 系、資安組 41 系（含二階採計）；一階檢定/篩選納入 APCS 者 63 系（50+13），與 DB 標記 63 一致。

### 1.2 APCS 63（官方一覽表，全量）
來源：甄選會表（高中轉載 PDF）https://www.ctsh.hcc.edu.tw/static/webroot/G157709071354600/application/NN178894466323272.pdf
信心：高（官方表；63 系名額逐一與 DB quota 相符，含 detail 內 012182 q2、026312 q3）。
第三方交叉：大學問 001592（識讀4/實作4、實作倍率5）https://www.unews.com.tw/NewSchool/Department/3/120 、100352（3/2、倍率10/8）與官方表一致；TKB 整理亦同（僅交叉，未入正式表）。
產出：SQL 草案 §1，INSERT 126 列（程式識讀/程式實作各 63；官方「--」→ NULL，不補 0）。執行後 61 列 apcsRequirementsMissing 可解除 PARTIAL（012182/026312 仍因 detail 缺維持 PARTIAL）；quality 重判須保留其他 token 防洗白。

### 1.3 schools location/type（教育部名錄，全量）
來源：https://udb.moe.edu.tw/ulist/Resource/download/ulistaddress?extension=csv （114 學年度全國大專校院名錄，匯出 115.01.08，含本部地址、公私立、體制）
信心：高。64 校全對照（馬偕醫學大學以新名對照成功）。location 取縣市+行政區（本部，多校區不展開）；school_type='公立/私立+一般大學'（64 校皆一般大學）。short_name 無官方欄位，維持 null 不猜。
產出：SQL 草案 §2，UPDATE 64（僅 location IS NULL 者）。

### 1.4 detail 78（官方頁存在，抓取受限）
- DB 78 列 source_url 全為 CAC 官方分則頁（`cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html/116_<code>.htm`，部分 ?v=1.0）。
- browser.open 實測：021322 成功（快取 2026-12-05），全文取得：英文均標、學測 0%、審查資料 70%/面試 30%、審查項目 A、BCE、GJLN、OPQ、R.體驗學習報告書（佔 60%）、費 1100、通知 116.3.30、繳交 116.5.4、甄試 116.5.17–18、榜示 116.5.27、複查 116.5.28、超額篩選（無）、名額 1 與 DB 相符。信心：高（官方頁）。
- 003522/004662/017552/001592 即時抓取 network error（無 HTTP 狀態），依 fail-closed 不硬抓、不繞道。**結論：非資料不存在，是本環境抓取通道受限；桌面 CDP 以既有 source_url 逐頁採集 77 系（021322 已有全文）即可，parser 沿用 2,162 列同一套。**
- 第三方交叉（不入正式表）：017552 國文底標、倍率國4/社6、名額12（University TW https://university-tw.ldkrsi.men/caac/017/017552 ）；058312 自然均標、倍率數A6/自3、名額24（University TW + 大學問一致）；017702 國文12倍、審查10%/面試90%（learnmusic 整理，稱對照官方分則）。三例名額皆與 DB 相符，支持索引摘要可信、detail 補採集後即可入庫。

## 2. 115/116 內容級盤查（全量規則檢查，非抽樣）

### 2.1 量化總覽
- department_admissions：115=2,206、116=2,240。子表列數（115/116）：ssr 5,965/5,798、seq 11,796/11,267、ssi 4,178/4,089、review 2,206/2,162、special 13,236/261、schedule 2,206/2,240、notices 6,662/2,240、tech groups 65/60、tech items 170/148、apcs 387/0。
- 已確認合理：quota 全 >0（115 總和 50,450 與官方一致；116 見 §1.1）；檢定值域全在五標/A–C級內（英聽頂標 3 列除外）；ssr requirement 值域 0 異常、score_method 格式 `*x.xx` 0 異常；ssi weight 格式 0 異常；schedule 日期序（繳交≤甄試≤榜示）0 違反。
- 異常/缺口見 §2.2；剩餘未驗：逐格與官方頁比對（2,162+2,206 列 detail 原文未逐列重讀，僅總量/值域/跨表一致層級）。

### 2.2 異常清單（依嚴重度）
1. **116 first_stage_weight 全 null（2,240/2,240）**，115 有 2,200/2,206。116 ssi 權重和=100 者僅 282/2,097 READY，其餘差額即學測佔比未入庫。READY 口徑未揭露（null_reason 全 null）。屬階段 D 已知項，本線量化：READY 中 1,815 列權重不完整。
2. **quota mismatch 3 列**（011352/013012/015012）：名額+英聽頂標+英聽倍率0.5 三異常同列，官方總量證明索引值為真。建議桌面開官方頁確認後一次修正三欄。
3. **死欄位**（兩年全 null）：screening_ratio_1–3、screening_score_1–3、final_quota、second_stage_weight、admission_result_type、superscreen_marker/subjects。倍率真相在 ssr.multiplier，文件/API 不應引用死欄位。
4. **review_requirements 結構欄全 null**（4,368 列 category_code/name/required/min/max/description/restriction 皆 0），但 source_text 全有且為審查項目原文。可程式解析 A–T 代碼回填 category，description 保留原文；不需外部資料。notices 116 type=review_items 2,162 列與 review source_text 重複存同一原文（雙真源，115 notices 則為 other 6,662 列、391 列短文）。
5. **special_requirements 口徑不一致**：115 每 da 固定 6 kind（含 null 值列）共 13,236；116 僅有值才建列共 261（offshore_restriction 208、indigenous 40、gender 6、vision 5、offshore 2；english_listening kind 116 全缺，真相在 da 欄）。跨年查詢須注意 null 列語意差。
6. **115 second_stage_date 僅 794/2,206**（116 有 1,749/2,162）；115 notification_date 缺 21。115 schedule 解析較 116 不完整，READY 未揭露。
7. **權重和 ≠100（115）47 列**（含 fsw）：分布 80×18、70×12、60×3、15×3…，疑 APCS/術科項目權重未計或 parser 漏項，待逐列核（清單可由報告查詢重現）。
8. **da 檢定欄 vs ssr 不一致 116 共 2 列**（國文/英文各 1，ssr req 982/1,070 vs da 981/1,069）；115 全一致。待定位該 2 列。
9. **tie_break 缺列**：115 有 74 da 無 tie_break、116 有 68（扣除 detail78 後）；over_quota 115 全有、116 缺 78=detail。tie_break 缺是否為官方「無」未驗證，不可解讀為無同分參酌。
10. **seq.subjects 全 null**（23,063 列）、ssi.item_type/description 全 null、departments.group_name 全 null、identity 115 confidence 全 null（116 全 85、111–114 全 100）：結構欄未填，語意在 description/source_text。
11. fee=0 共 19+19 列（兩年同數，疑免費甄試或 parser 預設，待抽核）；fee 值域 0–1,500，常見值外 610+ 列屬各校自訂（950/1,100 等）合理。
12. ssr multiplier ≥20 共 33/35 列、116 <2 共 9 列（含英聽 0.5×3）：小名額系高倍率合理，僅英聽 0.5 為異常簇。

### 2.3 跨表一致（通過項）
identity 115=2,206/116=2,240 系名全有；departments 2,284（only115 44/only116 78/雙年 2,162）與 repairB 一致；review/schedule/notices 覆蓋與 detail78 缺口精確對應（116 no_ssr 86=78+8 純術科、no_ssi 79=78+1、no_rev 78）；tech 60–65 系與術科系數量級相符。

## 3. 產出與待辦
- `sql/residual-lane5-web-dryrun.sql`：APCS 126 列 INSERT + schools 64 UPDATE + before 保存，預設 ROLLBACK，未執行。執行順序建議：備份 branch → 執行 → 對帳（apcs 116=126、schools location 非 null=64）→ quality 重判解除 61 列 APCS PARTIAL。
- detail 77 系：桌面 CDP 以 DB source_url 採集（清單即 null_reason like '%detail%' 78 列扣 021322），套既有 parser；021322 全文已在 §1.4 可先行入庫驗證模板。
- review 結構欄回填、115 schedule/權重和 47 列、da/ssr 不一致 2 列：程式可解，不需網路，建議併入階段 D。
- 未驗證聲明：detail 2,162 列與官方頁逐格比對未做；APCS 一覽表為官方表之學校轉載件（非 cac.edu.tw 直連），入庫前建議桌面開甄選會原頁再核一次表頭年度。
