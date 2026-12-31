-- SELECT only
SELECT year, quality_status, count(*) n FROM department_admissions GROUP BY 1,2 ORDER BY 1,2;
SELECT d.department_code code, a.year, a.quality_status q, a.null_reason nr,
 (SELECT count(*) FROM screening_subject_rules x WHERE x.admission_id=a.id) ssr,
 (SELECT count(*) FROM tech_screening_items x WHERE x.admission_id=a.id) tech_i,
 (SELECT count(*) FROM second_stage_items x WHERE x.admission_id=a.id) stage2,
 (SELECT count(*) FROM review_requirements x WHERE x.admission_id=a.id) review,
 a.chinese_requirement IS NULL AND a.english_requirement IS NULL AND a.math_a_requirement IS NULL AND a.math_b_requirement IS NULL AND a.social_requirement IS NULL AND a.science_requirement IS NULL AND a.english_listening_requirement IS NULL AS gsat_all_null,
 a.first_stage_weight, a.quota, a.source_url IS NOT NULL AS has_url, a.source_html_sha256 IS NOT NULL AS has_sha
FROM department_admissions a JOIN departments d ON d.id=a.department_id
WHERE a.year=116 AND a.null_reason LIKE '%subjectRequirements%' ORDER BY code;
SELECT count(*) FILTER (WHERE null_reason LIKE '%subjectRequirements%') subj,
 count(*) FILTER (WHERE null_reason LIKE '%detail_not_captured%') detail,
 count(*) FILTER (WHERE null_reason LIKE '%apcsRequirements%') apcs,
 count(*) FILTER (WHERE null_reason LIKE '%secondStageItems%') stage2tok
FROM department_admissions WHERE year=116;
SELECT count(*) over_quota_gsat_rows FROM screening_sequences s JOIN department_admissions a ON a.id=s.admission_id WHERE s.kind='over_quota' AND s.description LIKE '%學測%';
SELECT year, count(*) n, count(DISTINCT department_code) codes FROM department_year_identity GROUP BY 1 ORDER BY 1;
SELECT count(*) identity_total, count(confidence) conf_nonnull, count(*) FILTER (WHERE confidence IS NULL) conf_null FROM department_year_identity;
SELECT count(*) da_no_identity FROM department_admissions a WHERE NOT EXISTS (SELECT 1 FROM department_year_identity i WHERE i.admission_id=a.id);
SELECT (SELECT count(*) FROM historical_results) hist_results, (SELECT count(*) FROM historical_admission_results) har, (SELECT count(*) FROM historical_admission_results WHERE applicants IS NULL) har_null_applicants, (SELECT count(*) FROM score_statistics) score_stats, (SELECT count(*) FROM score_distributions) score_dist, (SELECT count(*) FROM source_records) source_records, (SELECT count(*) FROM student_profiles) student_profiles;
SELECT school_code, count(*) n, min(year) y0, max(year) y1 FROM historical_results GROUP BY 1;
SELECT count(*) backfill_audit FROM backfill_audit;
