-- lane4 follow-up SELECT only
WITH s AS (SELECT admission_id, sum(replace(weight,'%','')::numeric) AS w_sum, count(*) items
  FROM second_stage_items GROUP BY admission_id),
x AS (SELECT a.id, d.department_code AS code, d.name, a.quality_status, a.null_reason,
  s.items, s.w_sum,
  CASE WHEN s.w_sum IS NULL THEN NULL ELSE 100-s.w_sum-coalesce(
    CASE WHEN t.weight ~ '^[0-9]+(\.[0-9]+)?%$' THEN replace(t.weight,'%','')::numeric END,0) END AS derived,
  t.weight AS tech_weight, t.weight_status,
  (SELECT count(*) FROM screening_subject_rules r WHERE r.admission_id=a.id) AS rules
  FROM department_admissions a JOIN departments d ON d.id=a.department_id
  LEFT JOIN s ON s.admission_id=a.id LEFT JOIN tech_screening_groups t ON t.admission_id=a.id
  WHERE a.year=116)
SELECT derived, count(*) AS n FROM x GROUP BY derived ORDER BY derived NULLS LAST;
WITH s AS (SELECT admission_id, sum(replace(weight,'%','')::numeric) AS w_sum,
  string_agg(name||'='||weight,'; ' ORDER BY position) AS stage2
  FROM second_stage_items GROUP BY admission_id)
SELECT d.department_code AS code, d.name, a.quality_status, s.stage2, s.w_sum,
  100-s.w_sum-coalesce(CASE WHEN t.weight ~ '^[0-9]+(\.[0-9]+)?%$'
    THEN replace(t.weight,'%','')::numeric END,0) AS derived,
  t.weight AS tech_weight, t.weight_status
FROM department_admissions a JOIN departments d ON d.id=a.department_id
LEFT JOIN s ON s.admission_id=a.id LEFT JOIN tech_screening_groups t ON t.admission_id=a.id
WHERE a.year=116 AND (d.department_code='001012' OR d.name LIKE '%森林環境暨資源%' OR d.department_code='009432')
ORDER BY d.department_code;
-- rules=0 / pure-tech ambiguity in 116 derived=0
WITH s AS (SELECT admission_id, sum(replace(weight,'%','')::numeric) AS w_sum FROM second_stage_items GROUP BY admission_id),
x AS (SELECT a.id, a.quality_status,
  CASE WHEN s.w_sum IS NULL THEN NULL ELSE 100-s.w_sum-coalesce(
    CASE WHEN t.weight ~ '^[0-9]+(\.[0-9]+)?%$' THEN replace(t.weight,'%','')::numeric END,0) END AS derived,
  (SELECT count(*) FROM screening_subject_rules r WHERE r.admission_id=a.id) AS rules,
  t.admission_id IS NOT NULL AS has_tech
  FROM department_admissions a LEFT JOIN s ON s.admission_id=a.id
  LEFT JOIN tech_screening_groups t ON t.admission_id=a.id WHERE a.year=116)
SELECT derived=0 AS derived_zero, rules=0 AS rules_zero, has_tech, count(*) AS n
FROM x WHERE derived IS NOT NULL GROUP BY derived=0, rules=0, has_tech ORDER BY 1,2,3;
-- 115 explicit 0% vs null: rules/tech profile (ambiguity evidence)
SELECT coalesce(a.first_stage_weight,'<NULL>') AS first_w,
  count(*) AS n,
  count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM screening_subject_rules r WHERE r.admission_id=a.id)) AS rules0,
  count(*) FILTER (WHERE EXISTS (SELECT 1 FROM tech_screening_groups t WHERE t.admission_id=a.id)) AS has_tech
FROM department_admissions a WHERE a.year=115 AND (a.first_stage_weight='0%' OR a.first_stage_weight IS NULL)
GROUP BY a.first_stage_weight;
-- algorithm view check: does v_admission_wide derive or pass through?
SELECT academic_year, count(*) AS n, count(first_stage_weight) AS view_first_nonnull,
  count(stage2_weight_sum) AS stage2_sum_nonnull
FROM v_admission_wide WHERE academic_year IN (115,116) GROUP BY academic_year ORDER BY academic_year;
