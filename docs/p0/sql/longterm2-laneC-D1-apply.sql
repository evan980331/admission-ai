-- D1 apply: run with neon_exec.py --batch (single transaction)
DO $$ DECLARE subj int; pure int; r116 int; p116 int; BEGIN
 SELECT count(*) INTO subj FROM department_admissions WHERE year=116 AND null_reason LIKE '%subjectRequirements%';
 SELECT count(*) INTO pure FROM department_admissions a WHERE a.year=116 AND a.null_reason='subjectRequirements'
   AND NOT EXISTS(SELECT 1 FROM screening_subject_rules x WHERE x.admission_id=a.id)
   AND EXISTS(SELECT 1 FROM tech_screening_items x WHERE x.admission_id=a.id)
   AND EXISTS(SELECT 1 FROM second_stage_items x WHERE x.admission_id=a.id)
   AND a.chinese_requirement IS NULL AND a.english_requirement IS NULL AND a.math_a_requirement IS NULL
   AND a.math_b_requirement IS NULL AND a.social_requirement IS NULL AND a.science_requirement IS NULL
   AND a.english_listening_requirement IS NULL;
 SELECT count(*) INTO r116 FROM department_admissions WHERE year=116 AND quality_status='READY';
 SELECT count(*) INTO p116 FROM department_admissions WHERE year=116 AND quality_status='PARTIAL';
 IF subj<>8 OR pure<>7 OR r116<>2093 OR p116<>147 THEN RAISE EXCEPTION 'D1 pre-guard subj=% pure=% ready=% partial=%',subj,pure,r116,p116; END IF;
END $$;
UPDATE department_admissions a SET quality_status='READY', null_reason=NULL, updated_at=now()
WHERE a.year=116 AND a.null_reason='subjectRequirements'
 AND NOT EXISTS(SELECT 1 FROM screening_subject_rules x WHERE x.admission_id=a.id)
 AND EXISTS(SELECT 1 FROM tech_screening_items x WHERE x.admission_id=a.id)
 AND EXISTS(SELECT 1 FROM second_stage_items x WHERE x.admission_id=a.id)
 AND a.chinese_requirement IS NULL AND a.english_requirement IS NULL AND a.math_a_requirement IS NULL
 AND a.math_b_requirement IS NULL AND a.social_requirement IS NULL AND a.science_requirement IS NULL
 AND a.english_listening_requirement IS NULL;
UPDATE department_admissions a SET null_reason='secondStageItems', updated_at=now()
WHERE a.year=116 AND a.null_reason='subjectRequirements,secondStageItems'
 AND NOT EXISTS(SELECT 1 FROM tech_screening_items x WHERE x.admission_id=a.id)
 AND NOT EXISTS(SELECT 1 FROM second_stage_items x WHERE x.admission_id=a.id);
DO $$ DECLARE subj int; r116 int; p116 int; r115 int; bad int; BEGIN
 SELECT count(*) INTO subj FROM department_admissions WHERE year=116 AND null_reason LIKE '%subjectRequirements%';
 SELECT count(*) INTO r116 FROM department_admissions WHERE year=116 AND quality_status='READY';
 SELECT count(*) INTO p116 FROM department_admissions WHERE year=116 AND quality_status='PARTIAL';
 SELECT count(*) INTO r115 FROM department_admissions WHERE year=115 AND quality_status='READY';
 SELECT count(*) INTO bad FROM department_admissions WHERE (quality_status='READY' AND null_reason IS NOT NULL) OR (quality_status='PARTIAL' AND null_reason IS NULL);
 IF subj<>0 OR r116<>2100 OR p116<>140 OR r115<>2206 OR bad<>0 THEN RAISE EXCEPTION 'D1 post-assert subj=% ready116=% partial116=% ready115=% bad=%',subj,r116,p116,r115,bad; END IF;
END $$;
SELECT year, quality_status, count(*) n FROM department_admissions WHERE year IN (115,116) GROUP BY 1,2 ORDER BY 1,2;
