# 長程2線C：D1–D6 裁決證據包（2026-12-31）

來源：longterm-laneB-6rows-backtest.md §1.5/§2.5（D1–D6 定義）、laneA-decisions、
laneC-reconcile、laneA-app-integration。本線 DB 唯讀複驗（verify/verify2 log）
+ D1 一項已執行（證據閉合、可逆，見下）。其餘不自行決定，待使用者裁決。
紅線：null 不補 0、research_only 不進正式表、未回測不稱準確率。

## 總覽

| 項 | 題目 | 狀態 | 影響數字 |
|---|---|---|---|
| D1 | 純術科豁免（116 subject 8 列） | **已執行** | 116 READY 2,093→2,100、PARTIAL 147→140 |
| D2 | 023292 over_quota 學測排序建模 | 待裁決（建議不建模） | 1 校系（115+116 各 1 列） |
| D3 | 跨年 identity 重建 | 待裁決（建議排入，回測前置） | identity 4,566 列、115/116 confidence 全 NULL 4,368 列 |
| D4 | S1/S3 標籤取得方式 | 待裁決 | 現標籤僅中興 198 列/1 校 |
| D5 | 軌道A回測門檻與對外邊界 | 待裁決 | 建議 test≥500 校系-年/≥3年/≥20校 |
| D6 | S6 自願回報納入產品 | 待裁決 | 個人標籤 0、student_profiles 0 |

## D1 純術科豁免 — 已執行

證據（本線唯讀複驗，與 laneB 一致）：
- 116 subjectRequirements 8 列全 ssr=0、學測七欄檢定全 NULL、first_stage_weight
  NULL、有 source_url+sha256。7 列（008432/020672/023292/031242/033222/044102/
  050772）tech items 1–3、second_stage 1–3、review 1 = 純術科完整形狀；
  009432 tech=0、stage2=0 = 真缺口。
- 115 對照：同形狀 6 列全 READY（ssr 無+tech 有恰 6 列）；repo fixture 證明
  學測格 `--` 為來源真相（tests/official-detail.test.ts）；eligibility engine
  已處理 pure-tech（undecidable，不誤判）。口徑不一致在 116 側過嚴，非 115 過寬。
- 可逆性：僅改 quality_status/null_reason/updated_at 共 8 列；rollback SQL 已備
  （sql/longterm2-laneC-D1-rollback.sql，未執行）；備份 branch p0-baseline-20261231 存在。

執行（dry-run 先行，--batch 單一 transaction，pre-guard/post-assert 全過）：
- UPDATE 7 列：PARTIAL→READY、null_reason `subjectRequirements`→NULL。
- UPDATE 1 列（009432）：null_reason `subjectRequirements,secondStageItems`
  →`secondStageItems`，維持 PARTIAL（真缺口另案 desktop/detail 補採）。
- 結果：116 READY **2,100** / PARTIAL **140**（detail 78 + APCS 純缺 61 +
  secondStageItems 1；APCS 標記合計仍 63 含 detail 重疊 2）；115 READY 2,206 不變；
  subject 標記 8→0；READY 帶 reason / PARTIAL 無 reason 皆 0。
- 規則修版：sql/longterm2-laneC-quality-{dryrun,apply}-v3.sql（subject 保留條件
  加純術科豁免、守衛 subject=0）。v3 dry-run 複驗 changed=0、守衛 11/11 PASS
  （冪等，重跑不洗回）。舊 v2 不應再用。
- 若使用者不同意：跑 rollback SQL 即還原 2,093/147，v3 守衛同步退回 v2。

## D2 023292 over_quota 學測排序建模 — 待裁決

證據：彰師美術 115/116 over_quota 為「學測國英社總和→國文」排序，學測僅超額
排序非檢定/倍率/採計，ssr=0 正確（D1 已含此列轉 READY）。eligibility 對此
排序無建模，判 undecidable。全庫 over_quota 含「學測」字樣序列 7,727 列，
但其中絕大多數校系另有 ssr 檢定/倍率、排序只是附加；「純術科+學測排序」
形狀僅此 1 校系。
選項：(a) 維持 undecidable + 文件註記（建議）；(b) 引擎新增 over_quota
排序建模（需解析自由文字序列、定義超額觸發條件，影響面需全庫回歸）。
影響：(a) 0 修改，1 校系資格判定維持「無法可靠判定」；(b) 引擎+測試工，
收益 1 校系，風險誤判其他 7,726 列排序語義。建議 (a)，待使用者確認。

## D3 跨年 identity 重建 — 待裁決（回測 join 前置）

證據（本線實測）：department_year_identity 4,566 列；111–114 共 198 列
confidence 非 NULL，115（2,206）+116（2,162）confidence **全 NULL**，
即主檔名複寫、未承載真實身分；116 detail 78 列無 identity。系碼重用實例：
031222（115 音樂→116 國企，音樂移 031242）、050752（115 音樂→116 應日，
音樂移 050772）；手工採集系名與主檔名不一致至少 7 碼（laneB §1.3）。
選項：(a) 排入重建：同年系名證據分級（historical-inventory-sources §3）、
系碼位移對映表、confidence 回填；(b) 維持現況，下游禁用系碼跨年直連。
影響：不解 D3，軌道A回測擴大（D5）與趨勢查詢 join 會錯配；重建工量中
（4,368 列分級，多數可程式比對、歧義列人工）。建議 (a) 且在 D4 大量入庫前做。

## D4 S1/S3 標籤取得方式 — 待裁決

證據：現彙總標籤僅 historical_results 198 列（中興 1 校、111–114 各
48/49/50/51）；HAR 1,405 列含 1,207 骨架 NULL；score_distributions 0；
source_records 僅 2（CAC 115/116）。S1 CAC 篩選標準（含錄取成績）、S3 各校
統計為主要來源；cac.edu.tw robots 全站 Disallow，禁自動抓取（repo 政策）。
選項：(a) 逐年逐校人工下載 + local import（人力、慢、合規明確）；
(b) 函詢 CAC/各校授權或資料提供（一次解決授權與完整性，時程不可控）；
(c) 先 (a) 補少量校 pilot、並行 (b)。
影響：未決前不啟動任何自動抓取；軌道A停在中興 pilot，結論不得外推。
建議 (c)。另：a/b/`*` 記號圖例未解碼前只存原文（laneB §2.2 註）。

## D5 軌道A門檻與對外描述邊界 — 待裁決

證據：laneB §2.4 兩軌設計；現 test 可用標籤 198 列/1 校，遠低於任何
可對外門檻；backtest-gate 已實作 readiness gate（標註≥500/test≥100/≥3年
為個人軌道下限）。
選項：門檻組 (i) test≥500 校系-年、≥3 年、≥20 校（laneB 建議）；
(ii) 更嚴 ≥1,000/≥30 校；(iii) 不設對外描述、僅內部基準。
影響：決定 D4 採集規模目標（500 校系-年 ≈ 20 校×4 年×~50 系 的量級，
實際依校系數）；對外僅可描述「門檻預測表現」，永不稱個人準確率。
建議 (i)，產品裁決待使用者。

## D6 S6 自願回報納入產品 — 待裁決

證據：個人層級標籤 0、student_* 表全 0、無 user 帳號/IdP（auth 現況見
deploy-check 報告）；個人機率維持 null（現行行為正確）。
選項：(a) 納入：先做同意/個資設計（目的限定、可撤回、去識別化、保存期限、
自選樣本偏差揭露）+ IdP/owner 隔離，再蒐集；(b) 不納入，產品定位停在
落點（非機率）+ 適合 + 證據整理。
影響：(a) 是個人機率唯一合法路徑，但牽動 auth/隱私/部署全鏈；未達
readiness gate（≥500 標註、test≥100、建議 ≥1,000 談校準）前機率仍 null。
建議：先 (b) 上線邊界、(a) 列長期，待使用者定產品方向。

## 本線 DB 修改清單（全部）

1. UPDATE department_admissions 7 列（116 純術科，PARTIAL→READY，reason 清空）。
2. UPDATE department_admissions 1 列（116/009432，reason 去 subject token）。
（同步 updated_at。無 DDL、無其他表修改。SQL/log 見 sql/longterm2-laneC-D1-*、
reports/longterm2-laneC-{verify,verify2,D1-dryrun,D1-apply,quality-v3-dryrun}.log）
