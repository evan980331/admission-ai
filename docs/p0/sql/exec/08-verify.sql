-- ============================================================================
-- 08-verify.sql — 總驗證，唯讀（執行包步驟 10 後半 + F6 定義比對）
-- 來源：reports/DB-EXECUTION-PACKAGE.md（步驟對照見 reports/lane2-exec-prep.md）
--       原始 SQL 逐字擷取自 sql/*.sql，未改原檔；本檔為 sql/exec/ 分段版。
-- 目的：筆數對基線/預期、14+8 索引 pg_get_indexdef 比對、12 約束 pg_get_constraintdef+convalidated、views/函數存在性與 is_research_only NULL=0。
-- 預期影響：0 列寫入；僅 SELECT。
-- 執行前條件：完整版在 01/02/03/06/07 皆執行後跑；中途跑時，尚未執行段落對應區塊會報表/view 不存在，逐段選取已完成部分執行。子表/quality 預期值為桌面載入完成後口徑，未載入時只記錄現況。
-- 失敗回滾：唯讀，無回滾需求。任一 matches_expected=false 或筆數偏離預期，先查 F6 同名異定義/漂移，不要直接 DROP 重建。
-- 【Neon SQL Editor 操作陷阱】多語句貼上時，編輯器可能只顯示最後一支
--   查詢的結果（或在第一支錯誤處停止）。本檔把「摘要/驗證」放在最後一支，
--   整檔貼上至少能看到結論；需要逐支明細時，依編號標記逐段選取執行並存檔。
--   執行前確認編輯器選的是 production branch / neondb，且備份 branch
--   p0-baseline-20261230 存在（見 00 檔頭）。不要把 sql/*.template.sql 或
--   sql/selftest/*.sql 貼進正式 DB（執行包 F3/§1.1）。
-- ============================================================================


-- (1) 基線筆數（schools/departments/da/ocr 應不變；表總數 43，建過 quality 快照表則 44）
SELECT (SELECT count(*) FROM schools) AS schools_expected_129,
       (SELECT count(*) FROM departments) AS departments_expected_2172,
       (SELECT count(*) FROM admission_programs) AS programs_expected_2172,
       (SELECT count(*) FROM department_admissions) AS da_expected_4566,
       (SELECT count(*) FROM ocr_cell_results) AS ocr_legacy_expected_57475,
       (SELECT count(*) FROM information_schema.tables
        WHERE table_schema='public' AND table_type='BASE TABLE') AS public_base_tables_expected_43;

-- (2) 衍生表與 quality（03 後 identity/links；桌面+05 後 classification/quality 為終值）
SELECT 'department_year_identity' AS tbl, academic_year AS year, count(*) AS rows
FROM department_year_identity WHERE academic_year IN (115,116) GROUP BY academic_year
UNION ALL
SELECT 'classification_evidence', a.year, count(*)
FROM classification_evidence ce
JOIN second_stage_items si ON si.id = ce.item_id
JOIN department_admissions a ON a.id = si.admission_id
WHERE a.year IN (115,116) GROUP BY a.year
UNION ALL
SELECT 'row_source_links', a.year, count(*)
FROM row_source_links r JOIN department_admissions a ON a.id = r.row_id
WHERE a.year IN (115,116) GROUP BY a.year
ORDER BY 1, 2;
-- 預期：identity 115<=2206/116<=2162；links 合計 4368 減 TEST；
-- classification = second_stage_items 115+116（baseline 口徑 4231+4089=8320，以實際 stage2 為準）。

SELECT year, quality_status, count(*) AS rows
FROM department_admissions GROUP BY year, quality_status
ORDER BY year, quality_status NULLS LAST;
-- 05 後：115/116 = 04 new 分布；111-114 NULL 仍 198。

-- (3) 子表逐年筆數（桌面載入後對執行包步驟 6 預期表；additive，drift 列不消失，F5）
SELECT 'screening_subject_rules' tbl, a.year, count(*) n FROM screening_subject_rules t JOIN department_admissions a ON a.id=t.admission_id WHERE a.year IN (115,116) GROUP BY a.year
UNION ALL SELECT 'second_stage_items', a.year, count(*) FROM second_stage_items t JOIN department_admissions a ON a.id=t.admission_id WHERE a.year IN (115,116) GROUP BY a.year
UNION ALL SELECT 'screening_sequences', a.year, count(*) FROM screening_sequences t JOIN department_admissions a ON a.id=t.admission_id WHERE a.year IN (115,116) GROUP BY a.year
UNION ALL SELECT 'review_requirements', a.year, count(*) FROM review_requirements t JOIN department_admissions a ON a.id=t.admission_id WHERE a.year IN (115,116) GROUP BY a.year
UNION ALL SELECT 'special_requirements', a.year, count(*) FROM special_requirements t JOIN department_admissions a ON a.id=t.admission_id WHERE a.year IN (115,116) GROUP BY a.year
UNION ALL SELECT 'apcs_requirements', a.year, count(*) FROM apcs_requirements t JOIN department_admissions a ON a.id=t.admission_id WHERE a.year IN (115,116) GROUP BY a.year
UNION ALL SELECT 'admission_schedule', a.year, count(*) FROM admission_schedule t JOIN department_admissions a ON a.id=t.admission_id WHERE a.year IN (115,116) GROUP BY a.year
UNION ALL SELECT 'admission_notices', a.year, count(*) FROM admission_notices t JOIN department_admissions a ON a.id=t.admission_id WHERE a.year IN (115,116) GROUP BY a.year
UNION ALL SELECT 'tech_screening_groups', a.year, count(*) FROM tech_screening_groups t JOIN department_admissions a ON a.id=t.admission_id WHERE a.year IN (115,116) GROUP BY a.year
UNION ALL SELECT 'tech_screening_items', a.year, count(*) FROM tech_screening_items t JOIN department_admissions a ON a.id=t.admission_id WHERE a.year IN (115,116) GROUP BY a.year
ORDER BY tbl, year;

-- (4) 索引定義比對（F6：名稱存在不夠，表+欄位須吻合；22 支 = 01 的 14 + 02 的 8）
SELECT e.indexname, e.expected_table, e.expected_columns,
       i.indexdef AS actual_indexdef,
       (i.indexdef IS NOT NULL
        AND i.tablename = e.expected_table
        AND i.indexdef LIKE '%(' || e.expected_columns || ')%') AS matches_expected
FROM (VALUES
    ('idx_da_year_quality','department_admissions','year, quality_status'),
    ('idx_departments_code','departments','department_code'),
    ('idx_departments_school_year','departments','school_id, academic_year'),
    ('idx_screen_subj_adm_pos','screening_subject_rules','admission_id, position'),
    ('idx_har_school_dept_year','historical_admission_results','school_code, department_code, admission_year'),
    ('idx_hist_dept_year','historical_results','department_id, year'),
    ('idx_ocr_year_snap','ocr_cell_results','academic_year, snap_status'),
    ('idx_da_source','department_admissions','source_id'),
    ('idx_hist_source','historical_results','source_id'),
    ('idx_har_source','historical_admission_results','source_id'),
    ('idx_import_runs_source','data_import_runs','source_id'),
    ('idx_adm_pref_dept_year','admission_preferences','department_id, year'),
    ('idx_adm_pref_program','admission_preferences','program_id'),
    ('idx_adm_pref_source','admission_preferences','source_id'),
    ('idx_ocr_runs_year_school','ocr_runs','academic_year, school_code'),
    ('idx_ocr_runs_image','ocr_runs','image_sha256'),
    ('idx_ocr_runs_status','ocr_runs','status'),
    ('idx_ocr_v2_year_school','ocr_cells_v2','academic_year, school_code'),
    ('idx_ocr_v2_year_school_dept','ocr_cells_v2','academic_year, school_code, department_code'),
    ('idx_ocr_v2_review_queue','ocr_cells_v2','academic_year, school_code, review_status'),
    ('idx_ocr_v2_image','ocr_cells_v2','image_sha256, page_num'),
    ('idx_ocr_v2_confidence','ocr_cells_v2','confidence')
) AS e(indexname, expected_table, expected_columns)
LEFT JOIN pg_indexes i ON i.schemaname='public' AND i.indexname = e.indexname
ORDER BY e.indexname;

-- (5) 約束定義比對（12 支；definition 須與 07 的 CHECK 逐項核對，convalidated 揭露未驗證項）
SELECT e.expected_table, e.conname, c.convalidated,
       pg_get_constraintdef(c.oid) AS actual_definition,
       (c.oid IS NOT NULL) AS present
FROM (VALUES
    ('schools','schools_school_code_format'),
    ('departments','departments_department_code_format'),
    ('department_year_identity','dyi_code_format'),
    ('historical_source_evidence','hse_code_format'),
    ('historical_field_completeness','hfc_code_format'),
    ('historical_admission_results','har_code_format'),
    ('historical_admission_results','har_program_type_check'),
    ('historical_field_completeness','hfc_program_type_check'),
    ('other_review_decisions','other_review_year_range'),
    ('screening_subject_rules','screen_subj_multiplier_nonneg'),
    ('apcs_requirements','apcs_multiplier_nonneg'),
    ('tech_screening_items','tech_item_multiplier_nonneg')
) AS e(expected_table, conname)
LEFT JOIN pg_constraint c
  ON c.conname = e.conname AND c.conrelid = e.expected_table::regclass
ORDER BY e.expected_table, e.conname;

-- (6) OCR v2 表結構（02 後；欄位數/約束防 F6 異定義表被 IF NOT EXISTS 跳過）
SELECT table_name, count(*) AS column_count
FROM information_schema.columns
WHERE table_schema='public' AND table_name IN ('ocr_runs','ocr_cells_v2')
GROUP BY table_name ORDER BY table_name;
-- 預期 ocr_runs=22 欄、ocr_cells_v2=31 欄（以 ocr-v2-schema.sql 定義計）。

SELECT conrelid::regclass AS table_name, conname, contype,
       pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid IN ('ocr_runs'::regclass, 'ocr_cells_v2'::regclass)
ORDER BY table_name, contype, conname;
-- 應含複合 FK (run_id, academic_year, school_code)、(run_id, image_sha256, page_num)
-- 與 schools(school_code) FK。

-- (7) views/函數（06 後才跑本段）
SELECT viewname FROM pg_views WHERE schemaname='public'
  AND viewname IN ('v_admission_wide','v_department_trend','v_department_trend_pivot',
                   'v_historical_results_unified','v_quality_summary')
ORDER BY viewname;
-- 預期 5 列。

SELECT proname, pg_get_functiondef(oid) AS definition
FROM pg_proc WHERE proname = 'admission_parse_weight'
  AND pronamespace = 'public'::regnamespace;

SELECT (SELECT count(*) FROM v_admission_wide WHERE is_research_only IS NULL) AS wide_null_must_be_0,
       (SELECT count(*) FROM v_historical_results_unified WHERE is_research_only IS NULL) AS hist_null_must_be_0,
       (SELECT count(*) FROM v_admission_wide WHERE is_research_only) AS wide_true_expected_0;

-- SUMMARY（最後一支；索引/約束/views 計數與基線不變性）
SELECT (SELECT count(*) FROM pg_indexes WHERE schemaname='public' AND indexname LIKE 'idx\_%') AS idx_prefixed_indexes,
       (SELECT count(*) FROM pg_constraint WHERE conname IN
          ('schools_school_code_format','departments_department_code_format','dyi_code_format',
           'hse_code_format','hfc_code_format','har_code_format','har_program_type_check',
           'hfc_program_type_check','other_review_year_range','screen_subj_multiplier_nonneg',
           'apcs_multiplier_nonneg','tech_item_multiplier_nonneg')) AS constraints_of_12,
       (SELECT count(*) FROM pg_views WHERE schemaname='public' AND viewname IN
          ('v_admission_wide','v_department_trend','v_department_trend_pivot',
           'v_historical_results_unified','v_quality_summary')) AS views_of_5,
       (SELECT count(*) FROM department_admissions) AS da_expected_4566,
       (SELECT count(*) FROM ocr_cell_results) AS ocr_legacy_expected_57475;
