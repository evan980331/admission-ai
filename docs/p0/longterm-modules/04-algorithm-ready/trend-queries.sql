-- Stage 4 — historical trend query specification (DRAFT, read-only).
-- NOT executed by this module layer; coordinator reviews before any run.
-- All statements are SELECT. Parameters use $1..$n placeholders.
-- Semantics: null = missing (never COALESCE to 0); "--" was stored as null
-- in mul_* with the raw text in mul_*_raw, and as '--' in sieve_*/chk_*.
-- Only review_status IN ('accepted','pending') rows are algorithm evidence;
-- 'pending' here means post-review clean pending (flagged = 0 after P0),
-- re-confirm against current counts before relying on it.

-- Q1. One department across years: quota / multipliers / sieve steps (111-114).
-- $1 = dept_code (6 digits). Identity caveat: dept_code reuse/rename across
-- years breaks the chain; join department_year_identity when populated and
-- surface breaks instead of silently concatenating different departments.
SELECT academic_year, school_code, dept_code, gender, block_category,
       quota,
       chk_chinese, chk_english, chk_math_a, chk_math_b, chk_social, chk_science,
       mul_chinese, mul_english, mul_math_a, mul_math_b, mul_social, mul_science, mul_combo,
       sieve_1, sieve_2, sieve_3, sieve_4, sieve_5, sieve_6,
       review_status, source_file, parser_version
FROM sieve_standard_ocr
WHERE dept_code = $1
  AND review_status IN ('accepted', 'pending')
ORDER BY academic_year, block_category, gender;

-- Q2. Coverage/null audit per year before any trend is published.
-- A trend over a year with high null share must be labelled partial.
SELECT academic_year,
       count(*)                                        AS rows_total,
       count(*) FILTER (WHERE dept_code IS NULL)       AS dept_code_null,
       count(*) FILTER (WHERE quota IS NULL)           AS quota_null,
       count(*) FILTER (WHERE sieve_1 IN ('--') OR sieve_1 IS NULL) AS sieve1_none,
       count(*) FILTER (WHERE review_status = 'flagged')  AS flagged,
       count(*) FILTER (WHERE review_status = 'rejected') AS rejected
FROM sieve_standard_ocr
GROUP BY academic_year
ORDER BY academic_year;

-- Q3. Current-year rules for eligibility/placement input (115/116 shape).
-- READY only by default; PARTIAL rows require explicit opt-in upstream and
-- must be labelled, QUARANTINE never enters algorithms.
-- $1 = academic year, $2 = department_code.
SELECT da.year, s.school_code, d.department_code, da.quality_status,
       da.quota, ssr.subject, ssr.requirement, ssr.multiplier, ssr.position
FROM department_admissions da
JOIN departments d  ON d.id = da.department_id
JOIN schools s      ON s.id = d.school_id
LEFT JOIN screening_subject_rules ssr ON ssr.admission_id = da.id
WHERE da.year = $1
  AND d.department_code = $2
  AND da.quality_status = 'READY'
ORDER BY ssr.position NULLS LAST;

-- Q4. Wide-view sanity: row count parity + null quality share.
-- (v_admission_wide created by sql/algorithm-views.sql; verify it exists
-- and matches department_admissions count before algorithms read it.)
SELECT (SELECT count(*) FROM department_admissions) AS da_rows,
       (SELECT count(*) FROM v_admission_wide)      AS wide_rows,
       (SELECT count(*) FROM department_admissions WHERE quality_status IS NULL) AS quality_null;

-- Q5. Year-over-year quota change for one school (descriptive trend only;
-- quota change is NOT an admission-probability signal by itself).
-- $1 = school_code.
SELECT dept_code, academic_year, quota,
       quota - lag(quota) OVER (PARTITION BY dept_code, block_category, gender
                                ORDER BY academic_year) AS quota_delta
FROM sieve_standard_ocr
WHERE school_code = $1
  AND review_status IN ('accepted', 'pending')
ORDER BY dept_code, academic_year;
