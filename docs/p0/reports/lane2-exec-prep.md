# admission-ai P0 線2：DB 執行分段準備（lane2-exec-prep）

- 日期：2026-12-30。作者：子代理（線2）；**未連 DB、未用 browser**，實際執行由 parent 經 Neon Console SQL Editor。
- 目標：Neon project `blue-union-44034956` / production / `neondb`；備份 branch `p0-baseline-20261230`。
- 依據：`reports/DB-EXECUTION-PACKAGE.md` 全文、`reports/P0-CHECKPOINT.md`、`sql/*.sql`。
- 原則：原 `sql/*.sql` 未改（sha256 前後比對全 OK，見 §6）；只新增 `sql/exec/` 9 檔與本報告。
  分段內容以程式自原檔逐字擷取組裝（db-organize §0/§1/§3、ocr-v2 §1–§3.1、derived 第 1/3 段、
  quality STEP 1/2、algorithm-views 全檔），僅下述守衛/F4 為新增或修正。

## 1. 分段清單與建議執行順序

編號依任務指定；**編號 ≠ 無條件執行順序**。06 不依賴 04/05，建議提前；04/05/07 有桌面閘門（§3）。

| 檔 | 執行包步驟 | 性質 | 預期影響 | 何時可跑 |
|---|---|---|---|---|
| `sql/exec/00-precheck-q1q8.sql` | 0+1 | 唯讀（44 SELECT） | 0 寫入；基線快照+§0+§3+Q1–Q8+SUMMARY | 現在（先確認備份 branch） |
| `sql/exec/01-indexes.sql` | 2 | DDL，transaction | ≤14 索引，0 資料列 | 00 基線吻合後 |
| `sql/exec/02-ocr-v2-schema.sql` | 5 | DDL+COMMENT，transaction | +2 空表、+8 索引，表 41→43；舊表 COMMENT 改 SUPERSEDED | 現在（資料載入另等 OCR 全量） |
| `sql/exec/03-derived-step1.sql` | 3 | INSERT×2，各自 transaction+守衛 | identity ≤4,368；links 4,368−TEST | Part A 現在；Part B 等 Q5 判讀（守衛強制） |
| `sql/exec/06-views.sql` | 4 | DDL OR REPLACE，transaction | 1 函數+5 views，0 資料列；含 F4 修正 | **建議 03 後先跑**（不等 04/05） |
| — 桌面子表重建 10 表 — | 6 | INSERT additive | 見執行包步驟 6 預期表 | **BLOCKED-桌面**（§4），無 exec 檔 |
| — classification_evidence — | 7 | INSERT additive | = stage2 115+116（baseline 口徑 8,320） | 桌面子表後；**本次清單無此檔，須另產**（§5 缺口） |
| `sql/exec/04-quality-dryrun.sql` | 8 | 唯讀（4 SELECT） | 0 寫入；分布+原因碼+覆蓋+GATE 預檢 | 子表+classification 後才有意義（先跑無害） |
| `sql/exec/05-quality-apply.sql` | 9 | UPDATE，transaction+守衛 | ≤4,368 列（115/116），重跑 0 列 | 04 審查通過且 GATE 全 pass |
| `sql/exec/07-constraints.sql` | 10 | DDL 逐項（12 支） | ≤12 CHECK，0 資料列；違規 0 才 VALIDATE | 所有載入完成後（F7） |
| `sql/exec/08-verify.sql` | 10 後半 | 唯讀（12 SELECT） | 0 寫入；筆數+indexdef/constraintdef 比對 | 各段後可部分跑；完整版在 07 後 |

每檔檔頭均註明目的、預期影響、執行前條件、失敗回滾；寫入檔（01/02/03/05/06/07）含 transaction，
03/05 另含守衛（下述）。每檔最後一支為 SUMMARY/驗證查詢。

### 操作陷阱消除（相對整檔貼原 SQL）

1. **F3 整檔誤貼**：quality 拆 04（只 SELECT）/05（UPDATE）；db-organize 拆 00（§0/§3 唯讀）/
   01（§1）/07（§2 逐項）/08（§5+定義比對），§4 刪除模板與 §3.4 佔位 VALUES 不進可執行段
   （§3.4 僅以原註解形式留在 00，含「勿直接執行」警語）。
2. **Neon Editor 只顯示最後結果/錯誤後續跑**：每檔 SUMMARY 放最後；明細需逐段選取執行。
   03 Part B 與 05 的守衛**雙重嵌入**：DO 區塊 RAISE 之外，同一條件也寫進 INSERT/UPDATE 的 WHERE，
   編輯器即使在錯誤後續跑，DML 仍寫入 0 列（事後以 SUMMARY 分布/筆數核對是否真的寫入）。
3. **F4 view NULL 語義**：原 `algorithm-views.sql` 三處 `is_research_only` 中，
   `v_admission_wide` 與 historical 第一段已是 `COALESCE(ds.source_type='research_only',FALSE)`，
   僅 `v_historical_results_unified` 第二段 UNION 為裸布林（`source_id IS NULL` 時回 NULL）。
   06 已把該處改為 COALESCE，共 3 處一致；06/08 驗證含 `is_research_only IS NULL` 必須 0。
   原檔未回寫（規則：不改原 sql 檔）；日後若以原檔重建 views 會退回 F4，須以 06 為準或另行回寫原檔。
4. **F2 證據鏈靜默錯連**：03 Part B 守衛要求 115/116 各恰 1 個合格候選且
   status ∈ {rows_mapped, evidence_verified}，否則整段不寫（原 guard 在候選 >1 時連最早一筆、
   候選 0 時靜默 0 列）。不可放寬到 research_only（紅線）。
5. **quality 誤跑**：05 守衛（04 GATE 同門檻預檢）——da 115+116=4,368、stage2 覆蓋 ≥80%、
   review 覆蓋 ≥80%、classification_evidence >0、證據鏈全 0 或兩年覆蓋各 ≥95%
   （防 F2 單年全 PARTIAL）、QUARANTINE ≤10。門檻為本次新增安全閘；若 04 證明低覆蓋屬合法事實，
   須先裁決記錄再調整門檻，不可直接刪守衛。快照備份表為註解可選項（經裁決才啟用，表數 43→44）。
6. **F6 同名異定義靜默跳過**：01/02 沿用 IF NOT EXISTS（冪等），但 08 以 `pg_get_indexdef`
   （22 支索引：表+欄位 pattern）與 `pg_get_constraintdef`（12 支約束+convalidated）逐支比對，
   另查 OCR 兩表欄位數（ocr_runs 22、ocr_cells_v2 31）與複合 FK。07 存在性檢查已由原檔
   「只查 conname」改為 `conrelid+conname`。
7. **07 VALIDATE 自動化**：逐項先 SELECT 違規數，ADD NOT VALID 後僅在違規=0 時動態 VALIDATE，
   有違規維持 NOT VALID 並以 NOTICE+末表 convalidated=false 揭露；不改歷史資料湊驗證。
   逐項獨立 transaction，中途失敗已完成項保留、重貼冪等續跑。
8. **template/selftest**：每檔檔頭警示絕不可貼 `sql/*.template.sql`（空 VALUES 語法錯誤）與
   `sql/selftest/*.sql`（合成假資料）進正式 DB。

## 2. Q1–Q8 判讀表（00 結果 → 決策）

| Q | 結果 | 決策 / 阻擋 |
|---|---|---|
| Q1 programs | 約束不存在+每 (year,type) 上千列+一 program 對一 da | 逐列建 program；program_type 分組仍可用，但趨勢 view 結論等裁決才引用；合併 program/重建 UNIQUE 另案，不擋 01–03/06 |
| Q1 | UNIQUE(year,program_type) 存在且分布正常 | 與基線 2,172 矛盾，停：先釐清基線口徑再寫入 |
| Q2 004332 | 116 da 列存在 | 子表預期以含 004332 版（rules 5,798、stage2 4,089） |
| Q2 | 不存在 | 2,162 須回頭對帳；產生器 116 子表列將靜默丟棄，計數短少即此因；擋桌面載入判讀 |
| Q3 非 64 校 | dept_count=0 且格式異常/TEST | 孤兒候選，刪除逐列裁決另案；07 校碼約束該項不 VALIDATE |
| Q3 | 有 departments、年度 111–114 | 歷史/技專校可能；OCR v2 FK 載入前裁決主檔保留；不擋 02 建空表 |
| Q3 | §3.2 缺校 >0 列 | 停：64 校種子缺漏，先釐清 |
| Q4 重複 da | 重複組恰解釋差 34（115 distinct=2,172） | 主檔不缺系；但子表 join 會複製到每列 da，**載入前裁決子表掛哪列或修正預期計數**，擋桌面步驟 6 |
| Q4 | distinct <2,172 或重複 >34 | 缺系+重複並存可能；§3.4 外部 2,206 碼清單比對（桌面）後再載入 |
| Q5 guard | 兩年各恰 1 候選、status rows_mapped/evidence_verified | 03 Part B 可跑（守衛自動通過） |
| Q5 | 任一年候選 0 | 不跑 Part B（守衛擋）；quality evidenceChain 規則因全域 0 不生效，04/05 GATE 允許全 0 |
| Q5 | 候選 >1 或 status=source_exists | 停，先裁決來源對映；守衛擋 Part B |
| Q6 子表現況 | 非空/drift 列存在（如 001012 stage2 55 列） | additive 重建不刪 drift（F5）；預期計數=現況+新增−衝突；清 drift 另案（branch+逐列清單） |
| Q7 source_null | >0 | F4 影響規模；06 已 COALESCE，驗證 NULL 必須 0；individual >0 為資料事故，停 |
| Q8 權重/quality | 權重多非純數字 | parse 回 NULL 安全但覆蓋低，演算法看 unparsed 計數；quality NULL 198 應全在 111–114，115/116 有 NULL 記錄待 05 重算 |

## 3. 必須等 Q 答案 / 前置完成才能執行的步驟

- **01/02/03 Part A/06**：等 00 基線吻合（數字不符全停）；06 另看 Q7/Q8，趨勢結論等 Q1。
- **03 Part B**：等 Q5 恰 1 候選/年+status 合格（守衛強制，不靠人工記憶）。
- **桌面子表載入**：等 Q4 重複 da 裁決、Q6 drift 處置、Q2 004332 判讀。
- **04 有意義判讀 / 05**：等桌面子表+classification_evidence 完成、04 分布審查通過。
- **07**：等所有載入（子表、classification、quality；OCR/historical 資料載入未完先裁決 F7 擋寫入影響）。
- **08 完整版**：等 01/02/03/06/07 完成；中途只跑已完成段落的區塊。

## 4. 桌面 BLOCKED 項清單（本環境無資料，不可在此產出）

1. `normalized-115.json`：桌面跑 `export-115-normalized.ts`（2,206 筆、failures 0）——115 raw HTML 只在桌面 `D:\落點`。
2. 116 candidate JSON（116-import-candidates）——同上。
3. `gen-child-rebuild-sql.py` 輸出 10 表分批 VALUES（每檔 ≤1,000 列）：screening_subject_rules、
   second_stage_items、screening_sequences、review_requirements、special_requirements、
   apcs_requirements（僅 115）、admission_schedule、admission_notices、
   tech_screening_groups、tech_screening_items（items 最後）。產生後先核對逐表列數 vs 執行包步驟 6 預期表，
   並抽查 `num()` 倍率剝字、去重丟棄（F8）。
4. 115 母體 2,206 系碼清單（gate-115 產出）：供 §3.4 精確缺系比對。
5. OCR 全量 256 張完成+block 偵測（希望組/APCS 分離、性別分列）+confidence 尺度確認（0–100）
   +歷史校碼 FK 裁決後，才可寫入 ocr_runs/ocr_cells_v2（02 只建空表）；importer 遵守 ocr-v2 §4 規範。

非桌面但待裁決：admission_programs 合併、非 64 校/孤兒刪除、drift 清除、quality NULL 198 評級、
舊 OCR 表狀態欄（§3.2）、quality 快照備份表是否建立、§2.7 quality DEFAULT。

## 5. 缺口（本次指定清單外，parent 需知）

- **classification_evidence（衍生表二）與桌面子表 10 表沒有 exec 分段檔**：任務清單僅 00–08，
  且子表 VALUES 為桌面 BLOCKED。桌面資料就緒後，須另產「子表載入分段+classification」檔
  （或直接用產生器輸出+derived 原檔第 2 段，但後者回到整檔誤貼風險，建議另產分段並加守衛/驗證），
  完成後才能跑 04→05→07→08 完整版。
- 06 的 F4 修正未回寫原 `sql/algorithm-views.sql`（不改原檔規則）；以 06 為執行準據。

## 6. 語法驗證結果

方法：環境無 pglast 且系統 Python 為 PEP 668 externally-managed，改建 venv 安裝
**pglast v8.9**（libpg_query，真 PostgreSQL 文法）於 `/tmp/pglast-venv`（未動系統環境）。
逐檔 `parse_sql` + DO 區塊 `parse_plpgsql` + AST 危險語句掃描。**未連 DB，語意（表/欄位存在性）
沿用執行包對 migrations 的靜態驗證，本次不重驗。**

| 檔 | 語句數 | 組成 | 結果 |
|---|---|---|---|
| 00-precheck-q1q8 | 44 | 全 SELECT | PASS（唯讀證明） |
| 01-indexes | 18 | 14 CREATE INDEX + BEGIN/COMMIT + 2 SELECT | PASS |
| 02-ocr-v2-schema | 21 | 2 CREATE TABLE + 8 INDEX + 7 COMMENT + 2 SELECT + txn | PASS |
| 03-derived-step1 | 10 | 2 INSERT + 1 DO（plpgsql PASS）+ 3 SELECT + 2 txn | PASS |
| 04-quality-dryrun | 4 | 全 SELECT | PASS（唯讀證明） |
| 05-quality-apply | 6 | 1 UPDATE + 1 DO（plpgsql PASS）+ 2 SELECT + txn | PASS |
| 06-views | 20 | 1 函數 + 5 VIEW + 6 COMMENT + 6 SELECT + txn | PASS；COALESCE×3、裸布林×0 |
| 07-constraints | 62 | 24 DO（12 ADD+12 VALIDATE，plpgsql 全 PASS）+ 14 SELECT + 12 txn | PASS |
| 08-verify | 12 | 全 SELECT | PASS（唯讀證明） |

全域：9 檔 AST 掃描**無可執行 DELETE/DROP/TRUNCATE**（回滾 SQL 僅在檔頭註解）；
可執行 UPDATE 僅 05 一支、INSERT 僅 03 兩支；每檔檔頭四要素齊全。
原檔完整性：`sql/*.sql`（15 支）+ 兩份 reports 執行前後 sha256 比對全 OK，未修改。
