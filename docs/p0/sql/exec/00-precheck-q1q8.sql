-- ============================================================================
-- 00-precheck-q1q8.sql — 唯讀盤點（執行包步驟 0+1）
-- 來源：reports/DB-EXECUTION-PACKAGE.md（步驟對照見 reports/lane2-exec-prep.md）
--       原始 SQL 逐字擷取自 sql/*.sql，未改原檔；本檔為 sql/exec/ 分段版。
-- 目的：確認備份基線、§0 現況、§3 對帳、Q1-Q8 全部答案；本檔零寫入。
-- 預期影響：0 列寫入；僅 SELECT。結果須存檔（建議 reports/db-inventory-20261230.md）。
-- 執行前條件：先在 Neon Console 確認備份 branch p0-baseline-20261230 存在且指向凍結基線；確認目前 branch=production、db=neondb。任一基線數字不符即停在唯讀階段。
-- 失敗回滾：唯讀，無回滾需求。
-- 【Neon SQL Editor 操作陷阱】多語句貼上時，編輯器可能只顯示最後一支
--   查詢的結果（或在第一支錯誤處停止）。本檔把「摘要/驗證」放在最後一支，
--   整檔貼上至少能看到結論；需要逐支明細時，依編號標記逐段選取執行並存檔。
--   執行前確認編輯器選的是 production branch / neondb，且備份 branch
--   p0-baseline-20261230 存在（見 00 檔頭）。不要把 sql/*.template.sql 或
--   sql/selftest/*.sql 貼進正式 DB（執行包 F3/§1.1）。
-- ============================================================================


-- 步驟 0 基線快照（預期 schools 129 / departments 2172 / programs 2172 /
-- da 4566 / ocr 57475；不符即停，不要進入 01 以後任何寫入檔）
SELECT (SELECT count(*) FROM schools) AS schools,
       (SELECT count(*) FROM departments) AS departments,
       (SELECT count(*) FROM admission_programs) AS programs,
       (SELECT count(*) FROM department_admissions) AS da,
       (SELECT count(*) FROM ocr_cell_results) AS ocr;

-- ============================================================================
-- §0 現況盤點（唯讀，先跑這段；migrations 與 Neon 實況可能不一致）
-- ============================================================================

-- 0.1 實際表清單與列數估計（migrations 建 40 表 + schema_migrations = 41）
SELECT relname AS table_name, n_live_tup AS approx_rows
FROM pg_stat_user_tables
ORDER BY relname;

-- 0.2 實際約束清單（與 migrations 對照；特別看 admission_programs）
SELECT conrelid::regclass AS table_name, conname, contype,
       pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE connamespace = 'public'::regnamespace
ORDER BY table_name, contype, conname;

-- 0.3 實際索引清單
SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
ORDER BY tablename, indexname;

-- 0.4 【異常核查】admission_programs 基線 2172 列，但 migration 001 定義
--     UNIQUE (year, program_type) 且 program_type 僅 4 值，理論上限 = 年度數×4。
--     若下列查詢回傳大量列，代表 Neon 實況約束與 migration 不一致
--     （約束未建立/被移除，或該表被重建過），演算法 join 前必須先釐清。
SELECT year, program_type, count(*) AS n
FROM admission_programs
GROUP BY year, program_type
ORDER BY year, program_type;

SELECT count(*) AS programs_total,
       count(DISTINCT (year, program_type)) AS distinct_year_type
FROM admission_programs;

-- 0.5 department_admissions 各年度列數與 quality 分布（基線對照：
--     115=2206、116=2162、111-114 各 48-51；READY 4287 / PARTIAL 81 / NULL 198）
SELECT year, quality_status, count(*) AS n
FROM department_admissions
GROUP BY year, quality_status
ORDER BY year, quality_status NULLS LAST;

-- 0.6 quality_status 是否已有大寫 CHECK（migration 017 已建；確認 Neon 實況）
SELECT conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'department_admissions'::regclass AND contype = 'c';

-- 0.7 second_stage_items.weight / 階段權重實際格式樣本
--     （algorithm-views.sql 的權重解析假設 '30' / '30%' / '0.3' 類純數字格式；
--       先看實際值域再信任解析結果）
SELECT DISTINCT weight FROM second_stage_items ORDER BY weight LIMIT 50;
SELECT DISTINCT first_stage_weight, second_stage_weight
FROM department_admissions LIMIT 50;

-- 0.8 ocr_cell_results.school_code 實際值域（基線：存的是年度字串，非校碼）
SELECT school_code, academic_year, count(*) AS n
FROM ocr_cell_results
GROUP BY school_code, academic_year
ORDER BY school_code, academic_year;

-- 0.9 department_code 格式核查：是否 6 碼數字、前 3 碼是否等於 school_code
SELECT count(*) AS dept_total,
       count(*) FILTER (WHERE department_code !~ '^[0-9]{6}$') AS non_6digit,
       count(*) FILTER (WHERE substring(department_code, 1, 3) <> s.school_code)
         AS prefix_mismatch_school
FROM departments d JOIN schools s ON s.id = d.school_id;

-- ============================================================================
-- §3 對帳查詢（唯讀）
-- 64 校母體（115 官方校碼）：001-009,011-023,026-028,030-036,038-042,
-- 044-047,050,051,056,058-060,063,065,079,099-101,108-110,112,113,130,
-- 134,150-153（與 migrations 005+007 種子一致，共 64）
-- ============================================================================

-- 3.1 schools 中非 64 校母體者（基線 129-64=65 列），附子表引用量
--     dept_count=0 者才可能是可刪的孤兒/TEST 列；有子表者須先查來源年度
--     （可能為歷史年度學校、技專校院或誤植，刪除前逐列裁決）
WITH universe(code) AS (VALUES
  ('001'),('002'),('003'),('004'),('005'),('006'),('007'),('008'),('009'),
  ('011'),('012'),('013'),('014'),('015'),('016'),('017'),('018'),('019'),
  ('020'),('021'),('022'),('023'),('026'),('027'),('028'),('030'),('031'),
  ('032'),('033'),('034'),('035'),('036'),('038'),('039'),('040'),('041'),
  ('042'),('044'),('045'),('046'),('047'),('050'),('051'),('056'),('058'),
  ('059'),('060'),('063'),('065'),('079'),('099'),('100'),('101'),('108'),
  ('109'),('110'),('112'),('113'),('130'),('134'),('150'),('151'),('152'),
  ('153')
)
SELECT s.school_code, s.name, s.school_type, s.created_at,
       count(DISTINCT d.id)  AS dept_count,
       count(DISTINCT da.id) AS admission_count,
       min(da.year) AS min_admission_year,
       max(da.year) AS max_admission_year
FROM schools s
LEFT JOIN departments d           ON d.school_id = s.id
LEFT JOIN department_admissions da ON da.department_id = d.id
WHERE s.school_code NOT IN (SELECT code FROM universe)
GROUP BY s.id, s.school_code, s.name, s.school_type, s.created_at
ORDER BY dept_count DESC, s.school_code;

-- 3.2 64 校母體中 schools 缺漏者（應為 0 列；005+007 已種子）
WITH universe(code) AS (VALUES
  ('001'),('002'),('003'),('004'),('005'),('006'),('007'),('008'),('009'),
  ('011'),('012'),('013'),('014'),('015'),('016'),('017'),('018'),('019'),
  ('020'),('021'),('022'),('023'),('026'),('027'),('028'),('030'),('031'),
  ('032'),('033'),('034'),('035'),('036'),('038'),('039'),('040'),('041'),
  ('042'),('044'),('045'),('046'),('047'),('050'),('051'),('056'),('058'),
  ('059'),('060'),('063'),('065'),('079'),('099'),('100'),('101'),('108'),
  ('109'),('110'),('112'),('113'),('130'),('134'),('150'),('151'),('152'),
  ('153')
)
SELECT u.code AS missing_school_code
FROM universe u
LEFT JOIN schools s ON s.school_code = u.code
WHERE s.id IS NULL;

-- 3.3 departments 2172 vs 115 母體 2206 差異拆解
--     department_admissions 115 年 = 2206 列，但 departments 主檔僅 2172 列：
--     先看 115 列實際引用多少 distinct department、跨年共用情形
SELECT year,
       count(*) AS admission_rows,
       count(DISTINCT department_id) AS distinct_departments,
       count(DISTINCT program_id) AS distinct_programs
FROM department_admissions
GROUP BY year ORDER BY year;

SELECT count(*) AS departments_total,
       count(*) FILTER (WHERE academic_year IS NULL) AS year_null_master,
       count(*) FILTER (WHERE academic_year IS NOT NULL) AS year_tagged
FROM departments;

-- departments 中從未被任何年度 admission 引用的列（孤兒主檔候選）
SELECT s.school_code, d.department_code, d.name, d.academic_year, d.is_active
FROM departments d
JOIN schools s ON s.id = d.school_id
LEFT JOIN department_admissions da ON da.department_id = d.id
WHERE da.id IS NULL
ORDER BY s.school_code, d.department_code;

-- 同一 department_code 出現在多所學校（系碼是否全域唯一之核查；
-- 若系碼前 3 碼=校碼，應為 0 列，見 §0.9）
SELECT department_code, count(DISTINCT school_id) AS school_count
FROM departments
GROUP BY department_code
HAVING count(DISTINCT school_id) > 1
ORDER BY school_count DESC, department_code
LIMIT 50;

-- 3.4 精確差異（缺哪 34 個系碼）需外部 115 母體清單，DB 內無此資料。
--     作法：由官方 universe 清單產生 VALUES 後取消註解執行反連接。
--     模板（勿直接執行，'XXXXXX' 為佔位）：
-- WITH universe_115(department_code) AS (VALUES ('001012'), ('001013') /* ...共2206 */)
-- SELECT u.department_code AS in_universe_not_in_departments
-- FROM universe_115 u
-- LEFT JOIN departments d ON d.department_code = u.department_code
-- WHERE d.id IS NULL;
-- 反向（departments 有、母體無；含 116 新增系與歷史系，屬預期差異需逐列看）：
-- WITH universe_115(department_code) AS (VALUES ('001012') /* ... */)
-- SELECT s.school_code, d.department_code, d.name
-- FROM departments d JOIN schools s ON s.id = d.school_id
-- LEFT JOIN universe_115 u ON u.department_code = d.department_code
-- WHERE u.department_code IS NULL
-- ORDER BY s.school_code, d.department_code;

-- 3.5 子表覆蓋率（基線：子表多空；apcs_requirements=29、admission_schedule=6）
--     逐年看每張子表涵蓋多少 admission 列，演算法取數前先知缺口
SELECT da.year,
       count(DISTINCT da.id) AS admissions,
       count(DISTINCT ssr.admission_id) AS with_screening_rules,
       count(DISTINCT ssi.admission_id) AS with_stage2_items,
       count(DISTINCT seq.admission_id) AS with_sequences,
       count(DISTINCT apc.admission_id) AS with_apcs,
       count(DISTINCT sch.admission_id) AS with_schedule,
       count(DISTINCT rev.admission_id) AS with_review_req,
       count(DISTINCT spc.admission_id) AS with_special_req,
       count(DISTINCT notc.admission_id) AS with_notices,
       count(DISTINCT tech.admission_id) AS with_tech_group
FROM department_admissions da
LEFT JOIN screening_subject_rules ssr ON ssr.admission_id = da.id
LEFT JOIN second_stage_items      ssi ON ssi.admission_id = da.id
LEFT JOIN screening_sequences     seq ON seq.admission_id = da.id
LEFT JOIN apcs_requirements       apc ON apc.admission_id = da.id
LEFT JOIN admission_schedule      sch ON sch.admission_id = da.id
LEFT JOIN review_requirements     rev ON rev.admission_id = da.id
LEFT JOIN special_requirements    spc ON spc.admission_id = da.id
LEFT JOIN admission_notices       notc ON notc.admission_id = da.id
LEFT JOIN tech_screening_groups   tech ON tech.admission_id = da.id
GROUP BY da.year ORDER BY da.year;

-- 3.6 research_only 隔離核查：正式表是否引用 research_only 來源
--     （紅線：research_only 不進正式表；下列應為 0）
SELECT count(*) AS da_with_research_only_source
FROM department_admissions da
JOIN data_sources ds ON ds.id = da.source_id
WHERE ds.source_type = 'research_only';

SELECT count(*) AS hist_with_research_only_source
FROM historical_results hr
JOIN data_sources ds ON ds.id = hr.source_id
WHERE ds.source_type = 'research_only';

-- source_records 中 research_only / import_approved 組合（後者應永不為真
-- 於 third_party/research_only）
SELECT tier, research_only, import_approved, count(*) AS n
FROM source_records
GROUP BY tier, research_only, import_approved
ORDER BY tier, research_only, import_approved;

-- ============================================================================
-- Q1 admission_programs=2,172 成因（執行包 §2 Q1；與 §0.4 部分重疊，Q1 為加強版）
-- ============================================================================
SELECT conname, contype, pg_get_constraintdef(oid) AS definition
FROM pg_constraint WHERE conrelid = 'admission_programs'::regclass;

SELECT year, program_type, count(*) AS n,
       count(DISTINCT name) AS distinct_names
FROM admission_programs GROUP BY year, program_type ORDER BY year, program_type;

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

SELECT year, program_type, name, created_at FROM admission_programs
ORDER BY created_at LIMIT 20;

-- ============================================================================
-- Q2 004332 是否入庫（116）
-- ============================================================================
SELECT d.department_code, d.name, s.school_code
FROM departments d JOIN schools s ON s.id = d.school_id
WHERE d.department_code = '004332';

SELECT da.year, da.quota, da.quality_status, ap.program_type,
       da.source_url, da.source_html_sha256, da.parser_version
FROM department_admissions da
JOIN departments d ON d.id = da.department_id
JOIN admission_programs ap ON ap.id = da.program_id
WHERE d.department_code = '004332' ORDER BY da.year;

SELECT (SELECT count(*) FROM screening_subject_rules r
        JOIN department_admissions a ON a.id = r.admission_id
        JOIN departments d ON d.id = a.department_id
        WHERE d.department_code='004332' AND a.year=116) AS rules_116,
       (SELECT count(*) FROM second_stage_items r
        JOIN department_admissions a ON a.id = r.admission_id
        JOIN departments d ON d.id = a.department_id
        WHERE d.department_code='004332' AND a.year=116) AS stage2_116;

-- ============================================================================
-- Q3 schools=129 非 64 校清單（明細見上方 §3.1/§3.2；此為格式補充）
-- ============================================================================
SELECT count(*) AS schools_total,
       count(*) FILTER (WHERE school_code !~ '^[0-9]{3}$') AS non_3digit,
       count(*) FILTER (WHERE school_code LIKE 'TEST%') AS test_rows,
       count(*) FILTER (WHERE name ILIKE '%test%') AS test_names
FROM schools;

SELECT school_code, name, created_at FROM schools
WHERE school_code !~ '^[0-9]{3}$' ORDER BY created_at;

-- ============================================================================
-- Q4 departments 差 34 / 重複 da 量測（F1 核心；與 §3.3 部分重疊）
-- ============================================================================
SELECT da.year, ap.program_type, count(*) AS da_rows,
       count(DISTINCT da.department_id) AS distinct_departments,
       count(DISTINCT da.program_id) AS distinct_programs
FROM department_admissions da
JOIN admission_programs ap ON ap.id = da.program_id
GROUP BY da.year, ap.program_type ORDER BY da.year, ap.program_type;

SELECT da.year, s.school_code, d.department_code, d.name, ap.program_type,
       count(*) AS da_rows
FROM department_admissions da
JOIN departments d ON d.id = da.department_id
JOIN schools s ON s.id = d.school_id
JOIN admission_programs ap ON ap.id = da.program_id
GROUP BY da.year, s.school_code, d.department_code, d.name, ap.program_type
HAVING count(*) > 1 ORDER BY da.year, da_rows DESC, d.department_code;

SELECT count(*) AS departments_total,
       count(*) FILTER (WHERE academic_year IS NULL) AS year_null,
       count(*) FILTER (WHERE academic_year IS NOT NULL) AS year_tagged
FROM departments;
-- 精確缺哪 34 系碼需外部 115 母體 2,206 碼清單（桌面，BLOCKED）：見 §3.4 模板，
-- 本檔不含佔位 VALUES，避免誤貼。

-- ============================================================================
-- Q5 row_source_links guard 是否生效、連到誰（決定 03 Part B 能否執行）
-- ============================================================================
SELECT academic_year, source_name, tier, status, verification_level,
       research_only, import_approved, created_at
FROM source_records WHERE academic_year IN (115, 116)
ORDER BY academic_year, created_at;

SELECT academic_year, count(*) AS guard_candidates
FROM source_records
WHERE academic_year IN (115, 116) AND tier = 'official'
  AND research_only = FALSE AND import_approved = TRUE
GROUP BY academic_year ORDER BY academic_year;
-- 判讀：每年應恰 1；0=該年靜默 0 列；>1=全連最早一筆須裁決（03 守衛會擋）。

SELECT table_name, count(*) AS links, count(DISTINCT source_id) AS sources
FROM row_source_links GROUP BY table_name;

-- ============================================================================
-- Q6 子表現況（F5；明細覆蓋率見上方 §3.5）
-- ============================================================================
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

SELECT a.year, count(*) AS stage2_rows FROM second_stage_items r
JOIN department_admissions a ON a.id = r.admission_id
JOIN departments d ON d.id = a.department_id
WHERE d.department_code = '001012' GROUP BY a.year ORDER BY a.year;

-- ============================================================================
-- Q7 source_id IS NULL 規模（F4）與 research_only 隔離（§3.6 已查引用數）
-- ============================================================================
SELECT year, count(*) AS da_rows,
       count(*) FILTER (WHERE source_id IS NULL) AS source_null
FROM department_admissions GROUP BY year ORDER BY year;

SELECT count(*) AS individual_rows FROM historical_admission_results
WHERE result_type = 'individual';
-- 應 0；>0 為資料事故，停並另案處理。

-- ============================================================================
-- Q8 權重格式與 quality NULL 分布（§0.5/§0.7 已查；此補 §2.7）
-- ============================================================================
SELECT year, count(*) AS quality_null_rows
FROM department_admissions
WHERE quality_status IS NULL
GROUP BY year ORDER BY year;
-- 預期 NULL 198 全在 111-114；115/116 有 NULL 須記錄（04/05 會重算 115/116）。

-- ============================================================================
-- SUMMARY（最後一支：整檔貼上時至少看這張；expected 為凍結基線）
-- ============================================================================
SELECT 'schools' AS metric, (SELECT count(*) FROM schools)::text AS actual, '129' AS expected_baseline
UNION ALL SELECT 'departments', (SELECT count(*) FROM departments)::text, '2172'
UNION ALL SELECT 'admission_programs', (SELECT count(*) FROM admission_programs)::text, '2172 (異常，見 Q1)'
UNION ALL SELECT 'department_admissions', (SELECT count(*) FROM department_admissions)::text, '4566'
UNION ALL SELECT 'da_115', (SELECT count(*) FROM department_admissions WHERE year=115)::text, '2206'
UNION ALL SELECT 'da_116', (SELECT count(*) FROM department_admissions WHERE year=116)::text, '2162'
UNION ALL SELECT 'ocr_cell_results', (SELECT count(*) FROM ocr_cell_results)::text, '57475'
UNION ALL SELECT 'public_base_tables', (SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE')::text, '41 (02 後 43)'
UNION ALL SELECT 'quality_READY', (SELECT count(*) FROM department_admissions WHERE quality_status='READY')::text, '4287'
UNION ALL SELECT 'quality_PARTIAL', (SELECT count(*) FROM department_admissions WHERE quality_status='PARTIAL')::text, '81'
UNION ALL SELECT 'quality_NULL', (SELECT count(*) FROM department_admissions WHERE quality_status IS NULL)::text, '198'
UNION ALL SELECT 'distinct_departments_115', (SELECT count(DISTINCT department_id) FROM department_admissions WHERE year=115)::text, '<=2172 (Q4)'
UNION ALL SELECT 'duplicate_da_groups_115_116', (SELECT count(*) FROM (SELECT 1 FROM department_admissions da JOIN admission_programs ap ON ap.id=da.program_id WHERE da.year IN (115,116) GROUP BY da.year, da.department_id, ap.program_type HAVING count(*)>1) t)::text, '量測值 (Q4/F1)'
UNION ALL SELECT 'guard_candidates_115', (SELECT count(*) FROM source_records WHERE academic_year=115 AND tier='official' AND research_only=FALSE AND import_approved=TRUE)::text, '恰 1 才跑 03 Part B'
UNION ALL SELECT 'guard_candidates_116', (SELECT count(*) FROM source_records WHERE academic_year=116 AND tier='official' AND research_only=FALSE AND import_approved=TRUE)::text, '恰 1 才跑 03 Part B'
UNION ALL SELECT 'da_source_null_total', (SELECT count(*) FROM department_admissions WHERE source_id IS NULL)::text, '量測值 (Q7/F4)'
UNION ALL SELECT 'historical_individual_rows', (SELECT count(*) FROM historical_admission_results WHERE result_type='individual')::text, '0'
UNION ALL SELECT 'schools_non_3digit', (SELECT count(*) FROM schools WHERE school_code !~ '^[0-9]{3}$')::text, '量測值 (Q3; >0 則 07 該項不 VALIDATE)'
UNION ALL SELECT 'second_stage_items_total', (SELECT count(*) FROM second_stage_items)::text, '量測值 (Q6)'
UNION ALL SELECT 'review_requirements_total', (SELECT count(*) FROM review_requirements)::text, '量測值 (Q6)';
