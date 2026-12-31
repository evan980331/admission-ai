-- deep-lane4 056 general 20-row visual review corrections DRAFT (2026-12-31)
-- NOT EXECUTED. Evidence: reports/deep-lane4-evidence/056_{111..114}_{L,R}.png
-- (crops of the preprocessed official sieve-standard table images in png/).
-- 7 rows / 33 cells. Every UPDATE is before-guarded (IS NOT DISTINCT FROM);
-- a guard miss updates 0 rows for that statement and must be investigated,
-- never forced. mul NULL below means the table prints '--' (no multiplier),
-- not a missing value to fill. Ends in ROLLBACK; never run with
-- neon_exec.py --batch (it strips ROLLBACK and commits).
BEGIN;
-- id4305 112/056012: chk_social '--' -> 均標 (image: 國均 英均 社均 自均)
UPDATE sieve_standard_ocr SET chk_social='均標'
 WHERE id=4305 AND chk_social='--';
-- id4307 112/056032: mul 1/1 -> 3/3
UPDATE sieve_standard_ocr SET mul_chinese=3.0, mul_english=3.0
 WHERE id=4307 AND mul_chinese=1.0 AND mul_english=1.0;
-- id4308/id4309 112/056042 男/女, id6744/id6745 113/056042 男/女:
-- chk --/均/均 -> 後/後/後; mul 國9英9社9 (DB had only mul_math_b 1.0/15.0)
UPDATE sieve_standard_ocr
   SET chk_chinese='後標', chk_english='後標', chk_social='後標',
       mul_chinese=9.0, mul_english=9.0, mul_social=9.0, mul_math_b=NULL
 WHERE id IN (4308,4309,6744) AND chk_chinese='--' AND chk_english='均標'
   AND chk_social='均標' AND mul_chinese IS NULL AND mul_english IS NULL
   AND mul_social IS NULL AND mul_math_b=1.0;
UPDATE sieve_standard_ocr
   SET chk_chinese='後標', chk_english='後標', chk_social='後標',
       mul_chinese=9.0, mul_english=9.0, mul_social=9.0, mul_math_b=NULL
 WHERE id=6745 AND chk_chinese='--' AND chk_english='均標'
   AND chk_social='均標' AND mul_chinese IS NULL AND mul_english IS NULL
   AND mul_social IS NULL AND mul_math_b=15.0;
-- id6743 113/056032: mul NULL/NULL -> 3/3
UPDATE sieve_standard_ocr SET mul_chinese=3.0, mul_english=3.0
 WHERE id=6743 AND mul_chinese IS NULL AND mul_english IS NULL;
SELECT id, academic_year, dept_code, gender, quota,
       chk_chinese, chk_english, chk_social, chk_science, chk_listening,
       mul_chinese, mul_english, mul_math_b, mul_social, mul_combo, sieve_1
  FROM sieve_standard_ocr
 WHERE school_code='056' AND block_category='general'
 ORDER BY academic_year, id;
ROLLBACK;
