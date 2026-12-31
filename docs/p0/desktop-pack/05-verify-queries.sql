-- Admission AI 桌面一鍵包：入庫後唯讀驗證查詢（SELECT only，2026-12-31）
-- 期望值為 P0 checkpoint 基線；桌面步驟完成後依各段註解更新期望並記錄實測。

-- Q1 總量與分年狀態：期望 total 4644；115 READY2133/PARTIAL73（刪測試列+05後
--    READY2206）；116 READY2154/PARTIAL86（補標後 2093/147，明細補齊+05後再變）；
--    111-114 NULL 198。
SELECT academic_year, quality_status, count(*)
FROM department_admissions
GROUP BY 1, 2 ORDER BY 1, 2;

-- Q2 116 PARTIAL 必有原因、READY 不得帶缺失標記：期望兩查詢皆 0 列。
SELECT count(*) AS partial_without_reason
FROM department_admissions
WHERE academic_year = 116 AND quality_status = 'PARTIAL'
  AND (null_reason IS NULL OR null_reason = '');
SELECT count(*) AS ready_with_missing_marker
FROM department_admissions
WHERE academic_year = 116 AND quality_status = 'READY'
  AND null_reason LIKE '%Missing%';

-- Q3 APCS：期望 115=387、116=0（修復入庫後 116=實測值，約 122 上下）；
--    且 116 無時程科目污染（第二查詢期望 0）。
SELECT da.academic_year, count(*)
FROM apcs_requirements ar
JOIN department_admissions da ON da.id = ar.admission_id
GROUP BY 1 ORDER BY 1;
SELECT count(*) AS schedule_pollution
FROM apcs_requirements
WHERE subject IN ('第一階段', '第二階段', '指定項目甄試費', '甄試費');

-- Q4 子表列數：對照 03-child-values.md EXPECTED 與 dry-run 報告逐表核對。
SELECT 'screening_subject_rules' AS tbl, count(*) FROM screening_subject_rules
UNION ALL SELECT 'second_stage_items', count(*) FROM second_stage_items
UNION ALL SELECT 'review_requirements', count(*) FROM review_requirements
UNION ALL SELECT 'screening_sequences', count(*) FROM screening_sequences
UNION ALL SELECT 'special_requirements', count(*) FROM special_requirements
UNION ALL SELECT 'tech_screening_groups', count(*) FROM tech_screening_groups
UNION ALL SELECT 'tech_screening_items', count(*) FROM tech_screening_items
UNION ALL SELECT 'admission_schedule', count(*) FROM admission_schedule
UNION ALL SELECT 'admission_notices', count(*) FROM admission_notices;

-- Q5 001012 測試列：裁決刪除前期望 52（position 9001-9053），刪除後 0。
SELECT count(*) AS test_rows_001012
FROM second_stage_items ssi
JOIN department_admissions da ON da.id = ssi.admission_id
JOIN departments d ON d.id = da.department_id
WHERE d.department_code = '001012' AND ssi.position BETWEEN 9001 AND 9053;

-- Q6 OCR：期望 total 9622、flagged 0、accepted 4404、pending 5215、rejected 3
--    （欄位名以 sieve_standard_ocr 實際 schema 為準，執行前先 \d 確認）。
SELECT review_status, count(*) FROM sieve_standard_ocr GROUP BY 1 ORDER BY 1;

-- Q7 identity 覆蓋：期望 4566；78 列索引重建後 da 總數 4644，
--    差額 78 是否應補 identity 須裁決後記錄結論（本查詢僅量測）。
SELECT (SELECT count(*) FROM department_year_identity) AS identity_rows,
       (SELECT count(*) FROM department_admissions) AS da_rows;

-- Q8 孤兒檢查：期望 0。
SELECT count(*) AS orphan_child_rows
FROM second_stage_items ssi
LEFT JOIN department_admissions da ON da.id = ssi.admission_id
WHERE da.id IS NULL;
