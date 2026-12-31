-- residual lane4: 116 first_stage_weight inventory (SELECT only, 2026-12-31)
-- Q1 current state by year/quality
SELECT year, coalesce(quality_status,'<NULL>') AS quality, count(*) AS n,
  count(first_stage_weight) AS first_w_nonnull,
  count(second_stage_weight) AS second_w_nonnull,
  count(*) FILTER (WHERE null_reason IS NULL) AS null_reason_null,
  count(*) FILTER (WHERE ','||coalesce(null_reason,'')||',' LIKE '%,firstStageWeight,%'
                      OR ','||coalesce(null_reason,'')||',' LIKE '%,first_stage_weight,%') AS weight_token
FROM department_admissions GROUP BY year, quality_status ORDER BY year, quality;
-- Q2 116 provenance / layout / detail presence
SELECT coalesce(extraction_method,'<NULL>') AS extraction_method,
  coalesce(layout_version,'<NULL>') AS layout_version,
  coalesce(parser_version,'<NULL>') AS parser_version,
  count(*) AS n, count(source_html_sha256) AS sha_nonnull, count(source_url) AS url_nonnull,
  count(*) FILTER (WHERE quality_status='READY') AS ready
FROM department_admissions WHERE year=116
GROUP BY extraction_method, layout_version, parser_version ORDER BY n DESC;
-- Q3 116 null_reason distribution (post repairA+B expected READY 2097/PARTIAL 143)
SELECT coalesce(quality_status,'<NULL>') AS quality, coalesce(null_reason,'<NULL>') AS null_reason, count(*) AS n
FROM department_admissions WHERE year=116 GROUP BY quality_status, null_reason ORDER BY n DESC;
-- Q4 weight-bearing tables/columns inventory
SELECT table_name, column_name, data_type FROM information_schema.columns
WHERE table_schema='public' AND column_name ILIKE '%weight%' ORDER BY table_name, column_name;
-- Q5 second_stage_items + tech coverage/sums by year
WITH s AS (
  SELECT admission_id, count(*) AS items,
    count(weight) AS w_nonnull,
    count(*) FILTER (WHERE weight ~ '^[0-9]+(\.[0-9]+)?%$') AS w_parseable,
    count(*) FILTER (WHERE weight='0%') AS w_zero,
    sum(CASE WHEN weight ~ '^[0-9]+(\.[0-9]+)?%$'
             THEN replace(weight,'%','')::numeric END) AS w_sum
  FROM second_stage_items GROUP BY admission_id)
SELECT a.year, count(*) AS admissions,
  count(s.admission_id) AS has_stage2,
  coalesce(sum(s.items),0) AS stage2_items,
  coalesce(sum(s.w_nonnull),0) AS weight_nonnull,
  coalesce(sum(s.w_parseable),0) AS weight_parseable,
  coalesce(sum(s.w_zero),0) AS weight_zero_items,
  count(*) FILTER (WHERE s.w_sum=100) AS sum_eq_100,
  count(*) FILTER (WHERE s.w_sum<100) AS sum_lt_100,
  count(*) FILTER (WHERE s.w_sum>100) AS sum_gt_100,
  count(t.admission_id) AS has_tech_group,
  count(*) FILTER (WHERE t.weight_status='shared') AS tech_shared,
  count(*) FILTER (WHERE t.weight_status='attributed_to_stage2') AS tech_attributed,
  count(*) FILTER (WHERE t.weight_status='unstated') AS tech_unstated,
  count(t.weight) AS tech_weight_nonnull
FROM department_admissions a
LEFT JOIN s ON s.admission_id=a.id
LEFT JOIN tech_screening_groups t ON t.admission_id=a.id
WHERE a.year IN (115,116) GROUP BY a.year ORDER BY a.year;
-- Q6 115 backtest: derived = 100 - stage2_sum (- tech shared weight) vs actual first
WITH s AS (
  SELECT admission_id, count(*) items,
    sum(CASE WHEN weight ~ '^[0-9]+(\.[0-9]+)?%$' THEN replace(weight,'%','')::numeric END) AS w_sum,
    count(*) FILTER (WHERE weight IS NULL OR weight !~ '^[0-9]+(\.[0-9]+)?%$') AS w_bad
  FROM second_stage_items GROUP BY admission_id),
x AS (
  SELECT a.id, a.first_stage_weight,
    CASE WHEN a.first_stage_weight ~ '^[0-9]+(\.[0-9]+)?%$'
         THEN replace(a.first_stage_weight,'%','')::numeric END AS first_num,
    s.items, s.w_sum, s.w_bad, t.weight_status,
    CASE WHEN t.weight ~ '^[0-9]+(\.[0-9]+)?%$' THEN replace(t.weight,'%','')::numeric END AS tech_num,
    CASE WHEN t.admission_id IS NULL THEN 'no_tech'
         ELSE 'tech_'||t.weight_status END AS cat
  FROM department_admissions a
  LEFT JOIN s ON s.admission_id=a.id
  LEFT JOIN tech_screening_groups t ON t.admission_id=a.id
  WHERE a.year=115)
SELECT cat, count(*) AS n,
  count(first_num) AS first_nonnull,
  count(*) FILTER (WHERE first_num IS NULL) AS first_null,
  count(*) FILTER (WHERE items IS NULL) AS no_stage2,
  count(*) FILTER (WHERE coalesce(w_bad,0)>0) AS bad_stage2_weight,
  count(*) FILTER (WHERE first_num IS NOT NULL AND w_sum IS NOT NULL
                     AND first_num = 100 - w_sum) AS exact_100_minus_stage2,
  count(*) FILTER (WHERE first_num IS NOT NULL AND w_sum IS NOT NULL
                     AND first_num <> 100 - w_sum) AS mismatch_100_minus_stage2,
  count(*) FILTER (WHERE first_num IS NOT NULL AND w_sum IS NOT NULL
                     AND first_num = 100 - w_sum - coalesce(tech_num,0)) AS exact_100_minus_stage2_tech,
  count(*) FILTER (WHERE first_num IS NOT NULL AND w_sum IS NOT NULL
                     AND first_num <> 100 - w_sum - coalesce(tech_num,0)) AS mismatch_100_minus_stage2_tech,
  min(first_num + coalesce(w_sum,0) + coalesce(tech_num,0)) AS min_total,
  max(first_num + coalesce(w_sum,0) + coalesce(tech_num,0)) AS max_total
FROM x GROUP BY cat ORDER BY cat;
-- Q7 115 first null rows detail (pure-tech / not-applicable candidates)
SELECT d.department_code, d.name, a.quality_status, a.null_reason,
  (SELECT count(*) FROM second_stage_items si WHERE si.admission_id=a.id) AS stage2_items,
  (SELECT string_agg(si.name||'='||coalesce(si.weight,'<NULL>'),'; ' ORDER BY si.position)
     FROM second_stage_items si WHERE si.admission_id=a.id) AS stage2,
  t.weight AS tech_weight, t.weight_status,
  (SELECT count(*) FROM screening_subject_rules r WHERE r.admission_id=a.id) AS rules
FROM department_admissions a JOIN departments d ON d.id=a.department_id
LEFT JOIN tech_screening_groups t ON t.admission_id=a.id
WHERE a.year=115 AND a.first_stage_weight IS NULL ORDER BY d.department_code;
-- Q8 116 derived candidate distribution by category (NOT official values)
WITH s AS (
  SELECT admission_id, count(*) items,
    sum(CASE WHEN weight ~ '^[0-9]+(\.[0-9]+)?%$' THEN replace(weight,'%','')::numeric END) AS w_sum,
    count(*) FILTER (WHERE weight IS NULL OR weight !~ '^[0-9]+(\.[0-9]+)?%$') AS w_bad,
    count(*) FILTER (WHERE weight='0%') AS w_zero
  FROM second_stage_items GROUP BY admission_id),
x AS (
  SELECT a.id, a.quality_status, a.null_reason, s.items, s.w_sum, s.w_bad, s.w_zero,
    CASE WHEN t.weight ~ '^[0-9]+(\.[0-9]+)?%$' THEN replace(t.weight,'%','')::numeric END AS tech_num,
    CASE WHEN a.null_reason LIKE '%detail_not_captured%' THEN 'detail78'
         WHEN s.items IS NULL THEN 'no_stage2_other'
         WHEN t.admission_id IS NULL THEN 'no_tech'
         ELSE 'tech_'||t.weight_status END AS cat,
    CASE WHEN s.w_sum IS NULL THEN NULL
         ELSE 100 - s.w_sum - coalesce(
           CASE WHEN t.weight ~ '^[0-9]+(\.[0-9]+)?%$' THEN replace(t.weight,'%','')::numeric END,0)
    END AS derived
  FROM department_admissions a
  LEFT JOIN s ON s.admission_id=a.id
  LEFT JOIN tech_screening_groups t ON t.admission_id=a.id
  WHERE a.year=116)
SELECT cat, quality_status, count(*) AS n,
  count(derived) AS derived_nonnull,
  count(*) FILTER (WHERE derived=0) AS derived_0,
  count(*) FILTER (WHERE derived>0 AND derived<100) AS derived_0_100,
  count(*) FILTER (WHERE derived=100) AS derived_100,
  count(*) FILTER (WHERE derived<0 OR derived>100) AS derived_out_of_range,
  count(*) FILTER (WHERE coalesce(w_bad,0)>0) AS bad_stage2_weight,
  count(*) FILTER (WHERE coalesce(w_zero,0)>0) AS has_zero_weight_item,
  min(derived) AS min_derived, max(derived) AS max_derived
FROM x GROUP BY cat, quality_status ORDER BY cat, quality_status;
-- Q9 bridge exact_unique: 115 actual vs 116 derived, stage2 sum change
WITH s AS (
  SELECT admission_id,
    sum(CASE WHEN weight ~ '^[0-9]+(\.[0-9]+)?%$' THEN replace(weight,'%','')::numeric END) AS w_sum
  FROM second_stage_items GROUP BY admission_id),
x AS (
  SELECT b.match_type,
    CASE WHEN a115.first_stage_weight ~ '^[0-9]+(\.[0-9]+)?%$'
         THEN replace(a115.first_stage_weight,'%','')::numeric END AS first115,
    s115.w_sum AS sum115, s116.w_sum AS sum116,
    CASE WHEN s116.w_sum IS NULL THEN NULL ELSE 100 - s116.w_sum - coalesce(
      CASE WHEN t116.weight ~ '^[0-9]+(\.[0-9]+)?%$' THEN replace(t116.weight,'%','')::numeric END,0) END AS derived116
  FROM department_identity_bridge_115_116 b
  JOIN department_admissions a116 ON a116.department_id=b.department_id_116 AND a116.year=116
  LEFT JOIN department_admissions a115 ON a115.department_id=b.matched_department_id_115 AND a115.year=115
  LEFT JOIN s s115 ON s115.admission_id=a115.id
  LEFT JOIN s s116 ON s116.admission_id=a116.id
  LEFT JOIN tech_screening_groups t116 ON t116.admission_id=a116.id)
SELECT match_type, count(*) AS n, count(first115) AS first115_nonnull, count(derived116) AS derived116_nonnull,
  count(*) FILTER (WHERE first115 IS NOT NULL AND derived116 IS NOT NULL AND first115=derived116) AS first115_eq_derived116,
  count(*) FILTER (WHERE first115 IS NOT NULL AND derived116 IS NOT NULL AND first115<>derived116) AS first115_ne_derived116,
  count(*) FILTER (WHERE sum115 IS NOT NULL AND sum116 IS NOT NULL AND sum115=sum116) AS stage2_sum_same,
  count(*) FILTER (WHERE sum115 IS NOT NULL AND sum116 IS NOT NULL AND sum115<>sum116) AS stage2_sum_changed
FROM x GROUP BY match_type ORDER BY match_type;
-- Q10 hidden weight text in child source_text / notices / review (116)
SELECT 'second_stage_items.source_text' AS src, count(*) AS rows_total,
  count(*) FILTER (WHERE source_text LIKE '%\%%') AS with_percent
FROM second_stage_items si JOIN department_admissions a ON a.id=si.admission_id WHERE a.year=116
UNION ALL SELECT 'screening_subject_rules.source_text', count(*),
  count(*) FILTER (WHERE source_text LIKE '%\%%')
FROM screening_subject_rules r JOIN department_admissions a ON a.id=r.admission_id WHERE a.year=116
UNION ALL SELECT 'admission_notices.text', count(*),
  count(*) FILTER (WHERE text LIKE '%\%%' OR text LIKE '%佔%比例%')
FROM admission_notices n JOIN department_admissions a ON a.id=n.admission_id WHERE a.year=116
UNION ALL SELECT 'review_requirements.source_text', count(*),
  count(*) FILTER (WHERE source_text LIKE '%\%%' OR source_text LIKE '%佔%比例%')
FROM review_requirements r JOIN department_admissions a ON a.id=r.admission_id WHERE a.year=116
UNION ALL SELECT 'tech_screening_groups.source_text', count(*),
  count(*) FILTER (WHERE source_text LIKE '%\%%')
FROM tech_screening_groups t JOIN department_admissions a ON a.id=t.admission_id WHERE a.year=116;
-- Q11 115 first_stage_weight value distribution
SELECT first_stage_weight, count(*) AS n FROM department_admissions
WHERE year=115 GROUP BY first_stage_weight ORDER BY n DESC, first_stage_weight;
-- Q12 quality v4 impact simulation: token-only PARTIAL for all 116 weight-null
SELECT count(*) AS n116,
  count(*) FILTER (WHERE quality_status='READY') AS ready_now,
  count(*) FILTER (WHERE quality_status='PARTIAL') AS partial_now,
  count(*) FILTER (WHERE quality_status='READY' AND first_stage_weight IS NULL) AS ready_to_partial_if_token,
  count(*) FILTER (WHERE quality_status='PARTIAL' AND first_stage_weight IS NULL) AS partial_add_token,
  count(*) FILTER (WHERE year=116) AS dummy
FROM department_admissions WHERE year=116;
SELECT year, count(*) AS n,
  count(*) FILTER (WHERE quality_status='READY' AND first_stage_weight IS NULL) AS ready_weight_null,
  count(*) FILTER (WHERE quality_status='PARTIAL' AND first_stage_weight IS NULL) AS partial_weight_null
FROM department_admissions WHERE year IN (115,116) GROUP BY year ORDER BY year;
