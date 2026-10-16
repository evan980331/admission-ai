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
