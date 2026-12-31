SELECT i.department_code_year code, da.quality_status, da.null_reason, da.quota,
 (SELECT count(*) FROM screening_subject_rules t WHERE t.admission_id=da.id) ssr,
 (SELECT count(*) FROM screening_sequences t WHERE t.admission_id=da.id) seq,
 (SELECT count(*) FROM second_stage_items t WHERE t.admission_id=da.id) ssi,
 (SELECT count(*) FROM review_requirements t WHERE t.admission_id=da.id) rev,
 (SELECT count(*) FROM admission_notices t WHERE t.admission_id=da.id) notices,
 (SELECT count(*) FROM apcs_requirements t WHERE t.admission_id=da.id) apcs,
 sch.notification_date, sch.material_deadline, sch.second_stage_date, sch.result_date, sch.recheck_deadline
FROM department_admissions da JOIN departments d ON d.id=da.department_id
JOIN department_year_identity i ON i.department_id=d.id AND i.academic_year=116
LEFT JOIN admission_schedule sch ON sch.admission_id=da.id
WHERE da.year=116 AND i.department_code_year IN ('026272','026282','026292','026302','026312','026322','021322','018382','018392','018402','018412','018422','018432','018442') ORDER BY code;
SELECT department_code, count(*) n FROM departments WHERE department_code IN ('026272','026282','026292','026302','026312','026322','021322','018382','018392','018402','018412','018422','018432','018442') GROUP BY 1 ORDER BY 1;
