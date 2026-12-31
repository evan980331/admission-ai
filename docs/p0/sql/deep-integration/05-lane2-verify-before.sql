SELECT count(*) total, count(category_code) coded, count(DISTINCT admission_id) da, min(position) minpos, max(position) maxpos FROM review_requirements;
WITH base AS (
  SELECT rr.admission_id, split_part(split_part(rr.source_text, E'\n', 1), '※', 1) AS head FROM review_requirements rr
), grp AS (
  SELECT b.admission_id, m[2] AS inside FROM base b, LATERAL regexp_matches(b.head,'(修課紀錄|課程學習成果|多元表現|學習歷程自述)\(([^)]*)\)','g') m
  UNION ALL
  SELECT b.admission_id, (regexp_match(b.head,'其他\((.*)\)\s*$'))[1] FROM base b WHERE b.head ~ '其他\(.*\)\s*$'
), tok AS (
  SELECT g.admission_id, trim(t) token FROM grp g, LATERAL unnest(string_to_array(g.inside,'、')) t
)
SELECT count(*) parsed_tokens, count(DISTINCT admission_id) parsed_da FROM tok WHERE token ~ '^[A-Q]$' OR token ~ '^[R-T]\..+';
SELECT da.year, count(*) rows FROM review_requirements rr JOIN department_admissions da ON da.id=rr.admission_id GROUP BY 1 ORDER BY 1;
