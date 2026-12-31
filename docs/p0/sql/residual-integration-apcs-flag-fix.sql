-- APCS flag: name fallback must use year identity name, not 115 master
-- name (27 false positives in 116 after identity rebuild). 116 exact
-- set is the official-table 63; name fallback remains for other years.
BEGIN;
CREATE OR REPLACE VIEW v_apcs_requirement_flag AS
WITH base AS (
  SELECT a.id AS admission_id, a.year AS academic_year, d.department_code,
    EXISTS (SELECT 1 FROM apcs_requirements x
            WHERE x.admission_id = a.id) AS has_rows,
    (a.null_reason LIKE '%apcsRequirements%') AS has_token,
    (coalesce(dyn.department_name, d.name) LIKE '%APCS%') AS name_has_apcs
  FROM department_admissions a
  JOIN departments d ON d.id = a.department_id
  LEFT JOIN v_department_name_by_year dyn
    ON dyn.department_id = a.department_id AND dyn.year = a.year
)
SELECT admission_id, academic_year, department_code,
  (has_rows OR has_token OR name_has_apcs) AS has_apcs_requirement,
  CASE WHEN academic_year = 116 AND has_rows THEN 'official_116_apcs_table'
       WHEN academic_year = 115 AND has_rows
         THEN '115_host_presence_content_disabled'
       WHEN has_token THEN 'null_reason_token'
       WHEN name_has_apcs THEN 'department_name'
       ELSE 'none' END AS flag_basis,
  CASE WHEN academic_year = 116 AND has_rows
         THEN 'available_official_116_table'
       WHEN has_rows OR has_token OR name_has_apcs
         THEN 'unavailable_disabled_fake_table'
       ELSE 'not_applicable' END AS apcs_detail_status
FROM base;
DO $$
BEGIN
  IF (SELECT count(*) FROM v_apcs_requirement_flag
      WHERE academic_year = 116 AND has_apcs_requirement) <> 63
     OR (SELECT count(*) FROM v_apcs_requirement_flag
         WHERE academic_year = 115 AND has_apcs_requirement) <> 63 THEN
    RAISE EXCEPTION 'apcs flag assert: expected 63/63';
  END IF;
END $$;
SELECT academic_year, flag_basis, count(*) AS n FROM v_apcs_requirement_flag
WHERE academic_year IN (115,116) GROUP BY 1,2 ORDER BY 1,2;
COMMIT;
