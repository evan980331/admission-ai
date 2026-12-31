-- deep3 integration reconcile, read-only SELECT only (2026-12-31)
SELECT year, quality_status, count(*) AS n FROM department_admissions GROUP BY 1,2 ORDER BY 1,2;
SELECT count(*) AS sieve_rows FROM sieve_standard_ocr;
SELECT count(*) AS review_total, count(category_code) AS coded, count(*)-count(category_code) AS uncoded FROM review_requirements;
SELECT match_type, count(*) AS n FROM department_identity_bridge_115_116 GROUP BY 1 ORDER BY 1;
SELECT count(*) AS detail_not_captured_116 FROM department_admissions WHERE year=116 AND null_reason LIKE '%detail_not_captured%';
SELECT i.department_code_year AS code, da.quota, da.quality_status, da.null_reason FROM department_admissions da JOIN department_year_identity i ON i.department_id=da.department_id AND i.academic_year=da.year WHERE da.year=116 AND i.department_code_year IN ('011352','013012','015012') ORDER BY 1;
SELECT count(*) AS deep3_audit_rows FROM sieve_standard_ocr_deep3_noncandidate_audit;
SELECT id, field, before_value, after_value FROM sieve_standard_ocr_deep3_noncandidate_audit ORDER BY id;
SELECT count(*) AS after_match FROM sieve_standard_ocr WHERE (id=4718 AND sieve_1='國社14') OR (id=4899 AND sieve_1='國英數A自42') OR (id=5600 AND sieve_1='(數學A+自然)25') OR (id=6849 AND sieve_1='國英4') OR (id=7148 AND sieve_1='國社10') OR (id=7152 AND sieve_1='國社10');
SELECT review_status, count(*) AS n FROM sieve_standard_ocr GROUP BY 1 ORDER BY 1;
