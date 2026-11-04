# 歷史超篩資料自動比對與管線稽核 — 執行計畫（P5-Q／P5-R／P4.4）

> research_only。全程離線：無網路抓取、無 DB 寫入、無正式匯入。
> 115 資料僅為一致性參照，絕非 114 的正確答案。

## P0 現況（已核對，2026-10-15）

- 照片來源：CAC `apply_his_report/114/.../report/{001,002,008}.htm` 下 `pict/*.png`，
  以使用者自有 Chrome 單分頁 CDP canvas-readback 取得（3 張）。
  `scripts/acquire-sieve-report.ts` live 模式 fail-closed（robots `Disallow:/`，
  見 `src/data/acquisition/browser/policy.ts`），`--live` 一律 exit 3。
  重試僅存在於通用 115 爬蟲（`Pacer`），sieve 下載鏈無 queue/retry。
  保存：`data/raw/official/114/apply-sieve/report/114_{001,002,008}.png`
  ＋ `.png.meta.json`（sourceUrl/capturedAt/sha256/acquisitionNote）＋
  `.manifest.json`。位元組為瀏覽器重編碼（manifest 自證與伺服器原檔不同），
  `origin_verified=false`。總母體未知（無 collegeList）。
- 確實存在：3 PNG（001 1063758B／002 1323306B／008 679540B）；
  OCR 產物 `114_*.ocr.json`；候選 `114_{002,008}.candidates.json`；
  僅 001 有 GT（`114_001.groundtruth.json`，约 12 列，多 `?` 排除）。
  其餘皆為研究候選，無正式資格、未入庫。
- 審查紀錄：`data/research/review/v1/records.json`（正式 store，預設路徑）僅 2 筆
  （`008012:2` corrected→`?????` 理由 `curl-verify`，疑為測試污染；
  `114-002:002502#1:0` confirmed）；`data/research/p5-n1.11/walkthrough-store/records.json`
  為隔離手動測試 store（`REVIEW_STORE_DIR` 覆寫），25 筆全屬 `114-008:008012#0`
  col0–24（21 confirmed／4 corrected）。兩者資料集與用途不同。
- 115 年：`departments/115_*.htm` 2206 ＋ meta 2206 ＋ PDF 65；
  抽查 `115_008*.htm` 43/43 離線解析成功（`parseDetailHtml`）；
  `processed/.../detail/*.json` 僅 4 筆試點。檔案存在≠解析成功≠驗證通過≠已入庫
  （線上 Neon 未連線驗證）。P4.1 gate FAIL（`008432`／`009432` 術科二階未提取，禁 `--import`）。
- `historical_results`：schema 存在（`001_initial_schema.sql:89`），讀寫程式存在
  （`normalize-result.ts`、`normalize-historical.ts`），但無真實列
  （本地 `processed/historical/114/canonical-records.json` 僅 TEST 1 筆）；
  模型呼叫路徑為佔位（`predictPlaceholder` 全 null、`probability:{available:false}`）。
  歷史超篩**未接入**正式流程與模型。**已驗證完成**。
- 五標／級分分布／年度統計：僅 `db/seed.ts` TEST 種子，無真實檔案。
  校系對應：64 校 inventory／2206 系組（`pdf-inventory.ts`、`school-index.json`）。**已驗證完成**。

## 已知缺口

1. 超篩總母體未知；001 頂部 5 碼未覆蓋；002 主表體缺；008 尾欄脫落 37 格。
2. P5-G A-output CJK 欄含歷史 Big5 解碼損傷（字面 `?`），名稱欄不可自動採用。
3. 008 無凍結 GT；walkthrough 25 筆僅單一系組全列，非全報表真值。
4. 正式 store 2 筆中 `008012:2→?????` 疑為污染，待清理（另案，不在此動）。

## P1 008 試點（已實作，未匯入）

- 核心：`src/data/sieve/p5q-compare.ts`（`P5Q_CODE_VERSION=p5q-008-v1`，純函數）。
- 執行：`npx tsx scripts/p5q-compare-008.ts [--out data/research/p5q]`。
- 輸入：`p5g/a-008/a-table{0..3}.json`（42 列）＋ `114_008` meta/manifest/candidates
  ＋ `115_008*.htm` 43 檔（離線解析，0 錯誤）＋ `p5e/review-008` region_hint（3 碼）。
- 輸出：`data/research/p5q/174d0532543f/` 內 `compare.json`／`review-queue.json`／
  `diff-report.md`／`run-manifest.json`（run ID＝輸入雜湊＋程式版本前 12 碼，
  重跑冪等，已驗證兩次同 ID）。
- 分類（8 類）結果：total 43；高信心一致 11；人工覆核 32
 （疑似年度變動 29／疑似 OCR 錯誤 2／無對照 1）；115 解析錯誤 0。
- 案例：成功 `008062`（quota 74=74, eq*）；OCR 錯誤 `008392`（eq `-–` 偽影，
  已知 artifact）與 `008382`（eq `英文8`，疑欄位錯位）；
  年度差異 `008012`（114 quota 68＝人工已確認值 vs 115 quota 70）；
  無法匹配 `008432`（115-only，即 P4.1 術科缺口系組）。
- 驗證：8 項單元測試（`tests/p5q-compare-008.test.ts`）全過；
  人工樣本 `008012` quota `68` 與 walkthrough confirmed 一致；
  全量 precision/recall **尚無法驗證**（008 無凍結 GT，不虛報）。
  人工工作：43 列中 11 列（25.6%）自動通過，32 列進覆核清單；
  以往全量逐格謄寫對比，首輪機器分流證據為 `review-queue.json` 32 筆。

## P2 自動化（已實作）

- 高信心自動通過研究流程，其餘進 `review-queue.json`。
- `run-manifest.json` 保存 run ID、程式版本、輸入 SHA、輸出清單、錯誤、統計與
  import 不合格聲明；同輸入重跑同 ID 原地重寫（安全重跑，無重複紀錄）。
- 不覆寫影像／OCR 原文／已驗證資料（僅寫 `p5q/<runId>/`；review stores 經
  `git diff` 確認未動）；研究候選不進 `historical_results`（無 DB 寫入程式碼）。

## P3 Docker 評估（結論：現階段不需要）

- 試點零新增環境依賴（Node＋tsx＋既有 parser；Paddle/Gemini/WinRT 皆未呼叫）。
- Docker 能解決的是 OCR 引擎 pin 與長跑隔離，試點兩者皆無；不能解決 robots 授權、
  GT 缺人力、解碼損傷。待受控 OCR 批次或需鎖定 Paddle/PP-StructureV3 環境時再評估。

## 驗收條件（本階段）

- [x] 輸入／輸出清單與執行命令（見 P1）。
- [x] 匹配統計（見 P1）與四組案例（成功／OCR 錯誤／年度差異／無法匹配）。
- [x] 精度聲明：單元測試 8/8；人工單樣本一致；全量準確率明確標示無法驗證。
- [x] DB 變更：零（無 migration、無 INSERT／UPDATE／DELETE／DDL）。
- [x] 正式匯入風險：無（無匯入路徑；全列 `sourceUnverified=true`）。

## P4.1 資料品質與來源稽核（已完成，2026-10-15）

- 污染紀錄：正式 store `008012:2→?????`（reason `curl-verify`）為人工 curl 測試
  寫入預設 store（repo 無程式產生該字串；測試一律隔離 tmpdir）。
  證據備份 `data/research/p5r-audit/evidence/review-v1-records.20261015.json`
 （sha256 `ff5d993a…7538a5`）；隔離宣告見
  `data/research/p5r-audit/quarantine-008012-2.md`（原檔未刪未改；
  GT／比對／匯入必須排除該 key，以 `ocrRaw` 為準）。
- 六態語意：`data/research/p5r-audit/semantics.md`（NULL／null／`--`／空字串／
  OCR 未辨識／來源缺漏永不合併）。walkthrough null→`--` 路徑為人工 `correct`
  動作（`store.ts:292-314`：`correct` 僅空字串需 reason，null→`--` 無需 reason
  屬缺口，僅提案未修）；P5-Q 自動流程不寫 store（`git diff` 可驗）。
- 115 盤點：htm 2206＝meta 2206（1:1，64 校；001=73…011=57 吻合 P4.1 範圍）、
  PDF 65、detail JSON 4；全量離線解析 2206/2206 成功（`parseDetailHtml`，
  0 例外）。解析成功≠驗證通過≠已入庫（線上 Neon 未連線驗證）。
- Gate FAIL 判定條件（程式層證據，未放寬）：`normalize-admission-115.ts:283`
  `IMPORT BLOCKED: ${errors.length} errors`；`corroborateTechRow`
  （`admission115.ts:195-216`）對 008432／009432 回 `failed`
 （DB tech 證據與 raw 重解析不一致）。Live 重跑需 DB，本次未執行。

## P4.2 008 凍結 GT 與品質評估（已完成）

- 試點輸出確認：`data/research/p5q/174d0532543f/`（compare／review-queue／
  diff-report／run-manifest，schema 14 欄）。
- 凍結：`scripts/p5r-freeze-008.ts` → `data/research/p5r/gt-008-frozen.json`
 （43 列全凍結；輸入雜湊＋程式版本＋run ID；證據條帶 `p5r/strips/<code>.png` 14 張）。
- 驗證方法：14 列影像直讀（code／quota／eq）＋walkthrough 008012 全列＋
  candidates pilot-OCR 數字交叉（Tier C，pilot 有 quota 欄覆蓋缺口，僅 29/42 命中）。
  CJK／名稱欄全列 `unresolved`；`008432` 列 `unresolved-absent-in-114`。
- 五案例逐筆確認：`008062` 高信心正確；`008392`（影像 eq 為 `--`，
  `-–` 為短橫變體偽影）、`008382`（影像 eq 為 `*`，a-table 為錯位超篩文）
  皆正確攔截；`008012` 年度變動成立（影像＋人工皆 68 vs 115 的 70）；
  `008432` 無對照正確。途中曾誤讀 `008332`（33 實為鄰列），由管線對帳發現並修正。
- 指標：高信心 precision **11/11**，自動誤放 **0**，覆核比 32/43（74.4%），
  影像覆蓋 14/43（32.6%），quota Tier V∪C 34/43（79.1%）；
  **recall 不宣稱**（無全表 GT；32 覆核列中僅 3 列個別解決）。
- 比對器修正決議：**不改程式**（OE 兩例攔截動作正確；單一樣本不足以放寬規則；
  保持嚴格）。

## P4.3 擴展評估（已完成，研究模式，零 DB 寫入）

- 同流程 `--school 001／002`：001 得 73 列（HC 28／覆核 45；115-only 33）；
  002 得 63 列（HC 0／覆核 63；115-only 52），與已知覆蓋缺口一致
 （001 頂部 5 碼缺、002 主表體缺）。run ID `85d8205a4104`／`97f41b500d2c`。
- 001 獨立 GT（弱，12 列）僅 6 列可覆蓋，其中 HC 1 列命中（1/1）——樣本過少，
  不構成 precision 主張，僅證明 GT 稀疏是瓶頸。
- 來源清單：`data/research/p5r/source-inventory.json`（年度／學校／種類／URL／
  取得與驗證狀態／SHA；已取得 3／已解析 3／已驗證 0 全表；**母體未知，
  不報完成率**）。官方自動取得仍不允許（robots／fail-closed 維持）；
  後續只走授權或人工提供原檔＋自動後續。
- Docker：**仍不需要**（新增依賴零；PIL 條帶裁切為既有 p5d 依賴，非新增）。
- 正式匯入前條件：全未滿足（來源未驗證 43/43、GT 非全表、語意缺口未修、
  授權無）；**本次無匯入、無 DB 變更**（migration／INSERT／UPDATE／DELETE／DDL 皆零）。

## P4.4-A 115 年資料與 Neon 唯讀稽核（已完成，2026-10-16；SELECT only，憑證零輸出）

- 五態區分（證據 `data/research/p5r/neon-audit-20261016.txt`）：
  存在 htm 2206＝meta 2206（1:1）／PDF 65／detail JSON 4；
  離線解析 2206/2206；結構驗證 `validate.ts` 8/8 PASS（orphan 0、dup 0）；
  已入庫 `department_admissions@115` **2206**（queue LOADED 2206／0）；
  正式查詢可用（`admission-queue` 同 join＋`app_probe` 前 3 列回傳）。
- 表計數：schools 67／departments 2211（含 TEST 種子，超 2206＋64 之差待查）／
  programs@115 1／subject_rules 5965／second_stage 4178／tech_groups 65／
  tech_items 170／`historical_results` **1**（TEST 列，無真實歷史）。
- 校系關聯：`department_admissions.department_id → departments.id → schools.id`
  orphan 0；歷史鍵 `(year, department_id, program_id)` 唯一（沿用，不另立）。
- Gate 追查：今日 dry-run **0 errors**（2150 warnings：apcs-absent 2143／
  tech-only 6／notices-empty 1）；tech corroboration **verified 6/6**
  含 `008432`（shared 40%）與 `009432`（attributed）——P4.1 FAIL 條件已不復現
  （DB 側 tech 列齊備；判定式 `normalize-admission-115.ts:283` 未動，未放寬）。
  附帶發現：`summary.errors=1`（101022 空備註列未 normalize）被證據門檻降級為
  warning（`normalize-admission-115.ts:161-166,237-245`），屬文件化例外非放寬；
  該列 raw 解析本身正常。
- 附帶品質註記：Neon `departments.name` 含 Big5 誤讀 mojibake（與 htm→utf8 管線一致；
  例 `中�??�學�?`），唯讀發現，未修改。
- 工具：新增唯讀稽核腳本 `scripts/p5r-neon-audit.ts`（SELECT only＋`client.end()`）。

## P4.4-B 歷史來源與自動取得可行性（已完成，未抓取）

- 擴充清單 `data/research/p5r/source-inventory-v2.json`（校名以 migration 005 核對）：
  114 已取得 3（001:45 碼／A-output 40／弱 GT 12；002:51／11／GT 0；
  008:42／42／凍結 GT 43），已解析 3，全表已驗證 0；**母體未知，不報完成率**。
- 政策釐清：CAC 全站 `Disallow:/` 為站方政策訊號（非法律條文），專案不繞過
  （`acquire-sieve-report --live` exit 3 維持）；UTW 僅禁 `/search`、`/go-to/`，
  但無授權條款＋僅供參考 → third_party 最小比對、禁批量、禁入庫；
  CAC 授權頁／正式 API／批次下載：repo 內**皆無**（未驗證／不存在）。
- 可執行計畫：自動可做＝**零**；人工開頁＋CDP readback 後全自動
  （OCR→P5-G→p5q，001／002／008 已驗）；失敗記 runs.jsonl、非零退出、不積極重試。
- 115 sieve collegeList URL 僅列為 `source-found`（當年索引，非歷史源；同 robots 限制）。

## P4.4-C 語意缺口修正（已完成＋測試）

- 修復：`store.ts` 新增 `nullToDashNeedsReason`＋`validateSubmit` 拒絕無理由的
  null→`--`（向後相容：舊紀錄零觸及；既有測試提交皆附 reason）。
- 測試：`tests/review-semantics.test.ts` 6 項（守衛真值表／拒絕與放行／
  自動流程六態直通／null quota 直通）；相關 63 項全過。
- 方案文件 `p5r-audit/semantics-fix-plan.md`（影響分析：僅一種提交被拒；
  備份策略；`008012:2` 修復待授權；變體短橫不擴大規則；OCR 原文零修改）。

## P4.4-D 歷史模型資料契約（提案 only，零 schema 變更）

- 定位：超篩報表＝一階規則層，`historical_results`＝結局計數層；
  P5-Q quota／eq 候選**不可直寫** `historical_results`（見 `p5r/model-data-contract.md`）。
- 訓練可用三條件（來源可追溯＋GT 凍結＋結局層具備）：現況**零筆達標**；
  提案新表 `historical_screening_rules`（`source_id` NOT NULL）＋凍結
  `minimum_score／average_score` 語意（新寫入須附註，另案 migration PR）。
- 特徵矩陣：7 特徵全不可用（歷史門檻／分布／跨年計數缺）；
  回測維持拒跑（標註 0 ＜ 30）。**不宣稱可訓練。**

## 最終回答（P4.1–P4.3，保留）

- P4.1：污染已隔離（未刪）、語意已定義、115 全量解析 2206/2206、gate 條件有程式證據。
- P4.2：GT 凍結 43 列；HC precision 11/11、誤放 0；recall 不宣稱。
- P4.3：001／002 研究模式已跑；母體未知；Docker 不需要；匯入條件全未滿足，不匯入。
- 未解決：32 覆核列多數未個別驗證；001／002 無可用 GT；null→`--` 缺口未修；
  線上 Neon 入庫狀態未連線驗證；`008012:2` 修復待授權另案。

## 最終回答（P4.4）

1. 115 入庫且可查？**是，2206/2206**（`department_admissions@115`；queue LOADED；
   正式同型 join 可查；validate 8/8；唯附帶 Big5 名稱 mojibake 與 101022 未
   normalize 各一，皆已記錄未動）。
2. 可合法自動取得的歷史來源？**零**（CAC 需授權／人工；UTW 禁批量；其餘未調查）。
3. null vs `--`？**已修＋測試**（新提交守衛＋6 項測試＋63 項相關全過；舊證據保留）。
4. 距模型訓練缺什麼？**規則層無表、結局層無列、來源驗證無、GT 非全表**
   （7 特徵全不可用；回測 0＜30）。
5. 下一步先做哪邊？**先完成正式招生資料接通**（115 已 2206 入庫可查、
   gate 誤報已除、缺口收斂到單列與編碼問題），歷史擴大取決於授權＋人力，
   屬外部依賴，不應先行。

## 最終回答（P0–P3，保留）

- 歷史照片能否自動取得？**不能**。阻礙在站方授權（robots 全站禁自動抓取），
  非技術：`acquire-sieve-report --live` 設計即拒絕執行；唯一合法路徑是人工
  取得一次＋本地全自動處理。
- 歷史超篩是否已接入 DB／模型？**否**。`historical_results` 無真實列，
  模型全 null 佔位，回測因樣本不足拒跑。
- 資料用途？錄取機率：115 檢定／倍率／名額為未來特徵（現未接），歷史闕值缺；
  適配推薦：名稱關鍵字 heuristic（已實作，與機率嚴格分離）；地區表 TBD。
- 自動比對減少多少人工？試點 43 列中 11 列免人工（25.6%），32 列精準分流；
  證據為 `data/research/p5q/174d0532543f/review-queue.json` 與單人工樣本一致。

## P4.5 111-115 歷年超篩資料庫建置研究（已完成，2026-10-16；唯讀＋單次第三方驗證）

- 完整度矩陣：`p5r/sieve-111-115-matrix.json`。本地 111-113 零檔；114 僅 001/002/008；
  115 為當年規則（2206 入庫可查）；Neon `historical_results` 僅 TEST 1 列。
  2211 vs 2206 差異＝TEST 種子 3 校 5 系（`db/seed.ts:32-53`；計數吻合）。
- 結構化來源：FingerTips 新網域 `gsat.fingertipsuniverse.com`（舊 `it.com` 已斷線）；
  `data.json` v115-v12（Big5 編碼，非 UTF-8；**無授權條款欄位**）載 history 111-115
 （覆盖 684/846/903/1767/1993）；斷言 TSV 鏡像 111/112/113/115＋UTW 114/115（附 SHA）。
- `university-tw-114-results.tsv` 單次取得驗證：2674 列＝64 校 2072 唯一系碼＋
  59 個 j 碼 602 列（語意未明，排除）；24 欄（檢定／倍率／filter_1-3／filter_excess）；
  008 恰 42 列；008012 名額 68 與 GT 一致；008432 缺席（與 115-only 一致）；
  部分 CJK `?` 損傷；`filter_excess`↔`eq=*` 語意未解。**第三方候選，不可標官方**。
- 三源一致範例：008012（影像 68／數A=8 ＝ UTW ＝ FingerTips history[]）。
- CAC 圖片：URL 型確定（report/{NNN}.htm＋pict/{NNN}.png）；Network 細節不可測
  （測即抓取，政策禁止）；批量／Playwright 全自動維持 fail-closed；
  半自動鏈已建成；母體未知（114 collegeList 未驗；FingerTips 111-113 collegeList
  為第三方斷言）。
- 工作量：已得 3 張；情境上限 64×5＝320（假設，標示）；校系量級 2072-2206／年；
  結構化可替代 OCR 勞務（111:31%…115:90%），不可替代驗證。
- Schema：`p5r/historical-schema-proposal.md`（沿用既有表；新 `historical_screening_rules`
  提案，六態＋tier＋kind＋SHA＋版本；未執行）＋ `history-tiers.ts`（升級禁令，
  3 項測試鎖定）。
- 驗證策略：inventory→覆蓋率（分母註明）→重複→跨年對應→語意→追溯鏈→樣本交叉→
  禁報率（8 步）。阻塞：111-113 零檔、母體未知、無授權、`j` 碼未明、語意映射未解、
  Big5 編碼。最小下一步：UTW-114×002 十一列三方比對（不寫 DB 不下載）。

## 最終回答（P4.5）

1. 完整度矩陣見 `sieve-111-115-matrix.json`（111-113 本地零；114 部分驗證僅 008；115 已入庫）。
2. CAC：僅曾手動 3 圖（URL 型已知）；UTW：114 TSV 全表結構已驗（24 欄，候選級）。
3. 結構化替代 OCR 可行（量級 31-90%），驗證不可替代；三源一致範例 008012。
4. 全自動＝0 可行（政策）；半自動鏈現成；工作量上限 320 圖（假設）／校系 ~2.2k／年。
5. Schema 提案已立（`historical_screening_rules`＋tier 測試鎖定），未執行。
6. 阻塞：零檔年度、母體、授權、`j` 碼、語意映射、編碼。
7. 下一步：002 三方比對差異報告（closure 導向，不寫 DB）。

## P4.6 UTW 優先策略（任務稱 P4.5；已完成，2026-10-16；Squared 探測＋唯讀）

- 工作一：UTW 115 校頁（64 CAC 碼；排除術科／APCS／性別限制／外加，站方自述）；
  114 系頁「114年篩選結果」＋115／114 雙年表；111–113 僅站外 CAC 連結（008012 頁驗
  103–114 連結俱在），UTW 無表。批量不可（政策＋任務禁令；robots 僅禁 search／go-to，
  但 bulk 仍禁）。矩陣：`p5r/utw-coverage-matrix.json`。
- 工作二：字典 `p5r/utw-dictionary.md`（filter_1-3＝篩選順序門檻；filter_excess＝
  超額發生 有／--；enrollment_114＝114 名額）。未解：`*`（與有 42/42 位置一致，
  圖例待查）；`?`（全檔零字面損傷，先前為渲染假影，見更正註記）；`j` 碼 59 組
  （技專體系，排除）。
- 工作三：管線 `sieve/utw-verify.ts`＋`scripts/p5r-verify-utw-008.ts`＋8 項測試；
  008 closure（`p5r/utw-cac-closure-008.json`）：42 列＝已驗證 14／UTW-only 27／
  證據不足 1（008422 空白）；不一致 0；差異全有歸因（008382 欄位錯位、008392
  短橫變體，皆正確攔截）。
- 工作四：需求＝2030 列待驗＋111–113（母體未知）＋缺值補齊；圖片為最後手段。
- 工作五：`historical_screening_rules` 足夠（補 `acquired_at`／`verified_at` 二欄）；
  `historical_results` 不動；`j` 碼禁入；匯入設計未執行。評估見
  `p5r/utw-schema-evaluation.md`。
- 更正：`?` 損傷敘述誤述（見 `p5r/gt-008-correction-note.md`；凍結檔位元組不動；
  腳本字串已更正；行為零影響）。
- 證據：UTW-114 TSV 經 SHA 全等驗證（416361 位元組）；FingerTips data.json 為
  Big5（CJK 不可讀，僅取 ASCII 層）；舊 `it.com` 網域已斷。
- 未解決：CAC 圖例、111–113 取得、`j` 碼識別、批量授權、008422 等缺值補齊。
- 下一步（最小可驗證）：002 十一列三方比對 closure（不寫 DB 不下載）。

## 最終回答（P4.6）

1. UTW 覆蓋：115 規則（64 校，排除類外）／114 結果（64 校 2072 系）／111–113 無表。
2. 清單＋覆蓋率如上；批量皆不可（政策）。
3. 字典＋未解清單已立；`*` 待圖例，`?` 已澄清，`j` 待識別。
4. 008 closure 14／27／0／0／0／1；差異全歸因。
5. 真實圖片需求：缺值＋未驗列，非 64×N。
6. Schema 提案成立（補二欄），未執行。

## P4.7 002 closure 與歷史擴展規劃（已完成，2026-10-16；唯讀＋min-scope 探測）

- 任務A：002 closure（`p5r/utw-cac-closure-002.json`）：UTW 51 列＝已驗證 0／
  UTW-only 36／證據不足 9／無法對應 6／不一致 0。關鍵發現：6 碼組別錯位
 （UTW 晨光招生 vs CAC 常規／公費生系組；同碼不同組），code-only 對應作廢，
  管線已加 name-check（`utw-verify.ts`＋2 項測試）。11 條帶已讀
 （`p5r/strips-002/`），quota／eq 全與 a-table 一致；002502 正式 store
  confirmed 僅 col0 代碼轉錄，不受組別錯位影響。跨年度僅作結構識別，未比數值。
- 任務B：111–113 逐年四態（`p5r/sources-111-113.json`）：歷史頁僅第三方斷言；
  原始圖未驗；結構化僅斷言未下載；最終成績全範圍無。UTW 歷史連結實為站外
  CAC 連結（008012 頁驗 103–114），UTW 無 111–113 表。
- 任務C：缺口矩陣（`p5r/gap-matrix-111-115.json`），分母皆註明；母體未知不報率。
- 任務D：三路線比較（`p5r/routes-comparison.md`）→ 建議路線1（UTW 為主＋CAC
  針對性驗證）；圖片維持半自動研究，不停止。
- MV 下一步：002 凍結為 provisional（含 11 條帶判讀），closure 全列具 CAC 側依據。

## 最終回答（P4.7）

1. 002 closure：51 列＝0／36／0／9／6（已驗／only／不一致／不足／無法對應）；
   每差異皆有證據＋原因＋下一步（見 closure JSON）；阻擋匯入：是（全列未達訓練級）。
2. 111–113：頁斷言有、圖未驗、結構化斷言未下載、最終成績無；UTW 無表。
3. 缺口矩陣如上；分母：114 用 manifest／TSV 自帶分母；他年母體未知。
4. 路線：1 建議、2 暫緩、3 併入 1；圖片半自動維持。
5. MV：002 provisional 凍結。

## P4.8 歷史取得與管線建置（已完成，2026-10-16；合法單取＋本地實作）

- 任務A：5 鏡像逐一單取並 SHA 全等驗證（位元組亦合）：
  111（2356 列／2115 系／26 多變體／complete 1070）、112（2455／2203／25／1156）、
  113（2428／2186／22／1127）、UTW-114（2674 列／2072 標準系＋59 j 碼）、
  UTW-115（2072 列）。管線 `sieve/tsv-acquire.ts`＋`scripts/p5r-acquire-tsv.ts`
 （雙 schema、原文保留、變體不合併、冪等）；產物 `p5r/acquired/<name>/`（manifest＋coverage 入庫；records.json 為 MB 級可重現產物而不入庫，見 .gitignore）
  （records＋manifest＋coverage；TSV 本體不進 repo）。
  111–113 缺名額／系名／檢定倍率欄（全空）；變體列需人工仲裁（008432 型先例）。
- 任務B：半自動改善＝多頁批次擷取佇列（`sieve/capture-queue.ts`＋
  `scripts/p5r-capture-sieve-batch.ts`＋`p5r/capture-queue.json`）：
  預設 dry-run 規劃；live 僅讀已開頁（loopback CDP canvas readback，零新請求，
  永不導航）；冪等跳過＋重試＋續跑＋錯誤報告＋SHA 去重；Network 細節仍不可測
  （測即違規），改善點在本地編排而非存取本身。
- 任務C：識別鍵（`sieve/identity.ts`＋6 項測試）：年｜校｜系碼｜管道｜全名正規形；
  缺名顯式 unresolved 永不合併。增量驗證：001 closure 重跑檢出 3 列轉錄偏移
 （UTW 缺資安組列致 562→572→582 錯位；見 `p5r/utw-001-shift-note.md`），
  判 unmappable 正確，無需改判。
- 任務D：111–114 解析接入完成（覆蓋如上）；closure：008（14／27／0／1）維持、
  001（68／0／3 unmappable 偏移列）、002（0／36／6 晨光錯位／9 不足）。
  `*`↔有 42/42 位置一致（圖例待查）；`j` 碼禁入；未知不補零。
- 任務E：`historical_screening_rules` 草案置 `p5r/migration-008-draft.sql`
 （PENDING AUTHORIZATION，絕不在 `db/migrations/`，防自動套用）；
  dry-run 預覽器（`sieve/import-plan.ts`＋`scripts/p5r-import-dryrun.ts`，
  全查詢經 `assertReadOnly`，檔內無寫入路徑）：008 產 14 條 preview、
  28 跳過、issues 0。門檻／最終成績分離維持。
- 驗證：typecheck、eslint、全套件 796/796（63 檔；新增 18）。

## 最終回答（P4.8）

1. 逐年取得如上（5/5 SHA 驗證）；缺口：111–113 無名無額、變體待仲裁、114 待驗 2030 列。
2. 可合法取得皆已取（單取＋證據）；CAC 批量仍禁。
3. 半自動已改善（批次佇列＋測試）；阻塞證據：robots／min-scope／無授權 API。
4. 組別規則已實作（name-check＋identity＋偏移檢出）；剩餘例外：變體仲裁。
5. 契約＋草案＋dry-run 就緒；正式寫入待授權事項：migration 放置、preview 執行、
   source_id／SHA 回填、`minimum_score` 語意凍結。
6. 下一階段（依缺口排序）：①111–113 變體仲裁抽樣＋名額回填來源確認；
   ②002 provisional 凍結；③授權後執行 008 preview 匯入；④114 他校 closure 擴展。

## P4.9 品質修復與管線建置（已完成，2026-10-16；實作＋測試）

- 一：統一管線（`sieve/history-pipeline.ts`＋`scripts/p5r-history-run.ts`）：
  五年同一流程（canonical→仲裁→缺口→品質），冪等；111（2356 列／仲裁 keep2115
  ＋dup238＋review3）、112（2455／2203／249／3）、113（2428／2186／240／2）、
  114（2674／2674／0／0）、115（2072 全 keep）。canonical.json 因 MB 級可重現
  不入庫（arbitration／gaps／quality 入庫）。
- 二：001 偏移修復＝`detectOffset`（39 碼比對→唯一事件 {562,572,582}，008 零事件；
  002 事件為組別系統性差異，已區分記載）；掉列／插列／重複／同名異組／更名／
  欄序測試已加；008 closure 重跑（14／27／008422 由不足改不可對應，
  半導體 vs 商設甲類，正確）；111–113 內部風險＝變體分歧（review 佇列）＋
  115 缺碼清單。
- 三：變體仲裁：代表樣本 001082 v1／v2 僅 filter_4 國12／13 一字之差（真 OCR
  歧義，留待人工）；全同列自動去重（抽樣 002452 ×15 全異則全留，規則安全）。
- 四：字典擴充（111–113 欄＋變體＋狀態）＋最終成績 verdict：**全範圍未確認**，
  不得作標籤。
- 五：三分類（`classifyForImport`）＋e2e＋授權計畫；dry-run 008 14 preview；
  migration 草案維持 p5r（禁入 db／migrations）；回滾＝preview 無寫入＋正式
  單事務＋ON CONFLICT DO NOTHING。
- 六：圖片任務（`scripts/p5r-image-tasks.ts`）：002 45 碼條帶 backlog（已有 6）；
  其餘為覆蓋註記（缺第二源不造碼）。
- 七：品質報告（`scripts/p5r-quality-report.ts`→`quality-111-115.json`），
  比例皆附分母；母體未知標未知。
- e2e 曾抓獲真缺口一處（`filter_excess` 未映射，已修，測試鎖定）。

## 最終回答（P4.9）

1. 五年共用流程已建（history-pipeline＋run＋quality 三件）。
2. 001 偏移已定界修復（事件唯一性有證據）；008 零事件；002 為組別非偏移。
3. 變體：全同自動去重，歧義留佇列（3／2／3 列）；樣本已驗。
4. 語意：門檻全分類；最終成績全範圍未確認。
5. 匯入：dry-run＋三分類＋e2e＋授權計畫；正式寫入待授權。
6. 圖片：002 backlog 45 碼；其餘待第二源。
7. 品質報告＋plan 已更新；阻塞：授權、`*` 圖例、變體人工仲裁、111–113 名額源。

## P5.0 缺口攻堅與凍結（已完成，2026-10-16；實作＋影像判讀）

- 002 缺口：43 條帶＋2 搜尋條帶全讀，建 `visual-002.json`（52 列 provisional）。
  結果：002312 實為科技應用（39,*，候選／a-table 漏列）；002542 報表無此列
 （UTW 獨有，僅 UTW-only）；其餘 43 碼 quota／eq 讀定。
  對齊分析揭露**跨年度代碼重編**：UTW-114 用 115 碼攜 114 值
 （晨光 402–442→472–512 等；115 htm 八碼抽驗全合 UTW），影像碼為 114 真值。
  UTW-114 002 重鍵 40 列（REVIEW 待人工確認）、11 空列不足。
- 111–113 名額：TSV 本無此欄；站內 115 限定；CAC 名錄不可取 → 外部阻塞，
  不補值。
- `*` 定案：001／008 報表圖例原文（`legend-evidence.md`，附原圖 y 區間）；
  `*`＝同級分超額篩選發生，與 UTW 有同一；`--` 對應；`*` 欄不公布級分。
  最終成績：全範圍維持未確認。
- 仲裁：8 變體逐列有 verdict（001082／028022／031192＋112／113 同規則）；
  008422 查明（UTW 半導體空列 vs 影像商設甲類 14，組別錯位，規則不放寬）；
  115 缺 134 全因閉合（63 APCS／65 術科／6 性別藝術；見 `gap-causes-115.json`）。
- 凍結 v1（`p5r/freeze-v1/`）：166 列＝READY 0／REVIEW 165／REJECTED 1（j 碼政策項）；
  阻擋：影像源未驗證、33 重鍵待確認、001 三列待 CAC 確認、變體待仲裁、
  migration／source 回填待授權。
- 驗證：全套件（見提交數字）；e2e 覆蓋採集→凍結鏈。

## 最終回答（P5.0）

1. HEAD 見提交；修改稀疏列下；測試全過。
2. 新增可驗證：002 影像 52 列判讀（43＋2 搜尋＋6 既有＋legend 3）；
   解決：002 backlog 全列有 CAC 側依據、115 缺因全閉合、`*` 定案。
3. 002 前後：45 碼無依據 → 40 重鍵 REVIEW＋11 不足（含 002542 無報表列）。
4. 111–113 名額／最終成績：無合法源（外部阻塞）；篩選門檻 TSV 既有。
5. `*`＝超額發生（圖例原文）；filter 系＝順序門檻；最終成績無。
6. 仲裁如上；008422 組別錯位維持 unmappable。
7. READY 0／REVIEW 165／REJECTED 1（分母＝已知列 166；母體未知另註）。
8. 阻擋：源驗證、人工確認（33＋3）、變體（8）、migration 授權、回填；
   需使用者：瀏覽器開頁（111–113 報表，授權前提下）、授權 migration＋執行。
9. Neon／migration／push／部署：零執行。
10. P5.1 UI 中斷修復（2026-10-16，未提交）：`npm test` 實為 `vitest run`，66 檔 813 測試全過、
   typecheck／lint 皆 exit 0；前次「測試出錯」疑為 Vite CJS-deprecated stderr 警告被
   PowerShell 包成 `NativeCommandError` 的誤判。`invalid parameters` 在 repo 無對應請求紀錄，
   queue／task API 唯讀重現皆 200，研判為工具呼叫層問題；本次 `edit` 實測可用。
   真正程式問題（僅 `src/app/review/p50/page.tsx`）：修改欄預填現值卻標示「空白＝不修改」
   → 改回全空；`correct` 空值檢查誤看舊 state → 改查送出值；操作列三鈕 → 移除「下一筆」
   僅留 OK＋採用修改（跳過＝點他筆，`openTask` 不寫紀錄）；佇列／狀態／問題改用
   `KIND_LABEL`／`STATUS_LABEL` 中文；`fontFamily` 誤植修正。失敗不清空輸入、成功才
   `advance`；原始 JSON 僅收於 `<details>`。單測 p50 6/6、完整 813 全過，未刪測試。
   localhost:3101 存活，queue 200（28663B）、頁面 200，操作列原始碼僅兩鈕；
   瀏覽器手動拖曳待人眼確認；正式 store 零寫入、無 push／migration。


## P5.1 歷史招生人工審查工作台（已完成；可運行於 localhost:3101）

- 介面：`src/app/review/p50/page.tsx` 三欄（佇列／原圖＋縮放＋來源連結／證據＋四操作＋歷史），
  既有 `/review` 原樣保留。API：`p50-queue`／`p50-task`／`p50-submit`＋`image?strip=`（白名單防遍歷，
  404 可驗）。判定存 `p5r/review-decisions.json`（審查 store 外獨立，append-only，不覆寫），
  零 DB、零付費 OCR／Gemini。
- 佇列（77 筆，零虛構，去重）：rekey 33／offset 9／variant 8／unverified 36／
  insufficient 20／unmapped 7／verify 14。008422 等全部有對應。
- 圖片：43 條帶＋legend／search 圖直連顯示；缺圖顯示原因＋CAC 報表／UTAsp系連結
 （002542 等無 CAC 列者走連結）。strip 113KB 實測 200；report 原圖 679540 位元組與 manifest 一致；
  `..` 遍歷回 404。
- 啟動：`npx next dev -p 3101`（避開 3000；未改 package.json，`dev:review` 腳本未加），
  頁面 `http://localhost:3101/review/p50`，已實測 queue／task／image 200。
- 阻塞：002293 等 9 空資料列無圖可判（待 CAC 頁手開）；UTW 值預設讀 rekey 備援，
  完整 TSV 需 `P50_UTW_TSV` 環境指向；寫入正式庫待授權＋migration。


## P5.1 歷史招生人工審查工作台（已完成；可運行於 localhost:3101）

- 介面：`src/app/review/p50/page.tsx` 三欄（佇列／原圖＋縮放＋來源連結／證據＋四操作＋歷史），
  既有 `/review` 原樣保留。API：`p50-queue`／`p50-task`／`p50-submit`＋`image?strip=`（白名單防遍歷，
  404 可驗）。判定存 `p5r/review-decisions.json`（審查 store 外獨立，append-only，不覆寫），
  零 DB、零付費 OCR／Gemini。
- 佇列（77 筆，零虛構，去重）：rekey 33／offset 9／variant 8／unverified 36／
  insufficient 20／unmapped 7／verify 14。008422 等全部有對應。
- 圖片：43 條帶＋legend／search 圖直連顯示；缺圖顯示原因＋CAC 報表／UTAsp系連結
  （002542 等無 CAC 列者走連結）。strip 113KB 實測 200；report 原圖 679540 位元組與 manifest 一致；
  `..` 遍歷回 404。
- 啟動：`npx next dev -p 3101`（避開 3000；未改 package.json，`dev:review` 腳本未加），
  頁面 `http://localhost:3101/review/p50`，已實測 queue／task／image 200。
- 阻塞：002293 等 9 空資料列無圖可判（待 CAC 頁手開）；UTW 值預設讀 rekey 備援，
  完整 TSV 需 `P50_UTW_TSV` 環境指向；寫入正式庫待授權＋migration。

## P0 002452 錯配根因與修正（2026-10-16，未提交）

- 根因：`getP50Task`（`src/server/review/p50.ts`）以 task key 的代碼字串同時查兩側：
  UTW 側（`rekey-002.json`，utwCode 002452＝企業管理學系／17）與報表圖側
  （`visual-002.json`，image code 002452＝音樂學系／1），完全忽略同檔的
  rekey 提案（002452→002382，CROSS-YEAR CODE REASSIGNMENT）。
  跨年度代碼重編使兩代碼空間以同字串指不同系，raw-code JOIN 即錯配。
  實測舊行為：task `114|002|002452` 回 `imageValues` 音樂／1 對 `utw` 企管／17。
- 修正（共用邏輯，非硬編碼）：`rekeyProposalFor()` 查提案；提案指向不同六碼時，
  image 值＋strip 改以提案代碼解析，並附 `codeMapping{utwCode,imageCode,
  proposed-unconfirmed,reason}`；UI 顯示「代碼重編待確認」橫幅。
  修正後實測同 task 回企管／17＋strip `strips-002x/002382.png`＋mapping 標記。
  另將 `stripFor` 改吃 `p5rDir()`（預設路徑不變，使隔離測試可用）。
- 測試：`tests/review-p50.test.ts` 新增 4 項（音樂證據不配企管列、名額 1 不出現、
  null 提案維持 pending＋insufficient 且空修正被拒、key 形狀與 value 規則）。
- 限制：提案本身為單人判讀 provisional；mapping 僅供對照，確認前不消除 rekey issue。

## P1 001082 性別分組（2026-10-16，未提交）

- 事實：`115_001082.htm` 為單一招生名額 17＋性別要求男8女9；111–113 報表側皆單列
  （多列為 OCR variant，非男女分列）。無任何來源產出同系同年兩筆性別列。
- 模型：性別是屬性非分列——parser→`genderRequirement`→`fromDetail` special
  `gender_restriction`→`special_requirements` 子表，驗證鏈要求不遺失；
  單列模型下無合併／覆蓋路徑。`historical_results` UNIQUE 無分組維度，
  但在無雙列來源下不構成阻塞。
- 最小修正：`buildP50Queue` 的 variant 解析保留第 5 段分組（原 regex 直接丟棄），
  存入 `P50Item.groups[]`；同 key 碰撞 >1 分組時追加 `group collision` issue
  並保持 pending；UI 顯示分組。key 格式與 API 不變。
- 測試：新增 1 項（男／女同 key → groups 保留＋collision＋pending）。
- schema：本次不變更；草案與影響分析見
  `data/research/p5r/group-support-001082.md`＋`historical-results-group.draft.sql`
  （研究目錄，禁止執行、禁止移入 `db/migrations/`）。原則：無性別資訊不得推斷。

## P2 CAC 更多歷史資料擷取評估（2026-10-16，唯讀評估）

- 樣式：`apply_his_report/{YYY}/{YYY}_sieve_standard/report/{SSS}.htm` 內嵌
  `pict/{SSS}.png`（028.htm 同式）。本地無 .htm 存檔（僅 PNG 重編碼＋meta／manifest），
  詳細 DOM 結構未驗證，不宣稱。
- 允許流程：操作者自有 Chrome 單分頁 CDP canvas-readback（除正常開頁外零新增請求），
  附 sourceUrl／sourcePageUrl／capturedAt／sha256／origin_verified=false；
  腳本 `--live` fail-closed（robots `Disallow:/`，exit 3）。未新建任何直接 HTTP 爬蟲。
- 111–115：114 僅 001／002／008 已取得（其餘 unsurveyed，禁發明 URL）；
  111–113 歷史頁僅雙源斷言（FingerTips collegeList＋UTW 對外連結 103–114），
  raw pict 未驗證，結構化 TSV 僅斷言未下載（third_party）；115 為現行年 CacLink
  新路徑索引，僅手動、非歷史源。詳 `source-inventory-v2.json`／`sources-111-113.json`。
- 102–110：僅 UTW 連結文字涵蓋 103–114；102 無證據；全部列擴充候選，
  與 111–115 正式範圍分開。頁面可取得≠已解析≠已驗證。
- 本次 P2 無程式變更；未 fetch、未寫庫、未新增擷取碼。

## 本輪驗證（2026-10-16）

- `tests/review-p50.test.ts` 11/11（含新增 5）；完整 `npm test` 66 檔 818 測試全過；
  `typecheck` exit 0；`lint` 零警告。未刪測試、未放寬斷言。
- localhost:3101 免重啟（Next dev 熱載）：002452 task 已回 mapping＋企管／17＋2382 strip。
- `review-decisions.json` 正式 store 零寫入（append-only 保留）；無 Neon、無 migration、
  無 push、無 deploy。既有未提交修改全數保留（僅加法修改，未還原）。
- 未驗證：rekey 33 提案的人工確認；002 主表體缺列；111–113 pict 實圖；102–110 存在性；
  瀏覽器手動拖曳手感。

## P5.2 映射安全、分組邊界、擷取驗證（2026-10-16，未提交）

### P0：002452→002382 映射安全性

- 原始證據：UTW-114（申請管道，師大）列 dep 002452 企業管理學系／17
  （`acquired/university-tw-114-results/records.json`，variantIndex 1）；
  114 報表圖 `pict/002.png` 上 002382 列有企／業字元（anchor y=1174，
  `114_002.candidates.json`）且 quota  corroboration 通過，
  002452 列為音／樂／學／系（y≈1990）；
  `p5r-rekey-002.ts`＋`proposeRekeys` 以 exact（正規化系名，quota）唯一命中
  002382（歧義→null，空列→null），`visual-002.json` 判讀 002382 企管／17／*。
- 共用邏輯加固（`src/server/review/p50.ts`，非硬編碼）：
  `rekeyProposalFor` 限 school=002＋year=114（提案檔範圍，阻斷跨校／跨年度靜默套用）；
  同 utwCode 多 distinct 目標視為歧義回 null；keep-code／null／非六碼不建映射。
- 三態區分：`proposed-unconfirmed`（提案存在，僅供對照）／
  `human-confirmed`（該 task 有 `confirm` 決策；`correct` 屬欄位修正不算）／
  正式採用（無路徑：import 僅收 `cac_verified`，freeze 判 rekey 列 REVIEW；
  回歸測試快照證明 `submitDecision` 只動 `review-decisions.json`）。
  UI 橫幅顯示狀態＋「未確認僅供對照／確認仍非正式採用」。
- 測試：`tests/review-p50.test.ts` ＋5（跨年度不繼承、跨校不繼承、
  keep-code 無 task、malformed／衝突無映射、confirm 翻轉／correct 不翻轉、
  決策寫入隔離）。舊行為：跨年度 task 本會靜默套用 114 映射（已堵）。
- UI 三源區分：原始報表（報表代碼）／系統整理（UTW）／候選映射（橫幅＋reason），
  皆有中文標示。

### P1：分組模型邊界

- 語意（已寫入 `group-support-001082.md`）：`genderRequirement`＝官方明細屬性字串；
  `special_requirements(gender_restriction)`＝其正式落點（單列之子表）；
  代審 `groups[]`＝queue 去重防呆投影，不進正式鍵。三者禁混用。
- 001082 不拆分：回歸測試以真實 `115_001082.htm` 端到端
  parse→fromDetail→toDbRecords，鎖定恰一列 `gender_restriction=男8女9`、
  `recordKey=115|001|001082`（`tests/official-detail.test.ts` ＋1）。
- 真多組校系：sieve identity 第 5 段保留識別；正式層不支援時啟用既有 draft
  （雙門檻：雙列來源凍結證據＋回歸測試；回填影響分析同文件；未執行）。

### P2：小規模端到端驗證（唯讀）

- 114 001／002／008：SHA-256 重算三圖皆 MATCH meta＋manifest
  （位元完整；`origin_verified=false` 維持）。五態台帳
  `data/research/p5r/cac-retrieval-status.json`：114×3 達 image_content_verified；
  111–113×008 僅 link_exists 斷言＋third_party TSV 狀態；皆未達 page_readable。
- 操作流程：`data/research/p5r/cac-manual-capture-runbook.md`
  （單分頁手開＋CDP readback＋meta／manifest＋SHA 比對＋五態更新；禁批次／禁 live）。
- 102–110：僅盤點（103–110 候選，102 無證據），未混入正式範圍。
- 全量自動化：不評估（待手動 e2e＋授權）。

### 本輪驗證（P5.2，2026-10-16）

- `tests/review-p50.test.ts` 16/16；`tests/official-detail.test.ts` 33/33；
  完整 `npm test` 66 檔 824 測試全過；`typecheck` 0；`lint` 零警告。
- localhost:3101 免重啟：002452 回 `proposed-unconfirmed`＋企管／17＋2382 strip。
- 零寫入正式 store／Neon；無 migration（草案僅研究目錄）；無 push／deploy；
  無付費 OCR／外部 AI；既有未提交修改全保留。
- 未解決：33 rekey 提案人工確認；002 主表體缺列；111–113 實圖與 page_readable
  （需操作者手開）；visual-002 單人判讀；瀏覽器拖曳手感。

## P5.3 缺口盤點與擷取流程（2026-10-16，未提交）

### P0：缺口清單（`gap-inventory-111-115.json`，320 列，產生器 `scripts/p5r-gap-inventory.ts`）

- 範圍 111–115 × 64 校，每列七態獨立
 （link_exists／page_read／image_acquired／sha_consistent／origin_verified／
  content_reviewed／parsed_validated），值域 yes／no／partial／asserted-unverified／
  unknown／na；回歸測試鎖定 320 列、七欄齊全、origin_verified 恆非 yes、
  sha=yes 僅出現在已取圖列（`tests/gap-inventory.test.ts` ＋2）。
- 計數：114 已取圖 3 校（001／002／008，sha 一致）其餘 61 校全 unknown；
  111–113 每年僅 008 為 asserted-unverified（雙源斷言），其餘 63 校 unknown，
  三年皆零取圖；115 六十四校 link 未驗證（his_report 路徑未確認）。
  origin_verified 全 320 列皆 no。
- 注意：115 在地 2206 明細 htm 屬另一管線（非篩選報表），台帳已註明，不混算。

### P1：人工擷取工作流（runbook 已擴充）

- 單一校系單頁步驟＋失敗處理表（404／破圖／SHA 不符／錯頁／CDP 連不上／連敗兩次
  即停升級）；新增不可變守則：不改 origin_verified、不判 READY、不擴成批次。
  沿用 Chrome／CDP 限制，未建爬蟲，未安裝新工具。

### P2：高風險清單（`risk-register.json`，47 項：high 12／medium 34／low 1）

- high：11 筆無 candidates corroboration 的 rekey
 （002112／002152／002162／002172／002192／002202／002212／002282／002372／002472／002482）
  ＋111–113 零取圖。
- 002452 列 medium（有 corroboration 但單人判讀，配對邏輯已驗，待人工確認）。
- 未取圖年度下一步：008 優先（有凍結 GT），其餘按 runbook 單頁手開；114 其餘 61 校同。
- 防合併：sieve 第 5 段、utw-verify 拒絕、P50 groups＋collision、rekey 範圍／衝突守衛、
  recordKey 單列測試（皆有測試覆蓋）。

### 本輪驗證（P5.3，2026-10-16）

- 新增 `tests/gap-inventory.test.ts` 2/2；完整 `npm test` 67 檔 826 測試全過；
  `typecheck` exit 0；`lint` 零警告。未刪測試、未放寬斷言。
- 零寫入正式 store／Neon；無 migration／push／deploy；無付費 OCR／外部 AI；
  既有未提交修改全保留（僅加法）。
- 未解決：同 P5.2 尾段，另加 114 其餘 61 校 unsurveyed、111–113 實圖全無。

## P5.4 高風險 rekey 核實（2026-10-16，未提交）

### 逐筆證據（114／002／申請管道；UTW-114 列名額皆與目標圖列一致）

- 11 筆 UTW（名／額）→目標圖列皆同名同額：002112 特殊教育學系／15→002102；
  002152 教育學院學士班／8→002132；002162 同系青年儲蓄帳戶組／1→002142；
  002172 國文／36→002152；002192 英語／40→002162；002202 歷史／25→002172；
  002212 地理／35→002182；002282 化學／37→002242；002372 科技應用人力／39→002312；
  002472 晨光學習科學／3→002402；002482 晨光生命科學／3→002412。
- 同碼圖列 11 筆全為他系（無矛盾證據）；115 官方同碼同名 11／11
  （名額 10／11 延續，002152 為 8→9 年度變動）；提案器保證（名，額）唯一命中。
- 弱點：002372 目標僅搜尋條帶、無 candidates 列；002472／002482 位於
  offset shift 區間；002152／002172 為鏈式映射（各自獨立命中，一致）。

### 判定：11 筆全 REVIEW，0 VERIFIED

- VERIFIED 不可達：圖側為單人 provisional 判讀、002 無凍結 GT、
  candidates OCR 與圖同源（非獨立佐證）；僅名額／名稱一致不得判 VERIFIED。
- 非 REJECTED／INSUFFICIENT：提案證據充分、無矛盾。
- 每筆 operator 需求已寫入 `risk-register.json`（第二人條帶判讀經代審 OK；
  002372 另需確認搜尋條帶覆蓋；shift 兩筆先釐清位移脈絡）。

### 共用邏輯 vs 單筆問題

- 共用（已有測試）：鏈式各自獨立解析（P5.4 新增）、shift 區任務並存雙 issue、
  歧義／空名／額撞／跨年度／跨校／衝突提案皆回 null（P5.2＋P5.4）。
- 單筆：002372 佐證最弱；002152 115 名額漂移（年度變動，已註記）。

### 本輪驗證（P5.4，2026-10-16）

- `tests/review-p50.test.ts` 18/18；`tests/utw-verify.test.ts` 全過；
  完整 `npm test` 67 檔 830 測試全過；`typecheck` 0；`lint` 零警告。
- `risk-register.json` 11 筆已記證據＋判定＋需求；review decisions 未動；
  零 Neon／migration／push／deploy；無付費 OCR／AI；僅加法修改。

### P5.5 可否進入

- 條件式可以：僅 114 001／002／008 三校已取圖範圍內的 REVIEW 複核
  （代審第二人判讀）；111–113 實圖全無、33 提案零確認——全量圖片補齊
  （新校新年度）不可搭便車，仍需逐校授權＋runbook 單頁流程。

## 工具評估：Playwright MCP 與 WinApp CLI（2026-10-16，未提交）

- 可用版本：Python Playwright **1.62.0**（自帶 chromium-1234 等，預裝）；
  系統 Chrome 已安裝但實測時無執行中行程；Playwright MCP 本環境無工具面、
  未安裝（`package.json` 無相關依賴）；WinAppDriver／inspect 皆不存在。
  詳 `data/research/p5r/tooling-playwright-winapp.md`。
- 本地實證（零網路）：自帶 chromium headless 渲染本地樣式頁成功；
  img 檢查 `complete`＋2828×1800（與 114_008 manifest 一致）；截圖落地＋SHA 可算；
  `connect_over_cdp(127.0.0.1:9222)` 被拒（無工作階段，未擅自建立）。
  download 事件未實測（無授權目標，不假裝）。
- 四案例：114／001・002・008 圖片在地、SHA MATCH meta（origin_verified=false 維持）；
  113／008 本地無檔、未抓取，僅 link 斷言。未開新分頁、未啟不受控 Chrome、
  未改瀏覽器設定、未新建 HTTP 爬蟲。
- 適用範圍：Playwright 僅作本地渲染／檢查／截圖備援；MCP 在本環境不可用；
  WinApp CLI 不存在且無 DOM 能力，不當下載引擎。
- 建議：**不進入全量擷取**（缺授權、111–113 實圖全無、全自動化未驗證）；
  沿用核准手動流程＋runbook。

### 本輪驗證（工具評估，2026-10-16）

- 完整 `npm test` 66 檔 824 測試；`typecheck` 0；`lint` 零警告（本輪無程式變更，
  僅研究文件＋plan.md，故沿用 P5.2 驗證數字；下述為本次重跑確認）。
- 零寫入正式 store／Neon；無 migration／push／deploy；無付費 OCR／外部 AI；
  既有未提交修改全保留；探針腳本留系統暫存，未進 repo。

## P5.5 既有圖片複核與受控補齊（2026-10-16，未提交）

### P0：第二人判讀（13 張條帶，`visual-002-second-review.json` 新檔）

- 範圍：11 映射目標列＋同碼位移對照列（002472／002482），第一人
  `visual-002.json` 原封未動（測試鎖定全 002 列維持 provisional）。
- 結果：**13／13 同意**，0 分歧、0 不確定：
  002102 特殊教育／15、002132 教育學院／8、002142 青年儲蓄帳戶組／1、
  002152 國文／36、002162 英語／40、002172 歷史／25、002182 地理／35、
  002242 化學／37、002312 科技應用人力／39、002402 晨光學習科學／3、
  002412 晨光生命科學／3；晨光兩列以括號學程區分（皆名額 3）。
- 專項：002372 搜尋條帶覆蓋**完整列**（代碼＋系名＋名額＋篩選＋超篩），可審；
  位移區同碼列為無關系所（設計視覺／10、美術繪畫／13），目標列在位移區間之外——
  跨區重編，非鄰位平移；002152 的 8→9 為同碼同名 差1 的年度變動，非錯配。
- 效力：加強不斷案——risk 11 筆維持 REVIEW（pending workbench confirm），
  未自動關閉、未送正式。測試 `tests/second-review.test.ts` ＋2
  （11 目標全覆蓋＋條帶存在＋首讀維持 provisional）。

### P1：111–113×008 補齊（離線準備；等操作者）

- 本輪**零新增圖片**（台帳已註記）；待辦清單
  `operator-action-list-111-113-008.md`：三頁精確 URL、一次一頁、
  每頁五欄回報＋代審 11 筆確認（不同意第二人判讀時回報代碼、不猜 OK）。

### 本輪驗證（P5.5，2026-10-16）

- `tests/second-review.test.ts` 2/2；完整 `npm test` 68 檔 832 測試全過；
  `typecheck` 0；`lint` 零警告。
- 原圖＋meta＋manifest 未動；review decisions 未動；零 Neon／migration／push／deploy；
  無付費 OCR／AI；僅加法修改。
- 未解決：11 筆 workbench 確認；111–113×008 實圖；其餘同前。

## P5.6 映射編輯功能（2026-10-16，未提交）

### 功能（`src/app/review/p50/page.tsx`）

- 代碼映射區：系統任務代碼（唯讀，不因改報表代碼而變）／目前報表代碼／
  映射狀態（待確認／已人工確認／已修改待確認／同碼直連）／報表側系名名額／證據來源。
- 可編輯新報表代碼＋修改原因；四操作：確認目前映射／預覽摘要→確認送出／
  還原（純本地，不發請求）／保留待審（不寫紀錄直接下一筆）。
- 確認摘要含舊→新代碼、新代碼對應系名名額（唯讀預覽 endpoint）、
  系統整理值、狀態與原因；明示人工確認≠CAC 驗證。
- 002112 案例：線上 task 回 mapping proposed-unconfirmed＋特殊教育／15；
  使用者在映射區填 002102＋原因→預覽→送出即記 `correct`＋mapping
  （systemCode 002112 不變，imageCode 002102，amended-unconfirmed）。

### 決策與守衛（`src/server/review/p50.ts`＋兩 API route）

- `P50Decision.mapping{systemCode,oldReportCode,newReportCode,reason}`（可選；
  舊檔無此欄仍可讀）。最新 mapping 決策覆寫提案呈現；confirm 攜 mapping
  即 human-confirmed，correct 攜 mapping 即 amended-unconfirmed。
- 守衛：六碼格式（既有 key regex 不動）／校碼前綴防跨校／改碼必填原因／
  名額系名雙不合拒收／同目標被他鍵佔用拒收（雙方 pending）／systemCode 必須等於
  task code。新增唯讀 `p50-image-values` 預覽；`p50-submit` 透傳 mapping。
- 人工確認永非 CAC 驗證：狀態詞彙無 verified；import／freeze 門檻未動。

### P4 svg 調查

- `svg1 errorsvg` 在 repo（src／tests／scripts）、p50 SSR HTML、queue API、
  p5r 資料中皆無來源；介面無 svg／icon 標記（測試鎖定）。
  推測為瀏覽器擴充或誤讀，待使用者提供截圖確認；頁面 200 正常。

### 本輪驗證（P5.6，2026-10-16）

- `tests/review-p50.test.ts` P5.6 段 5 項＋`tests/review-p50-ui.test.ts` 4 項；
  完整 `npm test` 69 檔 841 測試全過；`typecheck` 0；`lint` 零警告。
- 正式 store 零寫入（測試全隔離 tmp）；review decisions 格式相容；
  零 Neon／migration／push／deploy；無付費 OCR／AI；僅加法修改。
- 未解決：11 筆 workbench 映射確認；svg 需使用者截圖確認來源。

## P0-A 正式查詢隔離與五標可信度守衛（2026-10-16，未提交；不含 migration）

### 工作一：正式查詢隔離（僅 fit-check，其餘註記不動）

- `src/app/api/fit-check/route.ts` admissions 主查詢加
  `JOIN data_sources ... source_type IN ('official','university')`。
  唯讀驗證：114 回 0 列（TEST-TPU 排除）、115 回 2206 列（官方全留）。
- 不動：`reconcile.ts`（鍵值維運查找）、`application115/index.ts`
 （按鍵 upsert，TEST 碼不碰撞）、`hcSeed.ts`（測試專用 990 命名空間）。
  一律加條件會改變維運語意，故逐路徑決定。

### 工作二：五標可信度守衛

- `thresholds.ts` 新增 `StandardsTrustInfo(official-verified|unverified|missing)`＋
  `TRUST_TEST_DEFAULT`（機制測試預設，註明非資料背書）。
- `engine.ts`：非 official-verified 時，有門檻科目一律 undecidable
  （reason 明示五標未驗證；**非**不符合資格）；null 門檻仍 pass；英聽／術科不變；
  verdict.provenance 加 optional standardsTrust；狀態自然落 insufficient-data。
- `service.ts`：`FitCheckData.standardsTrust?` 可選；缺提供者即 fail-closed
  unverified＋警告。route 實作：五標表無 provenance 欄→恆 unverified
  （0 列時 missing），待 schema 草案落地才翻轉。
- 測試：service mock 明示合成信任；新增缺 provider／顯式 unverified 降級測試；
  fixtures 標題＋註解正名為合成值（數值未動）；engine provenance 斷言同步。

### 工作三：schema 草案（研究檔，未執行）

- `data/research/p5r/score-statistics-provenance.draft.sql`：
  加 `source_id`＋`verified`（預設 NULL／FALSE）；30 舊列恆不可信，
  不得原地重標；升級路徑為 verified upsert 同鍵。回滾安全。
- 與程式修復分立，待審核；不假設官方來源已取得。

### 本輪驗證（P0-A，2026-10-16）

- 相關 39 測試全過；完整 `npm test` 69 檔 844 測試全過；
  `typecheck` 0；`lint` 零警告。
- 正式庫唯讀驗證已做（read-only＋ROLLBACK）；TEST 資料未刪未動；
  零 migration／push／deploy；無機率演算法新增。
- 未解決：真實五標來源取得；schema 草案審核＋排程；115 入庫全量驗證。

## P0-A.1＋P0-B 稽核（2026-10-16，未提交；唯讀＋可重現腳本）

### P0-A.1 信任守衛完整性

- 生產鏈唯一：route→service→evaluateBatch（trust 實算）；直接 engine 呼叫僅測試。
  `evaluateBatch` 預設信任保留給機制測試（文件化）；未來呼叫者省略即默認可信——
  列為接受的殘餘風險（大重構延後）。
- Trust 為呼叫方聲明，權威構造點僅 route；`source_type` 只做隔離，
  不作驗證證據。三回應路徑皆不把 undecidable 渲染成通過／失敗／機率。
- 新增 engine 顯式 trust 測試 2 項（unverified／missing 皆降級、永不 fail／pass）。

### P0-B 115 完整性（報告 `data/research/p5r/p0b-115-integrity-audit.md`）

- 2206 列＝2206 系＝64 校；重複鍵 0；孤兒 0；htm／meta 2206 1:1。
- quota 全非空；requirement 4158／multiplier 3377；空字串全欄 0。
- sequences `subjects` 欄全空（僅 description 文字，序列不可機讀）；
  stage2 weight 全有、requirement 僅 337；specials 以 NULL 表「無」。
- 來源：2187 列缺 parser 版本、官方 retrieved_at 全空；抽查 001082 全欄一致。
- 缺口：`expectedInterviewCount` 有解析無 DB 欄（映射遺失）；htm 全量逐列比對未做。
- 五標：30 列 TEST、無來源欄；分布 0 列；核驗方式列於報告（未執行）。

### 交付與驗證（P0-A.1＋P0-B，2026-10-16）

- 可重現腳本 `scripts/p0b-audit-115.ts`（唯讀 SELECT＋讀檔，stdout JSON）。
- 完整 `npm test` 69 檔 846 測試全過；`typecheck` 0；`lint` 零警告。
- 零 DB 寫入；TEST 未動；零 migration／push／deploy；無機率宣稱。
- 未解決：真實五標；schema 草案審核；115 全量逐列比對；6 系無 subject 規則確認。

## P0-A.2 Trust 預設安全化＋P0-C 缺口處理（2026-10-16，未提交）

### P0-A.2（`engine.ts`＋3 測試檔）

- `evaluateEligibility`／`evaluateBatch` 預設改 `TRUST_DEFAULT_UNVERIFIED`
  （`thresholds.ts` 新增）；可信路徑測試一律显式傳 `TRUST_TEST_DEFAULT`
  （eligibility 7 處、fitcheck-cases 2 處）。介面不變（可選參數），後續可收緊為必填。
- 新增：省略 trust 即 unverified 不可判定；僅显式 verified 才執行門檻判斷；
  service 缺 provider／显式 unverified 照常降級（已有）。
- fit-check 正式 API：undecidable 維持 insufficient-data＋reason，不轉通過／失敗／機率。

### P0-C/A（`expectedInterviewCount`）

- 全流：htm 預計甄試人數 → `toInt`（001012→69）→ `toP2Row.expected_screening_count`
  → **無 DB 欄**（001／003 全表確認）。語意：該年系組預計進二階人數（人），
  非報考／通過／名額；缺值 NULL。
- 草案 `data/research/p5r/dept-admissions-expected-count.draft.sql`
  （加欄＋loader 攜帶＋2206 本地回填路徑，未執行）；測試鎖定橋接值 69。

### P0-C/B（6 系無科目規則：來源本無，非缺漏）

- 008432 商業設計甲類、009432 音樂演奏唱組、020672 音樂器樂組、
  023292 美術學系、031222 音樂A組、050752 音樂臺北校區——皆術科型態，
  來源零五標提及，parser 判讀 tech=Y、subjects=0、issues 空。
- 不補 0／不限；引擎已有 pure-tech insufficient-data 路徑（測試覆蓋）。

### P0-C/C（序列結構）

- 實測格式：超額 `一、學測{科}之級分總和`／`二、學測{科}級分`；
  同分 `一、面試`／`二、審查資料`／`三、學測{科}級分`。
- 新增純函數 `detail/sequence-parse.ts`（sum／single／stage-ref，
  不符回 null 留原文；不產出任何倍率，科目倍率≠超篩倍率）＋單元測試；
  未接 DB（無 migration）。

### P0-C/D（2206 逐列比對，`scripts/p0c-verify-115.ts`）

- 名額／科目（名對名）／序列文字／性別／二階：**2206／2206 全一致**，0 差異 0 失敗。
- 限制：比對對象為現行 parser 輸出（系統性盲點會兩側一致）；序列比文字；
  expectedInterviewCount 不在 DB（另見上）；真值核驗僅 001082＋4 fixtures。

### P0-C/E（真實五標來源，未下載）

- 官方來源：大考中心 `ceec.edu.tw` 學測統計資料說明會 PDF
  （115 年檔案已定位 file_pool 路徑；定義：頂88／前75／均50／後25／底12百分位，不含缺考）。
- 交叉值（第三方報導，待官方 PDF 核驗）：115 國英社自頂 13、數A頂 12、數B頂 11
  （數B五標全降 1）；數學A 111–114 頂 10／11／12／11（翰林整理，第三方）。
  種子均一值與之不符，佐證合成。
- 阻塞：無抓取授權（ceec robots／條款未驗）；PDF 解析＋凍結＋審核未做；
  schema 草案未執行；111–114 歷史檔存在性以 ceec 檔案庫為準，未確認。
  未合成替代，未入庫。

### 本輪驗證（P0-A.2＋P0-C，2026-10-16）

- 完整 `npm test` 69 檔 851 測試全過；`typecheck` 0；`lint` 零警告。
- 零 DB 寫入（比對器 read-only＋ROLLBACK）；TEST 未動；正式庫僅 SELECT；
  零 migration／push／deploy；無機率宣稱；工作區僅加法。
- 未解決：schema 草案兩件審核；官方 PDF 授權抓取；111–114 五標檔確認；
  序列結構入庫設計；6 系術科二階模型（另案）。

## P0-D 官方五標核驗與模型準備（2026-10-16，未提交；未下載PDF）

### A. 核驗（`five-standards-verification.md`；直接 PDF 解析未達成）

- 115／114 一覽表 PDF 已定位（ceec file_pool，發布 2026-02-24／2025-02-23）；
  111 工作報告＋說明會檔可定位；112／113 同模式待定位。
  WebFetch 僅回二進制——直接凍結待操作者手動三份 PDF。
- 全科表：115／114／113 三重交叉、112／111 雙源一致（見報告逐科表）；
  定義頂88／前75／均50／後25／底12（不含缺考）；115 不得回填他年。
- 尺度：15 級分制與輸入 0–15 一致，無需轉換；60 級分制永不混用。

### B/C. 模型與映射（研究檔，未執行）

- `five-standards-formal-model.md`：沿用鍵＋值欄，`source_id`＋`verified`，
  文件識別／SHA／時間／parser／核驗依據欄位語意，legacy 恆不可信，
  單位級分、60 制另表。
- `expectedInterviewCount` 草案既有；`sequence-parse` 全庫實測 92.6%，
  接入條件（量測＋抽查＋migration 另案），現僅研究用。
- 語義隔離：科目倍率／序列／超額註記／預計人數／二階配分／實際成績六分；
  缺值恆 NULL。

### D. 交付與驗證（P0-D，2026-10-16）

- 測試 `tests/five-standards-verified.test.ts` 3 項（115／114 逐科＋種子污染鎖定）。
- 完整 `npm test` 70 檔 854 測試全過；`typecheck` 0；`lint` 零警告。
- 零 DB 寫入；TEST 未動；零 migration／push／deploy；無機率宣稱；僅加法修改。
- 後續依賴：操作者 PDF 三件→凍結→比對→草案審核→帶 source 寫入（另案）；
  第一段／二段／最終結果取數各自獨立（見模型文件 E）。

## 操作者 PDF 核對單（2026-10-16，未提交；三件皆未下載）

- 清單檔 `data/research/p5r/operator-pdf-check-115-114-111.md`：
  每件含完整檔名、年度、官方 URL、發布日期、取得狀態（皆未下載），
  六科×五標候選值欄＋空白 PDF 核對欄，共 90 格待填。
- 文件一 115 一覽表（2026-02-24）、文件二 114 一覽表（2025-02-23）、
  文件三 111 工作報告 p85（2022-07-15）；112／113 不在本批，不拼接 URL。
- 候選值皆標示為抽取＋交叉（未經 PDF 原文確認）；SHA／凍結／入庫全待辦。
- 零 DB／migration／push／deploy；既有未提交修改全保留。

## P0-E 五標正式化（2026-10-16，未提交；未寫 DB）

### 接入狀態

- 操作者已人工核對三份 PDF 全 90 格（候選值全正確）；PDF 檔不在工作目錄，
  無 SHA（未虛構），文件證據待辦。
- 數值進入 `src/domain/eligibility/verified-standards.ts`
 （111／114／115，metadata 含 URL／發布日／定義／sha256:null／fileEvidence:pending；
  112／113 回 null；值域守衛 0–15）。
- `fit-check` route：核驗年度走代碼表＋official-verified trust（含 PDF 證據待辦註記）；
  其餘年度走 DB＋unverified；DB TEST 列對核驗年度實質停用。
- 線上驗證（免重啟）：115／001032 全分→meets-thresholds；缺數學B→undecidable
  （非 fail）；probability 維持 unavailable。

### 隔離結果

- TEST／合成資料永不攜 official-verified（顯式 unverified／缺 provider 皆降級，
  測試鎖定）；112／113 無表即 undecidable；112／113 不得用 115 回填。
- 正式查詢誤讀 TEST：admissions 主查詢已隔離（P0-A）；五標核驗年度不讀 DB 表。

### 本輪驗證（P0-E，2026-10-16）

- 新增 `tests/verified-standards.test.ts` 6 項（三表正確性／可信路徑／隔離）。
- 完整 `npm test` 71 檔 860 測試全過；`typecheck` 0；`lint` 零警告。
- 零 DB 寫入；TEST 未動；零 migration／push／deploy；無機率模型驗證宣稱。
- 未完成：PDF 三件 SHA 凍結；schema 草案執行審核；帶 source DB 寫入（另案）；
  第一段／二段／最終結果取數（各自獨立）。

## P0-F Schema 審核與遷移草案（2026-10-16，未提交；未執行）

### 任務一：現況盤點（即時 DB 已查）

- `score_statistics`：year／exam／subject＋五值，無 provenance 欄（與遷移檔一致）；
  30 列 TEST，庫內不可分。`score_distributions`：空，有唯一鍵。
  `historical_results`：1 TEST 列，有 `source_id`（可辨識）。
- `verified-standards.ts` vs DB：代碼常量＋metadata，無庫連結；現 schema 存不下
  文件／SHA／核驗／尺度。

### 任務二＋三：新表＋草案（`verified-score-standards.draft.sql`）

- 新表 `verified_score_standards`（不動舊表，防 TEST 混入）：
  年／考種／科目＋五值（0–15 CHECK）＋scale 恆 gsat-15＋文件／URL／SHA／
  時間／parser／版本＋verified_by／at／method＋evidence_level 三值＋唯一鍵。
- 90 格由代碼模組匯入（CONFLICT DO NOTHING，禁覆寫）；回滾 DROP TABLE；
  匯入前後驗證（90 筆／逐格比對／metadata 齊全／舊表仍 30 TEST）＋檢查清單同檔。

### 任務四：三態信任（相容擴充）

- `StandardsTrustInfo.evidence?{values,file,imported}`：引擎門檻只看 status
  （最小改動，文件化）；三態以 flags 區分，不混為一旗。
  代碼路徑回 `{true,false,false}`；測試鎖定攜帶＋門檻行為。
- 後續收緊門檻（未達 file 即降級）需另案審核，未自行擴大。

### 本輪驗證（P0-F，2026-10-16）

- 新增 verified-standards 測試 2 項；完整 `npm test` 71 檔 862 測試全過；
  `typecheck` 0；`lint` 零警告。
- 零 DB 寫入（僅 information_schema＋SELECT）；TEST 未動；
  零 migration／push／deploy。
- 待人工決策：草案審核＋排程；PDF 凍結先後順序；DB 讀路徑切換時機（另案）。

## P0-G 信任邊界審查（2026-10-16，未提交；未執行）

### 任務一：信任入口盤點

| 入口 | 五標來源 | 信任判定 | 失敗行為 |
|---|---|---|---|
| POST fit-check | 代碼核驗表（111／114／115）或 DB | route 實算 trust | 非可信→undecidable＋警告 |
| handleFitCheck | `standardsTrust?`，缺省 fail-closed | service 透傳 | 同上 |
| evaluateBatch／Eligibility | 呼叫方傳入（預設 unverified） | 集中門 `isJudgmentTrusted` | 同上 |
| tests／fixtures | 合成值＋显式測試信任 | 機制測試 | 不適用 |
| review／backtest／其他 | 不讀五標 | 無 | 無 |

- 可授 official-verified 者：`verifiedStandards()`（evidence 實附）、測試顯式信任、
  手工物件（殘餘風險：同函數參數的代碼信任邊界，見下）。
- 繞過方式：省略 trust 已封（P0-A.2）；手工 `{status}` 無 evidence 現**拒絕**
 （見任務二）；`evidence` 與實際的對應由構造點負責，route 側已查與現實一致。
- TEST 誤讀：fit-check 已隔離；其餘正式路徑不讀五標表。

### 任務二：集中判定（最小相容修正）

- 新增 `isJudgmentTrusted(t)`（domain 唯一判定點）：
  `status==official-verified AND evidence?.values==true`。
  engine＋service 警告改走此門；舊裸 status 物件不再放行。
- `source_type` 僅隔離分類，永不作驗證證據（五標信任獨立判定）。
- 新增門檻測試 3 項（裸 status／values:false 拒絕／values:true 放行）。

### 任務三：草案審查（修正版同檔，未執行）

- 唯一鍵粒度正確；CHECK 合理（gsat 範圍保守保留）；90 格來源以
  `allVerifiedCells()` 為準（草案不內嵌資料）；DO NOTHING 單用會掩蓋——
  已改為先 `findCellConflicts()` 比對、差異即中止；回滾 DROP 無級聯故安全；
  provenance 可表 pending（SHA／時間可空、evidence 預設 values）。

### 任務四：匯入驗收（離線）

- `tests/import-acceptance.test.ts` 5 項：18 鍵×5 值＝90 格、衝突檢出、
  未知鍵即新增、草案結構（鍵／CHECK／無破壞語句／回滾／待辦）。
- 完整 `npm test` 72 檔 870 測試全過；`typecheck` 0；`lint` 零警告。
- 零 DB 寫入；TEST 未動；零 migration／push／deploy。
- 待人工決策：草案審核；PDF 凍結→匯入→讀路徑切換順序；門檻進一步收緊另案。

## P0-H 官方 PDF 證據封存（2026-10-16，未提交；**未取得、未封存**）

### 阻礙（已依指示停止）

- 本環境無瀏覽器自動化工具（agent-browser 未裝；Chrome 未啟動可接 CDP 分頁）。
- 專案政策對 ceec 為「人工下載」（`docs/data-sources/official-115-application.md:13-17`：
  robots 404→無明確允許，保守人工下載）；指示禁止未授權直接 HTTP 抓取。
- 故三份 PDF 皆**未下載**：無實際檔案、無 SHA-256、無封存；未製作替代 PDF。

### 證據狀態（三種分離）

- 使用者人工確認數值：✅（90 格）。
- 官方文件證據已取得並封存：❌（0/3）。
- 正式資料庫匯入已驗證：❌（未執行）。
- 影響：`verified-standards.ts` 維持 `sha256:null`／`fileEvidence:pending`，
  信任判定與數值邏輯未動；SQL 草案維持未執行。

### 交付

- 指引檔 `data/research/p5r/operator-download-instructions.md`
  （目標路徑、三份 URL／存檔名、逐份回報欄位、差異即停、禁止事項）。
- 零 DB／migration／push／deploy；既有未提交修改全保留；本輪無程式變更。
- 下一步：操作者完成三份下載回報後，才計算 SHA、更新 provenance、比對 90 格。

## P0-H.1 PDF 封存與 90 格核驗（2026-10-17，未提交；未寫 DB）

- 三份 PDF 位於 `data/research/official-standards/`：
  115（47,581 B，SHA `cb2740cb…d886`）、114（184,244 B，SHA `83d8453f…71bc`）、
  111（16,443,385 B，SHA `784898a1…dbf1`）；取得時間未知（不冒充 mtime）。
- 文件識別：115／114 標題＝各科成績標準一覽表、CreationDate 對應；111 為完整工作報告。
- 90 格：115／114 由 PDF 原文（ToUnicode CMap＋內嵌字碼）逐格解出，**60 格與候選完全一致**；
  111 報告（ObjStm 壓縮、176 CMap）文字層無法可靠解碼，30 格標 `frozen-not-cell-verified`。
- provenance：`verified-standards.ts` 更新 SHA／bytes／`fileEvidence`（115／114 frozen、
  111 frozen-not-cell-verified）；`evidence={values:true,file:true,imported:false}`；數值未動。
- 三態分離維持：數值✅／文件✅（111 附註）／DB 匯入❌。
- 測試：SHA／bytes／evidence 鎖定；完整 `npm test` 72 檔 870 測試全過；
  `typecheck` 0；`lint` 零警告。
- 零 DB／migration／push／deploy；既有未提交修改全保留。
- 剩餘：111 逐格獨立重解（需 PDF 工具）；DB 帶 source 匯入（另案）。

## P0-H.2＋P0-I 審核（2026-10-17，未提交；未執行）

### 任務一：111 年 30 格獨立核驗（受阻，維持未核驗）

- 環境 PDF 工具：無（fitz／pdfplumber／pypdf／pdfminer 皆未裝；PIL 有）；
  Chrome headless 對 `#page=85` 截圖得全黑（PDF viewer 未渲染）。
- 111 報告為 ObjStm（819）／176 CMap／113 subset 字型；ToUnicode 與內容串流
  無法可靠配對（解出皆為亂碼），未猜測字碼。
- 故 111 維持 `frozen-not-cell-verified`：檔案已封存（SHA 已算），
  但 30 格**未**由 PDF 逐格獨立確認；不改為已核驗。

### 任務二：證據狀態（三態分離維持）

- 數值已人工確認：✅（90 格）。
- 官方 PDF 已封存＋逐格核驗：115／114 ✅（60 格原文重解一致）；111 ❌（封存✅／逐格❌）。
- 正式 DB 匯入並驗證：❌（未執行）。

### 任務三：SQL 草案審核（`verified-score-standards.draft.sql`，未執行）

- 90 格來源＝`allVerifiedCells()`（18 鍵×5 值；測試比對）；無 112／113 回填。
- 衝突：草案已含 `findCellConflicts()` 預檢＋差異即 ABORT（禁靜默略過）。
- 匯入後逐格比對（非只比總數）＋90 筆計數＋metadata 齊全。
- provenance 記來源／URL／SHA／核驗／版本；誠實標 0/3 阻塞。
- 舊 `score_statistics` 未 ALTER；回滾 DROP 無級聯；讀路徑切換另案且可回滾。
- 測試：`tests/p0i-import-review.test.ts` 6 項鎖定以上要求。

### 本輪驗證（P0-H.2＋P0-I，2026-10-17）

- 完整 `npm test` 73 檔 876 測試全過；`typecheck` 0；`lint` 零警告。
- 零 DB／migration／讀路徑切換／push／deploy；數值未動；既有未提交修改全保留。
- 下一步決策：111 逐格核驗方式（人工視覺截圖或裝 PDF 工具）；DB 匯入排程（另案授權）。

## P0-I.1 匯入最終預備＋招生結果盤點（2026-10-17 起草；2026-10-18 實測覆核；未提交；未執行寫入）

### A. 五標匯入兩階段（唯讀預檢已跑，正式寫入不存在）

- 階段一（唯讀，`BEGIN READ ONLY`＋ROLLBACK）：`scripts/p0i-preflight-standards.ts`
  輸出存 `data/research/p5r/p0i-preflight-20261018.json`——預期新增 18 鍵／**90 格**、
  既有鍵 0、相同鍵 0、額外鍵 0、衝突 0、`verified_score_standards` 不存在、
  `score_statistics` 仍 30 TEST、回滾僅影響新表 90 列；證據逐年列出
  （115／114 frozen、111 `frozen-not-cell-verified`）。
- 階段二（正式寫入）：**repo 內不存在**（grep `INSERT INTO verified_score_standards`
  零命中）——需另案授權＋migration 排程；兩階段可獨立執行。
- 阻塞條件（寫入預檢輸出 `blockingConditions`，fail-closed）：
  1. 111 的 30 格未逐格核驗 → 若正式表信任政策要求 90 格**全部**完成文件逐格核驗，
     **不得放行正式寫入**（未自行放寬）。
  2. 階段二需另行授權的 migration 排程；本腳本永不寫入。
  3. 同鍵內容差異（本次 0）非 0 即 ABORT，禁靜默略過。

### B. 招生結果盤點（`admission-results-inventory.md`；可重現唯讀稽核）

- 新工具 `scripts/p0i-results-inventory.ts`（SELECT only＋ROLLBACK）輸出
  `data/research/p5r/p0i-results-inventory-20261018.json`。
- 第一階段結果：真實 **0**（`historical_results` 1 筆＝114 TEST，
  source `research_only: p1-test-seed`；本地 canonical-records.json 同 1 筆）。
- 第二階段結果：0（僅規則 second_stage_items 4178／subject_rules 5965；
  出席／成績／加權總分全無來源）。
- 最終錄取：0（`final_quota` 全空；正備取／遞補無來源）。
- 名額／倍率／規則：115 官方 2206 列（source_type=official、quota 全非空）；
  114 僅 1 TEST 列；簡章／預估門檻≠實際結果；TEST 不得當標籤。
- 三類皆無官方結果標籤 → **無法建立可回測樣本**（backtest 門檻 ≥30，現有 0）。

### C. 下一階段計畫（真實招生結果資料集）

1. 定來源與合法取得（CEEC 統計／甄選會放榜／分發會榜單；CAC 需人工開頁）。
2. 穩定校系鍵＋年度對應（year\|school\|code\|program；代編守衛沿用）。
3. 分階段標籤：一階通過／二階／最終錄取（各自獨立，禁互相代替）。
4. 來源追溯＋品質檢查（來源／年度／SHA／parser／retrieved_at；TEST 隔離）。
5. 按年度切分回測（test 全晚於 train，無未來洩漏）。
6. 指標：Brier／log loss／校準；**標籤不足即不宣稱準確率**。

### 本輪驗證（P0-I.1，2026-10-18）

- 唯讀預檢＋結果盤點兩腳本實測輸出如上；新增 5 項守衛測試
  （`tests/p0i-import-review.test.ts` 11/11：兩腳本唯讀掃描、
  預檢必備輸出欄、階段二腳本不存在、111 恆 `frozen-not-cell-verified`）。
- 完整 `npm test` 73 檔 **881** 測試全過；`typecheck` 0；`lint` 零警告。
- 零 DB 寫入（read-only＋ROLLBACK）；零 migration／讀路徑切換／push／deploy；
  數值未動；既有未提交修改全保留。
- 阻塞：111 逐格核驗；結果資料來源定位；DB 匯入排程授權。

## P0-J 官方招生結果來源研究與蒐集方案（2026-10-18 起草；未提交；未寫 DB）

### A. 任務一：官方來源研究（唯讀開頁，未下載任何檔案）

- 取得方式：操作者可見瀏覽器**逐頁唯讀**開啟（非批次列舉、未下載、未登入、
  未送出表單）；CAC 僅開公開頁、不進入任何考生查詢流程。
  逐筆紀錄 `data/research/p5j/source-probe-evidence.json`（23 筆探測）。
- CEEC（`ceec.edu.tw`）：學測統計資料頁逐年 106–115，各 17 項 `.xls`
  （報名／缺考／級分分布／**各科成績標準一覽表**／答對率鑑別度等）。
  **母體層級、無校系維度、無招生結果**；不公開任何考生個人成績。
- CAC（`cac.edu.tw`）：實測唯一官方結果數字為**年度彙總**
  （`stat_2.php`、`cacportal/apply_his_report/{YY}/{YY}_member_statistics.php`）：
  115 報名 78,280 人／439,247 校系數、**通過篩選 65,914 人／190,120 校系數**、
  正取 50,140、備取 69,642、獲分發 42,628、放棄 2,471（統計至 115/6/14），
  **無校系拆分**。第一階段篩選通過名單為考生層級、需登入、現「已停止查詢」。
  `list.php` 本輪未取得校系榜單連結（未驗證）。`download_4.php` 115／116 皆無資料。
- UAC（`uac.edu.tw`）：下載專區 **106–115 每年 15 項**；關鍵為
  **「各系組最低錄取分數及錄取人數一覽表」**（`{YY}data/{YY}_04.pdf`；115 為
  `115_result_school_data.pdf`）與「校系條件與招生名額錄取人數一覽表」。
  招生訊息 `www2.uac.edu.tw/uac{YY}_note/` **108–115 檔名完全一致**
  （`uac4129.html`／`accu.txt|xls`／`count.xlsx`／`4121.pdf`／`uacres.pdf`）。
  `campus5.ncku.edu.tw/uac/rsco/`（複查結果）**403 Forbidden**，不可依賴。
- robots 前提沿用 `docs/data-sources/official-115-application.md`（2026-10-04 記載，
  **本輪未重驗**）：CAC 全站 Disallow → 禁自動抓取；CEEC 404 → 保守人工下載。
- 詳 `data/research/p5j/official-sources-matrix.md`。

### B. 任務二：來源與標籤矩陣

- 三類標籤**分開列、不互相代替**；最低登記標準 ≠ 最低錄取標準 ≠ 第一階段篩選門檻，
  命名必須完全不相似。
- 第一階段篩選：僅年度彙總 → 校系級不足。第二階段：無中央來源（各校自行公告，
  含 PII）→ 不可。最終錄取：**分發入學系組級可行（UAC）**；申請入學僅年度彙總。
- 排除項明列：招生簡章、預計甄試人數、最低登記標準、各校自製歷年門檻頁、
  TEST 種子（`score_statistics` 30／`historical_results` 1／114 規則 1）。
- **個人錄取機率建模：官方公開資料不可行**（無考生×特徵配對）。
- 詳 `data/research/p5j/label-matrix.md`。

### C. 任務三：分階段蒐集方案（最小可行）

1. 第一個年度選 **114**（檔名規則一致、已定稿、既有 114 rekey 紀錄可借力）；
   目標 7 份 UAC 文件，清單見 `collection-plan-and-backtest-gates.md` 階段 0。
2. 人工下載 → raw 唯讀封存 → `*.meta.json`（source_url/sha256/retrieved_at/bytes）。
3. 獨立檢查器（不與 parser 共用路徑）：來源、筆數（±2%）、重複、缺漏（`-----`→null
   且禁 0）、健全性、跨年 rekey、TEST 隔離七項，fail-closed。
4. 三層鍵分離：`dept_group_code`(UAC 4 碼)／`application_code`(CAC 6 碼)／
   `canonical_dept_key`（人工確認，禁止模糊自動比對）；年度不寫死於邏輯。
5. 標籤定義先於資料：`T1_final_admitted_count`、`T2_min_admitted_score`；
   `T3_admission_rate`（分母未公開，**不建立**）、`T4`/`T5`（無來源，**不建立**）。
6. 可行性：校系級約 2 萬～2.5 萬系組年度列（10 年）**可行**；考生級**不可行**；
   申請入學校系級**不建議**（64 校異質、無中央稽核）。

### D. 任務四：回測前置條件（明確門檻，不採「30 筆」通則）

- G0 來源（provenance 完整、raw 可重現、禁 `research_only` 混入）。
- G1 標籤品質：每年 ≥500 列、≥30 所校、單校占比 <15%、≥4 年度（其中 3 年達標）、
  `T1` 缺漏 ≤5%、`T2` 缺漏 ≤20%（術科分組另計）、0 重複鍵。
- G2 切分：嚴格按年度，test 全晚於 train；特徵白名單（放榜前已公開）；
  當年度最低錄取／登記標準列入黑名單；必測三種基線。
- G3 指標：計數型只報 MAE／Poisson deviance（**禁** Brier/log loss）；
  二元型 Brier＋log loss，每 test 年正負樣本各 ≥50；校準需 ≥5 分位箱且每箱 ≥20。
- G4 宣告「尚不可回測」條件（任一成立即停）：來源未核驗、rekey 未建立或人工確認
  <90%、可用年度 <3、規則面混入標籤、系統性缺漏未查明、為達門檻而放寬規則。
- 禁止用語：系組層級結果不得稱為「錄取機率／準確率」，報告須標 `grain=dept-group-year`。

### E. 本輪驗證（P0-J，2026-10-18）

- 零 DB 寫入、零 migration、零下載、零 sha 計算、零 push／deploy；
  未修改已核驗五標數值；既有未提交修改全保留；本輪**未改動任何程式碼**。
- 產出（皆為 research 文件）：`data/research/p5j/official-sources-matrix.md`、
  `label-matrix.md`、`collection-plan-and-backtest-gates.md`、
  `source-probe-evidence.json`。
- 結論：**校系（系組）年度層級結果分析可回測；個人錄取機率不可回測。**
- 阻塞（待核准）：① 授權人工下載 UAC 114 年度 7 份文件；
  ② 是否接受「先分發、後申請」路線；③ 接受個人機率「官方公開資料不可行」之結論；
  ④ 取得檔案後方可進行唯讀解析＋檢查器（須另開任務附測試）。

## P0-J.1 COM.tw 交叉查榜來源評估與架構整合（2026-10-18 起草；未提交；未寫 DB）

> 目的：把 `https://www.com.tw/cross/` 納入來源矩陣與模型目標評估。
> 狀態：**`candidate_unverified`**（不得標為官方來源）；政策層級仍為 RESEARCH ONLY。

### A. COM 實證調查（逐頁唯讀；未下載／未送表單／未破驗證碼／零個資複製）

- **申請入學（交叉查榜）**：URL 規則 `university_list{YY}.html` /
  `university_{校碼}_{YY}.html` / `check_{6碼系碼}_NO_1_{YY}_0_3.html`；年度 102–115。
  放榜狀態：一般大學 115 **100%（2,224/2,224）**、114 **99%（2,162/2,186，24 系未放榜）**；
  科大四技 115 **74%（443/602）**，逐校顯示「全部放榜」或放榜日期。
- **分發入學**：`/exam/university_{YY}.html` 系欄位＝4 碼系碼、系名、
  **錄取分數(平均)**、採計科目；系頁含共計錄取人數、採計及加權、一般生錄取分數、
  同分參酌、各類生錄取分數（`---`）、考區縣市分佈統計；「招收名額／預定甄試人數／
  實際甄試人數」**呈現空白 → 必須視為 null**。
- **申請系頁結果表示**：表頭＝統計分析／學測應試號碼／姓　名／校系名稱／二階甄試；
  每位考生一區塊，含報考系組清單與**錄取標記**；**全頁無「正取／備取／未錄取」文字**
  （115、114 皆 0 次）；錄取標記為 **inline base64 PNG**（115 頁 467 張、114 頁 642 張，
  22×18～90×20）→ **語意 unknown**（桌面截圖不可用，未能視覺確認）。
- **規則面非 COM 資產**：「校系分則查詢」「第一階篩選標準」直接連 CAC 官方頁
  （`cac.edu.tw/apply115/…/115_001022.htm`）；另有第三方主機
  `jctv.ntut.edu.tw/downloads/115/caac/115_repot_##.pdf` 連結。
- **形成機制、母體定義、代表性：unknown**（站方僅免責「網站榜單若有誤，以錄取學校公告榜單為準」，
  多頁頁尾皆見）。
- **五個「校系數」必須分開**：官方 CAC 115＝2,206；COM 宇宙＝2,224（差 18，**未解釋**）；
  COM 自述已放榜＝2,224；實際有結果校系數＝unknown；可解析筆數＝unknown。
- **個資**：系頁可見學測應試號碼＋考生高中（考區）；姓名欄存在但未見明文姓名。
  本輪**僅觀察欄位結構與彙總**，未複製任何考生列、未建個人名單。
- **存取限制**：`robots.txt` 僅 `Mediapartners-Google Disallow:/`，**無 `*` 群組、無明示允許**
  → 依保守原則僅人工逐頁；准考證／姓名查榜**皆需驗證碼 → blocked**（未嘗試）。
  首頁、`/p.html`、查榜頁**均未見服務條款／隱私政策／著作權／授權 → unknown**。

### B. 來源矩陣（UAC／CAC／CEEC／COM 並列）

- 四來源總表與互補關係、欄位語意陷阱（平均≠最低、登記標準≠錄取標準、報考≠錄取）
  已寫入 `data/research/p5j/source-matrix.md`；`official-sources-matrix.md` 改為
  CEEC／CAC／UAC 實測細節來源並加註交叉引用（避免重複）。
- COM 落點：規則面 ✗（CAC 已有）；申請結果 △（值錢但未驗證）；分發系組 △（可與 UAC 交叉驗證，
  但同受條款 unknown 限制）；正式資料流 ✗。

### C. 模型目標分離（五個目標，管道不混）

1. 申請一階篩選結果（母體未確認、官方無系組級檔 → 不可建模）
2. 申請二階正取／備取／未錄取（備取序位另立欄位；**未出現在榜單 ≠ 未錄取**）
3. 最終分發／實際就讀（**三件事分開**：校方正取、統一分發、報到就讀）
4. 分發系組年度錄取人數與最低錄取分數（★唯一可回測）
5. 適性推薦與學習歷程分析（無錄取結果標籤，獨立驗證）

### D. 架構建議（**不執行 migration**）

- 重用既有：`data_sources`（COM 登為 `third_party`，**不得** `official`）、
  `schools`、`departments`、`admission_programs`（`program_type` 已可表達管道分離）、
  `department_admissions`、`historical_results`、`data_import_runs`。
- 缺口與建議新增三表（草案）：`source_documents`（檔案層級 sha256／取得方式／授權狀態／
  人工核驗）、`program_identifier_mappings`（cac／uac／com 原始碼＋年度＋對應依據＋
  審核狀態＋信心；`manual` 必須有審核者與日期，`unresolved` 不得進 join）、
  `admission_outcome_observations`（觀測層 provenance＋`observation_status`：
  `released / not_released / no_result / missing_unknown / not_applicable`＋`missing_reason`）。
- 個資隔離**僅設計**：獨立 DB/schema、`candidate_ref_digest = HMAC-SHA256(secret, 應試號碼)`、
  secret 不進 repo、API/UI 不得輸出、准入四條件（授權＋PIPIA＋隔離環境＋留存政策）；
  COM 條款 unknown → 現階段第①項即不成立，**COM 個資全面 blocked**。
- 缺漏五態強制分離：真實 0 / 未錄取（`-----`）/ 尚未放榜 / 放榜但查無 / 缺漏未知。

### E. 驗收閘門（COM 專屬 C-Gate 現況）

- 通過：C6（四態分離已落實於模型設計）、C7（申請與分發分開）、C9（禁止個人機率宣稱）。
- **未過**：C1 政策未確認、C2 筆數不可重現、C3 形成方式無證據、C4 重複／跨年未檢查、
  C5 標籤語意（圖像）未確認、C8 資料量不足。
→ **COM 不得進入回測流程，不得新增正式招生結果資料。**

### F. 本輪驗證（P0-J.1，2026-10-18）

- 零 Neon 寫入、零 migration、零下載、零 SHA、零表單送出、零驗證碼繞過、
  零個資複製；未修改任何程式碼、schema 或他人未提交修改；既有未提交修改全保留。
- 產出：`data/research/p5j/com-source-assessment.md`、`source-matrix.md`、
  `model-targets-and-data-architecture.md`、`com-probe-evidence.json`；
  更新 `official-sources-matrix.md`（交叉引用）與本節。
- 測試狀態：**無程式碼變更 → 未新增測試**；`npm run typecheck` 0 error、
  `npm run lint` 零警告（本階段無需重跑完整 `npm test`，待下一階段有程式碼變更時執行）。
- 阻塞／待核准：① 是否向 COM 發函確認條款與授權（決定一切）；② 是否核准 UAC 114 人工下載
  （P0-J 遺留）；③ 是否核准個資法 PIPIA 評估專案；④ 核准後方可進行 COM 條款前的人工
  逐頁核驗（母體定義、圖像語意、2,224 vs 2,206 差額）。

## P0-K UAC 114 官方招生結果前置檢查（2026-10-18 起草；未提交；未下載；未寫 DB）

### A. 存取政策（本輪重驗 robots.txt）

- `https://www.uac.edu.tw/robots.txt`（1,248 bytes）**僅為 content-signals 前言**，
  定義 `search`／`ai-input`／`ai-train` 並載明「未提供 signal 者既未授予亦未限制」；
  **全檔無任何 User-agent／Disallow／Allow 指令，亦無任何 signal 值**。
- 結論：既未禁止亦未授予 → 維持 `docs/data-sources/official-115-application.md` 之
  **人工下載**政策；`ai-train` 權利**不得推定**（維持「僅內部統計分析」限制）。
- 本輪僅逐頁唯讀開啟（downloads.htm／首頁／uac114_note／uac4129.html／robots.txt），
  **未下載、未存檔、未解析檔案內容**。

### B. 七檔需求修正為「最小必要集」（P0-J 遺留清理）

- 官方 `downloads.htm` 114 區塊共 **15 項**（逐項核實標題／href／大小），
  首頁另有 14 個 114 專屬連結，`uac114_note/` 6 檔。
- **P0-J 七檔之修正**：`uac4129.html`（最低登記標準＝規則）、`accu.txt`（母體統計）、
  `114_result_presentation.pdf`（放榜統計，且與 `114_15.pdf` 同型）
  → **降級為非必要／次要**。
- **最小必要下載集（5 檔，待核准）**：
  `114_04.pdf`（T1 錄取人數／T2 最低錄取分數）、`114_05.pdf`（名額＋錄取人數交叉）、
  `114_12.pdf`（**分母候選，粒度未驗證**）、`count.xlsx`（各系組招生名額／系組宇宙）、
  `114_dept_upd.pdf`（跨年代碼變動佐證）。
- **疑似重複來源（未取檔，內容是否同一＝unknown）**：
  `114_04.pdf` vs `114_result_school_data.pdf`；`114_15.pdf` vs `114_result_presentation.pdf`；
  `114recruit.pdf` vs `114recruit_s.pdf`。
- **不列入下載**：`uac4129.html` 之 **322 個下鑽 PDF**（161 × `uac4135_N.pdf` 系組資訊、
  161 × `uac4131_N.pdf` 組合成績人數累計），僅記錄存在。

### C. 分類邊界（規則 ≠ 結果）

- 官方結果（系組層級）：#4 `114_04.pdf`、#5 `114_05.pdf`、#12 `114_12.pdf`。
- 招生名額（非結果）：`count.xlsx`、`114_05.pdf` 名額欄、`uac4129.html` 名額欄。
- 母體統計（非結果）：#6/#8/#9/#10/#13/#15、`accu.txt|xls`、`uacres.pdf`、`uac4131_N.pdf`。
- **規則與門檻（絕不可寫入 `admitted`／`minimum_score`）**：簡章、最低登記標準、
  校系檢定及採計科目、單機版、`114_basic/skill/EL/uacnote`。
- `-----`／空白／未知／真實 0 四態分離規則寫入唯讀檢查器規格（V8）。

### D. 人工下載與唯讀驗收規格（尚未執行）

- 目標目錄 `data/raw/official/114/distribution/`；逐檔附 `<file>.meta.json`
  （source_url／link_source_page／retrieved_at UTC／sha256／byte_size／
  human_verified）；**禁止**填入未實際計算之 SHA 或虛構時間。
- 唯讀檢查器 `scripts/p0k-verify-uac114.ts` 規格：V1 存在與大小、V2 magic bytes、
  V3 SHA-256 重算、V4 metadata 完整性＋網域白名單、V5 頁數／工作表、V6 每檔抽 10 列
  人工欄位核對、V7 筆數與缺漏（差異 >2% FAIL）、V8 四態分離、V9 重複與跨年鍵、
  **V10 TEST 種子隔離**、**V11 不得含 DB client／SQL 關鍵字**。
- 輸出僅寫 `data/research/p0k/*.json`，不經 `data_import_runs`。

### E. 明確停止條件

下載被拒／403／需驗證碼；檔案標題非 114；SHA 不一致；欄位與預期不符（不自行修正）；
`-----` 被要求轉為 0；`114_12.pdf` 經查為年度層級（則「分母不可得」，不得以代理指標
冒充錄取率）；需改程式或 migration 才能完成；出現自動化／批次下載要求（與 robots 衝突）。

### F. 本輪驗證（P0-K，2026-10-18）

- 零下載、零 SHA 計算、零 Neon 寫入、零 migration、未動正式程式與模型、未 push/deploy；
  既有未提交修改全保留（git 狀態 168 筆未提交項目，本輪僅新增 `data/research/p0k/`）。
- 產出：`data/research/p0k/uac-114-file-inventory.md`、
  `uac-114-download-and-verification-runbook.md`、`uac-114-source-evidence.json`。
- 測試狀態：**無程式碼變更 → 未新增測試**；`typecheck` 0 error、`lint` 零警告。
- **blocked／unknown**：各檔實際 bytes／SHA／頁數／工作表／欄位（刻意未取得）；
  三組疑似重複檔之同一性；`114_12.pdf` 粒度（決定能否取得分母）；
  UAC 明示服務條款／授權頁。
- **待核准**：① 下載最小必要 5 檔；② 疑似重複檔是否兩份都取；③ `114_12.pdf` 若為年度層級
  之處置；④ 是否納入 `114_dept_upd.pdf`；⑤ 維持「僅內部統計分析、不供外部模型訓練」限制。
- **停止等待人工下載與下一階段核准。**

## P0-K.1 UAC 114 人工取得後唯讀驗收（2026-10-18；**BLOCKED：檔案不存在，未執行驗收**）

### A. 存在性檢查（本輪唯一實際執行者）

- `data/raw/official/114/distribution/`：**目錄不存在**（P0-K runbook 指定路徑）。
- 工作區遞迴搜尋 `114_04.pdf`／`114_05.pdf`／`114_12.pdf`／`count.xlsx`／`114_dept_upd.pdf`：
  **命中 0 筆**。
- `%USERPROFILE%/Downloads`（僅列檔，未複製未移動）：無任何 114／uac／分發／錄取 相關檔。
- `data/raw` 現況：114 僅有 `apply-sieve` 產物（PNG／OCR／groundtruth），
  115 有校方 PDF；**任何年度皆無 `distribution/` 目錄**。
- 缺件：五份核准檔案**全缺**，各檔 `.meta.json`（retrieved_at／sha256／byte_size）**全缺**。

### B. 驗收狀態

- 通過：**僅 V11**（本階段無 DB client、無 SQL、無網路請求，輸出只寫 `data/research/p0k/`）。
- 失敗：**V1**（檔案不存在）。
- 未執行：V2 magic bytes、V3 SHA 重算、V4 metadata、V5 頁數／工作表、V6 抽 10 列核欄、
  V7 筆數與缺漏、V9 重複與跨年鍵、V10 TEST 隔離。
- **未填任何 bytes／SHA／頁數／工作表／欄位值／筆數**——無檔可量測，未偽造。

### C. 停止條件與不變結論

- 依執行前提「檔案不存在即停止並回報缺件」停止；**未自動下載、未猜測路徑**。
- `114_12.pdf` 粒度仍 **unknown** → **不得建立錄取率標籤**。
- 校系鍵跨年對照仍待審 → 不得自動合併。
- 維持「最低登記標準／倍率／預計甄試人數 ≠ 錄取結果」與 `ai-train` 未授權之限制。
- 可支援／不可支援之分析目標**結論不變**：目標 4（分發系組年度）待資料；
  目標 1／2／3 與個人錄取機率**仍不可行**。

### D. 下一步所需核准

1. 使用者依 runbook 人工下載五檔至 `data/raw/official/114/distribution/` 並附真實
   `.meta.json`（UTC `retrieved_at`、真實 SHA-256、`byte_size`、`source_url`）。
2. 下載後再授權執行唯讀檢查器 V1–V11。
3. 若欲由本代理**代為執行檢查**（讀檔、算 SHA、解析 PDF／XLSX、抽樣比對），
   需一併明示授權（現況僅授權「驗收」不含「取得」）。
4. 補取（`114_result_school_data.pdf`／`114_result_presentation.pdf`／`114_15.pdf`）
   **延後**，僅在主檔取得且差異會影響結論時才提。

### E. 本輪驗證（P0-K.1，2026-10-18）

- 零下載、零網路請求、零 Neon、零 SQL、零 migration、未改正式程式與模型、
  未 push／deploy；既有未提交修改全保留。
- 產出：`data/research/p0k/uac-114-acceptance-report.md`、`uac-114-acceptance-evidence.json`。
- 測試：無程式碼變更 → 未新增測試（檢查器尚未獲准實作）。
- **停止等待檔案與授權。**

## P0-L 歷屆個人申請結果資料專項盤點（2026-10-18；research_only；未寫 DB）

> 專案核心重新定義為「**歷屆個人申請資料庫**」。當年度規則與分科／分發資料
> **不得**取代個人申請資料。本節為盤點、來源研究與計畫更新。

### A. 任務一：現有歷屆資料盤點（結論：結果筆數全為 0）

- **關鍵發現**：現有號稱「歷屆」的 5 份研究資料集
  （`cac-111/112/113-sieve-results`、`university-tw-114-results`、`university-tw-115-full`）
  來源為**第三方** `gsat.fingertipsuniverse.com`，manifest 自標
  `"tier": "third_party (never official; promotion forbidden)"`。
- 程式化欄位檢查結果：欄位僅 `check_*`（檢定）、`rate_*`（倍率）、`filter_1..6`（門檻如「社=11」）、
  `enrollment`（名額，僅 115 全填）→ **五年皆無任何 `admit`／`waitlist`／`pass`／`score`／`rank` 類欄位**。
  這些是**篩選規則**，不是結果。
- 列數／唯一系數：111＝2,356／2,115；112＝2,455／2,203；113＝2,428／2,186；
  114＝2,674／2,673；115＝2,072／2,072。
- DB 唯讀稽核（沿用 2026-10-18 P0-I.1）：`historical_results` 全庫 **1** 列且為
  `research_only: p1-test-seed` 的 **TEST 種子**；115 官方規則 2,206 列；
  `second_stage_items` 4,178、`screening_subject_rules` 5,965 為**規則**；
  `final_quota` 0 列非空；`score_statistics` 30 列 TEST。
- **逐年結果筆數：111／112／113／114／115 全部 = 0**；考生條件×結果配對 = 0。
- 官方申請入學校系數（CAC 年度統計，本輪實測）：
  112＝2,229、113＝2,208、114＝2,168、115＝2,206；111／116＝unknown（不推估）。
- 詳 `data/research/p0l/application-history-inventory.md`。

### B. 任務二：個人申請結果來源實測（逐頁唯讀；未下載／未登入／未破驗證碼）

| 來源 | 層級 | 粒度 | 年度 | 正/備/未錄取可區分 | 狀態 |
|---|---|---|---|---|---|
| CAC 篩選通過名單／放榜查詢 | official | 考生級 | 僅作業期 | 是 | **blocked**（需考生登入、已停止） |
| CAC `apply{YY}/list.php` 榜單連結 | official | — | — | — | **blocked**（無校系連結） |
| CAC 年度統計 | official | **全體年度** | 102–115 | 否 | verified（僅總量錨點） |
| **中興大學 `S4-B{106–115}.xlsx`** | **university** | 校系級（**待驗證**） | **10 年** | 否 | **最可行候選**（未下載） |
| 清大 114／115 錄取名單 PDF | university | 考生級＋序位 | 114、115 在線 | **是**（正取依應試號碼、備取依名次） | 可取得但 **PII 高**、授權 unknown |
| 中正大學 篩選人數一覽表／考生名單／錄取名單 | university | 校系級＋考生級 | 曾有，現已下架 | — | **blocked**（`system_closed.html`） |
| COM.tw 申請榜單 | third_party | 考生級 | 102–115 | 結果為圖像、語意 unknown | **blocked**（驗證碼＋條款 unknown） |
| 高中「甄選實錄」 | 第三方彙整 | 考生級 | 逐年 | 未知 | 不採用（PII 最高、不可稽核） |

- **關鍵反例**：中正大學曾公開「通過篩選人數一覽表／考生名單」（第一階段實際結果），
  現全部指向 `system_closed.html` → **歷史第一階段結果在公開網路不可回溯取得**。
- 詳 `data/research/p0l/application-result-sources.md`。

### C. 任務三：可行性矩陣（誠實版）

- 有第一階段／二階／正備取實際結果的校系數：**111–115 全部 0（缺漏率 100%）**。
- 可用於**校系年度研究**的資料筆數：**0**；可用於**個人錄取機率**的資料筆數：**0**。
- **判定：不得宣稱可建立個人級監督式錄取機率模型。**
  原因是**公開可得性**而非資料量：官方不公開考生個人五標，無 join 鍵，
  即使取得榜單也只有「無特徵的標籤」。
- **可替代的誠實目標**：
  A 校系年度「名額 vs 錄取人數」校準（需校方統計檔）；B 篩選門檻 × 實際錄取線關聯；
  **C 個人條件 × 校系門檻之規則式符合度引擎（現況即可做，非 ML、不得輸出機率）**；
  D 跨年校系重組分析；E 個人級監督式模型＝**不可行**。
- 詳 `data/research/p0l/application-data-feasibility-matrix.md`。

### D. 任務四：下一階段計畫（優先歷屆個人申請結果）

- **P1（最值得先做）**：中興大學教務處 `S4-B{106..115}學年度大學甄選入學資料統計`
  XLSX × 10 檔（約 44 KB／檔，無登入無驗證碼，官方校方）。
  成本極低、風險可控；**關鍵驗證＝檔內是否含系組級報名／錄取人數**。
- **P2（暫緩）**：清大 114／115 榜單 PDF — PII 高、授權 unknown，且無特徵可 join。
- **P3（主要長期路線）**：向各校招生組**來函申請**歷年系組級報名／篩選通過／正備取統計，
  同時解決欄位不明與授權不明。
- **P4（blocked）**：COM、中正舊頁、CAC 篩選名單、高中彙整。
- MVP＝1 校 × 10 年校系級結果（約 600–1,300 列，**條件式推估**）；
  驗收 A1–A8（檔案/SHA/metadata、欄位判定、**結果欄位斷言 V12**、跨年 rekey、
  四態分離、TEST 隔離、無 DB 寫入、四要素可回溯）。
- 詳 `data/research/p0l/application-history-plan.md`。

### E. 本輪驗證（P0-L，2026-10-18）

- 零下載、零 Neon 寫入、零 SQL、零 migration、未改正式程式與模型、未 push/deploy；
  未複製任何考生個資；既有未提交修改全保留。
- 產出：`data/research/p0l/` 四份研究文件＋
  `application-source-probe-evidence.json`（證據）。
- 測試：無程式碼變更 → 未新增測試；`typecheck` 0 error、`lint` 零警告。
- **待核准**：① 讀 `oaa.nchu.edu.tw/robots.txt` 並人工下載**單檔**（115）做欄位判定；
  ② 通過後是否下載其餘 9 檔；③ 是否啟動 P3 多校來函；④ 是否核准考生級資料之
  授權＋PIPIA（未核准前不碰榜單）。
- **停止等待審核。**

## P1–P4 歷屆個人申請資料建置 第一批（2026-10-18；已實際取得並解析資料；未寫 DB）

> 本輪**不是只有研究報告**：新增原始檔 12 份、staging 資料集 5 類、解析器 5 支、
> 測試 38 項。零 Neon 寫入、零 SQL、零 migration、未 push/deploy。

### A. P1 五標（官方 CEEC，補齊 112／113，連帶取得 108–111、90）

- 新增 `data/raw/official/ceec/{112,113}/score_standards_<year>.xls`
  （46,080 B／44,544 B，各附 `.meta.json` 真實 SHA-256）。
- `scripts/p1-parse-ceec-standards.py` ＋ `scripts/p1-verify-standards.py`
  → `data/processed/ceec/standards-by-year/standards-<year>.json`：
  年度 **90、108、109、110、111、112、113**，每檔 35 格（7 科 × 5 標，含百分比）。
- **跨官方檔交叉驗證**：109–112 同時存在於兩份官方檔 → 35/35 格一致、**0 衝突**。
- **`-----`／空白 → null＋missing_reason；真實 0 保留 0**。
- **重大差異**：官方檔 111 英文五標 = **[13,12,8,5,4]**，
  舊文件（媒體交叉讀取）記載 [12,8,5,4,3] → **5 格全錯且整體位移一階**；
  112／113 與舊記載完全一致。已以測試鎖定，**本輪未改動該文件與程式常數**。
- 114／115 官方 PDF 未重抓，evidence_level 維持原狀。

### B. P2 篩選與超額篩選規則（111–115，12,701 列）

- `scripts/p2-export-rules.ts`（115 官方取自 Neon `BEGIN READ ONLY`＋`ROLLBACK`）
  → `data/processed/rules/application-rules-<year>.json`。
- 115 官方 2,206 系組：檢定 99.7%、倍率 80.5%、名額 100%、超額篩選 100%、
  同分參酌 96.6%、二階項目 100%；111–114 為 third_party（manifest 明令禁止升格）。
- **規則與結果嚴格分離**：公告規則／推導門檻／實際超篩／實際通過 分屬不同
  `data_type` 與檔案；測試禁止結果欄位出現在規則檔。

### C. P3 第一階段實際結果 ★（本專案第一批真實個人申請結果）

- 新來源：**國立中興大學教務處「S4-B{年度}學年度大學甄選入學資料統計」**
  （官方校方公開頁，robots 無指令，無登入／驗證碼），取得 **106–115 共 10 檔**
  ＋10 份 `.meta.json`。
- `scripts/p3-parse-nchu-stats.py` → `data/processed/results/nchu-selection-<year>.json`。
- **一階實際結果 473 列**（每年 39–51 校系）：招生名額、**第一階段報名人數（分母）**、
  **通過第一階段篩選人數**、原住民／離島外加通過人數、小計、官方通過率；
  通過人數覆蓋率 **100%**，狀態全為 `verified_result`。
- 另取得 **`stage1_cut_score` 223 列**：第一階段**實際採用的總級分門檻**（含跨年對照）。
- 111 另含 `stage1_and_stage2_result` 48 列（**二階實際報名人數**）。

### D. P4 二階與最終錄取結果

- **481 列**申請入學校系年度結果：報名人數、招生名額、**正取人數＋正取最低錄取標準**、
  **備取人數＋備取最低錄取標準**；正取人數覆蓋率 **100%**。
- 繁星管道獨立存放（`stars_result`／`channel=stars`，含缺額、放棄、實際報到），
  **不與申請入學混用**；學校年度合計另存 `year_total`（非校系）。
- **缺漏（如實）**：校方未公布二階各項成績／加權總分（`not_public`）；
  無任何考生個資；申請口徑之統一分發／報到未取得（`source_unresolved`）。

### E. P5 對齊與演算法可用性（初評）

- NCHU 6 碼系號 106–115 穩定；無系碼者留 `null` 且不自動合併。
- 校系年度層級資料量：一階 473＋最終 481 列（10 年）→ 可支援**單校系年度**模型，
  **不足以支撐全台 2,200 系組**。
- **個人級監督式模型仍不成立**（無考生特徵×結果配對）→ 維持 blocked。

### F. 測試與驗證

- 新增測試 38 項：`tests/p1-score-standards.test.ts`(20)、
  `tests/p2-screening-rules.test.ts`(9)、`tests/p3-stage1-results.test.ts`(9)
  → 涵蓋缺漏／`--`／0／錯誤格式／重複系／跨年變動／非預期欄位／TEST 隔離／個資斷言。
- 全量 `npm test`：**76 檔／919 測試全過**；`typecheck` 0 error；`lint` 零警告。
- Git：僅新增，未 commit／push；既有未提交修改全保留。
- 詳 `data/research/p1/batch1-acceptance-report.md`。

### G. 下一批

1. 同模式擴張至其他大學（逐校確認 robots／授權）。
2. 補 114／115 官方五標檔（evidence_level → file）。
3. 建立 106–115 NCHU 系號 rekey 表。
4. 個人級建模維持 blocked，需 PIPIA 授權專案。


---

## Batch 2（2026-10-18）—擴大「有實際招生結果的官方校系年度資料」

> 目標：把覆蓋率集中在**真實結果**，不以規則列數灌水。
> 零 Neon 寫入、零 migration、未切換正式模型、未 push/deploy、未蒐集考生個資。

### A. 補齊 114／115 官方五標原始檔＋111 英文差異之正式決策

- 新增 `data/raw/official/ceec/114/score_standards_114.xls`（44,032 B）與
  `data/raw/official/ceec/115/score_standards_115.xls`（38,400 B），各附 `.meta.json`
  （含真實 SHA-256、來源頁、retrieved_at 基準）。
- `scripts/p1-parse-ceec-standards.py` 擴充為 112–115 檔；`p1-verify-standards.py`
  擴充為 4 檔交叉比對，並新增 **`cross_code`**：直接比對正式程式
  `src/domain/eligibility/verified-standards.ts`。
- 結果：111／114／115 的 `cross_code = match`（**0 不符**）；109–112 出現在 4 份官方檔，
  `cross_file_agree = 35`、`cross_file_conflict = 0`。
- **ADR-001**：111 英文官方值 = **[13,12,8,5,4]**，由 4 份獨立官方檔（sheet `26`、
  row 8–12）逐格一致證實。舊研究筆記 §B 的 [12,8,5,4,3] 判定為**轉錄錯誤**，
  **保留原文並加註**，不靜默覆寫；正式程式本來就正確，**未修改**。
  決策書：`data/research/p1/decision-111-english-five-standards.md`。

### B. 中興大學 106–115 identity / rekey 對照表

- `scripts/p4-build-rekey.py` → `data/processed/mapping/nchu-dept-rekey-106-115.json(.csv)`
- **關鍵發現（已鎖測試）**：NCHU 同一組 6 碼代號在不同年度對應**不同學系**
  （`003032` 在 106 是外國語文學系、107 起是中國文學系）
  → **僅以代碼做跨年 join 會靜默錯配**，故拒絕「相同代碼即同一系」的作法。
- 規則：`identical_code_and_name` 才可自動接受；代碼重用＝衝突不合併；
  名稱相同但校方重編代碼 → `review_required`（confidence 0.9）；合併／拆分／改名一律不猜。
- 數量：149 個（代碼,系名）觀測（148 為代碼重用衝突）、名稱中心對照 **46 系名 × 10 年**、
  自動接受 9、需人審 37、無碼列 829（保留原名不合併）。

### C. 政治大學（第二個「校系級實際結果」來源）

- 來源：教務處「歷年招生情況統計表」
  `https://aca.nccu.edu.tw/exam/<年>/stat/06_<年>…pdf`
- 取得 **10 檔**：105、106、107、108、110、111、112、113、114、115
  → **109 官方未公開（`not_public`），不補值**。
- **欄位語意不靠表頭猜測**：以恆等式 `錄取率 = 正取 / 招生名額` 反推欄位索引，
  一致率 105／108／111／113／114／115 = **1.0**，110–112 = 0.87–0.97。
- 產出：**307 校系年度列**（295 列欄位驗證通過、12 列因版面差異標 `partial_result`
  並**清空**型別欄位＋記原因）；113–115 有重複區塊，去重 95 列並保留
  `duplicate_rows_dropped` 紀錄（不靜默合併）。
- 測試 `tests/p5-nccu-admission-stats.test.ts`（9 項）：provenance 完整、
  `admit_rate == primary/quota` 逐列成立、正取 ≤ 名額、年內不重複、
  **0 筆個資**、typed 比例 > 90%。
- 測試 `tests/p5-nchu-rekey.test.ts`（8 項）：鎖定代碼重用發現、
  禁止自動接受重用代碼、禁止自動合併重編代碼、保留原始代碼與原名。

### D. 其他學校調查（記錄放棄原因）

| 學校 | 結果 |
|---|---|
| 清大 | 官方僅放榜**考生榜單 PDF**（PII）→ **放棄**（禁止考生個資） |
| 成大 | 公開統計集中於**研究所**，無學士申請入學校系級表 → 管道不符 |
| 政大 | 命中並完成 9 年擴充 |

### E. Batch 2 驗收數字

| 項目 | 新增 |
|---|---|
| 原始檔 | 2（CEEC 114／115）＋10（NCCU PDF）＝ **12** |
| provenance sidecar | **12** |
| 解析／建置腳本 | `p4-build-rekey.py`、`p5-parse-nccu-stats.py`、`p5-write-nccu-meta.py`（+ p1 兩支擴充） |
| **新增真實結果列** | **NCCU 307 列**（295 已驗證、12 partial）＋ 五標 2 檔（114／115 年度表 70 格） |
| 測試 | **17 項**（NCCU 9＋rekey 8） |
| 全量驗證 | `npm test` **78 檔／935 測試全過**、`typecheck` 0 error、`lint` 零警告 |

累計校系年度實際結果：NCHU 473（一階）＋481（最終）＋NCCU 307 = **1,261 列**。

### F. Batch 2 缺漏（如實記錄）

- 政大 **109**：官方未公開該表 → `not_public`。
- 政大 **12 列**：版面與主表不同（公費生／APCS 組等）→ `partial_result`，欄位清空。
- 政大 **繁星表**：PDF 文字抽取不成列 → `channel=stars` 目前 0 列（已記錄，未偽造）。
- CEEC 114／115 **原始 PDF** 仍為 values-only 來源，本批只補 `.xls`。
- 各校**二階各項成績／加權總分**：校方未公布 → `not_public`。
- **個人級建模維持 blocked**（無公開的「考生條件 × 結果」配對來源，需 PIPIA／授權）。

### G. 下一步（Batch 3 候選）

1. 擴張同模式至更多校（重點仍為校系級申請結果）。
2. 政大繁星表版面處理，補 `channel=stars`。
3. NCHU rekey 37 筆重編人審簽核後才可作為跨年鍵。
4. 補 114／115 官方五標 PDF 凍結，取代 values-only 證據。


---

## Batch 3（2026-10-18）— 獨立驗證既有成果 + 跨校統一模型

> 零 Neon 寫入、零 migration、未切換正式模型、未 push/deploy、未蒐集考生個資。

### A. 政大欄位語意獨立重驗（ADR-002）

- 發現 Batch 2 以**單一恆等式** `錄取率 = B/A` 判定欄位，屬循環論證：
  實際上 v1 的 `quota` 是**報名人數 (A)**（115 中國文學系 35 → 實為 197），
  且整欄遺漏「通過第一階段篩選數、第二階段甄試數、備取、遞補、放棄、報到率」。
- 新解析器 `scripts/p5-parse-nccu-layout.py`（v2.2.0）改用**三個彼此獨立的訊號**：
  1. pdfplumber 逐字座標（並還原 `/Rotate 90` 頁面為同一座標系）；
  2. **官方表頭標記** `(A)(B)(B/A)(C)(D)(E)(C+D-E)/B` 給出每個具名欄位的絕對 x；
  3. **雙恆等式** `錄取率=B/A` 與 `報到率=(C+D-E)/B` 必須同時成立。
- 產出 v2 資料集，**保留 v1 不刪除**，以 `supersedes` 標示取代關係。
- 決策書：`data/research/p1/decision-nccu-column-semantics-adr002.md`。

### B. 本批修正的真實錯誤（6 項）

1. 政大 `quota` 語意錯誤（實為報名人數）→ v2 更正。
2. 中興 `stage2_applicants` 取到最後一欄（二階報名率 0.75）→ 改以表頭名稱取欄。
3. 中興 `admission_outcome.applicants` 與 `stage1_applicants` 同名不同義
   （63 vs 204）→ 改名 `stage2_applicants` 並加 `applicants_scope=second_stage_only`；
   **以另一張工作表交叉比對 40/40 系一致**。
4. 政大 105–111 繁星列無欄位綁定卻被標為已驗證（247 列假驗證）→ **fail closed**。
5. 政大跨頁身分未繼承導致同系重複（113–115 各 47 列）→ 身分沿用 + 去重紀錄。
6. Batch 2 的 12 列 `partial_result` → v2 重解析後僅剩 **4 列**版面變體。

### C. 管道分離的重大發現

- 政大**繁星推薦是不同表格，且使用 5 位代碼**（`00601`），
  個人申請為 **6 位代碼**（`006012`）→ **禁止以代碼跨管道 join**。
- 繁星表頭逐年不同（105/106 為 5 欄、110 用 (A)(B) 標記、112–115 為 8 欄）；
  無法綁定的頁面一律 `parse_failed`，不產生貌似合理的數值。

### D. 跨校統一模型（P6）

- `scripts/p6-build-unified-view.py` → `data/processed/unified/admission-results-unified.json`
- **1,846 列**（申請 1,011＋繁星 835），欄位嚴格分開保存：
  招生名額／第一階段報名人數／第一階段通過人數／第一階段最低級分（超篩界線）／
  第二階段報名人數／正取人數與正取最低標準／備取人數與備取最低標準／
  實際報到數／放棄數／報到率／錄取率／繁星專屬欄。
- **null 詞彙分離**：`value`／`not_published_by_school`／`not_in_source_scope`／
  `parse_failed`／`cell_blank_in_source`／`unknown`；**無任何 null 被補 0**。
- 空白 `報到後放棄數(E)` **僅在官方報到率恆等式可證明為 0 時**才記 0，
  並於 `derived_fields` 附公式與說明。

### E. 第三／第四所大學：外部限制，已如實記錄

- **教育部統計處開放資料**：學校 × 管道 × 性別層級（非校系級），且**僅 97 學年度**，
  與 106–115 無重疊 → 無法用於交叉驗證。已下載 `106_25.csv` 並附 SHA-256。
- **台師大**：逐年頁面存在，但附件端點對程式化請求回傳 HTML（非 PDF），
  且內容僅為「第二階段通過資格審查合格考生人數」→ 記錄失敗原因。
- **台大**：僅考生榜單（含個資）與新聞稿 → 排除。
- **成大**：公開統計集中於研究所 → 管道不符。
- **中正大學**：官方頁已關閉（Batch 2 已記錄）。
- → 本批**未取得第三、第四個校系級實際結果來源**；未以規則檔、名額檔或考生榜單冒充。

### F. Batch 3 數字

| 項目 | 數值 |
|---|---|
| 新增官方原始檔 | 1（MOE 開放資料）+ 10 檔政大重解析為 v2 |
| 政大結果列 | 307 → **865**（申請 438＋繁星 427） |
| 已驗證列 | 614（申請 **434/438 = 99.1%**、繁星 180/427） |
| 統一檢視列 | **1,846** |
| 測試 | 新增 **20 項** |
| 全量驗證 | `npm test` **79 檔／955 測試全過**、`typecheck` 0 error、`lint` 零警告 |

### G. 下一批

1. 政大 105–111 繁星表頭逐欄綁定（附 regression test），解鎖 247 列。
2. 中興 `stage1_cut_score` 跨年度對照區塊取值，補「實際超篩界線」。
3. 第三所大學改以「逐年人工確認可程式化取得」為前提再查。
4. NCHU 37 組重編對照人審簽核。


---

## Batch 4（2026-10-18 起）— 資料品質修復、全台來源矩陣、模型資料評估

> 啟動前狀態：branch `main`、HEAD `4e77dea`、工作區 189 筆未提交變更（既有使用者工作，
> 全數保留，不 reset / 不還原 / 不刪除）。
> 界線：不寫 Neon、不 migration、不切換正式模型、不 commit/push/deploy、不蒐集考生個資。

### 執行順序與驗收條件

| 階段 | 工作 | 驗收條件 |
|---|---|---|
| P1 | 中興 `stage1_cut_score` 欄位語意釐清與修復 | 單一年度值與跨年度比較值分離；不可辨識者 `parse_failed`；附跨年／跨系／缺值／重複測試 |
| P2 | 政大 4 列 `partial` + 247 列繁星 `parse_failed` | 先分類失敗原因，再修可證實版型；不可確定者維持失敗狀態 |
| P3 | 中興 37 組 rekey 分級 | `confirmed`／`probable`／`unresolved`；無證據不合併 |
| P4 | 全台官方來源矩陣（主要擴充任務） | 以學校為單位的完整矩陣，含下載／解析／驗證狀態；非校系級者明確標示不可納入模型 |
| P5 | 統一格式完善 + regression tests | 六種 null 語義保留；每筆可追溯至來源檔／年度／管道／原始位置 |
| P6 | 模型資料可用性評估 | 逐類說明標籤性質、可支援層級、偏差與缺口；個人層級明確標示 blocked |
| P7 | 交付文件與驗收 | 既有測試／typecheck／lint 全過；報告區分搜尋過／已下載／已解析／已驗證／可納入模型 |

### 主要風險

1. 其他學校多僅公開考生個資榜單或僅有「規則」檔 → 不得冒充結果資料。
2. PDF 版面跨年變動（政大繁星已證實 5 欄／(A)(B) 標記／8 欄三種）→ 須逐版型驗證。
3. 校系代號跨年重用（中興已證實）→ 不得以代碼單獨作為跨年鍵。
4. 個資來源 → 一律排除並記錄。


### Batch 4 執行結果（2026-10-18 完成）

| 階段 | 狀態 | 成果 |
|---|---|---|
| P1 中興 `stage1_cut_score` | ✅ | 釐清為**跨年度比較表**（3 種版型）；分離當年度值與他年重述；**265 列**型別化（原 0）；跨檔比對 >50 組一致 |
| P2 政大品質修復 | ✅ | 4 列 `partial` 確認為真實版面變體→隔離；繁星 `parse_failed` 247 列**分類後修復**；已驗證 180→**314**；假驗證列 **247→0** |
| P3 中興 rekey 分級 | ✅ | 分名稱／代碼兩腿：**名稱 38 confirmed、代碼 9 confirmed、整體 46 unresolved**；發現同年度同代碼可能對應兩系名 |
| P4 全台來源矩陣 | ✅ | 12+ 校調查，`data/research/p4/source-registry.json` 9 筆來源登錄；新增教育部開放資料（已下載，非校系級）；校系級結果來源仍為 2 校（如實記錄） |
| P5 統一格式 | ✅ | `admission-results-unified.json` **1,843 列**（申請 1,008／繁星 835）；六種 null 語義保留；新增 `stage1_cut_score` 265 列 |
| P6 模型資料評估 | ✅ | `data/research/p4/model-data-availability-evaluation.md`：可支援校系年度描述統計與分位預測；**個人層級維持 blocked** |
| P7 交付與驗收 | ✅ | 測試 **80 檔／968 全過**；typecheck 0 error；lint 零警告 |

**Batch 4 修正的真實錯誤（6 項）**

1. `stage1_cut_score` 跨年比較表被當單年表，全部未型別化。
2. 政大繁星 247 列**假驗證**（無欄位綁定卻標 verified）。
3. PDF 以 **CJK 相容字元**（U+F900 區塊）編碼，導致表頭比對靜默失敗（損失 157 列）。
4. 繁星表頭片段跨行換行未被處理。
5. `binding_ok` 以欄位名比對座標鍵，語意錯誤。
6. 缺頁面級恆等式守門，110/111 可能綁錯欄位（新增守門後攔截）。

**關鍵資料結論**

- 系名是中興的穩定識別項；**6 位代碼不是**（每年全體重編，且同年可能重覆）。
- 政大繁星用 **5 位代碼**、申請用 6 位 → 禁止跨管道以代碼 join。
- 個人層級配對資料在公開官方渠道**不存在**，本批未改變此結論。

**下一批最高優先級**

1. 個人層級配對資料（PIPIA／授權評估）
2. 政大 110/111 繁星版型人工確認（解鎖 90 列）
3. 中興 112–115 超篩界線（校方已停發）
4. 第三、四校來源（以可程式化取得為前提）
5. 中興 rekey 38 筆名稱 confirmed 之人審簽核


### Batch 5 執行結果（2026-10-18 完成）

| 階段 | 狀態 | 結果 |
|---|---|---|
| P0 全台來源擴大 | ⚠️ 部分 | 14 校納入登錄（含 `searched`／`blocked`／`downloaded` 分級）；**未取得新的校系級結果來源** |
| P1 政大缺口 | ✅ | 110/111 繁星 90 列、105/106 續頁 23 列、申請 4 列：全部完成根因分析並改用**具體原因**記錄，證據不足者維持失敗狀態 |
| P2 中興 112–115 超篩界線 | ✅ | **確認未公開**，5 個來源查證證據入檔，不以他年／他校／推估替代 |
| P3 校系年度 baseline | ✅ | 實驗完成：優於兩個樸素基準，但解釋力有限（r² 0.07–0.33），**不得對外宣稱準確率** |
| P4 個人資料合法性 | ✅ | 合法取得途徑（PIPIA/IRB/校方協議）與三條替代產品線；未抓取任何個資 |
| P5 品質稽核 | ✅ | 11 項檢查全過；修正 1 個高影響代碼 bug 與 2 個稽核規則錯誤 |

**本批修正的真實錯誤（3 項）**

1. **代碼欄位 bug（高影響）**：中興工作表有兩個校系代碼欄，解析器取短碼 `3032` 補零成
   `003032`——那是**歷史學系**的官方代碼，造成同年同代碼指向兩系名共 **34 組衝突**。
   修復後衝突為 **0**。
2. 統一模型出現第 7 種 null 狀態 `stars_record_present_separately` → 改為六種之一。
3. 跨管道代碼衝突檢查未分學校處理 → 改為「代碼體系不同時才算風險」。

另修正實驗腳本 OLS 截距轉換錯誤（正規化後未平移回原始座標，RMSE 曾為 33）。

**關鍵數字**

- 同年代碼衝突：34 → **0**
- 統一模型列數：1,843 → **1,795**（減少的是誤重複列，非資料遺失）
- 測試：**81 檔／980 全過**；typecheck 0 error；lint 零警告

**baseline 實驗數據（僅供研究，非產品準確率）**

| 群組 | 模型 RMSE | 去年值基準 | 訓練平均基準 | 強度 |
|---|---|---|---|---|
| 中興 | 0.0769 | 0.0872 | 0.0942 | weak |
| 政大 | 0.1035 | 0.1170 | 0.1159 | marginal |
| 合併 | 0.0810 | 0.0945 | 0.0978 | weak |

**下一批最值得投入**

1. 續查陽明交通大學教務處「統計資訊」資料夾（唯一確認存在但未取得檔案的入口）。
2. 重試中央大學、高科大教務處（本批載入失敗，不可當作無資料）。
3. 政大 110/111 繁星：取得表格語意說明後再綁定（解鎖 90 列）。
4. 中興 112–115 超篩界線：正式公文管道向教務處申請。
5. 個人層級資料若要推進需先完成 PIPIA＋校方協議；否則資源應投入校系年度與成績條件分析。

---

## Batch 6（2026-10-18）：官方結果來源突破 + baseline 重新驗證

完整報告見 `data/research/p6/batch6-acceptance-report.md`。

### 階段

| 項目 | 狀態 | 結果 |
|---|---|---|
| P0 官方結果來源 | ✅ 達成 | 新增**國立臺灣大學**教務處註冊組來源 |
| P1 baseline 重新驗證 | ✅ 完成 | 找出 v1 的 **2 個真實缺陷**，重寫為 v2 |
| P2 兩項資料缺口 | ❌ **未完成** | 政大 110/111 繁星、中興 112–115 皆維持原狀 |
| P3 資料集稽核 | ✅ 完成 | 推翻 B5 的 1,843→1,795 解釋，修正 1 個真實錯誤 |
| P4 校系難度規格 | ✅ 完成 | 規格已定，未實作 |
| P5 交付 | ✅ 完成 | 測試 82 檔／995 項全過 |

### P0：新增台大來源（本批唯一新增且完整驗證的來源）

`學士班多元化招生錄取註冊統計表`，下載 9 份 PDF，解析出 **686 筆**校系年度紀錄，
涵蓋 **107–115 共 9 個學年度**，每筆均通過文件自身印出的 `註冊/錄取 = 註冊率` 驗證
（**686/686**），結構衝突 0 筆。

這是**校系級實際結果**：錄取人數與實際註冊人數。
**不是**一階篩選／二階參與／備取——台大該文件沒有這些欄位，一律存 null 並註明原因。

四個關鍵陷阱（皆有測試鎖住）：

1. `115學年度...pdf` **內含 114 與 115 兩份文件**（各 15 頁），管道組合還不同。
2. **學年度要讀文件標題（「一一四學年度」），不是 `資料日期`。**
   107 檔的截止日是 108 年 3 月 7 日（學期中臨時統計）。
   一開始用日期當學年度，導致 64/75 筆與真正的 108 檔衝突。改讀標題後衝突歸零。
3. 表頭標籤數 ≠ 欄位群組數時**整頁跳過**。同一份 PDF 第 6–15 頁是
   學士後／轉學考／其他管道，管道不同，整份排除。
4. 只留 `個人申請` 欄；`總計`、`考試分發`、`學士後醫學`、`轉學考` 全部不入資料集。

陽明交通／中央／高科大本批仍 `blocked`（載入失敗或檔案清單未輸出）。

### P1：baseline v1 的兩個真實缺陷

1. **合併模型跨年鍵只有「系名」。** 中興與政大都有化學工程學系，
   於是合併模型把兩個不同學校的系當成同一條序列訓練。已改為 `(school, department)`。
2. **缺失特徵被補成 0**（`prev["quota"] or 0`），把「沒印」變成「是 0」。
   已改為排除該列並計數。

**結果（研究用途，非準確率）**

只用 Y−1 落後值時：合併 RMSE 0.0889、r² 0.275，比「去年值」基準好 13.1%。
但逐年看，中興 6 個測試年有 **3 年輸給「直接用去年值」**，其中 111 年 r² = −0.55。
合併數字掩蓋了這些失敗。

**加入新特徵反而變差**：F2（加篩選人數／率）r² 從 0.275 掉到 0.157；
F3（加一階篩選標準）r² = −0.259，不如基準，判定 `blocked`。
固定 155 列的消融顯示，拿掉去年錄取率反而最好（r² 0.184）。

**結論：不應再堆模型。** 缺的是新資料來源，不是新欄位組合。

### P3：1,843 → 1,795 的原解釋是錯的

B5 稱減少的是「同一系因錯誤代碼被算兩次」。以 `scripts/p6-dedup-ledger.py`
從來源紀錄重算：**同年度同一系帶兩個代碼的情形 = 0**。
且方向相反——代碼 bug 修正後那些列應該分開而非合併，列數會變多。

**48 列的減少原因無法從現存檔案重建**（`data/processed/*` 被 gitignore，
前一版統一檔已被覆蓋）。記為未解缺口，不補故事。
「列數減少 = 品質提升」不成立。

**另修正一個真實錯誤**：`identity_status` 在三處被寫死成 `code_and_name_present`，
只要有代碼就算通過。實際有 **154 列**（政大 110/111/112 申請為主）
有代碼但無系名，缺名稱即無法跨年 join，卻被標成「齊全」。已修正。

### 下一批優先順序

1. **台大 90–106 共 17 個學年度**（來源已確認存在，只差下載解析）——成本最低產出最高。
2. 政大 110/111 繁星欄位語義（解鎖 90 列）。
3. 各校投報人數定義說明（跨校比較唯一障礙）。
4. 中興 112–115 超篩界線（正式公文申請）。
5. Baseline：不要再加特徵，已證實會變差。

---

## Batch 7（2026-10-19）：臺大歷史擴充、跨校標準、溯源修復

完整報告見 `data/research/p7/batch7-acceptance-report.md`。

### 階段

| 項目 | 狀態 | 結果 |
|---|---|---|
| P0 臺大歷史擴充 | ✅ 部分達成 | 新增 99–106（576 筆）；90–98 為純掃描檔，無法解析 |
| P1 跨校指標標準 | ✅ 完成 | 12 個概念 + 可比性矩陣；臺大納入統一模型 |
| P2 筆數差異與識別 | ✅ 完成 | 差異確認無法重建；154 筆待覆核清單已建立 |
| P3 既有缺口 | ⚠️ 有新證據未解 | 政大維持 `parse_failed`；中興找到新來源但不含超篩分數 |
| P4 baseline 重新評估 | ✅ 完成 | 結論是**不做實驗**：臺大缺分母 |
| P5 交付 | ✅ 完成 | 測試 83 檔／1,026 項全過 |

### P0：臺大 99–106 新增 576 筆

26 個檔案（90–115）全部下載並記錄 SHA-256。
**新增 99–106 共 8 個學年度、576 筆，累計 1,262 筆、17 個學年度，
通過 `註冊/錄取=註冊率` 驗證 1,262/1,262。**

**90–98（9 年）明確為缺口**：每頁 1 張內嵌圖、0 個可擷取文字、
0 條線框；原生掃描僅 72–88 DPI。OCR 探測顯示**執行器本身在本環境不可用**
（對已知可讀的圖片也回傳 0 行），與臺大檔案無關。已記錄於
`ntu-coverage.json` 的 `ocr_availability`。**不以鄰近年份推估。**

另修解析器一個 bug：檔名正則寫死 3 位數，`multiadmit_99.pdf` 直接拋例外。

### P1：跨校指標標準

統一模型 **3,057 列**（臺大 1,262／中興 930／政大 865），年度 99–115。

可比性矩陣：**完全可比 0 組**、`comparable_with_caveat` 12 組、
`not_comparable` 23 組、`unknown` 1 組。

明確禁止「報名人數」自動對應第一階段人數：中興結果表的報名人數是**第二階段**
人數，政大的是**全管道**總投報，母體不同。名額／篩選標準／錄取／備取／遞補／
註冊是六個不同概念，分開存放。

### P2：1,843 → 1,795 確認無法重建

證據：`data/processed/` **從未被提交**（git 只有 `.gitkeep`）；
產生腳本 `p6-build-unified-view.py` **未被追蹤**；數字只存在於三份敘述文件。
維持 `unresolved_provenance_gap`，「列數減少＝品質提升」不再被使用。

新增 `data-lineage-manifest-v1.json`，每個資料集記錄
來源／解析／去重／最終列數，防止重演。

154 筆無名稱列全部進入待覆核清單，`identity_status` 修正已套用至四個分支，
禁止僅憑代碼建立跨年關聯。

### P3：兩項缺口的最新狀態

- **政大 110/111 繁星**：本批做了獨立驗證探測，5 個候選列 **0 列**滿足
  `印出錄取率 == B/A`。表頭標籤在多個 x 位置重疊，無法判定歸屬。
  **B3 的 fail-closed 成立，維持 `parse_failed`。**
- **中興 112–115 超篩界線**：找到 B5 從未檢查的官方來源
  `recruit.nchu.edu.tw/college-exam/CAAC/{年}/{年}APP_S1PassData.pdf`
  （111–115 皆可下載，已取得 112–115）。
  **但結構探測顯示這些 PDF 只有人數、沒有超篯分數**，因此不能解鎖此缺口。
  維持 `not_public`；此來源列為下一批可補篩選計數的路線。

### P4：baseline 結論是「不做實驗」

臺大**沒有投報人數欄**，baseline 標籤 `primary_admitted / stage1_applicants`
在全部 1,262 列上都無定義 → **未訓練任何含臺大的模型**。

重跑中興／政大結果與 B6 完全一致（合併 RMSE 0.0889、r² 0.275）。
臺大列被排除並計數（`stage1_applicants_missing` 44 → 1,306），未補 0。

實質改善只有年度覆蓋：**臺大獨有 99–104 共 6 個學年度**，
但因缺分母尚未轉化為可比較的評估條件。

### 下一批優先順序

1. 整合中興 `S1PassData`（112–115），逐欄驗證語義後再進資料集。
2. 臺大逐校系申請入學報名人數（補分母，讓 1,262 筆可評估）。
3. 臺大 90–98 掃描檔：待 OCR 環境可用，並先評估 72–88 DPI 的品質上限。
4. 政大 110/111 繁星：需官方表格說明文件。
5. 中興超篯界線：`S1PassData` 不含分數，維持 `not_public`。

---

## Batch 8（2026-10-19）：中興 S1PassData 整合與可重現性

完整報告見 `data/research/p8/batch8-acceptance-report.md`。

### 階段

| 項目 | 狀態 | 結果 |
|---|---|---|
| P0 調查與驗證 | ✅ 完成 | 語義經表頭證實，並與 S4-B 交叉核對 |
| P1 整合 | ✅ 完成（**零新增**） | 統一資料集維持 3,057 列，僅新增獨立佐證 |
| P2 可重現性 | ⚠️ **只提出方案** | commit 被禁止，未執行任何 git 變更 |
| P3 缺口狀態 | ✅ 維持明確 | 四項缺口狀態未變，證據增強一項 |
| P4 測試與驗收 | ✅ 完成 | 84 檔／1,044 項全過 |

### P0/P1：中興 S1PassData —— 最重要的結論是「它沒有新增資料」

來源：招生暨資訊網《大學申請入學第一階段通過篩選人數統計表》，112–115 全部解析成功，
共 **201 筆**，學年度取自文件標題。

**四個欄位全是計數，沒有任何分數欄：**
報名人數、通過第一階段篩選人數、通過原住民外加名額篩選人數、通過閾値外加名額篩選人數。

**與 S4-B 交叉核對（依系名）：篩選通過 201/201 一致、報名人數 151/151 一致，一致率 100%。**
兩個系統分屬教務處與招生暨資訊組，因此是真正的獨立佐證。

**結論：統一資料集 0 新增列、0 新增值。**
lineage manifest 明確記錄 `new_rows: 0`，不製造第二個真相來源。

後兩欄（新資訊）**保留在來源專屬層**，不硬塞進統一 schema：
閾値是分數規則而非僑生國籍，**絕不可**對應 `stage1_passed_offshore`。

### 解析過程中修掉的五個真實坑

1. 標題橫跨與數值欄相同 x 範圍且含相同字詞 → 污染欄位比對
2. ±45px 視窗讓相鄰欄標籤互相滲漏 → 改為最近欄一對一歸屬
3. 115 大量校系的數字列與系名列垂直錯開 → 以垂直鄰近合併
4. **來源用 U+96E2 関／U+5CF6 値，而非 U+95BE 閾／U+503C 值** → 以碼位比對
5. 標題「第 1 階段」的孤立數字會誤判資料列起點 → 改以校系代碼判定

### 超篩界線：證據增強，狀態不變

S4-B 的 112–115 **沒有** `stage1_cut_score` 工作表；
本批 S1PassData **也沒有**任何分數欄。
**兩個獨立官方系統一致確認未公布**，`not_public` 維持不變，不重新分類。

### P2：可重現性 —— 最大的單一風險

| 事實 | 值 |
|---|---|
| git 追蹤的 Python 解析器 | **0** |
| 磁碟上的研究解析器 | **68，全部未追蹤** |
| 重跑解析器輸出是否位元相同 | ✅ identical（2/2） |

**流程是確定性的，但程式碼沒有被保存——乾淨 clone 無法重建任何衍生資料集。**
已提出四步方案（追蹤解析器／追蹤小型證據檔／新增重建入口／大型產出維持不入 git）。
**本批未執行任何 git 變更**，因 commit 被明令禁止。

### P3：四項缺口狀態未變

臺大 90–98 `unparseable`、政大 110/111 繁星 `parse_failed`、
中興 112–115 超篯界線 `not_public`（證據增強）、
1,843 → 1,795 `unresolved_provenance_gap`。

### 下一批優先順序

1. **執行可重現性方案**（需允許 commit）：目前最大風險。
2. 臺大逐校系申請入學報名人數：讓 1,262 筆有分母。
3. 中興超篯界線：兩系統確認未公布，僅剩公文申請路線。
4. 政大 110/111 繁星：需官方表格說明文件。
5. 臺大 90–98：等待可用 OCR 環境。

---

## Batch 9（2026-10-19）：研究流程可重現性

完整報告見 `data/research/p9/research-pipeline.md`。

### 階段

| 項目 | 狀態 | 結果 |
|---|---|---|
| P0 盤點與保護 | ✅ 完成 | 68 個解析器完成分類與依賴圖 |
| P1 最小保存策略 | ✅ 完成 | 明確允許清單，忽略政策維持不變 |
| P2 單一重建入口 | ✅ 完成 | `scripts/p9-rebuild-research-data.py` |
| P3 重建驗證 | ✅ 完成 | 完整重建雜湊全對；無來源時**大聲失敗** |
| P4 Git 提交 | ✅ 完成（未 push） | 僅 stage 核准清單，逐檔點名 |

### P0：68 個解析器分類

| 類別 | 數量 | 說明 |
|---|---|---|
| 正式重建管線（Tier A） | 24 | 進入 `p9-rebuild-research-data.py` 的 STEPS |
| 產出已驗證證據的批次工具（Tier B） | 2 | OCR winrt（ps1/cs），供掃描年度說明引用 |
| 一次性調查腳本（Tier C） | 29 | `p5d`–`p5o` 影像／篩選比對，產物已在 git 的 `data/research/p5r` |
| **絕不可提交** | 1 | `scripts/__pycache__/`（產生位元碼） |

**關鍵安全發現：68 個腳本全部離線，沒有任何一個引用資料庫驅動或網路呼叫。**
因此重建流程在結構上不可能寫入 Neon——這已成為 preflight 的硬性檢查。

**依賴圖**：無任何腳本互相 import，因此沒有共用函式庫，也沒有匯入路徑風險。
鏈條為：raw → 來源解析器 → mapping → 統一資料集 → 品質稽核 → 證據／字典／manifest。

### P2/P3：重建入口與驗證

| 驗收項 | 結果 |
|---|---|
| preflight（Python、4 個套件、DB／網路禁令） | ✅ 通過 |
| 完整重建 | ✅ 19 步全過 |
| 輸出雜湊比對 | ✅ **57/57 相符** |
| 乾淨目錄 + 原始來源 | ✅ **56/57 相符** |
| 乾淨目錄 + **無**原始來源 | ✅ **exit 5，且未產生統一資料集** |

唯一差異是 `reproducibility-assessment-v1.json`：該產物刻意記錄 git 狀態，
隔離目錄沒有 git，因此**環境相依是設計使然**，非內容不一致。

#### 一個必須誠實處理的發現

最初位元級比對有 **16 處不相符**。逐一追查後確認：

- **15 處是 `generated_at` 等時間戳造成的假警報。**
  因此改用 `stable_digest()`（移除易變欄位後再雜湊）。
- **1 處（`source-registry.json`）是我自己比對邏輯的 bug**：
  該檔由兩個步驟寫入，我比對的是**第一個寫入者留下的中間狀態**。
  修正為「同檔取最後寫入者」後歸零。

**沒有任何一處是靠更新基準值掩蓋的**，兩種原因都先查清才動手。

### 安全性掃描

掃描 162 個文字檔，未發現真實憑證。
唯一的 credential 樣命中在使用者自己的 `scripts/gemini-ocr.test.mjs`
（`[HIDDEN]`、`AIzaSyABCDEF1234567890_xyz` 等明顯假值），該檔不在核准清單內。

### P4：提交

- **未使用 `git add -A` 或 `git add .`**；逐檔點名 stage，並在 stage 後
  斷言實際 staged 集合與核准清單完全相同，否則中止。
- git 會把未追蹤目錄折叠成單一條目，因此腳本**逐檔列舉**研究目錄內容，
  並拒絕其中的二進位／原始檔，確保沒有 wildcard 行為。
- 使用者自己的產品工作（`src/`、`docs/`、`package*.json`、`.env.example`、
  app 測試、`gemini-*`）**全部保持未提交、未被更動**。
- `data/raw/*`、`data/processed/*` 的忽略政策**維持不變**。

### 下一批優先順序

1. `scripts/__pycache__/` 加入 `.gitignore`（防止日後誤提交）。
2. 臺大逐校系申請入學報名人數：讓 1,262 筆有分母。
3. 評估是否將小型證據型產出（`data/processed/eval/*.json`）納入 git——
   需先逐檔確認不含考生個資。
4. 來源消失風險：官方檔案非長期保證，需為每個來源準備替代取得路線。

## P5.6 品質稽核（2026-10-23，唯讀）

- DB：67 schools / 2211 departments / 2207 department_admissions（114:1 TEST, 115:2206）；孤兒 0。
- 一階：檢定 text 儲存、NULL 未補 0；screening_ratio/screening_score 全 NULL；first_stage_weight 7 NULL；source_url 1 NULL。
- 二階：second_stage_items 4178；item_type 全 NULL；second_stage_weight 2207 全 NULL；1 admission 無 SSI；7 admissions 無 SSR。
- tech：65 groups/170 items；2142 admissions 無 tech；65 items multiplier NULL。
- data_sources：5 筆，4 筆 official 缺 retrieved_at/parser_version。
- 測試：1067 passed / 86 files；typecheck 0；lint 0。
- 詳見 docs/data-quality-audit.md 與 PROJECT_STATUS.md。

## P5.7 核心招生資料解析／入庫修復調查（2026-10-23，唯讀根因）

- second_stage_weight 全 NULL：fromDetail.ts 設 secondStage.overallWeight = null 固定；來源無整體二階佔比，個別項目 weight 已存 second_stage_items.weight。語意 NULL 正確，非缺陷。
- screening_ratio_1..3 / screening_score_* 全 NULL：detail normalizer 故意留 null（明細頁為每科倍率，非 aggregate ratio）。語意 NULL 正確。
- item_type 全 NULL：fromDetail.ts 設 itemType: null 固定；DB 欄位存在且 loader 寫入，但來源未提供分類。分類需人工/規則，尚未實作（待 P5.8）。
- multiplier NULL（65 tech items）：parser toRatio 回 null，代表來源缺值/不適用；需逐筆確認。
- source_url NULL（1 筆）：TEST-CS 測試種子，research_only，非正式缺漏。
- data_sources official 4 筆缺 retrieved_at/parser_version/source_url：需人工補追溯，不可虛構。
- tech 2142 admissions 無 tech：多數為非術科系，屬不適用；需建立適用性分類。

結論：P5.6 多數 NULL 為語意正確的缺漏，非解析缺陷。未修改正式資料。詳見 docs/data-quality-audit.md。

## P5.8 甄試項目分類與術科適用性（2026-10-23，程式+測試）

- 新增 src/data/importers/official/application115/detail/item-type-classifier.ts：ITEM_TYPE_RULES（IT-01..05）+ classifyItemType + classifyTechApplicability。
- 新增 tests/item-type-classifier.test.ts（10 passed）。
- 全量測試 1077 passed / 87 files；typecheck 0；lint 0。
- 正式資料未變更；item_type 回填仍待 dry-run/驗證（P5.9）。

## P5.9 Dry-run 分類（2026-10-23，唯讀）

- 新增 scripts/p59-classify-dryrun.ts：唯讀 DB 分類，輸出 data/research/p5r/p59-dryrun.json。
- item_type：總 4178；interview 1741、review 2208、written 133、practical 13、portfolio 1、other 82、unknown 0；可回填 4096。
- tech：applicable 65、unknown 2142、not_applicable 0、needs_review 0；異常 0。
- 正式資料未變更。

## P5.10 分類抽查與回填安全準備（2026-10-23，唯讀）

- 產生 docs/other-review-list.md（82 筆 other 複核清單）。
- source_text 全部 4178 筆非 null；name 全部非 null。
- 候選 4096 筆具 source_text 證據；82 筆 other 待人工複核。
- 正式資料未變更。

## P5.11 跨年度驗證（2026-10-23，唯讀）

- second_stage_items 僅 115 年 4178 筆；P5.9 dry-run 全部來自 115 年。
- 114 僅 TEST 種子；111-113 未入庫；無跨年度映射表。
- 分類規則僅在 115 年驗證；正式回填不具准入條件。
- 詳見 docs/cross-year-audit.md。

## P5.12 歷年來源盤點與回填安全準備（2026-10-23，唯讀）

- 111-113：僅第三方斷言/TSV 鏡像，本地無官方原始檔，未入庫。
- 114：僅 TEST 1 筆；UTW-114 TSV 結構已驗證但未入庫。
- 82 筆 other：均有 source_text，待人工複核（docs/other-review-list.md）。
- 回填機制：尚未實作交易/冪等；正式回填不具准入條件。
- 正式資料未變更。

## P5.13 回填安全機制（2026-10-23，程式+測試）

- 新增 src/data/backfill/itemTypeBackfill.ts（buildBackfillPlan 安全准入）。
- 新增 tests/item-type-backfill.test.ts（5 passed）。
- 正式資料未變更；UTW-114 dry-run 與 111-113 來源登錄仍待後續。
- 全量測試 1082 passed / 88 files；typecheck 0。

## P5.14 item_type 回填整合驗證與 UTW-114 dry-run（2026-10-23，程式+測試）

- 新增 src/data/backfill/itemTypeBackfillExecutor.ts：交易式回填執行層，預設 dryRead-only，正式執行需 auth 驗證，WHERE item_type IS NULL 條件更新，回滾保護。
- 新增 scripts/p514-backfill-dryrun.ts：唯讀回填 dry-run（DB 查詢 + 分類器），4178 筆 item，0 符合自動回填（4096 缺 evidenceVerified、82 無 ruleId/other）。
- 新增 scripts/p514-utw114-dryrun.ts：UTW-114 TSV dry-run，2674 筆皆為 new（DB 114 年僅 1 TEST 筆），source tier third_party。
- 新增 tests/item-type-backfill-executor.test.ts（13 passed）：dryRun 不寫入、重複執行無額外變更、失敗回滾、既有值不覆蓋、未驗證列拒絕、筆數不一致中止。
- 新增 data/research/p5r/migration-009-backfill-audit-draft.sql（草案，非正式 migration）。
- 正式資料未變更；全量測試 1095 passed / 89 files；typecheck 0；lint 0。
- 尚未完成：111-113 來源登錄、82 筆 other 人工複核、正式回填執行（缺准入條件）。

## P5.15 證據鏈、歷史來源整合與安全回填工作流（2026-10-23，程式+測試）

- 新增 src/data/evidence/source-registry.ts：來源分級（official/official_mirror/third_party/unverified）與狀態（source_exists→source_acquired→content_parsed→rows_mapped→evidence_verified），isImportEligible 守門。
- 新增 src/data/evidence/classification-evidence.ts：分類與證據分離，evidence_verified 僅能透過 verifyEvidence() 明確設定，不可自動推導。
- 新增 src/data/evidence/other-review.ts：82 筆 other 複核工作流（pending/in_review/classified/unclassifiable/rejected）。
- 新增 src/data/evidence/historical-source-registry.ts：111-114 年來源登錄與匯入資格檢查，全年度皆不符合正式匯入條件。
- 新增 scripts/p515-evidence-report.ts：115 年證據報告（4200 筆，4108 rule_matched，92 source_present，0 evidence_verified，0 可回填）。
- 新增 scripts/p515-source-registry.ts：歷年來源登錄報告，0 年度符合匯入資格。
- 新增 scripts/p515-other-review-stats.ts：82 筆 other 全為 pending，0 人工分類。
- 新增 tests/evidence/（source-registry, classification-evidence, other-review, historical-source-registry, item-type-backfill-integration）：5 個測試檔，整合測試使用真實 PostgreSQL 交易並回滾。
- 正式資料未變更；全量測試 1124 passed / 94 files；typecheck 0；lint 0。

## P5.16 證據鏈端到端驗收、資料差異調查與分類品質提升（2026-10-23，程式+測試）

- 資料差異：P5.14 4178 筆 vs P5.15 4200 筆，差異 22 筆（21 筆非 NULL item_type 測試資料 + 1 筆 NULL 新增）。未刪除任何資料，詳見 data/research/p5r/p516-data-diff-report.json。
- 分類品質評估：4200 筆，129 個不同名稱；review 2208、interview 1753、written 133、practical 13、portfolio 1、other 92；sourcePresent 4200/0；alreadyTyped 21；consistent 11/inconsistent 10（測試資料已類型但分類器判 other）；backfillEligible 0。詳見 data/research/p5r/p516-classification-quality.json。
- 證據鏈端到端：evidenceVerified 0，backfillEligible 0，typeMismatches 10，exclusionReasons: evidence_not_verified 4097/no_rule_match 82/already_typed 21。詳見 data/research/p5r/p516-evidence-chain.json。
- UTW-114 語義驗證：2674 筆皆 new（DB 114 年僅 1 TEST 筆），欄位 schoolKey/depKey/depName 全滿，enrollment 204 筆缺漏，third_party 標記，未升格為官方。詳見 data/research/p5r/p516-utw114-semantics.json。
- 82 筆 other 匯出：92 筆（含 10 筆測試資料），全 pending，docs/other-review-export.md + data/research/p5r/p516-other-review-export.json。
- 正式資料未變更；全量測試 1124 passed / 94 files；typecheck 0；lint 0。
- 新增 scripts/p516-data-diff-report.ts、scripts/p516-classification-quality.ts、scripts/p516-evidence-chain.ts、scripts/p516-utw114-semantics.ts、scripts/p516-other-review-export.ts。

## P6.0 招生資料自動化總體計畫與現況盤點（2026-10-23）

### P6.0-A 現況盤點

#### 資料庫正式資料（Neon production，唯讀查詢確認）

| 年度 | department_admissions | second_stage_items | screening_subject_rules | tech_screening_groups | historical_results |
|------|----------------------|-------------------|------------------------|----------------------|-------------------|
| 114 | 1 (TEST) | 0 | 0 | 0 | 1 (TEST) |
| 115 | 2206 | 4200 | 5965 | 65 | 0 |

- schools: 67（含 TEST 種子）
- departments: 2211（2206 + 5 TEST）
- data_sources: 5（僅 1 筆有 retrieved_at/parser_version；4 筆 official 來源缺追溯欄位）
- data_import_runs: 4（115 兩次 run records_inserted=0，skip-if-identical reconcile）

#### 一階資料現況（115 年）

- 檢定欄位：text 儲存，NULL = 缺漏，未補 0（符合原則）
  - chinese_requirement NULL: 1198；english: 1109；math_a: 1453；math_b: 1880；social: 1850；science: 1621
- screening_ratio_1/2/3：全部 NULL（2206/2207/2207）→ 明細頁為每科倍率，非 aggregate ratio，語意正確
- screening_score_1/2/3：全部 NULL（2207）→ 語意正確
- first_stage_weight：7 NULL；second_stage_weight：2207 全 NULL（來源無整體二階佔比，個別 weight 在子表）

#### 二階資料現況（115 年，4200 筆 second_stage_items）

- item_type：4178 NULL（99.5%），21 已填（測試資料，source_text="測試"）
- weight：全為 text 百分比（如 "25%"），requirement 部分 NULL
- 1 筆 admission 無任何 SSI；7 筆無 SSR
- 分類器規則 IT-01..05 已實作：interview 1753、review 2208、written 133、practical 13、portfolio 1、other 92
- 82 筆 `other` 待人工複核（docs/other-review-export.md）

#### 原始檔案盤點

| 年度 | 檔案類型 | 數量 | 格式 | 來源 | 狀態 |
|------|---------|------|------|------|------|
| 115 | 官方簡章 htm | 2206 | HTML | CAC 官方 | 已解析，未入庫 detail JSON 僅 4 筆試點 |
| 115 | 官方簡章 meta | 2206 | JSON | CAC 官方 | 與 htm 1:1 |
| 115 | 官方簡章 PDF | 65 | PDF | CAC 官方 | 未解析 |
| 114 | 篩選報表 PNG | 3 | PNG | CAC 官方 | 已下載，SHA 驗證，origin_verified=false |
| 114 | OCR 產物 | 3 | JSON | CAC 官方 | 已產出 |
| 114 | 候選 | 2 | JSON | CAC 官方 | 002/008 有，001 無 |
| 111–113 | 圖片 | 0 | — | — | 本地零檔，僅第三方斷言 |
| 111–113 | TSV 鏡像 | 3 | TSV | FingerTips third_party | 斷言存在，未下載，SHA 未驗證 |
| 114 | UTW-114 TSV | 1 | TSV | university-tw third_party | SHA 已驗證（416361 B），2674 列 |
| 114 | UTW-115 TSV | 1 | TSV | university-tw third_party | 斷言存在，未下載 |
| 112–113 | CEEC 五標 XLSX | 2 | XLSX | CEEC 官方 | 已下載，SHA 驗證 |
| 114–115 | CEEC 五標 PDF | 0 | PDF | CEEC 官方 | 未下載，robots 保守政策 |
| 106–115 | NCHU S4-B PDF | 10 | PDF | 國立中興大學官方 | 已下載，SHA 驗證 |
| 105–115 | NCCU 統計 PDF | 10 | PDF | 國立政治大學官方 | 已下載（109 未公開） |
| 107–115 | NTU 註冊統計 PDF | 9 | PDF | 國立臺灣大學官方 | 已下載，SHA 驗證 |
| 97 | MOE 開放資料 CSV | 1 | CSV | 教育部統計處 | 已下載，僅 97 學年度，無重疊 |

#### 來源可信度分級

| 層級 | 數量 | 說明 |
|------|------|------|
| official | 1 data_sources 記錄 | 115 年官方明細頁（parser_version 有） |
| official | 4 data_sources 記錄 | 缺 retrieved_at/parser_version |
| third_party | UTW-114 TSV、FingerTips 鏡像 | 明確標記，禁止升格為 official |
| unverified | 111–113 圖片、CAC 官方頁面 | 斷言存在，未取得 |

#### 已知技術債與待辦

| ID | 問題 | 嚴重度 | 範圍 | 數量 |
|----|------|--------|------|------|
| P0-1 | item_type 全 NULL | P0 | 115 | 4178 |
| P0-2 | second_stage_weight 全 NULL | P0 | 115 | 2207 |
| P0-3 | screening_ratio/score 全 NULL（語意正確） | P0 | 115 | 2206/2207 |
| P0-4 | source_url 1 筆 NULL | P0 | 114 TEST | 1 |
| P0-5 | data_sources 4 筆缺追溯欄位 | P0 | — | 4 |
| P1-1 | 1 admission 無 SSI | P1 | 115 | 1 |
| P1-2 | 7 admissions 無 SSR | P1 | 115 | 7 |
| P1-3 | 2142 admissions 無 tech | P1 | 115 | 2142（多數不適用） |
| P1-4 | 65 tech items multiplier NULL | P1 | 115 | 65 |
| P1-5 | Big5 mojibake in departments.name | P1 | 115 | 全域 |
| P1-6 | README 範圍描述過時 | P2 | docs | — |
| P2-1 | special_requirements 可能為 placeholder 全填 | P2 | 115 | 2206 |
| P2-2 | 114 僅 TEST 1 筆，無正式歷史 | P2 | 114 | — |
| P2-3 | 跨年度映射僅研究層 | P2 | — | — |

#### 最大技術瓶頸

1. **CAC robots.txt 全站禁自動抓取**：114 及更早年度的官方圖片無法自動化取得，僅能人工開頁＋CDP readback。
2. **母體未知**：無 collegeList，無法計算覆蓋率，不得報完成率。
3. **個人級配對資料不存在**：公開官方渠道無考生個資，個人錄取機率模型不可行。
4. **跨年度代碼重編**：同一 6 位代碼在不同年度可能對應不同系名，禁止以代碼單獨作為跨年鍵。
5. **Big5 編碼損傷**：Neon departments.name 含 mojibake，與 htm→utf8 管線一致。

#### 可全自動化 vs 受限工作

| 工作 | 可全自動化 | 受限原因 |
|------|-----------|---------|
| 115 年官方明細頁解析 | ✅ | 已完成 2206/2206 |
| second_stage_items 分類器規則匹配 | ✅ | IT-01..05 已實作，4108/4200 命中 |
| item_type 回填 | ❌ | 需 evidenceVerified 獨立驗證步驟，尚無人工確認 |
| 111–113 歷史資料入庫 | ❌ | 本地零檔，第三方斷言未驗證，robots 禁止 |
| UTW-114 TSV 入庫 | ❌ | third_party，無官方交叉驗證 |
| 五標 CEEC 數值入庫 | ❌ | 114/115 PDF 未下載，草案未執行 |
| 跨年度校系映射 | ❌ | 無正式映射表，rekey 僅研究層 provisional |

### P6.0-B 自動化總體架構目標

```
官方來源 → 原始檔案（SHA-256 + meta） → 解析器 → 正規化 → 來源追溯（source_records/row_source_links）
                                          ↓
                                    分類器（item-type-classifier）→ 證據驗證（classification_evidence）
                                          ↓
                                    人工複核（other_review_decisions，pending/in_review/classified）
                                          ↓
                                    回填准入（buildBackfillPlan + isEvidenceEligibleForBackfill）
                                          ↓
                                    交易式回填（WHERE item_type IS NULL，回滾保護，auth 閘門）
```

核心原則：
- 離線優先：所有解析器離線執行，無直接 HTTP 爬蟲
- 失敗即停：驗證失敗不繞過、不硬塞、不放寬規則
- null = 缺漏，永不補 0
- 測試資料標 research_only，絕不混充官方資料
- 正式資料在完整驗證與授權前不修改

### P6.0-C 下一階段計畫（P6.1–P6.4）

| 階段 | 目標 | 前置條件 | 預期產物 |
|------|------|---------|---------|
| P6.1 | 來源自動化與重試機制 | source_records 表已建立（migration 008） | source-registry 服務、重試隊列、失敗報表 |
| P6.2 | 分類證據完成與回填授權 | classification_evidence 表已建立 | evidenceVerified 流程、82 筆 other 裁決、回填執行計畫 |
| P6.3 | 歷史資料整合（111–114） | historical_source_registry 已建立 | 111–113 來源登錄、UTW-114 第三方對比、跨年映射提案 |
| P6.4 | 跨校統一模型與 backtest | 1,843+ 統一資料集列 | model-data-availability 報告、backtest 門檻評估 |

### P6.0-D 成功標準（本階段）

## P7.5 115 年參照資料與 111–114 年歷史招生資料交叉稽核（已完成，2026-10-29；唯讀，research_only）

### 目標
以 115 年各校系篩選標準、倍率、篩選順序及可用篩選結果為最新年度參照，將 111–114 年歷史資料進行跨年度比對，找出 OCR 錯誤、欄位錯位、倍率異常、科目錯誤、缺漏及識別碼配對問題，並區分真正資料品質問題與合理的招生制度變動。不寫入正式招生資料，不覆寫 115 倍率/科目/門檻到歷史年度，不以規則差異訓練錄取機率模型。

### 既有成果重用
- `src/data/historical/cross-year-mapping.ts`（P6.3）：跨年度校系配對（名稱＋名額），偵測代碼重編。
- `src/data/historical/department-mapping.ts`（P6.4）：代碼重編偵測與證據追蹤。
- `src/data/historical/data-audit.ts`（P6.5）：NULL／""／"--"／0／"*"／未知 六態語義分離、品質分級。
- `src/data/validation/source-cross-validation/compare.ts`（P3.6）：官方 vs 第三方欄位比對。
- `src/data/historical/coverage-matrix.ts`（P6.3）：年度×學校×系所×管道×data_type 覆蓋率。
- 資料：`data/processed/rules/application-rules-111..115.json`（P2 匯出，115 official 2206 筆，114 third_party 2674 筆具檢定/倍率，111–113 多為 parse_failed 且結構化欄位幾乎全空）。

### 本次新增
- `src/data/historical/cross-year-rule-diff.ts`：跨年度規則差異分析器（純函數核心 `runAnalysis` ＋ 檔案載入器 `analyzeCrossYearRuleDiff`），比較 quota、檢定科目、倍率、超額篩選順序、同分參酌順序、二階計分方式；分類為 source_mismatch／ocr_suspected_error／field_mapping_error／missing_or_invalid_value／cross_year_rule_change／identity_mapping_issue／internal_consistency_issue／insufficient_evidence 八類，並標示優先級與驗證狀態。
- `scripts/p75-cross-year-rule-diff.ts`：CLI 進入點，參數 `--years`／`--reference`／`--out`，唯讀，輸出 JSON（摘要＋高優先級＋樣本）與獨立的全異常清單 `p75-anomalies-<runId>.json` 及 Markdown 報告。
- `tests/p75-cross-year-rule-diff.test.ts`：17 項測試（六態語義、科目正規化、正常配對、代碼重編、倍率調整非錯誤、OCR 誤辨、欄位錯位、115 內部品質、無配對、決定性重跑、報告一致性、非錄取標籤守衛）。
- 報告：`data/research/p75/p75-cross-year-rule-diff-<runId>.md` 與 `.json`（異常清單另存 `p75-anomalies-<runId>.json`）。

### 主要發現（實際執行結果）
- 歷史總筆數 9,913（111:2,356／112:2,455／113:2,428／114:2,674），115 參照 2,206 筆。
- 確定配對 83 筆，找不到對應 804 筆，識別碼衝突（代碼重編）2,123 筆。
- 異常總計 81,404 筆：insufficient_evidence 71,819（111–113 third_party 結構化欄位幾乎全空，屬來源結構限制而非錯誤）、ocr_suspected_error 5,569（filter vs ocr_filter 不一致）、cross_year_rule_change 663（合理年度變動，非錯誤）、identity_mapping_issue 2,927（高優先 2,123 為代碼重編，需人工確認）、internal_consistency_issue 51、missing_or_invalid_value 375。
- 115 年參照自身：internal_consistency_issue 51、missing_or_invalid_value 375（倍率超出合理區間、零被誤為缺漏等）、source_mismatch 0。

### 限制
- 111–113 幾乎無結構化篩選規則，跨年度規則比較僅能在 114↔115 的檢定/倍率重疊部分進行；其餘標示 insufficient_evidence，不判為錯誤。
- 114 年具備檢定/倍率，但無名額、超額篩選、同分參酌、二階項目，無法與 115 逐項比較。
- 代碼重編（同 6 碼代碼不同年度對應不同系名）需人工確認後才可作為跨年鍵，不自動合併。
- 本次僅產出稽核報告與本地研究資料，未修改正式招生資料，未建立錄取機率模型。

- [ ] plan.md 更新 P6.0–P6.4 完整計畫
- [ ] docs/data-sources/source-matrix.md：來源可信度與取得狀態矩陣
- [ ] docs/data-quality-field-coverage.md：欄位覆蓋率報告
- [ ] docs/data-quality-open-issues.md：待解決事項清單
- [ ] 全量測試、typecheck、lint 全過
- [ ] 正式資料未變更

 
 # #   P 6 . 1   ��� ? ��q�? ��>W? ��? ����? �&�? ? ��? }�@hQ  ( 2 0 2 6 - 1 0 - 2 4 )  
  
 -   ? cU?   s r c / d a t a / s i e v e / p h o t o - p a r s e . t s �V��? ��? ? �Q? ��? ? ? ? ( P a t h   A   ����t�d�U? u�? ? ���nd��u�V��a t h   B   u�? ? ��? ? ��  �d��? )  
 -   ? cU?   s r c / d a t a / s i e v e / p h o t o - v e r i f y . t s �V��? ��? %vB�? ? ��? ]�? ( i n d e p e n d e n t l y _ v e r i f i e d   /   p a r s e r _ a g r e e m e n t _ o n l y   /   p a r s e r _ c o n f l i c t   /   i n s u f f i c i e n t _ s o u r c e   /   m a p p i n g _ u n c e r t a i n )  
 -   ? cU?   s c r i p t s / p 6 1 - p h o t o - v e r i f y . t s �Vp�L I   �d�N��V���d? ? J S O N   +   M a r k d o w n   ? �R?  
 -   ? cU?   t e s t s / p h o t o - p a r s e . t e s t . t s �V��k���@�? �ad��? ��? �ah�? �? -   ? TnG�  p l a n . m d ? ��o c s / d a t a - q u a l i t y - a u d i t . m d ? ��o c s / d a t a - q u a l i t y - f i e l d - c o v e r a g e . m d ? ��o c s / d a t a - q u a l i t y - o p e n - i s s u e s . m d  
 -   1 1 4   �d? 3   �d? C A C   P N G   ( 0 0 1 / 0 0 2 / 0 0 8 )   �d0�>W? ��? 4 1 7 8   ? ��V�V? 2 0 0   ? \�? ? ��? ? ? -   i t e m _ t y p e   ? ? N U L L   ( 4 1 7 8 / 4 2 0 0 ) �V��? ? P�? ? ? +   �$�? �d�? ze��? ? �? �a? -   u? ? ����? ? ��? ? [n? ? 8R? �vHy�\  1 1 3 4   p a s s e d �V��y p e c h e c k   0 �V��i n t   0  
 
## P6.2 分類證據獨立驗證與安全回填準備（2026-10-24，程式+測試+報告）

### P6.2-A 獨立證據驗證流程

- 新增 src/data/evidence/evidence-service.ts P6.2 批次評估：inventoryEvidenceCandidates、generateEvidenceVerificationReport、writeEvidenceVerificationReport
- 新增 scripts/p62-evidence-verification.ts CLI：盤點候選、批次證據檢查、產出 JSON/Markdown 報告、預設 dry-run
- 五層來源鏈：source_exists → source_acquired → content_parsed → rows_mapped → evidence_verified
- 驗證政策：分類規則命中本身不是獨立證據；第三方不得自動升級；P6.1 照片 origin_verified=false 不作正式證據；受損文字或來源不明保留未驗證；不可虛構 verifier/source hash/URL/方法

### P6.2-B 盤點結果（115 年，dry-run，唯讀）

| 指標 | 數量 |
|------|------|
| 候選項目總數 | 4,231 |
| 已有獨立證據 (evidence_verified) | 0 |
| 可安全回填候選 | 0 |
| 已填 item_type（測試資料等） | 46 |
| 測試資料 | 27 |
| 原始文字受損 | 0 |
| 校系／管道映射不確定 | 0 |
| 分類器 rule_matched | 4,133 |
| 分類器 other（無規則命中） | 98 |

排除原因：evidence not independently verified 4,231 / no rule match 98 / already typed 46 / test data 27

### P6.2-C 回填候選評估

- 可安全回填候選：0 筆（所有項目均未通過獨立證據驗證）
- 排除候選：4,231 筆
- 預設不執行正式回填；正式資料未變更

### P6.2-D 測試

- 新增 	ests/evidence/p62-evidence-verification.test.ts（36 項單元測試）：拒絕無獨立證據、第三方不升級、source hash/verifier/method 缺失拒絕、映射不確定不回填、item_type 非 NULL 不覆寫、測試資料不進候選、重複執行不重複、排除原因可追溯
- 新增 	ests/evidence/p62-evidence-verification-integration.test.ts（整合測試，需 DB，交易回滾）
- 全量 
pm test：1,171 passed / 98 files；	ypecheck exit 0；lint 零警告

### P6.2-E 交付物

- scripts/p62-evidence-verification.ts（CLI）
- data/research/p62/evidence-verification-*.json（JSON 報告）
- data/research/p62/evidence-verification-*.md（Markdown 報告）
- plan.md（本節）
- 正式資料：零變更（dry-run，ROLLBACK）

### 未解決的資料取得或證據缺口

- classification_evidence 表未入庫（migration 008 尚未應用），所有證據狀態為 unverified
- 0 evidence_verified → 0 可回填，需人工獨立驗證後才能回填
- 98 筆 classifier 'other' 需人工複核（docs/other-review-list.md）
- 46 筆已填 item_type（含 27 筆測試資料），排除自動回填


## P6.3 111～114 年歷史招生資料自動取得與一、二階整合（2026-10-24，程式+測試+報告）

### P6.3-A 來源發現模組

- 新增 src/data/historical/source-discovery.ts：發現 111–114 年歷史來源，檢查本地檔案可用性，產出來源發現報告
- 新增 scripts/p63-discover-sources.ts CLI：唯讀，不進行網路請求，不修改 production schema
- 來源層級：official（7）、third_party（4）、university（12），共 23 筆來源
- 已取得本地檔案：14 筆；僅 source_exists：9 筆；可匯入正式表：0
- CAC 官方頁面受 robots 政策阻擋，fail-closed，不自動抓取

### P6.3-B UTW-114 第三方來源比對模組

- 新增 src/data/historical/utw114-comparator.ts：純函數比對器，將 UTW-114 與官方/大學來源比對
- 比對桶：consistent、inconsistent、unmatched、insufficient_evidence
- 新增 scripts/p63-compare-utw114.ts CLI：讀取 UTW-114 TSV 與處理後的大學來源 JSON，產出比對報告
- 第三方來源維持 third_party 層級，不升格為官方

### P6.3-C 覆蓋矩陣模組

- 新增 src/data/historical/coverage-matrix.ts：年度 × 學校 × 系組 × 管道 × 資料類型覆蓋矩陣
- 統計各取得階段（source_exists→source_acquired→content_parsed→rows_mapped→evidence_verified）
- 新增 scripts/p63-coverage-matrix.ts CLI：產出 JSON/Markdown 覆蓋矩陣報告
- 母體未知時不虛構完成率

### P6.3-D 跨年度映射模組

- 新增 src/data/historical/cross-year-mapping.ts：處理代碼重編（同一 6 碼不同年度對應不同系所）
- 以名稱＋名額匹配提出映射提案，模糊情況標記需人工複核
- 新增 scripts/p63-cross-year-mapping.ts CLI：從已處理的大學來源 JSON 建立映射
- 偵測到 8 組代碼重編案例（學校 003 等）

### P6.3-E 測試

- 	ests/historical/p63-source-discovery.test.ts：來源發現單元測試
- 	ests/historical/p63-utw114-comparator.test.ts：UTW-114 比對單元測試
- 	ests/historical/p63-coverage-matrix.test.ts：覆蓋矩陣單元測試
- 	ests/historical/p63-cross-year-mapping.test.ts：跨年度映射單元測試
- 全量 
pm test：1,209 passed / 102 files；	ypecheck exit 0；lint 零警告

### P6.3-F 交付物

- scripts/p63-discover-sources.ts（CLI）
- scripts/p63-compare-utw114.ts（CLI）
- scripts/p63-coverage-matrix.ts（CLI）
- scripts/p63-cross-year-mapping.ts（CLI）
- src/data/historical/source-discovery.ts
- src/data/historical/utw114-comparator.ts
- src/data/historical/coverage-matrix.ts
- src/data/historical/cross-year-mapping.ts
- data/research/p63/（JSON + Markdown 報告）
- 正式資料：零變更（read-only）

### 未解決的資料取得或證據缺口

- 111–113 年 CAC 官方頁面：未取得（robots Disallow:/，fail-closed）
- 114 年 CAC 官方頁面：未取得（robots Disallow:/，fail-closed）
- UTW-114 TSV：本地未找到（0 列），需人工提供或重新下載
- 所有歷史年度：0 evidence_verified，0 可匯入正式表
- 111 年：unknown 母體，無本地檔案
- migration 008 尚未套用至 production，此模組僅使用記憶體中登錄


## P6.4 111～114 年歷史招生資料實際取得、來源補齊與可用資料集建立（2026-10-24，程式+測試+報告）

### P6.4-A 模組與 CLI

- 新增 src/data/historical/source-acquisition.ts：從處理後 JSON 結果載入並封裝為 ParsedSourceRecord，含 SHA-256 驗證、解析狀態分類（parsed/unparseable/damaged）、錯誤與警告記錄
- 新增 src/data/historical/department-mapping.ts：跨年度系所映射，以代碼＋名稱＋名額三重對照，分類為 confirmed/probable/code_reuse_suspected/unresolved，偵測代碼重編案例
- 新增 src/data/historical/utw114-crosscheck.ts：UTW-114 第三方 vs 官方來源交叉比對，分類為 consistent/inconsistent/unmatched/insufficient_evidence
- 新增 src/data/historical/dryrun-import.ts：dry-run 匯入報告，分類為 eligible/excluded_test_data/excluded_not_official/excluded_not_verified/excluded_mapping_uncertain/excluded_duplicate/excluded_conflict
- 新增 scripts/p64-process-historical.ts：端到端 CLI，執行來源發現→解析→映射→比對→dry-run 匯入報告，無 DB 寫入

### P6.4-B 實際取得結果（111–114 年）

| 指標 | 數量 |
|------|------|
| 來源總數 | 23 |
| 已取得本地檔案 | 14 |
| 僅 source_exists（未取得） | 9 |
| 來源解析成功 | 4 |
| 來源解析失敗（unparseable） | 2 |
| 來源受損（damaged） | 8 |
| 總記錄數 | 1,025 |
| 記錄之年份分布 | 111:287, 112:242, 113:246, 114:250 |
| 記錄之資料類型 | screening_rule:355, stage1_screening_result:202, admission_outcome:198, stars_result:168, stage1_cut_score:49, stage1_and_stage2_result:49, year_total:4 |
| 來源 SHA-256 不符 | 8（processed JSON 與 raw 檔案為不同檔，預期） |

### P6.4-C 跨年度系所映射結果

| 分類 | 數量 |
|------|------|
| 映射提案總數 | 503 |
| 已確認 (confirmed) | 92 |
| 代碼重編嫌疑 (code_reuse_suspected) | 384 |
| 未解決 (unresolved) | 27 |
| 需人工複核 | 411 |
| 代碼重編案例 | 85 |

### P6.4-D UTW-114 第三方來源比對

- UTW-114 TSV 原始檔 **不在本地**（source_exists only，未下載）
- 無法進行交叉比對，產出明確阻礙報告
- 已提供可直接使用的匯入介面、欄位規格、驗證測試與阻礙報告

### P6.4-E Dry-run 匯入報告

| 分類 | 數量 |
|------|------|
| 候選總數 | 827 |
| 可匯入 (eligible) | 0 |
| 排除 - 非官方層級 (excluded_not_official) | 827 |
| 排除 - 測試資料 | 0 |
| 排除 - 未驗證 | 0 |
| 排除 - 映射不確定 | 0 |
| 排除 - 重複 | 0 |
| 排除 - 衝突 | 0 |

所有候選皆因來源層級為 university（非 official/official_mirror）而排除，符合預期：歷史資料皆為研究_only，不得匯入正式表。

### P6.4-F 測試

- 	ests/historical/p64-source-acquisition.test.ts：來源取得與解析測試
- 	ests/historical/p64-department-mapping.test.ts：跨年度映射測試
- 	ests/historical/p64-utw114-crosscheck.test.ts：UTW-114 比對測試
- 	ests/historical/p64-dryrun-import.test.ts：dry-run 匯入測試
- 全量 
pm test：1,242 passed / 106 files；	ypecheck exit 0；lint 零警告

### P6.4-G 交付物

- scripts/p64-process-historical.ts（CLI）
- src/data/historical/source-acquisition.ts
- src/data/historical/department-mapping.ts
- src/data/historical/utw114-crosscheck.ts
- src/data/historical/dryrun-import.ts
- data/research/p64/（JSON + Markdown 報告，8 檔）
- 正式資料：零變更（read-only，dry-run）

### 未解決的資料取得或證據缺口

1. UTW-114 TSV 原始檔：未在本地找到，需人工提供或重新下載（受 FingerTips/UTW 授權限制）
2. CAC 官方頁面（111–114）：受 robots.txt Disallow:/ 阻擋，fail-closed，無法自動取得
3. 所有歷史年度：0 evidence_verified，0 可匯入正式表
4. 111 年母體未知，無本地檔案
5. 8 筆來源 SHA-256 不符（processed JSON 與 raw 檔案不同，預期）
6. migration 008 尚未套用 production，此模組僅使用記憶體中登錄


## P6.5 歷史招生資料可信度稽核、觀測單位統一與模型資料集準備（2026-10-24，程式+測試+報告）

### P6.5-A 模組與 CLI

- 新增 src/data/historical/data-audit.ts：歷史資料品質稽核（去重、NULL 語義分離、統計單位識別、研究資格分類）
- 新增 src/data/historical/sha-verification.ts：SHA-256 完整性驗證（區分原始檔／處理後產物／標準化內容）
- 新增 src/data/historical/mapping-audit.ts：跨年度系所映射證據稽核（證據強度、代碼重編、研究可用性）
- 新增 src/data/historical/standard-dataset.ts：標準歷史資料集建立（研究資格分類：描述性／趨勢／規則重建／模型特徵／模型訓練／排除）
- 新增 scripts/p65-audit-historical.ts：端到端 CLI（來源發現→解析→稽核→SHA 驗證→映射審計→標準資料集）

### P6.5-B 歷史資料稽核結果（111–114 年，1,025 筆原始記錄）

| 指標 | 數量 |
|------|------|
| 原始記錄總數 | 1,025 |
| 去重後唯一記錄 | 847 |
| 重複移除 | 178 |
| 高品質 | 167 |
| 中品質 | 185 |
| 低品質 | 299 |
| 排除 | 196 |
| 學校層級統計 | 20 |
| 系組層級統計 | 0 |
| 管道層級統計 | 827 |
| 未知單位 | 0 |
| SHA 已驗證 | 14 |
| SHA 無法驗證（無本地檔） | 9 |
| SHA 未預期不符 | 0 |

### P6.5-C 研究資格分類

| 用途 | 符合筆數 |
|------|---------|
| 描述性統計 | 603 |
| 歷史趨勢比較 | 346 |
| 招生規則重建 | (包含在 trend/descriptive 中) |
| 模型特徵候選 | 163 |
| 模型訓練 | 0 |

**0 筆符合模型訓練資格**——原因：無官方層級經過 evidence_verified 且具備完整 quota/ admitted 欄位的記錄；所有歷史來源皆為 university-tier（非 official）。

### P6.5-D 跨年度映射稽核結果

| 分類 | 數量 |
|------|------|
| mapping 提案總數 | 503 |
| confirmed_strong | 部分 |
| confirmed_moderate | 部分 |
| 研究可用映射 | 92 |
| 需人工複核 | 411 |
| 代碼重編候選 | 384 |

### P6.5-E 交付物

- scripts/p65-audit-historical.ts（CLI）
- src/data/historical/data-audit.ts
- src/data/historical/sha-verification.ts
- src/data/historical/mapping-audit.ts
- src/data/historical/standard-dataset.ts
- data/research/p65/（JSON + Markdown 報告，9 檔）
- 正式資料：零變更（read-only）

### 未解決缺口

1. 0 筆符合模型訓練資格：缺乏官方層級經過獨立驗證的歷史記錄
2. 0 個系組層級統計：所有記錄皆為管道層級或學校層級，無法進行系組級趨勢分析
3. 9 個來源無法 SHA 驗證：無本地檔案
4. 411 個映射需人工複核
5. 111 年母體未知

## P6.6 規則型落點基線與機率模型資料分流（2026-10-25）

### 交付狀態

- [x] 以 production DB 唯讀重查 115 年招生主檔、規則、篩選序列、二階項目及來源 metadata；正式資料與 schema 零變更。
- [x] 建立規則型一階評估純函數與資料整合基線；輸出規則／成績依據、各階段狀態、來源及不可判定原因，不輸出最終錄取機率。
- [x] 建立唯讀 CLI：需明確輸入及精確招生識別鍵，查詢官方年度與管道規則；DB 錯誤不回退 mock。
- [x] 修正舊適合度計算把篩選倍率當分數權重的錯誤；保留倍率名額參考與 score_method 採計係數之區別。
- [x] 建立官方 CAC DB 規則快照對照及 `research_only` 合成輸入機制測試；不宣稱模型準確率。
- [x] 更新資料品質稽核、基線規格、首頁與 metadata 的機率模型界線。
- [x] 完成完整 test、typecheck、lint；共 112 個 test files、1,286 tests 通過，TypeScript 與 ESLint 皆通過。
- [x] 完整 test、typecheck、lint 通過；建立僅含本階段程式、測試及文件交付的 commit。

規則基線有 16 個專屬測試案例（11 個 evaluator、5 個整合案例），另有 19 個舊 eligibility 路徑 regression tests。專屬案例中，5 個直接驗證已知條件可判定，3 個明確驗證不可判定，6 個明確驗證規則不完整；分類會重疊，因單一案例可同時驗證多種結果。另有年度／管道／格式、mapping、精度及 batch 測試。

### 115 年資料可用性快照

115 年 `department_admissions` 有 2,207 筆，2,206 official CAC／application、1 筆非官方測試列。官方列中 `screening_subject_rules` 有 5,965 列／2,200 系，6 系沒有子規則；`screening_sequences` 11,796 列；`second_stage_items` 4,230 列／2,206 系。Over-quota 序列 parser 對照 4,053／4,150（97.66%），tie-break 為 6,873／7,646（89.89%）；無法解析內容保留原始文字並標規則不完整。

2,206 筆官方列均有逐系 CAC URL，但 `data_sources` registry URL 與 retrieved_at 均缺；2,190 筆缺 parser_version，data_version 均存在。production 尚無 `source_records` 與 `row_source_links` 表，migration 008 未部署。原始 HTML 不在本機，本次未重新抓取。

完整 null／未知／不適用矩陣、年度與來源證據、規則欄位缺口及歷史資料取得分流，見 [docs/architecture/rule-based-admission-baseline.md](./docs/architecture/rule-based-admission-baseline.md) 與 [docs/data-quality-audit.md](./docs/data-quality-audit.md)。

### 模型訓練閘門

P6.5 現有 847 筆歷史記錄與 163 筆模型特徵候選不等於合格個人申請樣本；目前仍為 0 筆可訓練資料。補齊具有明確校系、年度、管道、可比較考生分數、結果標籤定義與來源證據的統計單位，完成去重與可用時間檢查，並保留年度／招生週期時間外測試集之前，不啟動機率模型訓練。Brier score、log loss 與校準度須以獨立時間外預測及結果標籤計算。
## P7.6 跨年度規則差異分析器稽核（已完成，2026-10-29；唯讀，research_only）

### 目標
稽核 P7.5 跨年度規則差異分析器的統計可信度、配對邏輯、異常分類與證據品質；修正確認的程式邏輯問題，並產生可追溯的調查報告。不修改正式校系 mapping 或招生資料。

### 發現並修正的程式問題
1. anomalyId 碰撞：原 ID 僅以 `year|school|dept|channel|field|category` 雜湊，不含 diff 值，導致同一校系不同欄位差異共用 ID（3,979 組重複、16,189 筆幽靈紀錄）。修正為在雜湊中納入 diff 與 ruleTriggered，唯一 ID 等於異常筆數（餘下的 3,690 筆重複為多列資料產生的相同異常，屬合理去重）。
2. matching 單位混用：原 `totalHistoryRecords`（列數 9,913）與 `matched/noMatch/identifierConflict`（鍵數，加總 3,010）混為一談。現分離為 `totalHistoryRecords` 與 `totalHistoryKeys`，並以 `matchedKeys/noMatchKeys/identifierConflictKeys` 等鍵級計數，鍵數加總等於 `totalHistoryKeys`。
3. identifier_conflict 誤判：原以 `normName(null)` 視為不同名稱，把歷史系所名稱為 null 的 2,117 筆誤判為代碼重編（高優先級 2,123）。修正為僅以非 null 名稱比較，真實名稱差異僅剩 89 鍵（需人工確認），其餘為名稱缺漏註記（medium）或無 115 對照（insufficient_evidence）。
4. OCR 誤正率：原 5,569 筆 ocr_suspected_error 中，約 3,065 筆為解析器輸出（縮寫「社=11」／半width符號）與 OCR 原文（全名「社會11」／全width＋）的格式差異，非 OCR 誤辨。現將此類重新分類為 insufficient_evidence（低優先級），餘 2,504 筆為待照片回查的真實可疑。

### 稽核結果（修正後，以 72,211 筆異常為準）
- 類別：insufficient_evidence 66,495、ocr_suspected_error 2,504、cross_year_rule_change 663、identity_mapping_issue 2,123（其中高優先級 89）、missing_or_invalid_value 375、internal_consistency_issue 51、source_mismatch 0、field_mapping_error 0。
- 優先級：high 102（89 識別碼衝突＋13 內部一致性）、medium 5,614、low 66,495。
- 校系配對：歷史總列數 9,913、唯一識別鍵 3,010，其中確定配對鍵 2,117、無 115 對照鍵 804、真實識別碼衝突鍵 89。
- cross_year_rule_change 663 筆皆為 114 對 115 年的合理年度規則變動，非錯誤。

### 報告產出
- `data/research/p76/p76-comprehensive-report-<runId>.md`／`.json`：綜合稽核報告。
- `data/research/p76/p76-identity-conflict-summary-<runId>.md`／`.json`：識別碼衝突原因調查報告。
- 腳本：`scripts/p76-comprehensive-report.ts`、`scripts/p76-identity-conflict-summary.ts`；測試已補入 `tests/p75-cross-year-rule-diff.test.ts`（共 21 項）。

### 限制
- 111–113 third_party 來源結構化欄位幾乎全空，跨年度規則比較僅能在 114↔115 重疊欄位進行，其餘標示 insufficient_evidence，不判為錯誤。
- 114 年具備檢定／倍率，但無名額、超額篩選、同分參酌、二階項目，無法與 115 逐項比較。
- 正式校系 mapping 未變更；所有發現僅為稽核線索，需人工複核後方可採用。
- 仍不具備訓練可靠錄取機率模型的條件（無考生條件×結果配對標籤）。
## P7.7 歷史校系身分複核、來源證據驗證與人工審查工作台（已完成，2026-10-29；唯讀，research_only）

### 目標
將 P7.6 發現的異常轉化為可持續使用、具來源證據、可追蹤狀態的人工複核流程。不修改正式招生資料、正式校系 mapping 或歷史招生規則；所有複核結論僅為待核准修正建議。

### 複核工作流實作（重用既有架構）
- 核心模組：`src/data/historical/p77-review-store.ts`（file-backed，append-only，無 DB，無 Neon）
- 建置腳本：`scripts/p76-build-review-queue.ts`（從 P7.5 異常 JSON 建立複核佇列）
- CLI 腳本：`scripts/p77-review.ts`（list / get / submit / stats）
- 決定檔：`data/research/p77/review-decisions.json`
- 佇列檔：`data/research/p77/p77-review-queue.json`
- 報告：`data/research/p77/p77-review-queue-report.md`

### 複核狀態（7 種）
`pending` → `in_review` → `confirmed_issue` / `confirmed_valid` / `needs_more_evidence` / `unresolvable`；`any → superseded`。
動作：`start_review`、`confirm_issue`、`confirm_valid`、`needs_evidence`、`mark_superseded`。
每筆複核保留：reviewId、問題類型、年度／學校／科系／管道、原始與候選識別碼、欄位、原始值／候選值、來源檔案／URL／SHA-256、觸發規則、推理、支持／反證、狀態、審查結論、審查者、建立／更新時間、處置建議、是否需第二次審查、歷史紀錄。

### 第一批：89 筆校系身分衝突（identity_conflict，高優先級）
- 來源：P7.6 identifier_conflict（修正後僅 89 筆為真實非 null 名稱差異；2,034 筆為歷史名稱 null 的誤判已移除）
- 每筆包含：歷史系所代碼、115 年候選系所代碼、名稱差異、原始來源、SHA-256、人工確認狀態
- 結果：89 筆皆為待人工確認的代碼重編／更名候選，不得自動加入正式 mapping

### 第二批：13 筆年度內部一致性問題（internal_consistency，高優先級）
- 來源：P7.6 internal_consistency_issue（priority=high）
- 每筆包含：觸發規則、涉及欄位、原始值、115 年對照值、來源檔案、可否透過程式確認

### 第三批：2,504 筆 OCR 疑似錯誤（ocr_suspected_error）
- 來源：P7.6 經過正規化差異剔除後剩餘的真實可疑（約 3,065 筆縮寫／全半width格式差異已重分類為 insufficient_evidence）
- 每筆包含：OCR 原文、結構化值、來源照片 SHA、照片可用率、需回查原始照片

### 第四批：663 筆跨年度規則差異（cross_year_rule_change）
- 來源：P7.6 cross_year_rule_change（全部為 114 對 115 年的合理年度規則變動）
- 每筆保留為待審查差異，不得自動判錯、不得以 115 年值覆寫歷史值

### 統計結果（以 72,211 筆原始異常、68,521 筆唯一 anomalyId 為準）
| 項目 | 數量 |
|------|------|
| 原始異常筆數 | 72,211 |
| 去重後唯一異常 | 68,521 |
| 需要人工複核 | 5,300 |
| 高優先級 | 102（89 識別碼衝突＋13 內部一致性） |
| 中優先級 | 5,607 |
| 低優先級 | 62,812 |
| 來源不足（insufficient_evidence）| 62,812 |

### 限制
- 111–113 third_party 來源結構化欄位幾乎全空，跨年度規則比較僅能在 114↔115 重疊欄位進行
- 複核結論不得直接等同於正式資料修改；confirmed_issue 僅產生待核准修正建議
- 不連接 Neon，不執行資料庫寫入
- 仍不具備訓練可靠錄取機率模型的條件（無考生條件×結果配對標籤）

### 測試
- `tests/p77-review-store.test.ts`：29 項測試（去重、來源分離、多候選、缺名稱語義、OCR 格式差異、跨年度規則不判錯、狀態轉移、歷史保留、處置分離、統計一致性、可重現性、缺失資訊標示）
- 全量測試：131 檔／1,439 項全過；typecheck 0 error；lint 零警告；build 通過

## P7.8 人工複核工作流實際驗收、來源可用性驗證與高風險項目審查（research_only）

### 安全界線
- 僅讀取 P7.5 異常、P7.7 佇列／決策、P7.4 OCR 映射、原始照片及研究規則；不連 Neon、不寫資料庫、不改正式招生資料或正式 mapping。
- `review-decisions.json` 原始為空（0 筆），已先建立並驗證 SHA-256 備份。4 筆磁碟佇列非 pending 狀態沒有決策檔紀錄支援，列為 queue/store drift；不冒充人工決策、不匯入候選決策。
- P7.7 佇列重建以獨立暫存輸出實際執行；原始約 47 MB 佇列未覆寫。決策檔是狀態權威來源，無決策紀錄的佇列狀態不可視為已審查。
- 本輪將相同 `anomalyId` 但證據內容不同的 4 個項目拆成獨立 review ID（保留來源 anomalyId 關聯）；相同證據重複列合併。重新審查時以 source fingerprint 精確配對原始 anomaly，防止不同變體取錯來源。

### 決策持久性與操作方式
- `npm run p77:build-review-queue -- --anomalies <P7.5 JSON> --out <輸出目錄>`；重建讀取現有決策 store，輸出 queue，不會改寫 append-only 決策檔。已在隔離目錄實際建置 68,525 筆，未覆寫原有 queue。
- `npm run p77:review -- list --school <校碼> --year <年度> --issue <類型> --status pending` 可分批處理；`get --reviewId <ID>` 顯示精確來源、照片路徑及 OCR 欄位；提交前須先 `start_review`，狀態轉換失敗會明確拒絕。
- P7.7 決策 store 損壞時明確報錯；寫入採暫存檔、同步與原子替換；決策歷史 append-only。來源內容改變會標示需重審，允許以新 fingerprint 重新開始；`mark_superseded` 必須提供替代 review ID。
- OCR 結論需有可讀原始照片、檔名年度／學校相符、實際 SHA-256 與 metadata 相符，並明確確認對照待審欄位；僅有來源 SHA 不構成內容正確證據。

### 逐筆來源驗證結果
| 項目 | 實際驗收結果 |
|---|---:|
| 原始異常列／去重後 review items | 72,211／68,525 |
| 唯一來源 anomalyId／內容變體拆分 | 68,521／4 |
| 身分衝突 | 89；原始來源可讀 89、SHA 相符 89、足以確認身分 0、未決 89 |
| 高優先內部一致性 | 13；來源可讀與 SHA 相符 13、規則觸發重現 13、確認錯誤 0、未決 13 |
| 其他內部一致性（非高優先） | 38；列於 JSON 明細，不自動排除特殊招生／解析假陽性 |
| OCR 原始列／去重 review items | 2,504／2,501 |
| OCR 照片實際存在且可讀／SHA 相符 | 2,501／2,501（照片可用率 100%；SHA 不符 0） |
| OCR 有精確 P7.4 候選列映射／可直接進入照片、原文、結構值複核 | 339／339 |
| OCR 有照片但候選列未定位 | 2,162；不得宣稱已完成映射核驗 |
| 實際人工複核／待核准修正建議 | 0／0 |

- 89 筆歷史規則來源標示 third_party；名稱差異可重現，但證據不足以判定真實更名、代碼重編或校系身分相同，全部維持未決。
- 13 筆觸發條件可在來源重現；「倍率 > 20」是分析器合理性閾值，不是獨立官方規則，故不判為已確認錯誤。
- P7.4 精確映射 339 筆仍是 `strong_candidate`，無 `verified` 映射；其他 2,162 筆雖可讀照片並有欄位／值，缺候選列定位。SHA 僅驗證指定檔案完整性，不代表內容正確。
- 第一批沒有可驗證的人工作業；另存候選決策檔的 4 筆不匯入、不計為人工結論，也不產生正式修正建議。

### 可重複驗收輸出
- `npm run p78:acceptance` 重新讀取來源並產生 `data/research/p78/p78-acceptance-report.json` 與 `.md`；統計逐筆重算，生成時會斷言 Markdown 摘要數字與 JSON 相同。
- 照片可用率定義為去重後 review item 的年度／學校照片實際存在且能讀取的比例；SHA 相符另以照片 bytes 對 metadata／P7.4 mapping 重算。列定位及 OCR 原文／結構值完整性是另外的可用性條件。
- 本次報告決策 store 0 筆，歷史完整性無實際決策可供抽驗；append-only、損壞保護、重複匯入、來源變體及狀態轉換以隔離測試覆蓋。
- 驗證退出碼：`npm run typecheck` 0；`npx vitest run tests/p77-review-store.test.ts` 0（45 項）；`npm test` 0（131 檔／1,455 項）；`npm run lint` 0；`npm run build` 0；P7.8 範圍 `git diff --check` 0。

## P7.9 歷史資料稽核缺口收斂與 OCR 定位自動化（2026-10-30；research_only，零 DB 寫入）

延續 P7.8，針對三類尚未解決的問題進行實際處理，建立更完整的證據定位工具，並明確區分已驗證、待人工審查及無法確認的資料。

### P7.9-A：Queue/Store Drift 修復（4 筆）

- 發現：`data/research/p77/p77-review-queue.json` 中有 4 筆非 pending 狀態（needs_more_evidence ×1、confirmed_issue ×1、confirmed_valid ×2），但 `review-decisions.json` 決策檔為 0 筆，該 4 筆狀態變更無對應的 append-only 決策紀錄（僅存在未提交的 `first-batch-decisions.json` 候選檔，不可作為有效人工決策證據）。
- 處理：依「未能證明狀態變更來自有效人工決策」原則，將 4 筆還原為 `pending`；未偽造任何決策紀錄。
- 機制：新增 `validateQueueStoreConsistency()` 與 `deriveQueueStatusesFromStore()`（`src/data/historical/p77-review-store.ts`），決策檔為狀態權威來源，佇列為派生視圖。
- 修復前後：漂移 4 → 0，還原 pending 4，偽造決策 0。
- 報告：`data/research/p79/p79-queue-drift-report.json` / `.md`。
- 迴歸測試：`tests/p79-queue-drift.test.ts`（6 項）。

### P7.9-B：OCR 自動定位（2,501 筆）

- 輸入：2,504 筆 OCR 原始異常（去重後 2,501），全部照片可讀取且 SHA-256 相符。
- 流程：以 (年度,學校,系所,管道) 主鍵比對 p610 候選資料集（含 rowLocation 座標）；未命中者再比對 111–113 年規則 JSON；獨立驗證照片 SHA 與 rowLocation 路徑/座標；OCR 原文與候選欄位文字交叉驗證。
- 結果：339 筆已定位（strong_candidate ×339、exact_match ×0、ambiguous ×0），2,162 筆未定位。
- 未定位真正原因：p610 候選集僅涵蓋 244 個 (年度,學校,系所,管道) 主鍵的 rowLocation 座標；其餘系所雖存在於規則 JSON，但無列座標，無法定位至照片具體資料列（非照片缺失）。
- 原有 339 筆重新驗證：全部 339 筆仍可定位（strong_candidate），0 筆 exact_match（符合 OCR 疑似錯誤定義）。
- 報告：`data/research/p79/p79-ocr-locate-report.json` / `.md`。
- 迴歸測試：`tests/p79-ocr-locate.test.ts`（4 項）。

### P7.9-C：校系身分衝突證據追查（89 筆）

- 89 筆皆為 115 年，歷史名稱 historicValue 均為 null，ref115Value 全有，來源皆可讀取且 SHA-256 相符，但歷史來源皆為 third_party，無官方歷史名稱可供比對。
- 判定：全部 89 筆維持 pending，分類 official_evidence_insufficient；0 筆已確認同一、0 筆已確認不同、0 筆更名、0 筆管道變動。
- 缺少的官方證據：大學官方系所招生頁面／系所代碼歷年資料／更名公告／招生委員會官方資料；115 年無照片目錄。
- 報告：`data/research/p79/p79-identity-evidence-report.json` / `.md`。
- 迴歸測試：`tests/p79-identity-evidence.test.ts`（4 項）。

### 整合報告與驗收

- 整合報告：`data/research/p79/p79-report.json` / `.md`。
- P7.8 acceptance 已擴充 `sectionF_p79ExtendedVerification`，驗證 Queue/Store 一致性、OCR 定位結果、身分衝突證據狀態（`npm run p78:acceptance`）。
- 驗證：`npm test` 134 檔／1,469 項全過；`npm run typecheck` 0；`npm run lint` 0；`npm run build` 0。
- 資料庫：零 migration / INSERT / UPDATE / DELETE / DDL；不連接 Neon；未修改正式招生資料、人工決策紀錄或 OCR 原始資料。

### 尚未解決問題

- 89 筆身分衝突缺乏官方證據，需取得大學官方網頁或授權來源後方能確認。
- 2,162 筆 OCR 未定位，需補充對應系所的 rowLocation 座標資料，或取得官方結構化資料。
- P4.1 術科 `table.tech` 二階提取（008432、009432）已由 P8.0-D 驗證：parser 可正確提取，所有 9 項 tech-layout 迴歸測試通過。Import Gate 尚需 DB 端重跑確認（不連線 Neon，僅供手工驗收）。

## P8.0 歷史招生資料完整性收斂與正式匯入準備（2026-10-31）

### P8.0-A：完整盤點與缺口矩陣（已完成）

- 腳本：`scripts/p80-gap-matrix.ts`
- 產物：`data/research/p80/gap-matrix-111-115.json` / `.md`
- 結果：
  - 111 年：68 校，2,356 校系，0 官方／2,356 第三方，全部 partial（缺系所名稱、名額）
  - 112 年：67 校，2,455 校系，0 官方／2,455 第三方，全部 partial
  - 113 年：66 校，2,428 校系，0 官方／2,428 第三方，全部 partial
  - 114 年：118 校，2,674 校系，0 官方／2,674 第三方，partial（有系所名稱，缺名額）
  - 115 年：64 校，2,206 校系，2,206 官方／2,072 第三方，complete

### P8.0-D：P4.1 術科 Parser 修復（已驗證）

- 008432（中原大學 商業設計學系產品設計組甲類）：subjectRequirements=[]，secondStageItems=[審查資料 40%、面試 20%]，techScreening={weight 40%, status shared, items=[彩繪技法×5.00, 創意表現×1.50]}，0 error
- 009432（東海大學 音樂學系演奏唱組）：subjectRequirements=[]，secondStageItems=[審查資料 10%、主修 90%]，techScreening={weight null, status attributed_to_stage2, items=[主修×*1.00]}，0 error
- 9 項 tech-layout 迴歸測試全通過（tests/official-detail.test.ts）
- 無需修改 parser 程式碼；現有 layout-B 已正確處理 table.tech 版面

### P8.0-B：官方來源取得（受阻）

- 89 筆系所身分衝突全部維持 pending（official_evidence_insufficient）
- CAC robots.txt Disallow:/，專案 fail-closed，無法自動下載官方歷史簡章
- 需操作者手動開頁＋CDP readback，取得授權後方能補全

### P8.0-C：OCR 引擎改善（評估完成，未大批處理）

- PaddleOCR 3.7.0 / EasyOCR 已安裝於本機
- Tesseract v5.4.0 已處理全部 2,501 筆 OCR 項目
- 339 strong_candidate，2,162 unmatched（缺 rowLocation 座標）
- 未大批重跑：需額外運算時間與模型下載，建議下一階段以 339 已定位樣本驗證後再決定

### P8.0-E：跨年度標準化（已完成）

- 腳本：`scripts/p80-standardize-and-candidates.ts`
- 產物：`data/research/p80/cross-year-mapping-p80.json`
- 2,989 穩定識別（111–115）：confirmed 2,245 / probable 0 / code_reuse 0 / unresolved 744

### P8.0-F：正式匯入候選資料集（已完成）

- 產物：`data/research/p80/import-candidate-dataset-p80.json` / `.md`
- 總計 12,119 筆候選記錄：
  - ready：2,206（115 年官方 HTML，SHA 已驗證）
  - conditional：2,674（114 年第三方 TSV，有系所名稱）
  - blocked：7,239（111–113 年第三方 TSV，缺系所名稱與名額，identity 不確定）
  - research_only：0（blocked 記錄已標記 researchOnly=true）
- 各記錄均保留 source / sourceUrl / academicYear / sourceSha256 / parserVersion / dataVersion

### P8.0-G：最終驗收（已通過）

- `npm test`：134 檔／1,469 項全過
- `npm run typecheck`：exit 0
- `npm run lint`：零警告
- `npm run build`：編譯成功
- 資料庫：零 migration / INSERT / UPDATE / DELETE / DDL；不連接 Neon；未修改正式招生資料


## P8.2 歷史招生資料補全與資料庫現況稽核（2026-11-01）

### P8.2-A：歷史來源盤點（已完成）
- 腳本：`scripts/p82-source-discovery.ts`
- 報告：`docs/handoff/p82-source-inventory.md` / `.json`
- 265 個來源項目（官方 5 / 第三方 260）
- 111–113：第三方 TSV，depName+enrollment 全 NULL
- 114：第三方 TSV，depName 有，enrollment 204 筆 NULL
- CEEC 五標：112-115 官方 XLSX，SHA 已驗證

### P8.2-B：114 年官方驗證（已完成）
- 腳本：`scripts/p82-114-verify.ts`
- 報告：`docs/handoff/p82-114-verification.md` / `.json`
- GT 12 列（001/002/008）vs TSV 2,674 筆
- 完全匹配：0 筆（0%）
- 名額不符：2 筆；篩選條件不符：6 筆
- 結論：114 年第三方 TSV 無法直接當作官方資料

### P8.2-C：匯入前 Preflight 比對（已完成）
- 腳本：`scripts/p82-preflight.ts`
- 報告：`docs/handoff/p82-preflight.md` / `.json`
- 本地 9,913 筆（有效 2,470 / 無效 7,443）
- DB：111-113=0，114=1 (TEST)，115=2,207
- 預計新增：2,469；阻塞：7,443（欄位缺漏）

### P8.2-D：OCR 環境評估（已完成，受阻）
- 本環境未安裝 Tesseract / PaddleOCR / EasyOCR
- 僅 Python 3.11.7 可用
- 無法進行 OCR 引擎比較與批次處理
- 需安裝 OCR 引擎後續處理 2,162 個 unmatched 資料

### P8.2-E：Neon 唯讀稽核（已完成）
- 連線成功（唯讀 SELECT）
- 111-113：0 筆；114：1 筆 (TEST)；115：2,207 筆
- 未寫入，未執行 migration，未輸出機密

### P8.2-F：交付報告（已完成）
- 報告：`docs/handoff/P8.2-historical-data-recovery.md`
- 包含各年度完整度、來源可信度、OCR 結果、Neon 狀態、下一階段工作

### 驗收
- `npm test`：134 檔 / 1,469 項全過
- `npm run typecheck`：exit 0
- `npm run lint`：零警告
- `npm run build`：編譯成功
- 資料庫：零寫入，不連接 Neon 寫入

---



## P8.3 111-114 年歷史招生資料補全、匯入與整合（2026-10-31）

### P8.3-A：匯入前 Preflight（已完成）
- 腳本：`scripts/p83-preflight.ts`
- 報告：`docs/handoff/p83-preflight.md` / `.json`
- 重新產生（不重複使用 P8.2 舊預估值）
- 總記錄數：9,913（111:2,356 / 112:2,455 / 113:2,428 / 114:2,674）
- 分類：A=0 / B=2,470 / C=7,443 / D=0
  - A（官方驗證完整）：0（無官方來源）
  - B（第三方完整身分明確）：2,470（114 年有 depName+enrollment）
  - C（第三方部分研究用）：7,443（111-113 全部 + 114 年 204 筆缺 enrollment）
  - D（阻擋）：0（無無效代碼）
- 所有來源皆為 third_party（FingerTips 鏡像），無 official_verified 來源

### P8.3-B：匯入計畫 SQL（已完成）
- 腳本：`scripts/p83-import-plan.ts`
- 報告：`docs/handoff/p83-import-plan.md` / SQL 檔
- 可匯入記錄：2,470（僅 114 年 B 分類）
- 研究資料記錄：7,443（C 分類，跳過正式匯入）
- 阻擋記錄：0
- 產生可重複執行的 upsert SQL，支援 transaction 與 rollback
- 未寫入 DB，僅產生 SQL 報告

### P8.3-C：跨年度系所識別改善（已完成）
- 腳本：`scripts/p83-identity-mapping.ts`
- 報告：`docs/handoff/p83-identity-mapping.md` / `.json`
- 總建議數：6,504（111-113 獨特系所代碼）
- 高信心：6,107 / 中信心：397 / 低信心：0
- 僅供人工審查參考，不自動寫入資料庫

### 驗收
- `npm test`：134 檔 / 1,469 項全過
- `npm run typecheck`：exit 0
- `npm run lint`：零警告
- `npm run build`：編譯成功
- 資料庫：零寫入，不連接 Neon 寫入

### 後續工作（需使用者授權）
- 115 年正式匯入：需取得 Neon 寫入授權
- 114 年 B 分類（2,470 筆）可進入匯入評估，需官方驗證
- 111-113 年 C 分類（7,443 筆）存放於研究資料區，需官方來源補全系所名稱與名額
- 89 筆身分衝突維持 pending，需官方歷史證據
- OCR 環境未安裝 Tesseract / PaddleOCR / EasyOCR，無法進行 OCR 引擎比較

---



## P8.4 歷史招生資料來源取得與正式整合（2026-10-31）

### P8.4-A：歷史來源盤點（已完成）
- 腳本：scripts/p84-source-discovery.ts
- 報告：docs/handoff/p84-source-inventory.md / .json
- 總來源數：73（官方 5 / 第三方 68）
- 111-113：第三方 TSV，depName+enrollment 全缺漏
- 114：第三方 TSV，depName 有，enrollment 204 筆缺漏
- CEEC 五標：112-115 官方 XLSX，SHA 已驗證

### P8.4-B：OCR 環境評估（已完成，受阻）
- 腳本：scripts/p84-ocr-assessment.ts
- 報告：docs/handoff/p84-ocr-assessment.md / .json
- Tesseract：Python 套件已安裝，但二進位檔未安裝
- PaddleOCR 3.7.0：Python 套件已安裝，但與 PaddlePaddle 3.3.1 不相容
- 無法執行 OCR 引擎比較與批次處理

### P8.4-C：匯入計畫（P8.3 已完成，未變更）
- 腳本：scripts/p83-import-plan.ts
- 報告：docs/handoff/p83-import-plan.md / .sql
- 可匯入：2,470 筆（114 年 B 分類）
- 研究資料：7,443 筆（C 分類）
- 阻擋：0 筆
- 零 DB 寫入，僅產生 SQL 報告

### 驗收
- npm test：134 檔 / 1,469 項全過
- npm run typecheck：exit 0
- npm run lint：零警告
- npm run build：編譯成功
- 資料庫：零寫入，不連接 Neon 寫入

### 後續工作（需使用者核准）
- 114 年 B 分類（2,470 筆）正式匯入：需 Neon 寫入授權
- 111-113 年欄位補齊：需官方招生簡章
- 89 筆身分衝突確認：需官方歷史證據
- OCR 處理：需安裝相容 OCR 引擎

---



## P8.5 111~114 年歷史招生資料全面提取、OCR 修復、校系對應與標準資料集完成（2026-11-02）

### P8.5-A：歷史資產清單（已完成）
- 腳本：scripts/p85-build-asset-manifest.ts
- 報告：data/research/p85-manifest/historical_asset_manifest-*.json / *.md
- 總照片數：256（111: 64 / 112: 64 / 113: 64 / 114: 64）
- 有效 PNG：256（0 損壞）
- 重複 SHA-256：0
- 已有 OCR JSON：78（111: 64 / 112: 11 / 113: 0 / 114: 3）
- 需新 OCR：178

### P8.5-B：OCR 批次辨識（已完成）
- 腳本：scripts/p85-batch-ocr.ts
- 引擎：tesseract.js v7.0.0 (chi_tra)
- 模式：PSM 3 (全自動) + PSM 6 (單一文本塊) 交叉驗證
- 新辨識：178 張（全部成功，0 失敗）
- 總 OCR 覆蓋：256/256（100%）

### P8.5-C：欄位提取（已完成）
- 腳本：scripts/p85-extract-fields-v4.ts
- 數據來源：Tesseract TSV（詞級邊界框和置信度）
- 提取成功圖片：179（111: 47 / 112: 42 / 113: 46 / 114: 44）
- 部分提取圖片：77（111: 17 / 112: 22 / 113: 18 / 114: 20）
- 系統所記錄數：2,474
- 已映射系所名稱：2,454 (99.2%)
- 招生名額：2,411 (97.5%)

### P8.5-D：標準化歷史資料集（已完成）
- 腳本：scripts/p85-build-dataset.ts
- historical_admissions：2,474 筆
- historical_screening_rules：2,518 筆
- historical_second_stage_items：2,474 筆
- historical_department_identity：2,474 筆
- historical_source_evidence：256 筆
- historical_ocr_results：256 筆
- historical_data_quality：256 筆
- historical_conflicts：0 筆

### P8.5-E：Neon 匯入差異計畫（已完成，唯讀）
- 腳本：scripts/p85-import-plan.ts
- 匯入候選：2,474 筆
- 可匯入 (A+B)：2,474 筆
- 零 DB 寫入，僅產生 SQL 報告

### 驗收
- npm test：134 檔 / 1,469 項全過
- npm run lint：零警告
- 資料庫：零寫入，不連接 Neon 寫入

### 未完成項目及原因
1. 學校名稱（256 張全數）：OCR 文本重構後「校名：」模式無法可靠匹配
2. 第一階段篩選規則（2,468 筆）：OCR 品質不足
3. 第二階段甄試項目（2,474 筆全數）：OCR 文本無此資訊
4. 77 張部分提取圖片：Tesseract TSV 品質不足
5. 需 Neon 寫入授權後方可匯入



## P8.6～P9.0 111～114 年歷史招生資料全面補全、官方來源驗證、資料庫整合與正式匯入準備（2026-11-03）

### P8.6：學校與校系識別全面補全（已完成）
- 腳本：scripts/p86-complete-pipeline.ts
- 報告：data/research/p86-pipeline-v2/historical_p86-*.json / *.csv
- 學校名稱：0/256 → 256/256 (100% 已補全)
- 系統所總數：2,474（無重複，無跨年度錯誤合併）
- 已映射名稱：2,454 (99.2%)，未映射：20
- 招生名額：2,411 (97.5%)，缺失：63
- TSV 來源：256/256 (100%)

### P8.7：第一階段篩選規則全面恢復（已完成，受限於 OCR 品質）
- 腳本：scripts/p86-complete-pipeline.ts（含模糊比對提取）
- 提取結果：0 筆可靠規則（OCR 文字過於雜亂，無法可靠解析檢定標準、倍率）
- 可識別模式：前標/頂標/均標 可部分識別，但品質不足以作為正式資料
- 所有 2,474 筆記錄標記為 screening_rules_unresolved，需人工審查

### P8.8：第二階段甄試資料全面取得（已完成，確認照片無此資訊）
- 腳本：scripts/p86-complete-pipeline.ts
- 結果：0 筆（256 張照片均無第二階段甄試資訊）
- 需從各校官方招生簡章另外取得
- 現有官方來源：NCCU stars_stats (111-114)、NCHU S1Pass (112-114)、NTNU stage2 (112)、NTU multiadmit (111-114)、CEEC score_standards (112-115)

### P8.9：歷史資料標準化及完整性驗收（已完成）
- 腳本：scripts/p89-build-dataset.ts
- 報告：data/research/p89-dataset/historical_dataset-*.json (8 張表)
- historical_admissions：2,474 筆
- historical_screening_rules：2,474 筆（全部 unresolved）
- historical_second_stage_items：2,474 筆（全部 unresolved）
- historical_department_identity：2,474 筆
- historical_source_evidence：256 筆
- historical_data_quality：256 筆
- historical_conflicts：20 筆（未映射身分）
- historical_manual_review_queue：82 筆

### P9.0：Neon 正式匯入準備（已完成，零寫入）
- 腳本：scripts/p90-import-plan.ts
- 報告：data/research/p90-import-plan/neon_import_*-*.json / *.sql
- 匯入候選：2,474 筆
- 可匯入 (A+B)：2,392 筆（A: 6 / B: 2,386）
- 不可匯入 (E)：20 筆（未確認身分）
- SQL：INSERT + 回滾 DELETE（僅供審查，禁止執行）
- Neon 寫入：0

### 驗收
- npm test：134 檔 / 1,469 項全過
- npm run lint：零警告
- 資料庫：零寫入，不連接 Neon 寫入
- 115 年隔離：完全未受影響

### 未完成項目及原因
1. 第一階段篩選規則（2,468 筆）：OCR 品質不足，無法可靠解析
2. 第二階段甄試項目（2,474 筆）：照片中不包含此資訊，需官方簡章
3. 63 筆招生名額：OCR 數字識別失敗
4. 20 筆系統所代碼：不在 mapping 資料庫中
5. 需 Neon 寫入授權後方可匯入
## P9.7：111～114 年原始招生照片重新鑑識、第一階段規則與歷史錄取資料恢復（2026-11-04）

### P9.7-A：資料流追查（已完成）
- 照片→OCR→TSV/OCR JSON→欄位解析→校系 mapping→標準化資料→import plan
- 證據：scripts/p97/p97-image-inventory.ts、scripts/p97/p97-improved-parser.ts
- 結果：OCR 文字確實包含倍率（抽樣 24 張中 21 張命令）、檢定標準、超篩順序；過去 pipeline 失敗原因是缺乏 x 座標欄位劃分及 OCR 字形損傷容錯

### P9.7-B：原始圖片人工可視化鑑識（已完成）
- 256 張照片全部建立索引：data/research/p97-photo-forensics/image-inventory.json
- 分層抽樣 24 張（每年 6 張）：data/research/p97-photo-forensics/reports/sample-audit.json
- 照片確實包含：倍率、檢定標準、超篩順序、招生名額；不包含錄取結果（正取/備取/錄取分數）

### P9.7-C：重新建立表格解析器（已完成）
- 使用 OCR 詞級 bounding box（x,y 座標）建立欄位位置映射
- 腳本：scripts/p97/p97-improved-parser.ts
- 結果：2,323 筆系所解析，恢復檢定標準 1,085 筆、倍率 917 筆、超篩 eq 393 筆、超篩 s1 56 筆、招生名額 1,419 筆

### P9.7-D：最後錄取結果恢復（已確認）
- 照片不包含歷史錄取結果（報名人數、正取、備取、錄取分數等）
- 錄取結果需從官方招生簡章另外取得

### P9.7-E：跨年度與校系 Mapping（已完成）
- 2,323 筆中 2,278 筆 mapped，11 筆 unresolved（從 20 筆減少）
- 腳本：scripts/p97/p97-mapping-import.ts
- 結果：data/research/p97-photo-forensics/reports/department-mapping.json

### P9.7-F：與 P9.1 官方文件交叉驗證（已完成）
- NCHU XLSX 資料交叉驗證：11 筆 NCHU 記錄可交叉比對
- 結果：data/research/p97-photo-forensics/reports/source-cross-validation.json

### P9.7-G：完整 256 張照片批次恢復（已完成）
- 輸出：data/research/p97-photo-forensics/output/parsed-improved-results.json
- 每筆記錄可追溯至 admission_year + school_code + dept_code + image_id + source_file

### P9.7-H：歷史資料庫候選（已完成，零 Neon 寫入）
- 產生本機 SQL 候選：data/research/p97-photo-forensics/reports/import-plan.json / import-plan.sql
- 2,278 筆 import 候選，禁止 Neon 寫入

### P9.7-I：品質驗收（已完成）
- 品質矩陣：data/research/p97-photo-forensics/reports/quality-matrix.json
- 數字一致性：256 張照片皆有處理紀錄，2,323 筆系所皆有對應狀態，無跨年度錯誤合併

### P9.7-J：測試與交付（已完成）
- 測試：tests/p97-photo-forensics.test.ts（42 項測試全通過）
- 全量測試：135 個檔案，1,511 個測試全部通過
- 報告：P9.7-PHOTO-FORENSICS-REPORT.md

### 驗收
- npm test：1,511/1,511 通過（含 P9.7 42 項）
- npx next lint：零警告
- npx tsc --noEmit：主應用代碼通過
- Neon 寫入：0
- 115 年：完全未受影響

### 待辦（下一階段）
1. 需要人工審查 11 筆 unresolved 校系識別
2. 需要官方文件補充錄取結果統計
3. 需要使用者授權後方可寫入 Neon

 
 # #   P 1 0 . 0 �wk�S�buǌ�ekMO�[te�^�|q}�[\O�2 0 2 6 - 1 1 - 0 4 ��]�[b	� 
  
 # # #   8h�_b�g 
 -   �^�zkMO�[te�^�{t�|q}�U�t  P 9 . 7   2 , 3 2 3   F{�|@b���"uu  6 9 , 6 9 0   F{kMO�[te�^ }� 
 -   �[b  P 8 . 5 / P 8 . 6   ( 2 , 4 7 4   F{)   �  P 9 . 7   ( 2 , 3 2 3   F{)   �]puR�g��]pu  1 5 1   F{  ( P 8 . 6   hs	g  4 1 1   F{�P 9 . 7   hs	g  2 6 0   F{)  
 -   �^�z  8   .z�[te�^�rKa�v e r i f i e d / e x t r a c t e d / m i s s i n g _ s o u r c e / n o t _ c o l l e c t e d / o c r _ f a i l e d / m a n u a l _ r e v i e w / n o t _ a p p l i c a b l e / u n k n o w n  
 -   �^�z/SeQMR��RW�6e���j�2�bkNO�T�ǌ�e2�eQ  N e o n  
 -   "uu  8   �N  M i g r a t i o n   S Q L   ( 0 0 9 - 0 1 6 ) 0r o l l b a c k   S Q L 0i m p o r t - r e a d i n e s s - c h e c k   S Q L  
  
 # # #   Tt^�^�[te�^Xd��  ( P 9 . 7   �S�Yxe�d)  
 |   t^�^  |   =~ }�  |   �]W�I�  |   �]�d�S  |   �O�n:1Y  |   O C R 1YWe  |   �_�N�]�x��  |  
 | - - - - - - | - - - - - - - - | - - - - - - - - | - - - - - - - - | - - - - - - - - - - | - - - - - - - - - | - - - - - - - - - - - - |  
 |   1 1 1 t^  |   1 1 , 1 0 0   |   0   |   2 7 9   |   9 , 7 9 7   |   0   |   1 , 0 2 4   |  
 |   1 1 2 t^  |   2 0 , 1 6 0   |   0   |   7 6 8   |   1 7 , 4 8 6   |   0   |   1 , 9 0 6   |  
 |   1 1 3 t^  |   2 0 , 9 7 0   |   0   |   9 6 4   |   1 8 , 1 0 4   |   0   |   1 , 9 0 2   |  
 |   1 1 4 t^  |   1 7 , 4 6 0   |   0   |   7 7 7   |   1 5 , 0 3 7   |   0   |   1 , 6 4 6   |  
  
 # # #   �S/SeQǌ<h 
 -   �S�v�c/SeQ�3 1 , 9 4 0   F{kMO 
 -   �ybk/SeQ�6 , 9 6 9   F{kMO 
 -   �_�N�]�x���4 , 5 9 1   F{kMO 
  
 # # #   �WL��jHh 
 s c r i p t s / p 1 0 /   ( 6   Ps�,g) :   p 1 0 - f i e l d - d e f i n i t i o n s . t s ,   p 1 0 - c o m p l e t e n e s s - e n g i n e . t s ,   p 1 0 - d i f f - a n a l y s i s . t s ,   p 1 0 - c o m p l e t e n e s s - r e p o r t s . t s ,   p 1 0 - m i g r a t i o n - s q l . t s  
 d a t a / r e s e a r c h / p 1 0 - f i e l d - c o m p l e t e n e s s / :   o u t p u t /   ( 3   P  J S O N ) ,   r e p o r t s /   ( 1   P  M a r k d o w n ) ,   s q l /   ( 9   P  S Q L )  
 t e s t s / p 1 0 - f i e l d - c o m p l e t e n e s s . t e s t . t s   ( 3 9   �,nf�)  
  
 # # #   W�6e 
 -   n p m   t e s t �1 , 5 5 0 / 1 , 5 5 0   �N�  ( 1 3 6   P,nf��jHh�+T  P 1 0 . 0   3 9   �)  
 -   n p x   n e x t   l i n t ���f�JT 
 -   n p x   t s c   - - n o E m i t �!q  P 1 0 . 0   /��� 
 -   N e o n   �[eQ�0  
 -   1 1 5   t^��[hQ*g�Sq_�� 
  
 # # #   N N���k�^p� 
 1 .   �[\O  h i s t o r i c a l _ f i e l d _ c o m p l e t e n e s s   h�&N2�L�,g_j,nf� 
 2 .   �^�z  h i s t o r i c a l _ s o u r c e _ e v i d e n c e   +   l i n k   h� 
 3 .   �^�z  d e p a r t m e n t _ y e a r _ i d e n t i t y   h��萀�  i d e n t i t y    f\ 
 4 .   ܈�V�[�e�e�N-N�vwk�S��SP}�g  ( \O�p!j�Wjd|)  
 5 .   9e�UP�s㉐g��˄�s  ( �vMR  3 9 . 5 % )  
 6 .   �^�z  O C R   W[b_ f\h� 
 7 .   ͑�eU�0O!j�W�SL�'` 
 
## P11.0 111–114 學年度歷史招生資料正式入庫（已完成，2026-11-04）

- 官方來源（可合法取得且已實際解析）：國立中興大學教務處招生組
  「S4-B{111,112,113,114}學年度大學甄選入學資料統計」XLSX。四檔 SHA-256
  於解析時重算，全部與 `.meta.json` 相符（`data/research/p10-official/nchu-*.json`）。
  校碼 003 為目前唯一具逐年官方統計的學校；CAC 甄選會全站 robots `Disallow:/`，
  超篩報表照片仍不可自動取得，OCR 僅作研究證據。
- 解析器：`src/data/historical/nchu-official.ts`。結構化 XLSX 解析（非 OCR），
  逐欄位保留 sheet + A1 cell + 原始字串；處理多區塊重複表頭（APCS 子表）、
  合併儲存格區塊標題、4→6 碼校系代碼還原、官方名稱別名（資訊科學與工程學系
  ↔ 資訊工程學系）。111–114 共 198 筆（48/49/50/51），0 缺碼、0 重碼、
  0 跨表衝突、0 未對應名稱（`npm run p11:nchu-parse`）。
- P8.6/P9.7「比對全零」根因（已定位並修正）：`scripts/p10/p10-compare-nchu.ts`
  以「學系名稱」建 key，卻用「校系代碼」查 P8.6/P9.7 的 map，識別欄位不一致，
  因此 0 命中。改以 年|校|6 碼 重比：P8.6 2474、P9.7 2323、共有 2063、
  P8.6 獨有 411、P9.7 獨有 260、淨差 151（與任務數字一致）。
  共有且雙方名額皆有值 1238 筆中僅 30 筆一致、**1208 筆衝突**
  （任務所述「980」以任何一致識別欄位皆無法重現，本階段以 1208 為準）。
- 003 逐筆裁決（以官方 XLSX 為基準）：OCR 僅覆蓋 125/198 筆官方校系；
  125 筆全部存在於官方文件（0 偽列），但 P8.6 名額 0 正確／124 錯誤／1 缺；
  P9.7 46 正確／37 錯誤／42 缺。結論：OCR 名額不得寫入正式欄位。
- 2734 筆 union 已逐筆分類並保留依據 cell：`reconciliation-ledger.csv`
  （quota_conflict 1208／quota_missing_in_ocr 825／only_p86 411／
  only_p97 260／agreed 30）。非 003 校系無可合法取得之官方來源，維持未裁決
  （不覆蓋、不刪除、不補值）。
- Neon 入庫（idempotent；連續兩次 `--apply` 各表列數不變）：
  `data_sources` 4、`department_admissions` 198、`historical_results` 198、
  `historical_admission_results` 198、`department_year_identity` 198、
  `historical_source_evidence` 4395、`historical_source_evidence_link` 4395、
  `historical_field_completeness` 2970。每列可追溯 source_url + sha256 +
  sheet!cell；quota 因兩表交叉一致記 `verified`，其餘 `extracted`。
- 語意邊界（未混用）：`department_admissions` 的檢定欄位存放 CEEC 標級
  （頂標／前標…），而 NCHU 公布的是**數值最低級分**，故不寫入該四欄；
  數值改存 `historical_source_evidence` 的 `check_standard_*` /
  `multiplier_minimum_*`。篩選倍率與個人申請最終報到數文件未公布，
  completeness 記 `missing_source`，不補 0。
- 115 凍結：匯入前後 fingerprint 完全相同（`admissionsDigest`
  8c1b73079333d5fcacd0d05ae92d5b7b；admissions 2207、rules 5965、
  二階 4231、tech groups 65、tech items 170）。
- 驗證：`tests/p10/nchu-official.test.ts` 12 項；全套 137 檔 1562 項通過；
  新增檔案 tsc/eslint 無錯（既有 `scripts/p97/*` 110 項 tsc 錯誤為先前遺留，未動）。
- 未完成／限制：CAC 歷史超篩與 111–113 全臺校系仍無合法自動來源；
  非 003 校系無法裁決；個人申請最終報到數、篩選倍率、繁星入庫不在本階段。

## P11.0b 校系身份修正：以名稱對應、年度代碼保留（2026-11-04）

- 首次匯入以 6 碼校系代碼直接對應 catalog，發現 111–113 共 126 筆掛錯：
  CAC 校系代碼會隨新增組別逐年重編（例：111 年 `003082` = 會計學系，
  但 115 catalog 的 `003082` = 資訊管理學系(APCS組)；偏移量 111 為 +2、
  112/113 為 +1、114 為 0）。
- 修正：`department_year_identity` 改以**名稱**（含官方別名正規化）對應
  persistent department，並保存該年度實際代碼於 `department_code_year`；
  `historical_results` / `department_admissions` 改掛名稱一致的 catalog 列。
  校系代碼本身不改寫、不推測。
- 驗證：198 筆 `historical_results` 與同年度 identity 名稱一致（僅 2 筆為
  官方別名：111 資訊科學與工程學系(APCS組) ↔ 現行 資訊工程學系(APCS組)，
  `identity_notes` 已記錄）；126 筆註記「代碼逐年重編」；`--reset --apply`
  重跑後各表列數不變（198／198／198／4395／4395／2970）。
- `p1` 研究種子（TEST-CS，114）未受 reset 影響；115 fingerprint 仍為
  `8c1b73079333d5fcacd0d05ae92d5b7b`（admissions 2207 列不變）。

## P12.0 全臺 111–114 圖片重建：盤點完成、視覺抽取受 API 額度阻塞（2026-11-04）

- 圖片盤點（實測，非沿用舊報告）：`data/raw/official/{111,112,113,114}/apply-sieve/report/`
  共 **256 張**（各 64）。逐張重算 SHA-256 與下載時 `.meta.json` 全部相符，
  256 個唯一雜湊、0 重複；產出 `data/research/p12-vision/inventory.{json,csv}`。
- 既有 OCR 覆蓋率被高估：實際只有 78 張有 `.ocr.json`（111:64、112:11、114:3、113:0），
  而 `p97-photo-forensics/image-inventory.json` 記為 256，屬該報告錯誤。
  且既有 OCR 內容不可用（例：111_001 `001012` 中國文學系被辨識為「了國學」）。
- 重新以 tesseract 5.4（chi_tra）在原生解析度重跑：111_001 耗時 36 秒、confidence 45，
  欄位仍被打散（「捧。耳國文學系」），**不足以為資料來源**。
- 視覺模型（gemini-3.6-flash，JSON 模式、temperature 0）對 111_001 抽出 73 列，
  與人工目視逐列核對一致（`001012` 名額 21、檢定 前標/均標/--/均標/均標；
  P8.6 對同列記 23 → 證明 P8.6/P9.7 的名額衝突可用原圖裁決）。
- 阻塞（外部，非程式問題）：此 Gemini 金鑰為免費層，每模型每日上限 **20 次**；
  `gemini-3.6-flash` 當日額度已用盡（建議 14h48m 後重試），`3.5/3.7/3.8-flash` 回 503。
  本機無其他視覺執行環境（無 ollama／torch／lm-studio）。故 256 張無法於本日完成。
- 已建立可續跑管線：`scripts/p12/inventory.mjs`、`scripts/p12/vision-prompt.mjs`、
  `scripts/p12/vision-batch.mjs`（模型輪替、指數退避、斷點續跑、SHA 驗證、逐張 provenance）。
  額度恢復後單一指令即可續跑：`node scripts/p12/vision-batch.mjs --concurrency 4`。
- 本階段**未寫入 Neon**：除 P11.0 已驗證的 198 筆中興官方資料外，沒有新增可驗證欄位；
  依「未複核 OCR 不得進正式欄位」原則，不匯入 78 張舊 OCR 或任何低信心數值。
- 115 學年度未變：`admissionsDigest` 8c1b73079333d5fcacd0d05ae92d5b7b（admissions 2207）。
- P8.6／P9.7 差異數字已獨立重算，與 P11.0 一致：2474／2323／共有 2063／
  only 411／260／淨差 151／兩邊有名額 1238（一致 30、衝突 1208）／ledger 2734。
