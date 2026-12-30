# admission-ai P0 DB 執行包：靜態驗證結果與執行順序

- 日期：2026-12-30。執行者：parent 經 Neon Console SQL Editor；本文件作者（子代理 E）未連 DB。
- 凍結基線：Neon `neondb` 41 表；`department_admissions`=4,566（115=2,206、116=2,162、111–114 各 48–51）、
  `schools`=129、`departments`=2,172、`admission_programs`=2,172、quality READY 4,287 / PARTIAL 81 / NULL 198。
- 備份 branch：`p0-baseline-20261230`（已建）。所有寫入步驟的最終回滾手段是此 branch / PITR，
  執行前先在 Console 確認 branch 存在且指向凍結基線。
- 依據文件：`reports/schema-map.md`、`reports/db-organize-notes.md`、`reports/116-reconciliation.md`、
  `reports/ocr-method-validation.md`。

---

## 1. SQL 靜態驗證結果

方法：`pglast` v8.9（libpg_query，真 PostgreSQL 文法）解析全部 20 支 SQL；
以 migrations 001–021（origin/main `2c8fce8`，`git show` 讀取）建表/欄位/唯一鍵目錄
（40 表，與 schema-map 及基線 41 表 = 40 + `schema_migrations` 吻合），逐支核對
引用表、限定欄位（`alias.column`）、INSERT 目標欄、CREATE INDEX 欄位、
ON CONFLICT arbiter 是否對應 migration 唯一鍵、FK 目標是否唯一、危險語句（AST 層級）、冪等性。

### 1.1 逐檔結論

| 檔案 | 語句數 | 語法 | 引用表/欄位 | 危險語句 | 冪等性 | 結論 |
|---|---|---|---|---|---|---|
| `sql/db-organize.sql` | 52（32 SELECT、14 CREATE INDEX、6 DO） | PASS；DO 內 12 支 `ADD CONSTRAINT … NOT VALID` 另行抽出解析亦 PASS，欄位皆存在 | PASS；§3.1/§3.2 的 64 校 universe 與 migrations 005+007 種子逐碼比對完全一致（64 碼、無重複） | 無可執行 DELETE/DROP/TRUNCATE；§4 刪除模板 3 支全註解；12 支 VALIDATE 全註解 | 索引全 `IF NOT EXISTS`；約束 DO 區塊查 `pg_constraint` 後才 ADD | 可執行，但**必須分段**（見 F3） |
| `sql/algorithm-views.sql` | 12（1 函數、5 view、6 COMMENT） | PASS；`v_historical_results_unified` UNION 兩側型別對齊（score 皆 TEXT、計數皆 INTEGER） | PASS，全部限定欄位存在於 migrations | 無 | 全 `CREATE OR REPLACE` | 可執行；`is_research_only` 有 NULL 語義問題（F4），趨勢 view 語義待 Q1 |
| `sql/ocr-v2-schema.sql` | 17（2 CREATE TABLE、8 CREATE INDEX、7 COMMENT） | PASS | PASS；5 支 FK 目標皆為唯一鍵（含複合 FK `(run_id, academic_year, school_code)`、`(run_id, image_sha256, page_num)`，及 `schools(school_code)`） | 無 DELETE 語句（5 處 `ON DELETE` 為 FK 動作）；§3.2 UPDATE 全註解 | `IF NOT EXISTS`；不寫資料列；唯一 metadata 寫入是舊表 COMMENT | 可直接執行（建空表）；資料載入等 OCR 全量（§4 階段 C） |
| `sql/derived-tables-rebuild.sql` | 5（3 INSERT、2 SELECT） | PASS | PASS；3 支 INSERT 欄位皆存在，NOT NULL 欄皆有來源（`department_name_year`←`departments.name`、`item_name`←`second_stage_items.name`） | 無 | 3 支全 `ON CONFLICT DO NOTHING`，arbiter 皆對應 migration 唯一鍵 | 分三段、時機不同（見 §3 步驟 5/7）；`row_source_links` 先答 Q5 |
| `sql/quality-recompute.sql` | 5（2 SELECT、BEGIN、1 UPDATE、COMMIT） | PASS | PASS；UPDATE 欄位 `quality_status/null_reason/updated_at` 皆存在，值域符合 017 大寫 CHECK | 唯一可執行 UPDATE 在本檔（預期內） | `IS DISTINCT FROM` 守衛，重跑影響 0 列 | 可執行，但**整檔貼上會跳過 dry-run 審查**（F3）；須在子表重建後 |
| `sql/*.template.sql`（10 支） | — | **原樣不可解析**：VALUES 只有註解範例列，空 VALUES 在 PG 是語法錯誤（產生器 docstring 明示 NOT runnable） | 將範例列取消註解後形狀可解析；INSERT 欄位與 10 支 ON CONFLICT arbiter 皆對應 migration 唯一鍵 | 無 | 產生器輸出全 `ON CONFLICT DO NOTHING`、每檔 ≤1,000 VALUES 列 | **絕不可直接貼 template**；只貼桌面產生器輸出。範例列全 NULL，取消註解執行也會撞 NOT NULL（position/subject/source_text 等） |
| `sql/selftest/*.sql`（5 支） | 各 2 | PASS | PASS | 無 | ON CONFLICT | **絕不可在正式 DB 執行**：含合成樣本列（001012 等），會寫入假資料。僅供產生器形狀自測；且 10 表中僅 5 表有 selftest（apcs/sequences/special/tech 兩表未自測） |

全域檢查：20 支 SQL 以 AST 掃描，**無任何可執行 DELETE / DROP / TRUNCATE**；
可執行 UPDATE 僅 quality-recompute 1 支；INSERT 共 13 支（10 template 形狀 + 3 衍生表）
arbiter 全數對應 migration 唯一鍵；22 支 CREATE INDEX（db-organize 14 + ocr-v2 8）
欄位全數存在且全帶 `IF NOT EXISTS`。

### 1.2 發現（執行前須知，依嚴重度）

- **F1【阻擋子表重建解讀】`departments`=2,172 與 115 年 `department_admissions`=2,206 的算術矛盾。**
  FK 保證每列 da 引用的 department 存在，故 115 年 distinct department ≤2,172，
  即至少 34 列 115 da 與另一列共用同一 department（`UNIQUE(year, department_id, program_id)`
  允許同系同年多列，只要 program_id 不同）。「差 34 系碼」因此**不必然是主檔缺 34 系**，
  更可能是同系多列 da（性別分列、希望組、或 program 逐列建立的副作用）。
  此事與 `admission_programs`=2,172 異常可能同源，子表產生器的 join
  （year+校碼+系碼+program_type='application'）若命中多列 da，子表列會複製到每個 admission_id，
  計數膨脹。先跑 Q1/Q4 的重複 da 查詢再載入子表。
- **F2【阻擋證據鏈】`row_source_links` guard 可能靜默部分成功或錯連。**
  guard 只要求 `tier='official' AND research_only=FALSE AND import_approved=TRUE`，
  不檢查 `source_records.status`，且 `ORDER BY created_at LIMIT 1` 在同年有多個 official
  source 時把全部 4,368 列連到最早一筆（若來源是逐校建立，語義錯誤）。
  若只有一年有合格 source，另一年靜默插入 0 列，之後 quality 的 evidenceChain 規則
  （全域 `count(row_source_links)>0`）會把未連年份全部打成 PARTIAL。先跑 Q5。
- **F3【操作陷阱】兩支檔案不可整檔貼上。**
  (a) `quality-recompute.sql` 整檔貼上 = dry-run 與 UPDATE 連續執行，失去審查點；
  必須先只貼 STEP 1，看完分布再貼 STEP 2。
  (b) `db-organize.sql` 整檔貼上 = §0 盤點結果還沒看，§1 索引與 §2 約束已執行；
  §2 的驗證 SELECT 不會 gate 後面的 DO 區塊——有違規列時約束仍以 NOT VALID 加入
  （僅約束新寫入，設計如此，但執行者須知情）。必須逐段貼：§0 → §3 → §1 →（其餘步驟後）§2 逐項。
- **F4【view 語義】`is_research_only` 在 `source_id IS NULL` 時為 NULL 而非 FALSE**
  （`v_admission_wide` 與 `v_historical_results_unified` 皆然）。
  演算法端 `WHERE NOT is_research_only` 會靜默排除這些列；
  `SELECT count(*) WHERE is_research_only` 預期 0 也測不出 NULL 列數。
  建議建 view 前先把兩處改為 `COALESCE(ds.source_type = 'research_only', FALSE)`，
  或接受現況並在演算法端用 `WHERE is_research_only IS NOT TRUE`。先跑 Q7 量測影響列數。
- **F5【重建是 additive，不修正 drift】** 子表與衍生表全 `ON CONFLICT DO NOTHING`：
  DB 現存列（apcs 29、schedule 6，以及其餘子表實際列數未知，基線僅稱「多空」）
  不會被更新或刪除。001012 stage2 的 55 列 drift、rules +2、special +6 等
  若現存於 DB，重建後計數將高於預期且舊列殘留。載入前必須先盤點子表現況（Q6）
  並裁決 drift 處置；本執行包不含任何刪除，清除 drift 須另案（branch 備份 + 逐列清單）。
- **F6【冪等但會掩蓋漂移】** `IF NOT EXISTS`（索引/表）與 DO 區塊以 conname 查存在性
  （未限定 conrelid）：同名但定義不同的既有物件會被靜默跳過，§5 驗證只查名稱存在。
  執行後須比對 `pg_get_indexdef` / `pg_get_constraintdef` 與檔案定義（步驟 10 附查詢）。
  同理 `ocr_runs/ocr_cells_v2` 若曾以舊定義建過，`IF NOT EXISTS` 不會升級 schema。
- **F7【約束時機】** §2 約束即使 NOT VALID 也立即約束新寫入：
  `schools_school_code_format` 會擋 TEST 校碼新列、program_type 值域會擋非四值標籤、
  multiplier 非負會擋負倍率。為免擋住子表/OCR 載入，§2 排在所有載入之後（§3 步驟 9）。
- **F8【產生器】** `gen-child-rebuild-sql.py` 靜態檢查：字串跳脫（`''`）正確、≤1,000 列分檔、
  115 日期經 `rocToIsoDate` 已是 ISO（`::date` 安全）、116 日期經 `roc_date` 轉換；
  `num()` 會剝除非數字字元（倍率原文若含範圍字串會被靜默改值，桌面執行時抽查輸出）。
  產生器不去重：同 admission 同 subject 的 screening rules 第二列會被 ON CONFLICT 靜默丟棄，
  載入後計數若少於預期先查此因。

---

## 2. 執行前必須先查清的問題（唯讀查詢）

以下全部唯讀，可在步驟 1 一併執行並存檔。Q1–Q5 為任務指定五題，Q6–Q8 為驗證發現的必要補充。

### Q1. `admission_programs`=2,172 成因（與 UNIQUE(year, program_type) 矛盾）

```sql
-- 約束實況：migration 001 應有 UNIQUE (year, program_type)
SELECT conname, contype, pg_get_constraintdef(oid) AS definition
FROM pg_constraint WHERE conrelid = 'admission_programs'::regclass;

-- 分布：若每 (year, program_type) 有上千列，約束在 Neon 不存在/曾被移除
SELECT year, program_type, count(*) AS n,
       count(DISTINCT name) AS distinct_names
FROM admission_programs GROUP BY year, program_type ORDER BY year, program_type;

-- program 被引用情形：逐系 program 會呈現「一 program 一 da」
SELECT count(*) AS programs_total,
       count(*) FILTER (WHERE da.id IS NULL) AS orphan_programs,
       count(DISTINCT da.id) AS referenced_by_da
FROM admission_programs ap
LEFT JOIN department_admissions da ON da.program_id = ap.id;

SELECT n_da_per_program, count(*) AS programs FROM (
  SELECT ap.id, count(da.id) AS n_da_per_program
  FROM admission_programs ap
  LEFT JOIN department_admissions da ON da.program_id = ap.id
  GROUP BY ap.id) t GROUP BY n_da_per_program ORDER BY 1;

-- 名稱樣本：看 name 是管道名還是系所名
SELECT year, program_type, name, created_at FROM admission_programs
ORDER BY created_at LIMIT 20;
```

判讀：約束不存在 + 每 (year,type) 上千列 + 一 program 對一 da ⇒ 匯入時逐列建 program，
`program_type` 語義仍可用（分組鍵不變），但 `UNIQUE(year, department_id, program_id)`
不再保證同系同年同管道唯一（F1）。修復（合併 program 列、重建約束）不在本包範圍，另案裁決；
本包所有 join 皆以 program_type 過濾，不受 program 列數影響，唯 F1 的重複 da 須先量測（Q4）。

### Q2. 004332 是否入庫（116）

```sql
SELECT d.department_code, d.name, s.school_code
FROM departments d JOIN schools s ON s.id = d.school_id
WHERE d.department_code = '004332';

SELECT da.year, da.quota, da.quality_status, ap.program_type,
       da.source_url, da.source_html_sha256, da.parser_version
FROM department_admissions da
JOIN departments d ON d.id = da.department_id
JOIN admission_programs ap ON ap.id = da.program_id
WHERE d.department_code = '004332' ORDER BY da.year;

-- 若 116 列存在，其子表列數（對帳推論 rules +3、stage2 +2）
SELECT (SELECT count(*) FROM screening_subject_rules r
        JOIN department_admissions a ON a.id = r.admission_id
        JOIN departments d ON d.id = a.department_id
        WHERE d.department_code='004332' AND a.year=116) AS rules_116,
       (SELECT count(*) FROM second_stage_items r
        JOIN department_admissions a ON a.id = r.admission_id
        JOIN departments d ON d.id = a.department_id
        WHERE d.department_code='004332' AND a.year=116) AS stage2_116;
```

判讀：116 da 列存在 ⇒ baseline 2,162 含 004332，子表預期計數以含 004332 版為準
（rules 5,798、stage2 4,089）；不存在 ⇒ 2,162 由其他列組成，須回頭對帳，且產生器
116 輸入若含 004332，其子表列會因 join 不到 da 而靜默丟棄（計數短少即此因）。

### Q3. `schools`=129 的非 64 校清單

直接執行 `db-organize.sql` §3.1（65 列預期，附 dept_count/admission_count/年度範圍）
與 §3.2（64 校缺漏，應 0 列），另補：

```sql
SELECT count(*) AS schools_total,
       count(*) FILTER (WHERE school_code !~ '^[0-9]{3}$') AS non_3digit,
       count(*) FILTER (WHERE school_code LIKE 'TEST%') AS test_rows,
       count(*) FILTER (WHERE name ILIKE '%test%') AS test_names
FROM schools;
SELECT school_code, name, created_at FROM schools
WHERE school_code !~ '^[0-9]{3}$' ORDER BY created_at;
```

判讀：`dept_count=0` 且格式異常/TEST 者為孤兒候選（刪除仍須逐列裁決，§4 模板）；
有 departments 且 admission 年度落在 111–114 者可能是歷史/技專學校，
影響 OCR v2 的 `schools(school_code)` FK 載入（階段 C 前須裁決是否保留主檔）。
格式異常列存在時，§2.1 約束不可 VALIDATE（維持 NOT VALID 並記錄）。

### Q4. `departments` 差 34（2,172 vs 115 母體 2,206）

```sql
-- 逐年 distinct department 與 program_type 分布（同時答衍生表預期 4,368 是否成立）
SELECT da.year, ap.program_type, count(*) AS da_rows,
       count(DISTINCT da.department_id) AS distinct_departments,
       count(DISTINCT da.program_id) AS distinct_programs
FROM department_admissions da
JOIN admission_programs ap ON ap.id = da.program_id
GROUP BY da.year, ap.program_type ORDER BY da.year, ap.program_type;

-- 同系同年同管道多列 da（F1 核心量測；子表 join 膨脹風險）
SELECT da.year, s.school_code, d.department_code, d.name, ap.program_type,
       count(*) AS da_rows
FROM department_admissions da
JOIN departments d ON d.id = da.department_id
JOIN schools s ON s.id = d.school_id
JOIN admission_programs ap ON ap.id = da.program_id
GROUP BY da.year, s.school_code, d.department_code, d.name, ap.program_type
HAVING count(*) > 1 ORDER BY da.year, da_rows DESC, d.department_code;

-- departments 主檔構成與孤兒
SELECT count(*) AS departments_total,
       count(*) FILTER (WHERE academic_year IS NULL) AS year_null,
       count(*) FILTER (WHERE academic_year IS NOT NULL) AS year_tagged
FROM departments;
-- 孤兒清單與系碼跨校重複：db-organize.sql §3.3 後兩支
-- 精確缺哪 34 系碼：§3.4 模板，需外部 115 母體 2,206 碼清單（桌面 gate-115 產出 VALUES）
```

判讀：若重複 da 恰為性別分列/希望組等合法多列，子表產生器 join 會把同一系子表
複製到各列——須先裁決子表應掛哪一列（或接受複製並修正預期計數），再載入。
若 115 distinct_departments = 2,172 且重複列 = 34，差額完全由重複 da 解釋，
主檔不缺系；§3.4 外部清單比對仍建議做，以排除「缺系 + 更多重複」的組合。

### Q5. `row_source_links` guard 是否會生效、連到誰

```sql
-- guard 候選（derived-tables-rebuild.sql 內建 pre-check 的加強版）
SELECT academic_year, source_name, tier, status, verification_level,
       research_only, import_approved, created_at
FROM source_records WHERE academic_year IN (115, 116)
ORDER BY academic_year, created_at;

-- 每年合格候選數：應恰為 1；0 = 該年靜默插入 0 列；>1 = 全部連到最早一筆，須裁決
SELECT academic_year, count(*) AS guard_candidates
FROM source_records
WHERE academic_year IN (115, 116) AND tier = 'official'
  AND research_only = FALSE AND import_approved = TRUE
GROUP BY academic_year ORDER BY academic_year;

-- 現況：已有連結數與指向
SELECT table_name, count(*) AS links, count(DISTINCT source_id) AS sources
FROM row_source_links GROUP BY table_name;
```

判讀：兩年各恰 1 個候選且 status 為 `rows_mapped`/`evidence_verified` ⇒ 可執行衍生表第 3 段。
候選 0 ⇒ 不執行該段（不可放寬 guard 到 research_only，紅線），且 quality 執行前
須知 evidenceChain 規則將因全域 count=0 而不生效（設計如此）。
候選 >1 或 status 停在 `source_exists` ⇒ 停，先裁決來源對映再執行。

### Q6. 子表現況（F5：重建前盤點，決定預期計數解讀）

執行 `db-organize.sql` §3.5（逐年子表覆蓋），另補逐表總數：

```sql
SELECT 'screening_subject_rules' tbl, count(*) n FROM screening_subject_rules
UNION ALL SELECT 'second_stage_items', count(*) FROM second_stage_items
UNION ALL SELECT 'screening_sequences', count(*) FROM screening_sequences
UNION ALL SELECT 'review_requirements', count(*) FROM review_requirements
UNION ALL SELECT 'special_requirements', count(*) FROM special_requirements
UNION ALL SELECT 'apcs_requirements', count(*) FROM apcs_requirements
UNION ALL SELECT 'admission_schedule', count(*) FROM admission_schedule
UNION ALL SELECT 'admission_notices', count(*) FROM admission_notices
UNION ALL SELECT 'tech_screening_groups', count(*) FROM tech_screening_groups
UNION ALL SELECT 'tech_screening_items', count(*) FROM tech_screening_items
UNION ALL SELECT 'department_year_identity', count(*) FROM department_year_identity
UNION ALL SELECT 'classification_evidence', count(*) FROM classification_evidence
UNION ALL SELECT 'row_source_links', count(*) FROM row_source_links
ORDER BY tbl;
-- 001012 drift 現況
SELECT a.year, count(*) AS stage2_rows FROM second_stage_items r
JOIN department_admissions a ON a.id = r.admission_id
JOIN departments d ON d.id = a.department_id
WHERE d.department_code = '001012' GROUP BY a.year ORDER BY a.year;
```

### Q7. `source_id IS NULL` 規模（F4 影響）與 research_only 隔離

```sql
SELECT year, count(*) AS da_rows,
       count(*) FILTER (WHERE source_id IS NULL) AS source_null
FROM department_admissions GROUP BY year ORDER BY year;
-- research_only 隔離：db-organize.sql §3.6（應皆 0）
SELECT count(*) AS individual_rows FROM historical_admission_results
WHERE result_type = 'individual';  -- 應 0；>0 為資料事故
```

### Q8. 權重格式與 quality NULL 分布（views/quality 前置）

執行 `db-organize.sql` §0.5、§0.7、§2.7 的 SELECT：
quality NULL 198 應全在 111–114；權重樣本若多為 `30~40`/`依簡章` 等非純數字，
`admission_parse_weight` 回 NULL（安全但覆蓋率低，演算法端須看 unparsed 計數）。

---

## 3. 執行順序

總覽（階段 A 現在可執行；B 等桌面資料產生器；C 等 OCR 全量）：

| 步驟 | 內容 | 階段 | 寫入性 |
|---|---|---|---|
| 0 | 確認備份 branch + 基線快照 | A | 唯讀 |
| 1 | 唯讀盤點：db-organize §0、§3 + Q1–Q8 | A | 唯讀 |
| 2 | 索引：db-organize §1（14 支） | A | DDL |
| 3 | 衍生表（一）：department_year_identity；row_source_links（Q5 通過才做） | A | INSERT（additive） |
| 4 | views：algorithm-views.sql 全檔 | A | DDL（OR REPLACE） |
| 5 | OCR schema：ocr-v2-schema.sql §1–§3.1 | A（建表）；資料載入 C | DDL + COMMENT |
| 6 | 子表重建：桌面產生器輸出 10 表分批 | B | INSERT（additive） |
| 7 | 衍生表（二）：classification_evidence（須在步驟 6 後） | B | INSERT（additive） |
| 8 | quality dry-run：quality-recompute STEP 1 | B（步驟 6/7 後才有意義） | 唯讀 |
| 9 | quality update：STEP 2 + 驗證 | B | UPDATE（115/116） |
| 10 | 約束：db-organize §2 逐項 + VALIDATE；§5 總驗證 | A 可做但建議最後（F7） | DDL |

### 步驟 0：備份確認與基線快照

- 動作：Console 確認 branch `p0-baseline-20261230` 存在；執行下查詢存檔為對照基線。
- 預期：schools 129、departments 2,172、programs 2,172、da 4,566、ocr 57,475。
- 失敗：branch 不存在或數字不符基線 ⇒ 停，先重建備份/釐清漂移，不進入寫入步驟。

```sql
SELECT (SELECT count(*) FROM schools) AS schools,
       (SELECT count(*) FROM departments) AS departments,
       (SELECT count(*) FROM admission_programs) AS programs,
       (SELECT count(*) FROM department_admissions) AS da,
       (SELECT count(*) FROM ocr_cell_results) AS ocr;
```

### 步驟 1：唯讀盤點（現在可執行）

- 動作：分段貼 `db-organize.sql` §0（0.1–0.9）、§3（3.1–3.3、3.5、3.6；3.4 待外部清單），
  加本文件 Q1–Q8。全部結果存回 `reports/`（建議 `reports/db-inventory-20261230.md`）。
- 預期：41 表；§0.4 顯示 programs 異常分布；quality 分布符合基線；§3.2 缺校 0 列；
  §3.6 research_only 引用 0；Q7 individual 0。
- 決策點：Q1/Q4 重複 da 量測決定步驟 6 的 join 解讀；Q5 決定步驟 3 是否含 row_source_links；
  Q3 格式異常列決定步驟 10 的 VALIDATE 範圍；Q6 子表現況決定步驟 6 預期計數
  （現存列 + 新增列，drift 列不消失，F5）。
- 失敗/異常：任一數字與基線不符 ⇒ 記錄並停在唯讀階段，先裁決再寫入。無回滾需求（唯讀）。

### 步驟 2：索引（現在可執行）

- 動作：貼 `db-organize.sql` §1 全段（14 支 `CREATE INDEX IF NOT EXISTS`）。
  前提：步驟 1 §0.3 確認目標表/欄位在 Neon 實況存在（靜態驗證僅對 migrations）。
- 預期：14 索引建立；重跑無錯誤、無變化。最大表 57k 列，鎖表可忽略，不用 CONCURRENTLY。
- 驗證：§5.1 應回 14 列；另比對定義防 F6：
  `SELECT indexname, indexdef FROM pg_indexes WHERE indexname LIKE 'idx\_%' ORDER BY 1;`
  與 §1 定義逐支核對（同名異定義時 §5.1 仍顯示存在）。
- 回滾：逐支 `DROP INDEX IF EXISTS <name>;`（不影響資料）；或 branch 還原。

### 步驟 3：衍生表（一）（現在可執行，row_source_links 有條件）

- 動作：`derived-tables-rebuild.sql` 第 1 段（department_year_identity），
  Q5 通過時加第 3 段（row_source_links，含其 pre-check SELECT 先看）。
  第 2 段 classification_evidence **不在此步**（等步驟 6 子表，否則以現存稀疏/drift
  stage2 種證據列；雖可重跑補新列，drift 項目的證據列會殘留）。
- 預期：identity 115=2,206、116=2,162（前提：115/116 da 全為 program_type='application'
  且無 TEST 校；Q4 分布若顯示其他 program_type 或重複 da，預期值以
  distinct (department, year, code) 為準，ON CONFLICT 自動去重）。
  row_source_links 兩年合計 4,368（Q5 兩年各 1 候選時）。
- 驗證：檔末 Verification 查詢（此時 classification_evidence 段應為現況值，非預期終值）。
- 回滾：additive 且帶標記，可精確刪除本批：
  `DELETE FROM department_year_identity WHERE identity_notes LIKE 'p0-rebuild%';`
  `DELETE FROM row_source_links WHERE notes = 'p0-rebuild';`
  （執行前先 SELECT 同條件計數核對；或 branch 還原。）

### 步驟 4：views（現在可執行）

- 動作：貼 `algorithm-views.sql` 全檔。建議先套 F4 修正
  （兩處 `COALESCE(ds.source_type = 'research_only', FALSE)`）再執行，
  並把修正回寫檔案保持一致；不修正則記錄演算法端須用 `IS NOT TRUE`。
  前提：Q8 權重格式已看。
- 預期：1 函數 + 5 view 建立；重跑 OR REPLACE 無副作用
  （注意：OR REPLACE 不能改欄位名/型別/順序，未來擴欄須 DROP 重建）。
- 驗證：`v_admission_wide` 逐年列數 = da 逐年列數（2,206/2,162/48–51）；
  `v_quality_summary` 合計 READY 4,287 / PARTIAL 81 / NULL 198；
  `is_research_only` 為 TRUE 者 0 列、為 NULL 者 = Q7 的 source_null 合計（未套 F4 修正時）。
  趨勢 view 可建，但 program_type 分組結論等 Q1 裁決後才可引用。
- 回滾：`DROP VIEW v_department_trend_pivot, v_department_trend, v_admission_wide,
  v_historical_results_unified, v_quality_summary; DROP FUNCTION admission_parse_weight(TEXT);`

### 步驟 5：OCR v2 schema（建表現在可執行；載入等 OCR 全量）

- 動作：貼 `ocr-v2-schema.sql` §1、§2、§3.1（§3.2 狀態欄維持註解，裁決後另行）。
- 預期：`ocr_runs`、`ocr_cells_v2` 空表 + 8 索引；舊表 COMMENT 更新為 SUPERSEDED 說明。
  表總數 41 → 43。
- 驗證：檔末註解查詢取消註解執行：兩表存在、列數皆 0；
  `\d` 等價查詢確認欄位與檔案一致（防 F6 既有異定義表被跳過）。
- 回滾：空表可 `DROP TABLE ocr_cells_v2, ocr_runs;`；
  舊表 COMMENT 還原為 migration 019 原文：
  `COMMENT ON TABLE ocr_cell_results IS 'P6.10 research_only OCR cell results for fixed-layout sieve reports (25 columns).';`
- 載入閘門（階段 C）：OCR 全量（256 張）完成 + block 偵測（希望組/APCS 區塊分離、
  同系碼性別分列）+ 歷史校碼對 `schools` FK 的裁決（Q3）+ confidence 尺度確認
  （0–100，tesseract 原生；0–1 尺度會通過 CHECK 但語義錯誤）後，
  才以 importer 寫入，遵守檔內 §4 寫入規範（research_only=TRUE、不覆寫、supersedes 鏈）。

### 步驟 6：子表重建（等桌面資料產生器）

- 前置（桌面）：`export-115-normalized.ts` 產 `normalized-115.json`（2,206 筆、failures 0）、
  116 candidate JSON 就緒；跑 `gen-child-rebuild-sql.py` 產出分批檔（每檔 ≤1,000 列）。
  產生器輸出先核對其印出的逐表 115/116 列數 vs 下表預期，差異先解釋再貼 DB。
- 前置（DB）：Q4 重複 da 已裁決；Q6 子表現況已盤點；001012 drift 處置已裁決
  （建議採官方重解析 3 列，但現存 55 列不會被 ON CONFLICT 刪除——
  若要清除 drift 須另案刪除程序，本步不做；未清除前 stage2 115 計數 = 現存 + 新增 - 衝突）。
- 順序：screening_subject_rules → second_stage_items → screening_sequences →
  review_requirements → special_requirements → apcs_requirements（僅 115）→
  admission_schedule → admission_notices → tech_screening_groups → tech_screening_items
  （items join groups，必須最後；group 缺失的 item 會靜默丟棄，計數短少先查此因）。
  每表 part 檔依序貼，貼完跑該表 Verification。
- 預期終值（DB 原為空表時；非空時以 Q6 現況 + 新增解讀）：

  | 表 | 115 | 116 | 備註 |
  |---|---|---|---|
  | screening_subject_rules | 5,963 | 5,798 | DB baseline 曾 5,965（+2 drift） |
  | second_stage_items | 4,228（或 4,176，見對帳） | 4,089 | 001012 drift 未清時更高 |
  | screening_sequences | 11,789 | 11,259+ | 116 含 004332 增量未知 |
  | review_requirements | 2,205 | 2,162 | 101 校 1 列無 review |
  | special_requirements | 13,230 | 213 | DB baseline 曾 13,236（+6） |
  | apcs_requirements | 387 | 0 | 116 不重建（parser 缺陷）；現存 29 列不被覆寫 |
  | admission_schedule | 2,205 | 2,162 | 現存 6 列不被覆寫 |
  | admission_notices | 6,662 | 2,162 | 116 為 review_items 形狀，非官方備註 |
  | tech_screening_groups / items | 65 / 170 | 60 / 148 | |

- 失敗模式：單一 INSERT 為原子單位，一列撞 NOT NULL/CHECK（如 special kind 值域、
  tech weight_status、screening status）整批 1,000 列全失敗——修正產生器輸入後重貼該 part
  即可（ON CONFLICT 保證已成功 part 重貼無副作用）。
  join 不到 da 的列靜默丟棄（004332、系碼錯誤）：Verification 計數短少時，
  以產生器列數 - DB 增量定位丟棄規模，不可假設全數入庫。
- 回滾：子表列無批次標記欄，精確回滾僅在「載入前該表該年為空」時可用
  `DELETE FROM <表> WHERE admission_id IN (SELECT id FROM department_admissions WHERE year IN (115,116));`
  （先 SELECT 計數核對、branch 已備份才執行）；否則 branch 還原。

### 步驟 7：衍生表（二）classification_evidence（步驟 6 後）

- 動作：`derived-tables-rebuild.sql` 第 2 段。
- 預期：= second_stage_items 115+116 列數（baseline 口徑 4,231+4,089=8,320；
  重解析口徑以步驟 6 實際 stage2 計數為準），status 全 `unverified`。
- 驗證：檔末 Verification 三表逐年計數與步驟 3/6 結果一致。
- 回滾：`DELETE FROM classification_evidence WHERE rule_version = 'p0-rebuild-v1';`（先核對計數）。

### 步驟 8：quality dry-run（步驟 6/7 後）

- 動作：**只貼** `quality-recompute.sql` STEP 1（WITH … SELECT），不貼全檔（F3）。
- 預期：115/116 的 current → new 分布。子表齊全時多數轉 READY；
  PARTIAL 應可逐列歸因（quota/source_url/sha256/parser_version 缺、無 stage2/review、
  無證據鏈）。001 校：stage2 重解析後 drift 消失，001 轉 READY 是預期結果；
  若 drift 未清而 001 仍應 PARTIAL，依檔頭說明人工維持
  `null_reason='secondStageRowCountDrift'`，不在本步自動裁決。
  row_source_links 若只連一年，另一年全 PARTIAL（evidenceChain）——出現此分布先回 Q5，不要直接進步驟 9。
- 失敗：分布與預期不符 ⇒ 停，查子表覆蓋（§3.5 重跑）與證據鏈，不執行 UPDATE。

### 步驟 9：quality update

- 前置：步驟 8 分布已審查通過；建議先存 per-row 快照供精確回滾
  （Console 匯出 `SELECT id, year, quality_status, null_reason FROM department_admissions WHERE year IN (115,116);`
  或經裁決建備份表；否則回滾只能靠 branch）。
- 動作：貼 STEP 2（BEGIN…UPDATE…COMMIT）+ 檔末 Verification。
  注意 Neon SQL Editor 若自動包交易，BEGIN/COMMIT 仍可執行；貼上前確認編輯器不會
  把 STEP 1 殘留內容一併送出。
- 預期：115/116 quality 分布 = STEP 1 的 new_status 分布；111–114 不受影響（NULL 198 不變）；
  QUARANTINE 不被降級；重跑影響 0 列。
- 驗證：`v_quality_summary` 逐年核對；抽查 PARTIAL 列 null_reason 原因碼與實際缺項一致。
- 回滾：以快照逐列還原，或 branch 還原（會連帶還原步驟 6/7，須重跑）。

### 步驟 10：約束與總驗證（最後）

- 動作：`db-organize.sql` §2 逐項：先看該項驗證 SELECT，違規 0 列才貼 DO 區塊，
  再取消註解對應 `VALIDATE CONSTRAINT` 執行；有違規列則維持 NOT VALID 並記錄
  （不改寫歷史資料湊驗證）。共 12 約束：校碼/系碼格式 ×6、program_type 值域 ×2、
  年度範圍 ×1、multiplier 非負 ×3。§2.7 quality DEFAULT 維持不執行（政策裁決）。
  排最後理由見 F7。
- 預期：12 約束存在，違規 0 者 `convalidated=true`。
- 驗證：§5 全段（14 索引、12 約束、基線列數 schools/departments/da/ocr 不變）；
  另以 `pg_get_constraintdef` 比對定義防 F6；`v_quality_summary` 與步驟 9 結果一致；
  表總數 43（+ocr_runs/ocr_cells_v2）。
- 回滾：逐支 `ALTER TABLE <表> DROP CONSTRAINT IF EXISTS <名>;`（不影響資料）。

---

## 4. 階段劃分摘要

- **現在可直接執行**：步驟 0–5（盤點、索引、identity/證據鏈衍生、views、OCR 空表），
  以及步驟 10 約束（技術上可先做，建議最後）。全部 additive / OR REPLACE / NOT VALID，
  無刪除、無覆寫，逐項可回滾。
- **等桌面資料產生器**：步驟 6 子表重建（115 raw HTML 與 116 candidate 只在桌面）、
  步驟 7 classification_evidence、步驟 8/9 quality 重算。
  前置裁決：Q4 重複 da、Q6 drift 處置、Q2 004332。
- **等 OCR 全量**：ocr_runs/ocr_cells_v2 資料載入（schema 已在步驟 5 建好），
  及後續 historical 域回填；前置：block 偵測、歷史校碼 FK 裁決、confidence 尺度確認。
- **不在本包範圍**（須另案裁決）：admission_programs 合併與 UNIQUE 重建、
  非 64 校/孤兒列刪除、drift 列清除、quality NULL 198 評級、舊 OCR 表狀態欄（§3.2）。

## 5. 執行紀錄模板（parent 執行時填）

| 步驟 | 執行時間 | 結果（列數/分布） | 與預期差異 | 處置 |
|---|---|---|---|---|
| 0 備份確認 | | | | |
| 1 唯讀盤點（Q1–Q8） | | | | |
| 2 索引 §1 | | | | |
| 3 衍生表（一） | | | | |
| 4 views | | | | |
| 5 OCR schema | | | | |
| 6 子表重建（逐表） | | | | |
| 7 classification_evidence | | | | |
| 8 quality dry-run | | | | |
| 9 quality update | | | | |
| 10 約束 + §5 驗證 | | | | |
