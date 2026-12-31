-- D1 pure-tech exemption dry-run SELECT only
SELECT d.department_code code, a.quality_status cur_q, a.null_reason cur_nr,
 CASE WHEN EXISTS(SELECT 1 FROM tech_screening_items x WHERE x.admission_id=a.id)
       AND EXISTS(SELECT 1 FROM second_stage_items x WHERE x.admission_id=a.id)
       AND NOT EXISTS(SELECT 1 FROM screening_subject_rules x WHERE x.admission_id=a.id)
      THEN 'READY / null_reason=NULL'
      ELSE 'PARTIAL / null_reason=secondStageItems (subject token removed, true gap remains)' END proposed
FROM department_admissions a JOIN departments d ON d.id=a.department_id
WHERE a.year=116 AND a.null_reason LIKE '%subjectRequirements%' ORDER BY code;
SELECT count(*) FILTER (WHERE year=116 AND quality_status='READY') ready116_before,
 count(*) FILTER (WHERE year=116 AND quality_status='PARTIAL') partial116_before FROM department_admissions;
