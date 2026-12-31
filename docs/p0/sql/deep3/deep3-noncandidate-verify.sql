-- expect audit_rows=6 before_match=0 after_match=6
SELECT 'audit_rows' AS chk, count(*) AS n FROM sieve_standard_ocr_deep3_noncandidate_audit;
SELECT 'before_match' AS chk, count(*) AS n FROM sieve_standard_ocr WHERE (id=4718 AND sieve_1='國社10') OR (id=4899 AND sieve_1='國英數A自49') OR (id=5600 AND sieve_1='(數學A+自然)23') OR (id=6849 AND sieve_1='國文4') OR (id=7148 AND sieve_1='國社16') OR (id=7152 AND sieve_1='國社16');
SELECT 'after_match' AS chk, count(*) AS n FROM sieve_standard_ocr WHERE (id=4718 AND sieve_1='國社14') OR (id=4899 AND sieve_1='國英數A自42') OR (id=5600 AND sieve_1='(數學A+自然)25') OR (id=6849 AND sieve_1='國英4') OR (id=7148 AND sieve_1='國社10') OR (id=7152 AND sieve_1='國社10');
SELECT id, field, before_value, after_value, method FROM sieve_standard_ocr_deep3_noncandidate_audit ORDER BY id;
