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

## 長程續跑（2026-12-31 08:47 起）
- 線A app整合：longterm/app-integration 58檔（新增36+修改22），模組04-09入src/domain、Auth守衛16端點（401/403/404/fail-closed/429）、四模組API+/analysis頁，tests 12files/87 PASS，tsc整合0錯，next build compiled（既有scripts型別錯中止）。
- 線B 6列：純術科口徑差異，115 READY正確不補標；116 subject 8列疑誤標7列，待裁決D1（豁免後116 READY2100/PARTIAL140）、D2、D3 identity。回測標籤僅中興198彙總、個人0，兩軌設計，不產機率。
- 線C 對帳：主數字全一致，views6、schedule4446、identity116=2162、PARTIAL147組成修正；部署仍不得公開（auth整合後待驗證等）。
- 整合commit進行中（GitHub API snapshot）。

## 長程續跑二（2026-12-31 09:06 起，用量 56%）
- 線A 測試/build：被系統 execution-risk check 阻擋未執行（143 test files+整合11=154 預期；需使用者明確同意在 overlay 執行 test/build 與修 scripts 型別）。
- 線B Neon 唯讀實測：placement/suitability/evidence/essay 路徑全可執行；修 parseSieveStep 括號組合（原大面積 unknown）、測試 22/22；發現 schools.location 64/64 null、review category/description 4368/4368 null。未寫 DB。reports/longterm2-laneB-neon-readtest.md。
- 線C D1 已執行：116 READY 2093→2100/PARTIAL 147→140（7列豁免+009432維持PARTIAL），quality v3 dry-run 冪等；D2-D6 證據包待裁決。部署硬化：rate-limit/audit-log/session v2 實作，13 files/93 tests PASS；仍不得公開部署。reports/longterm2-laneC-*.md。

## AI 稽核（2026-12-31）
- 唯讀稽核，未改 DB。彙總 reports/ai-audit-20261231.md；四線 reports/ai-audit-lane1-115116.md、ai-audit-lane2-ocr.md、ai-audit-lane3-historical-child.md、ai-audit-lane4-docs-app.md。
- 結論：結構層乾淨（孤兒/重複 0、文件數字全符），語意層有多項系統性問題，先前「完成」口徑過寬。
- 最嚴重三項：(1) 116 READY 系統性對齊錯位（critical），跨年名額比 ≥3 倍 392/2,162 對（18.1%），需官方 116 索引確認代碼對照、重建 identity、116 READY 重新判定；(2) OCR pending/accepted 大量誤收，目視 pending 列級錯誤 39.2%、accepted general 56.7%，flagged=0 ≠ 正確，general 約 7,856 列需整列重驗 chk/mul/tiebreak；(3) APCS 資料兩年皆假，apcs_requirements 387 列內容為表頭欄位，116 有 27 APCS 系名誤標 READY，需標記禁用並降級誤標列。
- 其他：111–114 的 198 列僅單校 003 中興（覆蓋約 2.2%）；review_requirements 結構欄 4,368 全 null；116 一階權重全 null 卻標 READY；schools location/type 64/64 null。建議優先序與待裁決項見彙總，未執行。

## AI 稽核獨立複驗（2026-12-31）
- 唯讀複驗，未改 DB。彙總+修復計劃 reports/ai-audit-verify-20261231.md；四線 lane1-116/lane2-ocr/lane2b-ocr/lane3-apcs，證據裁切 audit-verify-crops{,2}/。
- (1) 116 identity 錯位確認且規模低估2.8倍：官方索引對帳系名不符1112/2240、READY1080/2100，名額99.9%相符推翻parser位移，錯在系名對照沿用115；應降級READY1081，identity重建可挽救2162列detail。
- (2) OCR 內容級逐格324+列：pending/accepted general 同級約四至五成列帶錯，114年51.9%最爛；chk/mul漏值、tie假陽15.6%、系名亂碼46.2%；quota=0/APCS gender女/mul_combo=16 母體全查全錯。general7854列須重驗。
- (3) APCS三項全確認：387列表頭假資料、116 APCS READY27誤標、PARTIAL61中24非APCS。
- 中度：裸join陷阱確認（程式無實際使用）、116一階權重全null、placement子組雙計範圍修正（8組/131列）。
- 修復計劃四階段（止血標記→identity重建待官方確認→OCR重驗→權重子表），待裁決未執行。

## 修復 A→C 執行（2026-12-31）
- 備份 branch `p0-pre-repair-20261231`（`br-noisy-base-b4yapcry`）先建，
  A→B→C 依序執行完畢。報告 `reports/repairA.md`、`repairB.md`、
  `repairC.md` 與 `repair{A,B,C}-exec.log`；SQL `sql/repair{A,B,C}.sql`，
  產生器 `scripts/gen-repair{A,B,C}-sql.py` 等。
- **A 止血**：116 identity_mismatch 1,113 列（READY 降級 1,081、PARTIAL
  補標 32），中間狀態 READY 1,019／PARTIAL 1,221，audit
  `repair_audit_20261231` 1,113 列；新增 5 views（APCS 旗標、OCR guarded、
  placement 子組、identity bridge、historical bridged）；
  `apcs_requirements` 387 列假資料 COMMENT 禁用、不刪列，app overlay
  下架假表、`/api/apcs-requirements` 回 410、fit-check／詳情改查旗標。
  OCR 禁令三層（COMMENT／guarded view／契約）+ placement 同年多子組
  （67 組／1,016 列）排除 median、yearsCompared 計 distinct 年度。
- **B identity 重建**：identity116 系名修正 1,112、已相符補 provenance
  1,050、INSERT detail78 identity（116 identity 2,162→2,240，系名與
  官方索引 2,240/2,240 相符；官方即時抽樣未做、confidence 85）；
  bridge `department_identity_bridge_115_116` exact_unique 1,957／
  base_only 124／none 159；quality 重判 READY 2,097／PARTIAL 143
  （detail78+APCS61+secondStage1+quota3 扣除重疊；quota 不符 3 列
  降 PARTIAL、值未動）；`departments.name` 未覆寫（115 主檔名），
  新增 `v_department_name_by_year` 供逐年顯示。
- **C OCR 重驗**：sieve_standard_ocr 修正 5,198 格／3,839 列
  （chk 漏標回收 1,170、mul 漏值回收 1,899、tiebreak 假陽性移除
  1,051），`dept_name_ref` 以 115 官方名回填 9,194 列（428 NULL，
  非歷史正式系名），`quota=0` 12 列清零，分層目視驗收殘餘錯誤
  0/138；audit 表 `sieve_standard_ocr_repairc_audit` 保存 before/after。
- **App 組裝**：repairA overlay 4 檔 + app-integration 修改 5 檔
  （contracts OCR 禁令／子組鍵、placement 子組排除、db-adapters 子組鍵、
  services 禁令 warning、placement 測試 +2）隨本 checkpoint snapshot
  入庫，未在本機 git commit。
- **殘留**：detail78／APCS63 明細仍 BLOCKED 桌面；116 一階權重全 null
  未含在 READY 口徑（階段 D）；bridge base/none 283 列待人工配對；
  sieve 未驗證 11,170 格、instrument 空值 78 格；OCR guarded view／
  禁令解除與 review_status 是否標 accepted 待裁決；quality v4 須保留
  identity/apcs token 防洗白；app 116 列表改 join 逐年系名待做
  （`departments.name` 仍為 115 名）。

## 殘留五線整合執行（2026-12-31）
- 五線報告 residual-lane1..5 + 整合報告 `reports/residual-integration.md`；
  SQL `sql/residual-lane2-bridge.sql`、`residual-lane3-sieve.sql`、
  `residual-lane5-web-dryrun.sql`、`residual-integration.sql`（+apcs-flag-fix），
  exec logs `reports/residual-integration-*.log`。備份
  `p0-pre-repair-20261231` 沿用；before 表 bridge_before_residual_lane2 /
  lane5_before_schools / lane5_before_da116 / lane3 audit 207。
- **DB 修改**：bridge UPDATE 283（matched 1,957→**2,117**：pair81/split79/
  merge18/regroup12/new84/insufficient9）；sieve 修正 **207 格**全 guard 命中；
  APCS 116 INSERT **126**（63系官方一覽表，--→NULL）+ schools location/type
  UPDATE **64**（short_name 維持 null）；quality APCS 解除 61→READY + detail
  2 列 token 移除，116 **READY 2,158／PARTIAL 82**（detail78+quota3+
  secondStage1）；APCS flag view 改真實列判定（116 官方63/115 禁用63，
  逐年名 fallback 消 27 over-flag）；detail 021322 評估後**不入庫**
  （無原文/倍率/provenance，併桌面補採）。
- **一階權重**：嚴格 PARTIAL 標記不執行（READY 歸零待裁決）；建
  `v_first_stage_weight_derived`（derived 非官方，116 非null 2,154/空白7
  維持null/不可推導79；115 回測 2,200/2,200）。官方欄 116 仍全 null。
- **OCR 分級解除**：chk/mul/tiebreak usable 解遮罩（驗收殘餘 <5%：
  repairC 0/138、lane3 sieve 1.8%）；sieve 5,612 未驗證維持
  usable-with-risk 揭露、dept_name_ocr 維持禁用；review_status 不批量改
  （佇列語意不冒充逐格認證）。
- **App**：lane1 逐年系名 overlay 13 檔組裝（repo-base 7 檔與 remote
  db6ae0a blob 一致）；APCS route/詳情改服務 116 官方列（115 410）；
  contracts/services OCR 分級語意；vitest 19 PASS、tsc 觸及檔 0 錯。
- **殘留**：detail78 桌面補採、quota3 官方確認、一階官方值桌面回填+
  嚴格標記裁決、bridge merge/regroup30+insufficient9、sieve 5,612 續掃、
  review 結構欄回填、quality v4、憑證輪替/部署禁令不變。

## 深度盤查整合執行（2026-12-31）
- 五線 deep-lane1..5 + 方法稽核整合報告 `reports/deep-integration.md`；SQL `sql/deep-integration/`（COMMIT 版另存、原檔未覆寫），exec logs `reports/deep-integration-*.log`。每步先 SELECT/dry-run 驗證、--batch 單 transaction、before/audit 保留。
- **lane1**：AI 目視修正 **241 格**（sieve201/code7/碎片33，guard 全命中）；dept_code 7 格連動 dept_name_ref 重算（program_rule，ref 9,194→**9,201**）；audit 248 列。
- **lane3**：bridge multi 表 **63 邊/30 碼** + group-total view 22 群組（matched 維持 NULL、2,117 不變、insufficient9 不入表）；quota 3 列修正（23/7/64）、英聽頂標→NULL、ssr DELETE 3，116 quota 總和 **50,606**、英聽 27，三列維持 PARTIAL `detail_suspect_manual_local`。
- **lane4**：056 33 格與 lane1 碎片同一集合、已套用不重複；quality v4 **core** 套用 audit/UPDATE **79**（reason 正規化+009432 補 token）、狀態變化 0、counts 不變（115 READY2,206；116 READY2,158/PARTIAL82），preserved fail-closed 封 v3 洗白；strict 僅揭露（116 READY0/115 READY2,137）未執行。
- **lane5**：detail 7 完整（中山醫6+海大021322，維持 PARTIAL `sourceHtmlSha256,evidenceChain`）+靜宜7 校級日期；INSERT ssr20/seq38/ssi14/review7/notices7、schedule14、DA7。整合修正 guard 前綴（quality 正規化）與 review VALUES 少一 NULL（首跑整批回滾後修正）。PARTIAL82=detail71+sha/evidence7+suspect3+secondStage1；64 列仍桌面待辦。
- **lane2**：review 語意變更 1列/DA→1列/項目，before 快照 4,375（4,368+lane5 7），展開後 **44,301 列**（coded44,228+uncoded73、DA4,375；原範圍口徑 44,229 差額為 lane5 72 token）；required/min/max/description/restriction 維持 NULL。method=program_rule，文件/UI 註記同步（parser/UI 分組去重待做）。
- **方法三級揭露（稽核結論，C 類不得稱 AI 確認）**：`ai_visual`=repairC hash 11,001 格、lane3 修正207格、deep-lane1 目視 **9,691 格**（修正241，原未驗證池8,965全覆蓋、程式層抽樣480推翻0）、056二十列、detail7列原文；各線目視未去重不宣稱 distinct 總數。`program_rule`=OCR程式定值231,376格（shape161,862+程式確認65,284+kNN4,230）、review44,228 token、identity複製1,112、bridge exact1,957、derived權重2,154、quality4,446規則、dept_name_ref9,201。`unverified`=detail71、insufficient9、quota3 detail、116一階官方值、115 APCS假表、review結構欄null等。`usable_reverified` 式表述應改三級揭露。
- **殘留**：detail71桌面補採、quota3重採、MOE ODS定 bridge、一階權重回填+strict裁決、review parser/UI同步、OCR程式層逐hash目視、憑證輪替/部署禁令不變。

## 深度盤查續跑 deep2（2026-12-31）
- Git：deep-integration 45 檔 snapshot push 成功，main ff8e59f→2f7deab「Deep audit integration 2026-12-31」，sync record 已寫。
- OCR hash-A：AI 逐 hash 目視 5,317 pool-hash／61,976 格（hash_majority 2,317/47,368、knn 259/9,847、canon 265/637、sieve_knn_agree 2,476/4,124），推翻 11 hash，修正 33 格已套用（audit sieve_standard_ocr_deep2_hashA_audit），判不了 0。口徑：kNN predictions 9,848 格與 lane3 sieve kNN-agree 4,230 格為兩母體，差 106 格未歸因仍 program_rule。
- OCR hash-B：digit 5,969 hash／7,627 格目視推翻 2 hash（現值已正確免修）；shape dash 46 pool-hash／162,192 格字形全 --（4 格 056 例外已標）；歸屬候選 156 列逐列目視無新串列；保留 8 格「25 vs 2.5」與 2 列表頭 junk 待裁決。無 DB 寫入。
- AI 目視覆蓋：程式層約 69,514 格目標中，A+B 目視涵蓋 61,976+7,627 格（hash 層傳播），shape 162,192 格字形目視；非候選 3,824 列歸屬僅程式掃描，非 AI 目視，不得宣稱。
- review 去重：parser/UI overlay 完成（66 tests PASS），4,298 DA 重複計項已抑制；detail71 再搜補採 0、bridge9 MOE ODS 未定案、quota3 官方確認 0，均維持桌面/fail-closed，116 READY2,158/PARTIAL82 不變。
- 殘留：detail71 桌面 CDP、bridge9 ODS、quota3 detail、8 格 25/2.5 與 2 列表頭 junk 裁決、106 格 kNN 差歸因、73 uncoded、憑證輪替/部署禁令。

## 深度盤查續跑 deep3（2026-12-31）
- Git：deep2 23 檔 snapshot push 成功，main 2f7deab→6b1c8e4（sync record 已寫）。
- 非候選歸屬：112/113 general 非候選 3,824 列／61,184 格（16 格/列）AI 逐列目視全數完成，無串列/錯欄；發現 sieve_1 值錯誤 6 格已修正入庫（audit `sieve_standard_ocr_deep3_noncandidate_audit` 6 列，before guard+dry-run+單 transaction）；25/2.5 補出 2 格（id4004/6437），連 deep2 共 10 格待裁決；sieve_1 格式變體 136 格記錄未修。連同 deep2 候選 156 列，112/113 general 3,980 列歸屬（16 格口徑）全數 AI 目視；111/114 與其他類別、sieve_2-6 等歸屬未做，不得宣稱。報告 `reports/deep3-noncandidate.md`。
- kNN/uncoded：106 格 kNN 差集合代數逐格歸因（11,170=1,314+5,732+4,124 互斥閉合，14+106=120），定義差、未覆蓋 0；73 uncoded AI 逐列判讀可編碼 0（面試文字冒充審查項目屬猜值，維持 uncoded，待桌面官方重採；9 列疑似文字錯位待核）；8 格 25/2.5 維持 2.5 待裁決（全集窄字形 17 格）；表頭 junk 2 列（4166/4919）已 rejected，建議維持過濾或裁決刪除。DB 寫入 0。報告 `reports/deep3-knn-uncoded.md`。
- web blocked：detail71（23 校）/bridge9/quota3 官方替代來源再搜新增皆 0，維持 detail_not_captured 71、insufficient 9、quota3 PARTIAL `detail_suspect_manual_local`（23/7/64）；桌面 CDP/ODS 為唯一路徑。DB 寫入 0。報告 `reports/deep3-web-blocked.md`。
- 覆蓋率總表 `reports/deep3-coverage.md`：sieve 總格 259,821（repairC 抽取，含無標籤 5,669），有標籤 254,152 格字形維度 ai_visual 254,142／program_rule 0（歸因口徑，各程式層逐 hash 目視）／unverified 語意 10 格（25/2.5）；歸屬維度僅 112/113 general 63,680 格列裁切目視，其餘 program_rule。各線目視重疊不宣稱 distinct 加總。其他表三級分類見該報告 §2。
- 對帳唯讀 SELECT 全符：115 READY2,206、116 READY2,158/PARTIAL82、sieve 9,622、review 44,301（coded44,228/uncoded73）、bridge insufficient9、detail71、quota3 PARTIAL、deep3 audit6/after6。deep3 DB 修改僅 sieve 6 格+audit。
- 文件同步：README/PROJECT_STATUS/AGENTS 舊數字（程式定值 231,376、sieve 5,612 未驗證、detail78 組成、dept_name_ref 9,194）已在 snapshot overlay 更新至 deep3 口徑，紅線保留。
- 殘留：detail71 桌面 CDP、bridge9 ODS、quota3 detail、10 格 25/2.5 與 2 列表頭 junk 裁決、73 uncoded 官方重採、111/114 等歸屬目視、憑證輪替/部署禁令不變。
