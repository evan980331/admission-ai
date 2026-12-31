SELECT id, academic_year, dept_code, gender, chk_chinese, chk_english, chk_social, mul_chinese, mul_english, mul_social, mul_math_b FROM sieve_standard_ocr WHERE id IN (4305,4307,4308,4309,6743,6744,6745) ORDER BY id;
SELECT count(*) AS audit_056_cells FROM sieve_standard_ocr_deep_lane1_audit WHERE id IN (4305,4307,4308,4309,6743,6744,6745);
