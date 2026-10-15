# 歷史超篩資料自動比對與管線稽核 — 執行計畫（P5-Q）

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

## 最終回答

- 歷史照片能否自動取得？**不能**。阻礙在站方授權（robots 全站禁自動抓取），
  非技術：`acquire-sieve-report --live` 設計即拒絕執行；唯一合法路徑是人工
  取得一次＋本地全自動處理。
- 歷史超篩是否已接入 DB／模型？**否**。`historical_results` 無真實列，
  模型全 null 佔位，回測因樣本不足拒跑。
- 資料用途？錄取機率：115 檢定／倍率／名額為未來特徵（現未接），歷史闕值缺；
  適配推薦：名稱關鍵字 heuristic（已實作，與機率嚴格分離）；地區表 TBD。
- 自動比對減少多少人工？試點 43 列中 11 列免人工（25.6%），32 列精準分流；
  證據為 `data/research/p5q/174d0532543f/review-queue.json` 與單人工樣本一致。
