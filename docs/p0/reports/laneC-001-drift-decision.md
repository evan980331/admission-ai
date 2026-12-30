# 001 drift 裁決建議（P0 線C，2026-12-31）

- 範圍：證據整理與裁決建議。未寫 DB、未套用 05、未 commit/push。
- 結論先行：**建議選項 A（接受官方重解析 3 列）+ 選項 C 的前置逐列匯出核對**：
  先唯讀匯出 DB 55 列與官方 3 列逐列比對、備份後刪除 52 列 drift，再跑修訂後的 05。
  理由：官方 HTML 重解析、repo fixture、gate 三方一致指向 3 列；55 列無任何官方證據，
  且 05 現行規則會把 73 列直接洗成 READY——不先清 drift 就跑 05，等於把錯誤資料標成可信。

## 1. 事實與證據鏈

| # | 事實 | 證據 |
|---|---|---|
| 1 | 115 校 001 共 73 列，現況全 PARTIAL（null_reason=`secondStageRowCountDrift`），115 READY 2,133 + PARTIAL 73 = 2,206 | repo `data/research/p13-completion/p13-report.md` §3；`reports/acceptance-115-116.md` §1.4–1.5 |
| 2 | 001012（國立臺灣大學中國文學系）DB `second_stage_items` 55 列 vs 官方 HTML 重解析 3 列，判定為重複匯入 drift；p13 處置為全校 73 列 PARTIAL 隔離、未刪列 | p13-report.md:42–43；`reports/116-reconciliation.md`「001012 drift」 |
| 3 | 官方 3 列內容：審查資料（70分，25%）、語文測驗筆試（20%）、寫作筆試（15%）；第一階段佔比 40%，合計 100% | repo fixture `tests/fixtures/official/application115/detail/115_001012.expected.json`（secondStageItems 恰 3 列） |
| 4 | gate-115 逐校重驗 63/64 PASS，001 FAIL（db-raw-drift）；gate 重解析 001 校 secondStage 合計 207 列（73 系） | `data/research/p13-completion/gate-115/001.json` childTotals.secondStage=207；p13-report.md:41–42 |
| 5 | 04 dry-run（`reports/exec-04-dryrun.log`，stage3 補 78 列之前執行）：115 PARTIAL 73 → new READY 73、READY 2,133 → READY；即 05 規則下 73 列全數轉 READY、null_reason 清空 | exec-04-dryrun.log [1/4] |
| 6 | 05 規則只檢查「存在 second_stage_items / review_requirements 列」與 quota/url/sha/parser 非空，**不檢查列數正確性、不檢查 drift、不檢查 APCS** | `sql/exec/04-quality-dryrun.sql` (1)(2)、`sql/exec/05-quality-apply.sql` UPDATE 段 |
| 7 | 05 目前**跑不動**：守衛要求 115+116 總數 = 4,368，但 stage3 已補 78 列，現況 2,206+2,240 = 4,446（da 總數 4,644 含 111–114 的 198）；且守衛要求 classification_evidence > 0，現況 = 0。任一不過即 RAISE 中止 | 05-quality-apply.sql DO 守衛；`reports/stage5-acceptance-20261231.md`（da 總 4,644、classification_evidence=0） |
| 8 | 子表重建為 additive（ON CONFLICT DO NOTHING），不會自動修正 drift；清除須另案（備份 + 逐列清單） | acceptance-115-116.md §3；116-reconciliation.md「子表來源」 |
| 9 | 計數口徑未完全閉合：gate childTotals stage2 4,228 vs DB baseline 4,231（−3）；04 dry-run join 後 115 stage2 列數 4,230。三個數字互差 1–3，來源（DB canonical 或重解析）repo 未明示 | 116-reconciliation.md；exec-04-dryrun.log [3/4]（admissions 欄實為 join 後列數） |

未驗證項：DB 55 列的實際內容（是否為 3 列的重複、混入他系項目、或含不同 position）
在本環境未連 DB 查證；刪除前必須先匯出逐列核對（見 §4 步驟 1）。55 不是 3 的倍數，
推論非單純整批重複匯入，可能含多次部分匯入——此為推論，須以匯出結果定奪。

## 2. 選項分析

### 選項 A：接受重解析 3 列，刪除 52 列 drift（建議）

- 做法：備份 branch 已有（p0-baseline-20261231）；匯出 55 列存檔；保留與官方 3 列
  （名稱/檢定/權重）相符者，刪除其餘 52 列；001 校 73 列交由修訂後 05 重評。
- quality 影響：73 列 PARTIAL → READY（04 dry-run 已證明其餘條件全過）；
  115 變 READY 2,206 / PARTIAL 0。此 READY 有官方證據支撐，非洗白。
- 演算法影響：001012 二階權重恢復 25+20+15=40%（+一階 40% = 100% 口徑正確）；
  fit-check / second-stage-items API / cross-year diff 不再吃到 52 列假項目。
- 風險：刪除為破壞性操作，須備份 + 逐列清單 + dry-run（ROLLBACK）先行；
  若 55 列中含官方 3 列以外之真實項目（與 fixture 矛盾），匯出核對會先發現。

### 選項 B：保留 55 列

- 做法：不刪列；若仍跑 05，73 列照樣轉 READY（規則不查 drift）；
  若要維持 PARTIAL，須把 001 校排除於 05 之外或在 05 規則加 drift 判斷。
- quality 影響：跑 05 → 115 READY 2,206 但其中 73 列為假 READY，
  `secondStageRowCountDrift` 標記被清空，稽核線索消失；
  排除 001 → 115 維持 READY 2,133 / PARTIAL 73，116 與其餘列照常重評。
- 演算法影響：001012 二階項目 55 列持續污染權重加總與項目清單，
  且 READY 標記會讓下游誤信；跨年 diff（115 vs 116 同系）產生假差異。
- 結論：不可接受「保留 + 跑 05 洗白」；「保留 + 排除」只是延後處理，
  且 72 列無辜系所被連坐 PARTIAL。

### 選項 C：逐列查證 55 列後再裁決

- 做法：匯出 55 列（id/position/name/requirement/weight/created_at 等），
  與官方 3 列及 gate 重解析結果逐列對照，分類為「官方列 / 重複列 / 異常列」。
- 成本：單一系所 55 列，一支唯讀 SELECT + 程式比對即可，非人工逐列閱讀。
- quality/演算法影響：查證期間維持現況 PARTIAL，不跑 05；
  查證結果預期導向選項 A（若發現真實額外項目，則改採該證據並更新 fixture 說明）。
- 結論：C 不是 A 的替代，而是 A 的前置步驟；跳過 C 直接刪 52 列違反
  「逐列清單」原則，跳過 A 只做 C 則 drift 永遠不清。

## 3. 05 套用後的預測分布（供裁決參考，非執行）

前提：05 守衛先修訂（總數 4,368 → 4,446；classification_evidence 守衛待衍生表二完成
或經裁決調整），且規則不變。依 exec-04-dryrun + stage3 現況推算：

| 情境 | 115 READY/PARTIAL | 116 READY/PARTIAL | 說明 |
|---|---|---|---|
| 現況（未跑 05） | 2,133 / 73 | 2,154 / 86 | 116 PARTIAL = 既有 8 + detail 未採集 78 |
| 跑 05（不處理 drift、不補 APCS 標記） | 2,206 / 0 | 2,161 / 79 | 001 的 73 列洗白；116 既有 8 PARTIAL 中 7 轉 READY、1 留 PARTIAL（secondStageItems）；78 列留 PARTIAL 但原因改寫、detail_not_captured 遺失；APCS 61 列維持 READY（規則不查 APCS） |
| 選項 A 清 drift 後跑 05 | 2,206 / 0 | 2,161 / 79 | 數字同上，但 115 READY 有官方證據；001012 stage2 55 → 3 列 |
| A + laneC null_reason 補標（`sql/laneC-null-reason.sql`） | 2,206 / 0 | 2,100 / 140 | APCS 61 列降 PARTIAL 標 apcsRequirementsMissing；78 列原因補齊。注意：下次跑未修訂的 05 仍會洗回，須先修 05 規則加入 APCS/detail 判斷 |

## 4. 建議執行順序（待 coordinator/使用者裁決，本線不執行）

1. 唯讀匯出：`second_stage_items` 中 115/001012 的 55 列全欄位，存
   `reports/001012-stage2-export.csv`（或等值檔），與官方 3 列程式比對分類。
2. 產刪除 SQL 草案（dry-run 型、含逐列 id 清單與刪除前後計數驗證），pglast 驗證；
   確認備份 branch p0-baseline-20261231 可用後，經裁決才 COMMIT。
3. 修訂 05：守衛總數改 4,446；規則加入 APCS 缺失（116 的 63 列）與
   detail_not_captured（78 列）判斷，避免洗白；重跑 04 dry-run 核對分布。
4. 套用 05 後驗證：115 READY 2,206、116 READY 2,100 / PARTIAL 140（若含 APCS 補標）、
   001012 stage2 = 3 列、權重合計 60%（二階）+ 一階 40%。
5. 同步文件：p13-report / acceptance 的 001 FAIL 狀態更新為已裁決（repo 修改另案授權）。

## 5. 完成/部分/BLOCKED

- 完成：證據鏈整理（9 項，含 fixture 3 列內容、gate 207、dry-run 73→READY、
  05 守衛現況跑不動的兩個原因）；三選項影響量化；建議 A+C 前置。
- 部分：55 列實際內容未查證（未連 DB）；stage2 總數 4,228/4,230/4,231 三口徑未閉合，
  清 drift 後應以 DB 實測重建口徑（預期 115 stage2 減少 52 列）。
- BLOCKED：刪除 52 列與套用 05 均待裁決；本線未執行任何 DB 寫入。

## Coordinator DB 實測補充（2026-12-31，唯讀）
- 001012（115）second_stage_items 55 列：position 1-3 為官方三項（審查資料25%/語文測驗筆試20%/寫作筆試15%）；其餘 52 列 position 9001-9053、name 為「測試/面試測試/面試」、weight 全 NULL——明確為測試垃圾列，非官方資料。明細 reports/laneC-001012-db-rows.log。
- 全表掃描：second_stage_items 總 8,319，position>=9000 共 52 列，全部屬 115 年、單一 admission（001012），無其他污染。
- 結論：選項 A 證據閉合，刪 52 測試列零風險（備份 branch 已有）；仍待使用者裁決後執行，之後修 05 守衛/規則再套用 quality。
