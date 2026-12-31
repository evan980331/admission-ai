SELECT year, quality_status, count(*) n FROM department_admissions GROUP BY 1,2 ORDER BY 1,2;
SELECT year, null_reason, count(*) n FROM department_admissions WHERE quality_status='PARTIAL' GROUP BY 1,2 ORDER BY 1,n DESC;
SELECT count(*) da, sum(quota) FILTER (WHERE year=116) quota116, count(*) FILTER (WHERE year=116 AND english_listening_requirement IS NOT NULL) listening116 FROM department_admissions;
SELECT count(*) schools FROM schools;
SELECT count(*) departments FROM departments;
SELECT academic_year, count(*) n FROM department_year_identity GROUP BY 1 ORDER BY 1;
SELECT match_type, count(*) n, count(matched_code_115) matched FROM department_identity_bridge_115_116 GROUP BY 1 ORDER BY 1;
SELECT count(*) multi_edges, count(DISTINCT code_116) code116, count(DISTINCT group_key) groups FROM department_identity_bridge_multi_115_116;
SELECT count(*) group_total_rows FROM v_bridge_multi_group_totals;
SELECT count(*) review_total, count(category_code) coded, count(DISTINCT admission_id) da, count(*) FILTER (WHERE category_code IS NULL) uncoded, count(required) req, count(minimum_count) minc, count(maximum_count) maxc, count(description) descr, count(restriction) restr FROM review_requirements;
SELECT count(*) review_before FROM review_requirements_before_deep_lane2;
SELECT count(*) sieve_rows, count(dept_name_ref) ref_nonnull, count(*) FILTER (WHERE dept_name_usable) usable_true, count(*) FILTER (WHERE dept_name_usable=false) usable_false FROM sieve_standard_ocr;
SELECT method, count(*) n FROM sieve_standard_ocr_deep_lane1_audit GROUP BY 1 ORDER BY 1;
SELECT count(*) quality_audit, count(*) FILTER (WHERE before_status IS DISTINCT FROM after_status) status_changed FROM quality_v4_audit_20261231;
SELECT (SELECT count(*) FROM deep_lane3_before_bridge_20261231) lane3_before_bridge,
 (SELECT count(*) FROM deep_lane3_before_da_quota3_20261231) lane3_before_da,
 (SELECT count(*) FROM deep_lane3_before_ssr_quota3_20261231) lane3_before_ssr,
 (SELECT count(*) FROM deep_lane5_before_da_20261231) lane5_before_da,
 (SELECT count(*) FROM deep_lane5_before_schedule_20261231) lane5_before_sched;
SELECT (SELECT count(*) FROM second_stage_items) ssi, (SELECT count(*) FROM screening_subject_rules) ssr,
 (SELECT count(*) FROM screening_sequences) seq, (SELECT count(*) FROM admission_notices) notices,
 (SELECT count(*) FROM admission_schedule) schedule, (SELECT count(*) FROM apcs_requirements) apcs;
SELECT i.department_code_year code, da.quota, da.english_listening_requirement, da.quality_status, da.null_reason FROM department_admissions da JOIN department_year_identity i ON i.department_id=da.department_id AND i.academic_year=da.year WHERE da.year=116 AND i.department_code_year IN ('011352','013012','015012','021322','026272') ORDER BY code;
SELECT count(*) detail_not_captured_116 FROM department_admissions WHERE year=116 AND null_reason LIKE '%detail_not_captured%';
SELECT count(*) first_stage_weight_116_nonnull FROM department_admissions WHERE year=116 AND first_stage_weight IS NOT NULL;
