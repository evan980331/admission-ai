-- ============================================================================
-- 06-views.sql — 演算法 views（執行包步驟 4；algorithm-views 全檔 + F4 修正）
-- 來源：reports/DB-EXECUTION-PACKAGE.md（步驟對照見 reports/lane2-exec-prep.md）
--       原始 SQL 逐字擷取自 sql/*.sql，未改原檔；本檔為 sql/exec/ 分段版。
-- 目的：建 admission_parse_weight 函數 + 5 views（wide/trend/trend_pivot/historical_unified/quality_summary）。
-- 預期影響：DDL OR REPLACE，0 資料列變更；重跑無副作用（但 OR REPLACE 不能改欄位名/型別/順序，若既有 view 欄位不同會整段回滾，須先 DROP 舊 view 再跑）。
-- 執行前條件：00 的 Q7/Q8 已看（source_null 規模、權重格式）。編號在 05 之後，但本檔不依賴 04/05，建議 03 後即可先跑以取得 v_quality_summary；趨勢 view 的 program_type 分組結論等 Q1 裁決才可引用。
-- 失敗回滾：DROP VIEW v_department_trend_pivot, v_department_trend, v_admission_wide, v_historical_results_unified, v_quality_summary; DROP FUNCTION admission_parse_weight(TEXT); 或 branch 還原。F4 修正：原檔 v_admission_wide 與 historical 第一段已是 COALESCE(ds.source_type='research_only',FALSE)，僅 historical 第二段 UNION 為裸布林（source_id NULL 時回 NULL）；本檔已把該處改為 COALESCE(...,FALSE)，共 3 處一致，演算法端 WHERE NOT is_research_only 不再靜默漏列。
-- 【Neon SQL Editor 操作陷阱】多語句貼上時，編輯器可能只顯示最後一支
--   查詢的結果（或在第一支錯誤處停止）。本檔把「摘要/驗證」放在最後一支，
--   整檔貼上至少能看到結論；需要逐支明細時，依編號標記逐段選取執行並存檔。
--   執行前確認編輯器選的是 production branch / neondb，且備份 branch
--   p0-baseline-20261230 存在（見 00 檔頭）。不要把 sql/*.template.sql 或
--   sql/selftest/*.sql 貼進正式 DB（執行包 F3/§1.1）。
-- ============================================================================

BEGIN;

-- ============================================================================
-- algorithm-views.sql — 演算法友善 view（admission-ai P0）
-- 依據：migrations 001-021 schema；唯讀 view，不寫入任何表。
-- 原則：
--   * null 保留：缺值就是 NULL，永不補 0。計數欄（*_count）為實際列數，
--     0 表示「子表無列」的事實，與值缺失的 NULL 語義不同，勿混用。
--   * research_only 不混入：以 is_research_only 旗標暴露，演算法端
--     應加 WHERE NOT is_research_only；view 本身不靜默刪列以便稽核。
--   * 權重原文為 TEXT（second_stage_items.weight、first/second_stage_weight），
--     解析失敗回 NULL 並計入 *_unparsed_count，絕不當 0 加總。
--   * 本檔不引用 ocr_cell_results（research_only 且 school_code 語義錯誤）。
-- 執行：CREATE OR REPLACE，可重跑。先跑 db-organize.sql §0.7 確認權重格式。
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 輔助函數：權重文字解析。接受 '30'、'30%'、' 30.5 '、'0.3'；
-- 其餘（'30~40'、'依簡章'、空字串、NULL）回 NULL。
-- 回傳值為原文數字本身（百分點或比例不做換算，換算政策由演算法端決定，
-- 原文欄位同時保留在 view 中可稽核）。
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION admission_parse_weight(raw TEXT)
RETURNS NUMERIC
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE
    WHEN raw IS NULL THEN NULL
    WHEN btrim(replace(raw, '%', '')) ~ '^[0-9]+(\.[0-9]+)?$'
      THEN btrim(replace(raw, '%', ''))::numeric
    ELSE NULL
  END
$$;
COMMENT ON FUNCTION admission_parse_weight(TEXT) IS
  'Parse TEXT weight (30 / 30% / 0.3) to NUMERIC; NULL when unparseable. Never 0-fills.';


-- ============================================================================
-- (a) v_admission_wide — 逐年逐系寬表
-- 一列 = 一個 department_admissions（年度 × 系所 × 管道），
-- 檢定欄位直出，子表以 LATERAL 聚合（避免多子表 join 的列膨脹）。
-- ============================================================================
CREATE OR REPLACE VIEW v_admission_wide AS
SELECT
  da.id                        AS admission_id,
  da.year                      AS academic_year,
  s.school_code,
  s.name                       AS school_name,
  d.department_code,
  d.name                       AS department_name,
  d.group_name,
  ap.program_type,
  ap.name                      AS program_name,

  -- 名額（quota 可為 NULL = 未取得，見 migration 017；不補 0）
  da.quota,
  da.final_quota,

  -- 品質與缺值原因
  da.quality_status,
  da.null_reason,

  -- 學測檢定（原文，如 '頂標' / '前標' / '--'，未標準化前保留原文）
  da.chinese_requirement,
  da.english_requirement,
  da.math_a_requirement,
  da.math_b_requirement,
  da.social_requirement,
  da.science_requirement,
  da.english_listening_requirement,

  -- 一階倍率（主表三欄，歷史欄位；與子表序列並存，勿假設一致）
  da.screening_ratio_1,
  da.screening_ratio_2,
  da.screening_ratio_3,
  da.screening_score_1,
  da.screening_score_2,
  da.screening_score_3,

  -- 超額篩選標記（migration 015）
  da.superscreen_marker,
  da.superscreen_subjects,

  -- 一階科目規則聚合（screening_subject_rules，依 position 排序）
  scr.rule_count               AS screening_rule_count,
  scr.subjects                 AS screening_subjects,        -- TEXT[]
  scr.multipliers              AS screening_multipliers,     -- NUMERIC[]，與 subjects 同序
  scr.multiplier_sequence      AS screening_multiplier_seq,  -- '3,2,1.5' 形式，缺值為空段
  scr.requirements             AS screening_requirements,    -- TEXT[]

  -- 二階項目聚合（second_stage_items）
  s2.item_count                AS stage2_item_count,
  s2.item_names                AS stage2_item_names,         -- TEXT[]
  s2.item_types                AS stage2_item_types,         -- TEXT[]
  s2.weights_raw               AS stage2_weights_raw,        -- TEXT[] 原文
  s2.weight_sum_parsed         AS stage2_weight_sum,         -- 僅加總可解析者；全不可解析或無列時 NULL
  s2.weight_parsed_count       AS stage2_weight_parsed_count,
  s2.weight_unparsed_count     AS stage2_weight_unparsed_count,

  -- 階段總權重（主表 TEXT 欄 + 解析值）
  da.first_stage_weight        AS first_stage_weight_raw,
  admission_parse_weight(da.first_stage_weight)  AS first_stage_weight,
  da.second_stage_weight       AS second_stage_weight_raw,
  admission_parse_weight(da.second_stage_weight) AS second_stage_weight,

  -- 其他子表計數（0 = 子表無列）
  seq.over_quota_count,
  seq.tie_break_count,
  apc.apcs_rule_count,
  rev.review_req_count,
  spc.special_req_count,
  notc.notice_count,
  COALESCE(tech.has_tech_screening, FALSE) AS has_tech_screening,
  tech.tech_weight_raw,
  tech.tech_weight_status,

  -- 時程（admission_schedule，一對一；無列時全 NULL）
  sch.application_fee,
  sch.notification_date,
  sch.material_deadline,
  sch.second_stage_date,
  sch.result_date,
  sch.recheck_deadline,

  -- 來源與追溯
  da.source_url,
  ds.source_name,
  ds.source_type,
  COALESCE(ds.source_type = 'research_only', FALSE) AS is_research_only,
  da.source_html_sha256,
  da.parser_version,
  da.layout_version,
  da.extraction_method,
  da.source_captured_at,
  da.updated_at

FROM department_admissions da
JOIN departments d        ON d.id = da.department_id
JOIN schools s            ON s.id = d.school_id
JOIN admission_programs ap ON ap.id = da.program_id
LEFT JOIN data_sources ds ON ds.id = da.source_id
LEFT JOIN admission_schedule sch ON sch.admission_id = da.id

LEFT JOIN LATERAL (
  SELECT count(*) AS rule_count,
         array_agg(subject     ORDER BY position) AS subjects,
         array_agg(multiplier  ORDER BY position) AS multipliers,
         string_agg(COALESCE(multiplier::text, ''), ',' ORDER BY position)
           AS multiplier_sequence,
         array_agg(requirement ORDER BY position) AS requirements
  FROM screening_subject_rules
  WHERE admission_id = da.id
) scr ON TRUE

LEFT JOIN LATERAL (
  SELECT count(*) AS item_count,
         array_agg(name      ORDER BY position) AS item_names,
         array_agg(item_type ORDER BY position) AS item_types,
         array_agg(weight    ORDER BY position) AS weights_raw,
         sum(admission_parse_weight(weight)) AS weight_sum_parsed,
         count(admission_parse_weight(weight)) AS weight_parsed_count,
         count(*) - count(admission_parse_weight(weight))
           AS weight_unparsed_count
  FROM second_stage_items
  WHERE admission_id = da.id
) s2 ON TRUE

LEFT JOIN LATERAL (
  SELECT count(*) FILTER (WHERE kind = 'over_quota') AS over_quota_count,
         count(*) FILTER (WHERE kind = 'tie_break')  AS tie_break_count
  FROM screening_sequences
  WHERE admission_id = da.id
) seq ON TRUE

LEFT JOIN LATERAL (
  SELECT count(*) AS apcs_rule_count
  FROM apcs_requirements WHERE admission_id = da.id
) apc ON TRUE

LEFT JOIN LATERAL (
  SELECT count(*) AS review_req_count
  FROM review_requirements WHERE admission_id = da.id
) rev ON TRUE

LEFT JOIN LATERAL (
  SELECT count(*) AS special_req_count
  FROM special_requirements WHERE admission_id = da.id
) spc ON TRUE

LEFT JOIN LATERAL (
  SELECT count(*) AS notice_count
  FROM admission_notices WHERE admission_id = da.id
) notc ON TRUE

LEFT JOIN LATERAL (
  SELECT TRUE AS has_tech_screening,
         weight AS tech_weight_raw,
         weight_status AS tech_weight_status
  FROM tech_screening_groups WHERE admission_id = da.id
) tech ON TRUE;

COMMENT ON VIEW v_admission_wide IS
  'One row per department_admissions with screening/stage2 aggregates. NULLs preserved; filter WHERE NOT is_research_only for algorithm input.';


-- ============================================================================
-- (b1) v_department_trend — 跨年系所趨勢（long 格式）
-- 鍵：school_code + department_code + program_type + academic_year。
-- 注意：系所更名/合併/拆分時 department_code 可能不連續；
-- department_year_identity 有資料後應改以其 identity 為鍵（目前子表多空）。
-- quota_delta_prev_year 僅在「前一年」有列時計算（LAG 跨缺年不補值：
-- prev_year 欄位揭露實際比較年度，演算法端自行決定是否採用）。
-- ============================================================================
CREATE OR REPLACE VIEW v_department_trend AS
SELECT
  s.school_code,
  s.name AS school_name,
  d.department_code,
  d.name AS department_name,
  ap.program_type,
  da.year AS academic_year,
  da.quota,
  da.final_quota,
  da.quality_status,
  da.screening_ratio_1,
  da.screening_ratio_2,
  da.screening_ratio_3,
  lag(da.year)  OVER w AS prev_year,
  lag(da.quota) OVER w AS quota_prev_year,
  CASE WHEN lag(da.year) OVER w = da.year - 1
        AND da.quota IS NOT NULL
        AND lag(da.quota) OVER w IS NOT NULL
       THEN da.quota - lag(da.quota) OVER w
       ELSE NULL END AS quota_delta_prev_year,
  lag(da.quality_status) OVER w AS quality_prev_year
FROM department_admissions da
JOIN departments d         ON d.id = da.department_id
JOIN schools s             ON s.id = d.school_id
JOIN admission_programs ap ON ap.id = da.program_id
WINDOW w AS (PARTITION BY s.school_code, d.department_code, ap.program_type
             ORDER BY da.year);

COMMENT ON VIEW v_department_trend IS
  'Per department-code yearly quota/quality trend (long format) with prev-year delta; missing years stay missing.';


-- ============================================================================
-- (b2) v_department_trend_pivot — 跨年趨勢（寬格式，111-116 固定欄）
-- 新增年度時需 CREATE OR REPLACE 擴欄；long 格式 (b1) 為長期穩定介面。
-- ============================================================================
CREATE OR REPLACE VIEW v_department_trend_pivot AS
SELECT
  school_code,
  department_code,
  max(school_name)     AS school_name,
  max(department_name) AS department_name,
  program_type,
  max(quota)          FILTER (WHERE academic_year = 111) AS quota_111,
  max(quota)          FILTER (WHERE academic_year = 112) AS quota_112,
  max(quota)          FILTER (WHERE academic_year = 113) AS quota_113,
  max(quota)          FILTER (WHERE academic_year = 114) AS quota_114,
  max(quota)          FILTER (WHERE academic_year = 115) AS quota_115,
  max(quota)          FILTER (WHERE academic_year = 116) AS quota_116,
  max(quality_status) FILTER (WHERE academic_year = 111) AS quality_111,
  max(quality_status) FILTER (WHERE academic_year = 112) AS quality_112,
  max(quality_status) FILTER (WHERE academic_year = 113) AS quality_113,
  max(quality_status) FILTER (WHERE academic_year = 114) AS quality_114,
  max(quality_status) FILTER (WHERE academic_year = 115) AS quality_115,
  max(quality_status) FILTER (WHERE academic_year = 116) AS quality_116,
  count(*) AS years_present
FROM v_department_trend
GROUP BY school_code, department_code, program_type;

COMMENT ON VIEW v_department_trend_pivot IS
  'Pivot of v_department_trend for years 111-116; NULL = no row or unknown quota that year.';


-- ============================================================================
-- (c) v_historical_results_unified — 歷史結果統一 view
-- historical_results（001，FK 鍵，基線 198 列）與
-- historical_admission_results（012，校系碼鍵）欄位對齊後 UNION ALL。
-- 兩表可能描述同一年度同一校系（重複事實）：以 source_table 區分，
-- 不自動去重/合併，裁決權在資料治理，不在 view。
-- result_type='individual' 列一律排除（012 明訂個別考生記錄嚴禁入庫；
-- 若查到此類列應走資料事故處理，核查查詢見 notes）。
-- ============================================================================
CREATE OR REPLACE VIEW v_historical_results_unified AS
SELECT
  'historical_results'::text AS source_table,
  hr.id                      AS source_row_id,
  hr.year                    AS academic_year,
  s.school_code,
  s.name                     AS school_name,
  d.department_code,
  d.name                     AS department_name,
  ap.program_type,
  hr.quota,
  hr.applicants              AS applicants_count,
  hr.screened                AS first_stage_pass_count,
  hr.second_stage            AS second_stage_count,
  hr.admitted                AS admitted_count,
  hr.waitlisted              AS waitlist_count,
  NULL::integer              AS regular_admission_count,
  NULL::integer              AS final_admission_count,
  hr.minimum_score           AS minimum_admission_score,
  hr.average_score,
  ds.source_name,
  ds.source_type,
  COALESCE(ds.source_type = 'research_only', FALSE) AS is_research_only
FROM historical_results hr
JOIN departments d         ON d.id = hr.department_id
JOIN schools s             ON s.id = d.school_id
JOIN admission_programs ap ON ap.id = hr.program_id
LEFT JOIN data_sources ds  ON ds.id = hr.source_id
WHERE hr.admission_result_type IS DISTINCT FROM 'individual'

UNION ALL

SELECT
  'historical_admission_results'::text,
  har.id,
  har.admission_year,
  har.school_code,
  s.name,
  har.department_code,
  d.name,
  har.program_type,
  har.quota,
  har.applicants_count,
  har.first_stage_pass_count,
  har.second_stage_registered_count,
  har.admitted_count,
  har.waitlist_count,
  har.regular_admission_count,
  har.final_admission_count,
  har.minimum_admission_score,
  NULL::text,
  ds.source_name,
  ds.source_type,
  COALESCE(ds.source_type = 'research_only', FALSE)
FROM historical_admission_results har
LEFT JOIN schools s ON s.school_code = har.school_code
LEFT JOIN departments d
       ON d.school_id = s.id AND d.department_code = har.department_code
LEFT JOIN data_sources ds ON ds.id = har.source_id
WHERE har.result_type = 'aggregate';

COMMENT ON VIEW v_historical_results_unified IS
  'UNION of historical_results + historical_admission_results (aggregate only). Possible duplicate facts kept, distinguished by source_table.';


-- ============================================================================
-- (d) v_quality_summary — 年度 × 品質彙總（演算法取數前的覆蓋率檢查）
-- ============================================================================
CREATE OR REPLACE VIEW v_quality_summary AS
SELECT
  year AS academic_year,
  count(*) AS admissions_total,
  count(*) FILTER (WHERE quality_status = 'READY')      AS ready_count,
  count(*) FILTER (WHERE quality_status = 'PARTIAL')    AS partial_count,
  count(*) FILTER (WHERE quality_status = 'QUARANTINE') AS quarantine_count,
  count(*) FILTER (WHERE quality_status IS NULL)        AS quality_null_count,
  count(*) FILTER (WHERE quota IS NULL)                 AS quota_null_count,
  count(DISTINCT department_id)                         AS distinct_departments
FROM department_admissions
GROUP BY year;

COMMENT ON VIEW v_quality_summary IS
  'Per-year quality coverage of department_admissions for algorithm input gating.';


-- ============================================================================
-- 驗證查詢（唯讀，建 view 後跑）
-- ============================================================================
-- SELECT * FROM v_quality_summary ORDER BY academic_year;
-- SELECT academic_year, count(*) FROM v_admission_wide
--   GROUP BY 1 ORDER BY 1;  -- 應與 department_admissions 逐年列數一致
-- SELECT count(*) FROM v_admission_wide WHERE is_research_only;  -- 預期 0
-- SELECT count(*) FROM v_admission_wide
--   WHERE stage2_weight_unparsed_count > 0;  -- 權重解析缺口規模
-- SELECT source_table, academic_year, count(*)
--   FROM v_historical_results_unified GROUP BY 1, 2 ORDER BY 1, 2;

COMMIT;

-- 驗證明細
SELECT academic_year, count(*) AS wide_rows FROM v_admission_wide
GROUP BY academic_year ORDER BY academic_year;
-- 應與 department_admissions 逐年列數一致（115=2206、116=2162、111-114 各 48-51）

SELECT * FROM v_quality_summary ORDER BY academic_year;

SELECT count(*) FILTER (WHERE is_research_only) AS research_only_true,
       count(*) FILTER (WHERE is_research_only IS NULL) AS research_only_null_must_be_0
FROM v_admission_wide;

SELECT count(*) FILTER (WHERE is_research_only) AS hist_research_only_true,
       count(*) FILTER (WHERE is_research_only IS NULL) AS hist_research_only_null_must_be_0
FROM v_historical_results_unified;

SELECT count(*) AS wide_rows_weight_unparsed FROM v_admission_wide
WHERE stage2_weight_unparsed_count > 0;

-- SUMMARY（最後一支；null 兩欄必須 0，true 預期 0）
SELECT (SELECT count(*) FROM v_admission_wide) AS wide_total_expected_4566,
       (SELECT count(*) FROM v_admission_wide WHERE is_research_only IS NULL) AS wide_is_research_only_null,
       (SELECT count(*) FROM v_historical_results_unified WHERE is_research_only IS NULL) AS hist_is_research_only_null,
       (SELECT count(*) FROM pg_views WHERE schemaname='public' AND viewname IN
          ('v_admission_wide','v_department_trend','v_department_trend_pivot',
           'v_historical_results_unified','v_quality_summary')) AS views_present_of_5;
