-- 115/116 年度標準化資料視圖
-- 用於升學率計算和演算法，提供統一格式的招生資料

CREATE OR REPLACE VIEW v_admission_115_116 AS
SELECT
  a.year AS academic_year,
  s.school_code,
  s.name AS school_name,
  d.department_code,
  d.name AS department_name,
  a.quota,
  -- 科目要求（115 年度有值，116 年度全空，統一為 NULL 時標註）
  a.chinese_requirement,
  a.english_requirement,
  a.math_a_requirement,
  a.math_b_requirement,
  a.social_requirement,
  a.science_requirement,
  a.english_listening_requirement,
  -- 篩選欄位（目前全空，保留欄位供未來擴充）
  a.screening_ratio_1,
  a.screening_ratio_2,
  a.screening_ratio_3,
  a.screening_score_1,
  a.screening_score_2,
  a.screening_score_3,
  -- 最終名額（目前全空）
  a.final_quota,
  -- 來源追蹤
  a.source_html_sha256,
  a.parser_version,
  a.layout_version,
  a.evidence_locator,
  a.acquisition_method,
  a.source_captured_at,
  -- 資料品質標記
  CASE
    WHEN a.quota IS NULL THEN 'missing_quota'
    WHEN a.source_html_sha256 IS NULL THEN 'missing_source'
    ELSE 'complete'
  END AS data_quality
FROM department_admissions a
JOIN departments d ON d.id = a.department_id
JOIN schools s ON s.id = d.school_id
WHERE a.year IN (115, 116)
  AND s.school_code NOT LIKE 'TEST%'
  AND s.school_code <> 'TEST-TPU'
ORDER BY a.year, s.school_code, d.department_code;

-- 驗證視圖
SELECT
  academic_year,
  COUNT(*) total,
  COUNT(quota) has_quota,
  COUNT(chinese_requirement) has_chinese_req,
  COUNT(english_requirement) has_english_req,
  COUNT(math_a_requirement) has_math_a_req,
  COUNT(math_b_requirement) has_math_b_req,
  COUNT(social_requirement) has_social_req,
  COUNT(science_requirement) has_science_req,
  COUNT(english_listening_requirement) has_english_listening_req
FROM v_admission_115_116
GROUP BY academic_year
ORDER BY academic_year;
