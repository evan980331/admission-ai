-- D1 rollback (NOT executed): restore exact before-values. Run --batch only on coordinator instruction.
UPDATE department_admissions a SET quality_status='PARTIAL', null_reason='subjectRequirements', updated_at=now()
FROM departments d WHERE d.id=a.department_id AND a.year=116
 AND d.department_code IN ('008432','020672','023292','031242','033222','044102','050772');
UPDATE department_admissions a SET null_reason='subjectRequirements,secondStageItems', updated_at=now()
FROM departments d WHERE d.id=a.department_id AND a.year=116 AND d.department_code='009432';
