# Admission AI P0 Checkpoint（2026-12-30 22:36，用量 40%）

## 已完成
1. **115/116 對帳**：115=2,206 完整（64校、gate 63/64 PASS，001校73列PARTIAL因001012 drift DB55列vs官方3列）；116 母體口徑解開：2,240官方索引，DB 2,162，差122=78未採集+44個404（不在索引），逐筆清單 reports/116-reconciliation.md。116 APCS parser缺陷不可重建。
2. **子表重建**：真實VALUES不在git（data/raw被gitignore，只在桌面D:\落點）。交付產生器 scripts/gen-child-rebuild-sql.py + export-115-normalized.ts + 10表template + derived-tables-rebuild.sql + quality-recompute.sql（逐列READY/PARTIAL/QUARANTINE）+ API修正版 reports/admissions-route-fixed.ts（預設READY only，PARTIAL需includePartial=1）。
3. **OCR方法重做**：舊資料不可用根源=切格幾何錯誤+二值化缺失。新管線（二值化<128→格線模板→去格線→分欄strip 3x+膨脹→逐欄tesseract.js profile→code錨定→snap）驗證正確率 **97.7%**（26列人工真值650格），數字欄98.7%，code/gender/quota 100%。全量256張背景重跑中。
4. **DB整理SQL**：db-organize.sql（14索引+12約束兩段式+對帳查詢，零可執行DELETE）、algorithm-views.sql（寬表/趨勢/歷史/quality views）、ocr-v2-schema.sql（ocr_runs+cells_v2，FK杜絕校碼錯置）。pglast真文法驗證全PASS。
5. **執行包**：reports/DB-EXECUTION-PACKAGE.md（順序0-10、Q1-Q8執行前必答、回滾方式）。

## 關鍵發現
- admission_programs=2,172 與 UNIQUE(year,program_type) 矛盾，釐清前趨勢view分組不可信。
- departments 2,172<115的2,206：至少34列115共用department，子表載入前須量測重複da。
- OCR表是篩選標準表非錄取結果表；historical applicants/admitted不在此表。
- 區塊類別（一般/希望組/APCS）偵測進行中（子代理D）。

## 待辦
- OCR全量完成→後處理（block分類/review queue）→產SQL入庫（parent經Neon Console執行）
- DB執行包步驟0-5（parent browser執行）
- 子表真實VALUES需桌面檔案跑產生器（BLOCKED-桌面）
- views COALESCE修正、交付打包

## 第二任進度（2026-12-30 23:23 起，用量 43%）

- **線2 DB 執行分段**：`reports/lane2-exec-prep.md` + `sql/exec/` 9 檔
  （00 唯讀 precheck Q1–Q8、01 索引、02 ocr-v2 schema、03 derived、06 views
  含 F4 COALESCE 修正、04/05 quality dryrun/apply 分離、07 約束逐項、08 verify）。
  原 sql/*.sql 未改（sha256 比對 OK）；寫入檔含 transaction+守衛，防 Neon Editor
  整檔誤貼。桌面子表（步驟6）與 classification_evidence（步驟7）仍 BLOCKED/待產。
  DB 實際執行由 parent 經 Neon Console，未連 DB。
- **線3 驗收/複驗/打包**：`acceptance-115-116.md`（CONDITIONAL PASS/PARTIAL）、
  `ocr-sample-verify.md/.json`（44 檔快照程式化指標，可重跑）、
  `dept-name-map.json`（2,206 碼，115 名）+ coverage 報告、
  `docs-update-draft.md`、`delivery-manifest.md`（產物去向分類，未搬移）。
- **線3b 後處理 partial**：50 檔快照 2,244 列，review 955（42.6%，修正前 53.8%）；
  6 項程式修正（dash snap 救 484 欄、sieve 縮寫文法救 112 欄、表頭列剔除 18 列、
  mul/quota implausible 標記、SQL 型別放寬）；SQL 試產 5 批 11.9MB 結構驗證 PASS
  （pglast 不可用，無文法層級證明）。關鍵發現：**115 系名回填歷史列系統性誤植**
  （命中 97.1% 但 57% 命中列系名分歧、694 列系名掛不同系碼，位移 +10/+20/+30 為主），
  正式系名必須同年度 inventory；整檔欄位失效 5 檔（111_008/031/032/022/033）。
  全量外推約 12,200 列、review 約 4,400 列。
- **線4 inventory 盤點**（`reports/historical-inventory-sources.md`）：repo 內
  **無 111–114 完整同年官方系名清單**；p80 跨年對映 111–113 系名實測為 115 回填
  （100% 在 115 表、95.5% 名稱相同）禁用；sieve/UTW 僅 manifest 在 repo 且為
  third_party research_only。自建方案：OCR dept_code 錨 + 系名證據 A/B/C 分級 +
  跨年序列對映 + 人工 review（C 級約 2,200 列逐列、B 級約 3,800 列抽驗）。
- **線4 整檔失效修正**（`reports/layout-variant-fix.md`）：非 layout variant，
  是 strip 兩端非表格文字破壞 tesseract 行分割。`scripts/preprocess.py` 已加
  h-line 外塗白；111_008 單檔驗證 gender null 40/41→0/41。
  ⚠ 背景全量自 23:30 CST 起自動使用修正版，full 為 pre/post 兩版本混合
  （快照 160 檔時修前 146/修後 14）；完成後須以 null 率門檻重跑修前失效檔
  （至少 111_008/031/032/022/033/056、113_056），provenance 記錄版本分界。
- **OCR 全量續跑**：交接時 125/256，線4 期間續跑至 180/256
  （111=64 完成、112=37、113=50、114=29），背景 A/B 兩程序未受干擾
  （未寫 ocr-out/full；單檔驗證輸出 ocr-out/fix-test）。

## 第二任 coordinator（2026-12-30 22:49 起，用量 41%→44%）
- 線1 OCR：續跑完成 256/256（中途服務重啟中斷於125，續跑131；整檔失效10檔以 preprocess 塗白修正重跑）。後處理 9,622 列（111:2,420/112:2,438/113:2,419/114:2,345），review queue 4,407。入庫 SQL sql/ocr-full（schema+20批，49MB）。複驗 records 9,712、code_ok 9,540、map_hit 8,992。
- 線2：sql/exec 9 段執行檔 + Q1-Q8 判讀（lane2-exec-prep.md），pglast 全 PASS。DB 實際執行待 parent browser（generic subagent 不能用 live browser）。
- 線3/3b/4：115 CONDITIONAL PASS、116 PARTIAL 驗收；OCR 複驗程式；文件草案；交付清單；partial 後處理修正 snap/文法/schema 型別；系名回填警告（115表回填歷史系統性誤植）；同年 inventory 來源盤點（repo 無完整同年清單）；layout 失效診斷與 preprocess 修正。
- DB 修改：0（未寫入）；repo 修改：0（未 commit/push）；產物全在 admission-ai-p0-work。
- BLOCKED：桌面子表 VALUES、DB 執行（parent browser）、116 補採78/APCS parser、001 drift 裁決、同年系名正式來源。

## 第三任 coordinator（2026-12-31 00:26 起，計劃 v3）
- 階段0：新基線採用（schools64/departments2206/programs6/da4566/ocr57475/quality READY4287 PARTIAL81 NULL198）；備份 branch p0-baseline-20261231（br-little-forest-b4xfumwb，無到期）已建。
- 階段1：01 indexes 14/14、02 ocr_runs+ocr_cells_v2 空表（表41→43，舊表 COMMENT 標 superseded）、03 identity +4,368（115=2206/116=2162，links 已存在+0）、06 views 5/5+函數，wide 4,566。04 quality dry-run：115 PARTIAL73→READY（001 drift 會被洗白，05 不套用待 drift 裁決）、116 PARTIAL8→7 READY+1 PARTIAL(secondStageItems)；gate 僅 classification_evidence=0 未過。07 constraints 延後至載入完成後。
- 階段2：sieve_standard_ocr 建表+20批入庫 9,622 列（111:2420/112:2438/113:2419/114:2345），flagged 4,407、pending 5,215、accepted 0，與後處理報告一致。舊 ocr_cell_results 57,475 保留。
- 階段3/4：子代理分析中（116缺口、review規則裁決），DB 寫入由 coordinator 統一。
- 階段3：78未採集以官方索引摘要重建入庫（departments+78、da116 PARTIAL+78、special_requirements+48、admission_schedule+78、admission_notices+78），116=2,240（READY2,154/PARTIAL86）；detail明細仍BLOCKED待補採集。44個404確認為115消失碼、不建116列（文件記錄）。APCS 63列應有條件、repo可重建0，BLOCKED待桌面HTML修parser。報告 reports/stage3-116-gap.md。
- 階段4：review 4,407 規則裁決回寫 sieve_standard_ocr（accepted 467、rejected 3、flagged 剩 3,937；pending_template 1,701、pending 2,236）。高錯誤率方案（跨年填補等）驗證後退回，不猜值。
- 階段5：07 constraints 12/12 VALIDATED；08 verify 通過；驗收報告 reports/stage5-acceptance-20261231.md。最終：da 4,644（115 READY2133/PARTIAL73、116 READY2154/PARTIAL86、111-114 NULL198）、departments 2,284、identity 4,566、wide 4,644。05 quality 未套用（001 drift 待裁決）。用量 46%。

## 第四任 coordinator（2026-12-31 00:33 起，用量 46%→51%）
- 線A 裁切重OCR：pending 2,593欄 accept 1,924/candidate 523/pending 146（對照組門檻≥98%）；回寫 1,598列accepted+123 partial（reports/laneA-recrop-ocr.md）。
- 線B 模板映射：1,701列 accept_mapped 1,455/pending 246，抽樣正確率99.65%；回寫驗證一致（reports/laneB-template-mapping.md）。新增 extra_fields/laneB三欄。
- 線C：116 repo無未用來源；APCS缺陷定位parser無科目guard+修法/test草案；null_reason補標SQL草案未執行（執行後116 READY2154→2093）；桌面待辦6步；001 drift實測52列為測試垃圾列（position9001-9053）證據閉合，待裁決刪；05守衛過期須修（reports/laneC-*.md）。
- 線D AI直接review：剩883列882欄+R22 94列全accept（盲抽查31/31），回寫882列+coordinator補2列守衛未命中（113_056032、112_040252 mul_combo 4.5）。
- **review flagged 3,937 → 0**；sieve_standard_ocr accepted 4,404/pending(clean) 5,215/rejected 3。
- DB其他未動：da 4,644（115 READY2133/PARTIAL73、116 READY2154/PARTIAL86、111-114 NULL198）、departments 2,284、second_stage_items 8,319（含52測試列待裁決）、apcs_requirements 387（116=0）。
- 待裁決：刪001012測試52列、null_reason補標SQL、修05後套用quality。BLOCKED桌面：116 detail 78、APCS 63、子表VALUES、原始照片。

## 長程計劃線A 三項裁決（2026-12-31）
- 刪 001012 測試 52 列（position 9001/9003-9053）：second_stage_items 8,319→8,267，001012 剩官方 3 列（25/20/15%）。
- null_reason 補標：detail78 原因補齊（UPDATE 78）、APCS 61 READY→PARTIAL+apcsRequirementsMissing（UPDATE 61）。
- quality v2 規則（缺口可量測才保留標記：detail78/APCS63/subjectRequirements8；drift 因測試列已刪而清除；守衛 4,368→4,446，classification_evidence 硬守衛移除、實測 0）套用 UPDATE 73。
- 最終：115 READY 2,206/PARTIAL 0；116 READY 2,093/PARTIAL 147（detail78+APCS61+subject8；與 laneC 預測 2,100/140 差異=subjectRequirements 7 列不洗白）；111-114 NULL 198 未動；da 4,644、wide 4,644、sieve 9,622 未動。冪等複驗 changed=0。
- 待裁決觀察：115 READY 6 列無 screening_subject_rules 且無標記（008432/009432/020672/023292/031222/050752），前 4 碼 116 為 subject PARTIAL，跨年口徑不一致，未動。
- 詳見 reports/longterm-laneA-decisions.md；SQL sql/longterm-laneA-*.sql。

## 長程續跑三線（2026-12-31，整合 commit 同步）

- **線A app 整合 + auth**（`reports/longterm-laneA-app-integration.md`）：
  模組層（階段 4–10）接回 repo，58 檔（新增 36＋修改 22）：domain 模組
  （演算法契約／落點非機率／適合／證據／文章）、compute API
  （placement／suitability／evidence／essay-check，純計算不落盤、
  資料不足回 null+reason）與 `/analysis` 最小頁；admin token auth
  過渡方案已實作並接上全部 16 個 review／OCR-review 端點
  （route-guard 分類、fail-closed、401/403、簽章 cookie、CSRF header、
  登入節流）。整合測試 12 files／87 tests 全過；整合檔 typecheck
  0 錯誤。未驗證：DB 查詢未對 Neon 實測、完整 suite 未全跑；
  IdP／MFA／owner 隔離／寫入稽核未實作，部署清單全過前不得公開部署。
- **線B 6 列口徑 + 回測需求**（`reports/longterm-laneB-6rows-backtest.md`，
  唯讀、0 DB 修改）：115 READY 6 列無 screening_subject_rules 為純術科
  篩選來源真相，非缺口、不補標 PARTIAL；口徑不一致在 116 側
  （subjectRequirements 8 列全為純術科形狀，7 列疑誤標、1 列另有真缺口，
  是否移除標記屬 quality 政策裁決，僅 dry-run 未產 UPDATE）。
  回測：現有標籤僅中興 111–114 彙總 198 列、個人層級 0；先做校系層級
  門檻／通過率回測，個人機率待自願回報或授權資料，維持 null。
- **線C 全庫對帳 + 文件同步**（`reports/longterm-laneC-reconcile-docs.md`，
  唯讀）：44 表 + 6 views 全數可查，115/116 與官方索引一致、子表孤兒
  列 0；文件數字修正（admission_schedule 4,446、views 共 6、
  identity 缺 78 detail 列實測、APCS 缺失合計 63）已同步至
  README／AGENTS／PROJECT_STATUS／docs/DEPLOY-CHECKLIST，
  並依線A 較新事實修正 auth／整合狀態敘述。部署結論維持不得公開部署
  （憑證輪替未確認、部署環境 token 未實測等阻擋項未過）。
- 本段與上述三份報告隨長程整合 commit 入庫（基線 main `9610cfa`）；
  DB 本次未修改。桌面 BLOCKED 項目（116 detail 78、APCS 63、子表
  VALUES、原始照片）不變。
