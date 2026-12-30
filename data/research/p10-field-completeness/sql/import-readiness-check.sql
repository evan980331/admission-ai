-- P10.0 匯入資格檢查 SQL（僅供審查，禁止執行）
-- 檢查各欄位是否符合匯入門檻

-- 1. 系所代碼：必須 100% verified
SELECT 'department_code' as field_name,
       COUNT(*) as total,
       COUNT(*) FILTER (WHERE field_status = 'verified') as verified,
       CASE WHEN COUNT(*) FILTER (WHERE field_status = 'verified') = COUNT(*) 
            THEN 'ELIGIBLE' ELSE 'BLOCKED' END as import_status
FROM historical_field_completeness
WHERE field_name = 'department_code'
GROUP BY field_name;

-- 2. 招生名額：必須 90% verified+extracted
SELECT 'quota' as field_name,
       COUNT(*) as total,
       COUNT(*) FILTER (WHERE field_status IN ('verified','extracted')) as verified_plus_extracted,
       CASE WHEN COUNT(*) FILTER (WHERE field_status IN ('verified','extracted'))::numeric / COUNT(*) >= 0.90 
            THEN 'ELIGIBLE' ELSE 'BLOCKED' END as import_status
FROM historical_field_completeness
WHERE field_name = 'quota'
GROUP BY field_name;

-- 3. 檢定標準：必須 70% verified+extracted
SELECT 'check_standards' as field_name,
       COUNT(*) as total,
       COUNT(*) FILTER (WHERE field_status IN ('verified','extracted')) as verified_plus_extracted,
       CASE WHEN COUNT(*) FILTER (WHERE field_status IN ('verified','extracted'))::numeric / COUNT(*) >= 0.70 
            THEN 'ELIGIBLE' ELSE 'BLOCKED' END as import_status
FROM historical_field_completeness
WHERE field_name LIKE '%requirement'
GROUP BY field_name;

-- 4. 檢查無孤兒資料（系所代碼無對應 departments 記錄）
SELECT 'orphan_departments' as check_type,
       COUNT(*) as count
FROM historical_field_completeness hfc
LEFT JOIN departments d ON hfc.department_code = d.department_code
WHERE d.id IS NULL;

-- 5. 檢查無跨年度重複
SELECT 'cross_year_dup' as check_type,
       COUNT(*) as count
FROM (
  SELECT admission_year, school_code, department_code, COUNT(*) as cnt
  FROM historical_field_completeness
  GROUP BY admission_year, school_code, department_code
  HAVING COUNT(*) > 1
) t;

-- 6. 檢查 115 年資料未變
SELECT 'year_115_dept_adm' as check_type,
       COUNT(*) as count
FROM department_admissions
WHERE year = 115;