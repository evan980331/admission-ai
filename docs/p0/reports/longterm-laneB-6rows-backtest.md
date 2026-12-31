# 長程線B：6列口徑證據 + 回測資料需求深化（2026-12-31）

方法：Neon production 唯讀 SELECT（`scripts/neon_exec.py`，無寫入）+ repo
文件/測試核對。紅線：官方優先、null 不補 0、未回測不稱準確率、
research_only 不進正式表、不抓未授權資料。本線 **0 DB 修改**。

## 結論先行

1. **115 年 6 列不是真缺口，是跨年口徑差異。** 6 列全為純術科篩選
   （學測科目格為 `--`、無檢定/倍率/採計），`screening_subject_rules`=0
   是來源真相，115 READY 正確，**不應補標 PARTIAL**。
2. 口徑不一致在 **116 側**：116 以「ssr 空 → `subjectRequirements`」通用
   規則標記，未設純術科豁免。116 該標記 8 列全為純術科形狀，其中
   7 列術科+二階完整（疑誤標），1 列（009432）另有二階/術科真缺口。
   是否移除 7 列標記屬 quality 政策裁決（D1），本線只給 dry-run，
   不產 UPDATE（見 §1.5）。
3. 任務前提「前 4 碼 116 為 subject PARTIAL」需修正身分理解：
   031222/050752 在 116 已是**不同系**（系碼重用），其 115 音樂系在
   116 移至 031242/050772，且該 2 碼正是 116 subject PARTIAL。
   以系碼跨年直連會錯配（§1.4）。
4. 回測：現有標籤僅中興大學 111–114 彙總 198 列（單校），個人層級
   標籤 0。最小可行路徑是先做**校系層級門檻/通過率回測**（官方篩選
   標準+各校統計），個人機率須待自願回報或授權資料，維持 null（§2）。

---

## 1. 六列逐列證據

### 1.1 共通形狀（DB 實測，115）

6 列全同：`layout_version=layout-B`、parser
`official-detail-parser-v0.1.0`、有 source_url+sha256、evidence link 1
（CAC 115 Detail Page，official、import_approved）、
`screening_subject_rules`=0、學測七欄檢定全 NULL、`first_stage_weight`
NULL（115 全年僅此 6 列為 NULL）、tech group 1 + tech items ≥1、
review 1、schedule 1、special 6。115 全年交叉表：ssr 無+tech 有 = 恰
此 6 列；ssr 有+tech 有 = 59 列（學測+術科並存）；ssr 有+tech 無 =
2,141 列。亦即「無 ssr」在 115 與「純術科」完全重合，無其他形狀。

權重會計（甄選總成績）：6 列 tech+二階合計皆 100%，無學測佔比空間：

| code | 校系（115，departments 主檔名） | quota | 術科（倍率/採計） | tech 權重 | 二階 | over_quota |
|---|---|---|---|---|---|---|
| 008432 | 中原 商業設計學系產品設計組甲類 | 14 | 彩繪技法×5、創意表現×3 | 40% shared | 審查40+面試20 | (無) |
| 009432 | 東海 音樂學系(演奏唱組) | 23 | 主修（倍率 NULL=◎） | attributed_to_stage2 | 審查10+主修90 | (無) |
| 020672 | 輔仁 音樂學系器樂組 | 25 | 主修/樂理/聽寫（倍率 NULL） | 90% shared | 審查10 | (無) |
| 023292 | 彰師 美術學系 | 21 | 素描/彩繪/創意 各×6 | 25% shared | 審查35+面試40 | 學測國英社總和→國文 |
| 031222 | 中教 音樂學系（A組） | 19 | 主修（倍率 NULL） | attributed_to_stage2 | 審查10+主修90 | (無) |
| 050752 | 實踐 音樂學系(臺北校區) | 31 | 主修/樂理/聽寫（倍率 NULL） | 40% shared | 審查60 | (無) |

### 1.2 repo 證據（來源真相，非 parser 漏抓）

- `tests/official-detail.test.ts`（fixture 為官方頁存檔
  `115_008432.htm`/`115_009432.htm`）：「008432: pure 術科 screening
  keeps zero subjects (source truth, not dropped)」——學測格全 `--`，
  不得虛構科目；009432 同樣 `subjectRequirements=[]`。
- `layout-b.ts`：`--`/unknown subject 註記為 pure 術科 screening，
  二階欄獨立處理；術科 5 欄區塊（項目/檢定/倍率/採計/佔比）另行解析。
- `src/domain/eligibility/engine.ts`：ssr 空且 hasTechScreening →
  「pure-tech screening: no GSAT rules to check」，判 undecidable，
  不誤判通過/不通過。下游客戶已正確處理此形狀。
- `docs/data-quality-open-issues.md` P1-2（2026-10-24）：「7 admissions
  無 SSR，人工確認是否為純術科系（如 008432/009432）」——當時即以
  純術科為首要假設；現 DB 為 6 列（第 7 列已不在此集合，原因未追，
  不影響本結論）。
- validator 對 ssr 空僅 warn（`no subject rows parsed`），非 error；
  115 quality 未因此降級，與上述設計一致。

### 1.3 逐列判斷與風險分級

| code | 判斷 | 風險 | 說明 |
|---|---|---|---|
| 008432 | 口徑差異，READY 正確 | 低 | fixture 直接證明 `--`；116 同系同形狀（quota 5、tech 40%、審查40+面試20）被標 subjectRequirements |
| 009432 | 口徑差異，READY 正確 | 低（115）/中（116） | fixture 證明；但 116 同碼 stage2=0、tech=0，屬真缺口（`secondStageItems` 標記正確），subject token 仍屬誤標成分 |
| 020672 | 口徑差異，READY 正確 | 低 | 116 同系同形狀（quota 25、tech 90%+審查10）被標記；音樂倍率 NULL=◎ 語義已建模（不補 0） |
| 023292 | 口徑差異，READY 正確 | 低–中 | 唯一 over_quota 引用學測（國英社總和→國文）：學測僅作超額排序，非檢定/倍率/採計，故 ssr=0 仍正確；但 eligibility 對此排序無建模，屬已知 undecidable，非資料缺口。116 同形狀被標記 |
| 031222 | 口徑差異，READY 正確 | 低（115）/中（跨年身分） | 116 同碼已是國際企業學系（quota 10、ssr 3、READY），音樂系移至 031242（quota 19、純術科、subject PARTIAL）。跨年比較須經 identity，不可直連系碼 |
| 050752 | 口徑差異，READY 正確 | 低（115）/中（跨年身分） | 116 同碼已是應用日文學系實習組（quota 11、ssr 2、READY），音樂系移至 050772（quota 30、tech 35%+審查65、subject PARTIAL） |

補充：116 手工採集檔（`docs/research/116-school-data-manual-capture.md`）
系名與 DB `departments.name`（跨年主檔）不一致者至少含
008432（商業設計組甲類 vs 主檔產品設計組甲類）、031222、031242、
033222、044102、050752、050772。`department_year_identity` 115/116
列皆為 `p0-rebuild: derived from department_admissions`、confidence
NULL，即身分表目前只是主檔名複寫，未承載真實跨年身分。此為獨立
風險（影響趨勢/回測 join），非本 6 列 quality 問題，列 D3。

### 1.4 116 subjectRequirements 8 列全貌

008432、009432、020672、023292、031242、033222、044102、050772：
全 layout-B、ssr 0、學測檢定全 NULL、over_quota (無)（023292 除外，
同 115）。除 009432 外，7 列 tech items>0、二階>0、tech+二階=100%
（031242/033222：審查10+主修90；044102：審查40+面試40+素描20；
050772：tech35+審查65）。結論：116 標記規則未設純術科豁免，
與 115 口徑不一致；不一致方向是 116 過嚴，非 115 過寬。

### 1.5 建議與待裁決（不產修復 UPDATE）

dry-run（SELECT only，已執行驗證）：
`sql/longterm-laneB-pure-tech-dryrun.sql`，log
`reports/longterm-laneB-dryrun.log`。結果與上表一致：7 列
「pure-tech complete」、009432「keep PARTIAL」。

不直接產 UPDATE 的理由：移除標記 = 修改 quality 定義（純術科
ssr=0 視為完整），屬政策裁決且牽動 laneA 已套用的 quality v2 規則
（subject 標記且 ssr 空 → 保留 PARTIAL）與守衛計數（subject=8）。
證據雖強，仍應由 coordinator 裁決後以新規則版本套用，避免規則與
資料再次分叉。

- **D1（coordinator）**：是否採「純術科豁免」：ssr=0 且 tech items>0
  且二階>0 且學測檢定全 NULL → 不標 subjectRequirements。
  採納後果：116 READY 2,093→2,100、PARTIAL 147→140（009432 維持
  PARTIAL，理由改為僅 secondStageItems；其 tech/二階缺口另案補採，
  屬 desktop/detail 依賴）；quality v2 規則與守衛同步修版；
  115 不變（READY 2,206）。不採納後果：維持現況，但須在文件明載
  115/116 口徑不同，下游不得以 quality 跨年比較純術科系。
- **D2**：023292 over_quota 學測排序是否建模（eligibility 現判
  undecidable）。建議：維持 undecidable + 文件註記，不為單列改引擎。
- **D3**：跨年身分（系碼重用/位移，如 031222→031242、
  050752→050772）與主檔名漂移，是否排入 identity 重建（同年系名
  證據分級，見 historical-inventory-sources.md §3）。回測 join 前
  必須先解（§2.4）。

---

## 2. 回測資料需求深化

承 `longterm/modules/09-probability-prep/`（DATA-REQUIREMENTS.md、
backtest.ts：Brier/log loss/AUC/ECE/coverage/LOYO/group split/
leakage/readiness gate，門檻標註≥500、測試≥100、跨≥3年）。
本節補：現況實測、合法來源清單與取得路徑、欄位對映、最小可行設計。
不產機率數字。

### 2.1 現況實測（DB，2026-12-31）

| 資料 | 實測 | 標籤資格 |
|---|---|---|
| `sieve_standard_ocr` 111–114 | 9,622 列（2,420/2,438/2,419/2,345），chk/mul 欄 | 否：篩選標準（門檻），非結果；且系名/身分未定、other 區塊共用碼 |
| `historical_results` | 198 列 = 中興(003) 111–114（48/49/50/51），quota/applicants/screened/admitted/min 全非空 | **是（彙總）**：單校、4 年，僅供 pilot |
| `historical_admission_results` | 1,405 列，其中 1,207 列 applicants NULL（骨架），有值者同上 198 | 同上，骨架列不可計入樣本 |
| `department_admissions` 115/116 | READY 2,206 / 2,093+PARTIAL 147 | 否：規則，非結果；115 結果尚未入庫 |
| `score_statistics` | 30 列 = 111–115 × 6 科五標 | 特徵（門檻換算），非標籤 |
| `score_distributions` | **0 列**（schema 有、資料空） | 缺：級分分布待補（CEEC） |
| `student_profiles` 等個人表 | 0 列 | 個人標籤 = 0 |
| `source_records` | 2 列（CAC 115/116 detail） | 歷史來源未登錄入庫 |

### 2.2 合法標籤/特徵來源清單

原則：官方優先；每來源先登錄 `source_records`（tier、research_only、
import_approved、sha、取得方式）再入 staging；robots/ToS 不明者
fail-closed（人工下載+local import，不寫 crawler、不繞過、不猜 URL）。

| # | 來源 | 內容（標籤/特徵） | 取得路徑 | 授權/robots 限制 |
|---|---|---|---|---|
| S1 | CAC 大學甄選入學委員會「各校系篩選標準一覽表（含錄取成績）」逐年 | 校系層級：名額、檢定、倍率篩選最低級分/組合級分、超篩標記、錄取成績（二階最低分）。**門檻標籤** | 人工下載/使用者開啟頁面 CDP 單頁（既有 115/116 模式）；或正式函詢授權/資料提供 | repo 政策：cac.edu.tw 全站 `Disallow: /`（p1-reset §10.4），禁自動抓取。公開瀏覽 ≠ 再散布授權；入庫須記錄取得方式，商業/公開再利用前須授權確認 |
| S2 | CAC 校系分則（簡章）逐年 | 規則特徵：檢定/倍率/採計/佔比/二階/特殊資格 | 同 S1（115/116 已入庫；111–114 缺） | 同 S1 |
| S3 | 各大學教務處甄選入學統計（如中興 S4-B XLSX；repo registry 另有政大 PDF、臺大 multiadmit PDF） | 校系層級：報名人數、一階通過、二階報名、錄取/備取、最低分。**彙總結果標籤**（中興模式已驗證：parser+cell provenance） | 逐校人工下載公開 PDF/XLSX，逐校記錄 URL/sha/日期 | 逐校查 robots/網站條款；公開統計頁不自動等於開放授權，標示出處、僅作分析；未確認者 research_only |
| S4 | 大考中心 CEEC：各科成績標準一覽表（五標）、級分人數百分比累計表、原得總分與級分對照表 | 特徵/分布：五標（已有 111–115）、各級分人數比例（`score_distributions` 待補）、級距 | 人工下載官方 PDF/XLS | 同 S3 逐項確認；僅邊際分布，無科目聯合分布——不可假設獨立合成個人樣本作正式回測 |
| S5 | 政府資料開放平臺 data.gov.tw / 教育部開放資料 | 若有大學招生彙總資料集：彙總標籤/特徵 | 平臺下載，查該資料集授權欄 | 僅當資料集明標政府資料開放授權條款第1版（OGDL）時可依條款利用（須顯名聲明）；未標示者不推定授權。CAC/CEEC 資料不因「官方」自動屬 OGDL |
| S6 | 使用者自願回報（自報級分/志願/一階與錄取結果） | **個人層級標籤**（唯一可支撐個人機率者） | 產品內蒐集：明示同意、可撤回、去識別化、最小蒐集 | 個資法：目的限定、保存期限、不得回推身分；自選樣本偏差須揭露，不得宣稱代表全體 |
| S7 | 第三方：com.tw、University TW、FingerTips sieve TSV | 存在性/結構交叉驗證 | 僅 research 層比對 | research_only、promotion forbidden（既有政策）；com.tw 直接存取曾 403；不入正式表、不作標籤 |

註：超篩實際級分是否公布、篩選標準表 a/b 等記號語義（如中興
`multiplierMinimum` 的 `b13`/`a10`、superscreen `*`），須以 CAC
簡章/報表圖例原文確認後才可解碼入庫；未確認前保留原文、標
unverified（承 data-quality P2-5）。本線未取得圖例，不推測語義。

### 2.3 欄位對映（來源 → 既有表/staging）

鍵：`(academic_year, school_code, department_code_year, program_type)`
+ identity 對映（D3 未解前，跨年 join 一律經人工確認對映表，
斷鏈列排除並計數，不得以系碼直連冒充同系）。

| 來源欄位 | 對映 | 備註 |
|---|---|---|
| 年度/校碼/系碼/系名（同年） | staging `year/school_code/dept_code_year/dept_name_year` | 系名只存同年證據，不以他年覆寫 |
| 招生名額 | `historical_results.quota` / HAR `quota` | 0 與 NULL 分立；外加名額另欄 |
| 報名人數 / 一階通過 / 二階報名 | `applicants` / `screened` / `second_stage`；HAR 對應 `*_count` | 一般/原住民/離島分列，不混總 |
| 錄取（正取/備取/最終） | `admitted`/`waitlisted`；HAR `regular/waitlist/final_admission_count` | 二階錄取 ≠ 一階通過，兩標籤分開 |
| 錄取最低分（二階總成績） | `minimum_score`（TEXT 原文+數值欄並存） | 各校計分方式不同，跨校不可直接比 |
| 檢定標準（五標）/倍率最低級分/組合級分/超篩標記 | 新 staging 欄（原文+解碼值+解碼版本）；與 `sieve_standard_ocr` chk/mul 對帳 | a/b/`*` 未解碼前只存原文 |
| 五標/級分分布 | `score_statistics` / `score_distributions`（待補） | 含到考人數、分母定義 |
| 來源 URL/sha/取得日/parser/驗證層級 | `source_records` + `row_source_links` | 無 provenance 不入正式表 |

### 2.4 最小可行回測設計（兩軌，不產機率）

**預測時點先定**（leakage 邊界）：T1 = 學測成績公布後、選填前。
可用：當年簡章規則、當年五標、當年名額、歷年門檻/通過率。
禁用：當年報名人數、一階通過數、當年篩選標準結果、他人當年結果。
`findLeakage`（featureYear < outcomeYear）對「當年規則」需放寬為
「規則公布日 < 預測時點」的時間戳檢查，屬設計變更，須記錄。

**軌道 A（先行）：校系層級門檻/通過率回測。**
標籤 = 官方倍率最低級分（或組合級分）與一階通過率
（screened/applicants）。模型僅作基準比較：前一年門檻（naive）、
歷年中位數、名額變化調整版。指標：級分 MAE、±1 級分命中率、
區間覆蓋率、通過率 Brier（彙總層級，明示非個人機率）。
切分：時間切分（train 111–113 → test 114，逐年滾動 LOYO）；
系所 group split 查未見校系泛化。排除/分層：純術科（§1）、APCS、
原住民/離島外加、公費、青年儲蓄、性別分組、超篩語義未明列——
排除數與原因全數報告，coverage 不得隱藏。
現況僅中興 198 列：可跑通管線與指標（pilot），**結論不得外推**
至全校系；擴大前置 = S1/S3 至少補齊多校多年度且 identity 對映
完成。建議門檻（產品裁決，非既定）：test ≥500 校系-年、跨 ≥3 年、
涵蓋 ≥20 校，才可對外描述門檻預測表現（仍不稱個人準確率）。

**軌道 B（後行）：個人一階通過機率。**
前置 = S6 自願回報達 readiness gate（標註≥500、test≥100、跨≥3年；
test 100 僅為下限，信賴區間寬，建議 ≥1,000 才談校準）。
指標：Brier、log loss、AUC、ECE+校準圖、coverage（棄答率）、
與常數基準及「前一年門檻距離」基準的 Brier 差；校準（Platt/
isotonic）僅在 train 內切出的 calibration 集擬合，test 只評一次。
多校系聯合機率不可相乘。未達 gate 前機率維持 null（現行行為）。

**共同守則**：合成/模擬個人樣本（邊際分布+獨立假設）僅可作
research 敏感度分析，不得作正式回測標籤；篩選標準不得冒充錄取
結果；所有指標附 n、年度、排除清單與來源 tier。

### 2.5 待裁決/前置清單

- **D4**：S1/S3 取得方式——逐年人工下載（人力）vs 函詢 CAC/各校
  授權。未決前不啟動任何自動抓取。
- **D5**：軌道 A 門檻（test 規模/校數）與對外描述邊界，產品裁決。
- **D6**：S6 自願回報是否納入產品（同意/個資設計先行），未決前
  軌道 B 停留在設計。
- 前置依賴：D3 identity → 軌道 A 擴大；圖例解碼（a/b/`*`）→
  門檻標籤入庫；`score_distributions` 補齊 → 分布特徵。

## 產物

- 本報告：`reports/longterm-laneB-6rows-backtest.md`
- Dry-run SQL（SELECT only，未執行任何寫入）：
  `sql/longterm-laneB-pure-tech-dryrun.sql` + log
  `reports/longterm-laneB-dryrun.log`
- DB 修改：0。未 commit/push。
