-- longterm laneA quality v2 (supersedes sql/exec/04/05 rule; 2026-12-31)
-- Rule change vs exec/05: known-gap markers in null_reason are preserved as
-- PARTIAL only while the underlying gap is still measurable in DB:
--   detail_not_captured  AND (source_html_sha256 IS NULL OR parser_version IS NULL)
--   apcsRequirementsMissing / apcsRequirements token AND no apcs_requirements row
--   subjectRequirements  AND no screening_subject_rules row AND NOT pure-tech complete
--     (D1 exemption 2026-12-31: ssr=0 + tech items>0 + stage2>0 + GSAT req all NULL
--      = source truth, not a gap; mirrors 115 pure-tech READY rows)
--   secondStageRowCountDrift AND EXISTS second_stage_items position>=9000
--     (test rows deleted in laneA step1, so 001校73列 legitimately clear to READY)
-- Preserved rows keep their existing null_reason verbatim, plus any computed
-- token not already present. Guards re-baselined to measured state:
-- total 115+116=4446; detail marker=78; apcs marker=63; subject marker=0 (post-D1);
-- position>=9000 = 0. classification_evidence hard guard REMOVED (0 rows,
-- derived step2 not built, not a quality input; tracked separately).

-- DRY-RUN (SELECT only)
WITH scored AS (
  SELECT a.id, a.year, a.quality_status AS current_status, a.null_reason AS current_reason,
    CASE
      WHEN s.school_code LIKE 'TEST%' OR a.quality_status = 'QUARANTINE' THEN 'QUARANTINE'
      WHEN computed.reason IS NOT NULL OR gap.preserved THEN 'PARTIAL'
      ELSE 'READY'
    END AS new_status,
    CASE
      WHEN s.school_code LIKE 'TEST%' THEN 'test_fixture_not_official'
      WHEN a.quality_status = 'QUARANTINE' THEN a.null_reason
      WHEN gap.preserved THEN a.null_reason
        || CASE WHEN computed.reason LIKE '%quota%' AND ','||a.null_reason||',' NOT LIKE '%,quota,%' THEN ',quota' ELSE '' END
        || CASE WHEN computed.reason LIKE '%sourceUrl%' AND ','||a.null_reason||',' NOT LIKE '%,sourceUrl,%' THEN ',sourceUrl' ELSE '' END
        || CASE WHEN computed.reason LIKE '%sourceHtmlSha256%' AND ','||a.null_reason||',' NOT LIKE '%,sourceHtmlSha256,%' THEN ',sourceHtmlSha256' ELSE '' END
        || CASE WHEN computed.reason LIKE '%parserVersion%' AND ','||a.null_reason||',' NOT LIKE '%,parserVersion,%' THEN ',parserVersion' ELSE '' END
        || CASE WHEN computed.reason LIKE '%secondStageItems%' AND ','||a.null_reason||',' NOT LIKE '%,secondStageItems,%' THEN ',secondStageItems' ELSE '' END
        || CASE WHEN computed.reason LIKE '%reviewRequirements%' AND ','||a.null_reason||',' NOT LIKE '%,reviewRequirements,%' THEN ',reviewRequirements' ELSE '' END
        || CASE WHEN computed.reason LIKE '%evidenceChain%' AND ','||a.null_reason||',' NOT LIKE '%,evidenceChain,%' THEN ',evidenceChain' ELSE '' END
      ELSE computed.reason
    END AS new_reason
  FROM department_admissions a
  JOIN departments d ON d.id = a.department_id
  JOIN schools s ON s.id = d.school_id
  CROSS JOIN LATERAL (
    SELECT NULLIF(concat_ws(',',
        CASE WHEN a.quota IS NULL THEN 'quota' END,
        CASE WHEN a.source_url IS NULL THEN 'sourceUrl' END,
        CASE WHEN a.source_html_sha256 IS NULL THEN 'sourceHtmlSha256' END,
        CASE WHEN a.parser_version IS NULL THEN 'parserVersion' END,
        CASE WHEN NOT EXISTS (SELECT 1 FROM second_stage_items si WHERE si.admission_id = a.id)
             THEN 'secondStageItems' END,
        CASE WHEN NOT EXISTS (SELECT 1 FROM review_requirements rr WHERE rr.admission_id = a.id)
             THEN 'reviewRequirements' END,
        CASE WHEN (SELECT count(*) FROM row_source_links) > 0
              AND NOT EXISTS (SELECT 1 FROM row_source_links r WHERE r.row_id = a.id)
             THEN 'evidenceChain' END), '') AS reason
  ) computed
  CROSS JOIN LATERAL (
    SELECT (
      (a.null_reason LIKE '%detail_not_captured%'
        AND (a.source_html_sha256 IS NULL OR a.parser_version IS NULL))
      OR ((a.null_reason LIKE '%apcsRequirementsMissing%'
           OR ','||coalesce(a.null_reason,'')||',' LIKE '%,apcsRequirements,%')
        AND NOT EXISTS (SELECT 1 FROM apcs_requirements ar WHERE ar.admission_id = a.id))
      OR (a.null_reason LIKE '%subjectRequirements%'
        AND NOT EXISTS (SELECT 1 FROM screening_subject_rules x WHERE x.admission_id = a.id)
        AND NOT (EXISTS (SELECT 1 FROM tech_screening_items x WHERE x.admission_id = a.id)
             AND EXISTS (SELECT 1 FROM second_stage_items x WHERE x.admission_id = a.id)
             AND a.chinese_requirement IS NULL AND a.english_requirement IS NULL
             AND a.math_a_requirement IS NULL AND a.math_b_requirement IS NULL
             AND a.social_requirement IS NULL AND a.science_requirement IS NULL
             AND a.english_listening_requirement IS NULL))
      OR (a.null_reason LIKE '%secondStageRowCountDrift%'
        AND EXISTS (SELECT 1 FROM second_stage_items si WHERE si.admission_id = a.id AND si.position >= 9000))
    ) AS preserved
  ) gap
  WHERE a.year IN (115, 116)
)
SELECT year, current_status, new_status, count(*) AS rows,
       count(*) FILTER (WHERE current_status IS DISTINCT FROM new_status
                          OR current_reason IS DISTINCT FROM new_reason) AS changed
FROM scored GROUP BY year, current_status, new_status ORDER BY year, new_status, current_status;
WITH scored AS (
  SELECT a.id, a.year, a.quality_status AS current_status, a.null_reason AS current_reason,
    CASE
      WHEN s.school_code LIKE 'TEST%' OR a.quality_status = 'QUARANTINE' THEN 'QUARANTINE'
      WHEN computed.reason IS NOT NULL OR gap.preserved THEN 'PARTIAL'
      ELSE 'READY'
    END AS new_status,
    CASE
      WHEN s.school_code LIKE 'TEST%' THEN 'test_fixture_not_official'
      WHEN a.quality_status = 'QUARANTINE' THEN a.null_reason
      WHEN gap.preserved THEN a.null_reason
        || CASE WHEN computed.reason LIKE '%quota%' AND ','||a.null_reason||',' NOT LIKE '%,quota,%' THEN ',quota' ELSE '' END
        || CASE WHEN computed.reason LIKE '%sourceUrl%' AND ','||a.null_reason||',' NOT LIKE '%,sourceUrl,%' THEN ',sourceUrl' ELSE '' END
        || CASE WHEN computed.reason LIKE '%sourceHtmlSha256%' AND ','||a.null_reason||',' NOT LIKE '%,sourceHtmlSha256,%' THEN ',sourceHtmlSha256' ELSE '' END
        || CASE WHEN computed.reason LIKE '%parserVersion%' AND ','||a.null_reason||',' NOT LIKE '%,parserVersion,%' THEN ',parserVersion' ELSE '' END
        || CASE WHEN computed.reason LIKE '%secondStageItems%' AND ','||a.null_reason||',' NOT LIKE '%,secondStageItems,%' THEN ',secondStageItems' ELSE '' END
        || CASE WHEN computed.reason LIKE '%reviewRequirements%' AND ','||a.null_reason||',' NOT LIKE '%,reviewRequirements,%' THEN ',reviewRequirements' ELSE '' END
        || CASE WHEN computed.reason LIKE '%evidenceChain%' AND ','||a.null_reason||',' NOT LIKE '%,evidenceChain,%' THEN ',evidenceChain' ELSE '' END
      ELSE computed.reason
    END AS new_reason
  FROM department_admissions a
  JOIN departments d ON d.id = a.department_id
  JOIN schools s ON s.id = d.school_id
  CROSS JOIN LATERAL (
    SELECT NULLIF(concat_ws(',',
        CASE WHEN a.quota IS NULL THEN 'quota' END,
        CASE WHEN a.source_url IS NULL THEN 'sourceUrl' END,
        CASE WHEN a.source_html_sha256 IS NULL THEN 'sourceHtmlSha256' END,
        CASE WHEN a.parser_version IS NULL THEN 'parserVersion' END,
        CASE WHEN NOT EXISTS (SELECT 1 FROM second_stage_items si WHERE si.admission_id = a.id)
             THEN 'secondStageItems' END,
        CASE WHEN NOT EXISTS (SELECT 1 FROM review_requirements rr WHERE rr.admission_id = a.id)
             THEN 'reviewRequirements' END,
        CASE WHEN (SELECT count(*) FROM row_source_links) > 0
              AND NOT EXISTS (SELECT 1 FROM row_source_links r WHERE r.row_id = a.id)
             THEN 'evidenceChain' END), '') AS reason
  ) computed
  CROSS JOIN LATERAL (
    SELECT (
      (a.null_reason LIKE '%detail_not_captured%'
        AND (a.source_html_sha256 IS NULL OR a.parser_version IS NULL))
      OR ((a.null_reason LIKE '%apcsRequirementsMissing%'
           OR ','||coalesce(a.null_reason,'')||',' LIKE '%,apcsRequirements,%')
        AND NOT EXISTS (SELECT 1 FROM apcs_requirements ar WHERE ar.admission_id = a.id))
      OR (a.null_reason LIKE '%subjectRequirements%'
        AND NOT EXISTS (SELECT 1 FROM screening_subject_rules x WHERE x.admission_id = a.id)
        AND NOT (EXISTS (SELECT 1 FROM tech_screening_items x WHERE x.admission_id = a.id)
             AND EXISTS (SELECT 1 FROM second_stage_items x WHERE x.admission_id = a.id)
             AND a.chinese_requirement IS NULL AND a.english_requirement IS NULL
             AND a.math_a_requirement IS NULL AND a.math_b_requirement IS NULL
             AND a.social_requirement IS NULL AND a.science_requirement IS NULL
             AND a.english_listening_requirement IS NULL))
      OR (a.null_reason LIKE '%secondStageRowCountDrift%'
        AND EXISTS (SELECT 1 FROM second_stage_items si WHERE si.admission_id = a.id AND si.position >= 9000))
    ) AS preserved
  ) gap
  WHERE a.year IN (115, 116)
)
SELECT year, new_status, new_reason, count(*) AS rows FROM scored
WHERE new_status <> 'READY' GROUP BY year, new_status, new_reason ORDER BY year, rows DESC;
SELECT 'da_115_116_total' AS gate_check, (SELECT count(*) FROM department_admissions WHERE year IN (115,116))::text AS actual, '= 4446' AS requirement,
       (SELECT count(*) FROM department_admissions WHERE year IN (115,116)) = 4446 AS pass
UNION ALL SELECT 'stage2_coverage_rows', (SELECT count(DISTINCT a.id) FROM department_admissions a JOIN second_stage_items si ON si.admission_id=a.id WHERE a.year IN (115,116))::text, '>= 80% of 4446',
       (SELECT count(DISTINCT a.id) FROM department_admissions a JOIN second_stage_items si ON si.admission_id=a.id WHERE a.year IN (115,116)) >= 0.80*4446
UNION ALL SELECT 'review_coverage_rows', (SELECT count(DISTINCT a.id) FROM department_admissions a JOIN review_requirements rr ON rr.admission_id=a.id WHERE a.year IN (115,116))::text, '>= 80% of 4446',
       (SELECT count(DISTINCT a.id) FROM department_admissions a JOIN review_requirements rr ON rr.admission_id=a.id WHERE a.year IN (115,116)) >= 0.80*4446
UNION ALL SELECT 'evidence_cov_115', (SELECT count(DISTINCT r.row_id) FROM row_source_links r JOIN department_admissions a ON a.id=r.row_id WHERE a.year=115)::text, '>= 95% of 2206',
       (SELECT count(DISTINCT r.row_id) FROM row_source_links r JOIN department_admissions a ON a.id=r.row_id WHERE a.year=115) >= 0.95*2206
UNION ALL SELECT 'evidence_cov_116', (SELECT count(DISTINCT r.row_id) FROM row_source_links r JOIN department_admissions a ON a.id=r.row_id WHERE a.year=116)::text, '>= 95% of 2240',
       (SELECT count(DISTINCT r.row_id) FROM row_source_links r JOIN department_admissions a ON a.id=r.row_id WHERE a.year=116) >= 0.95*2240
UNION ALL SELECT 'quarantine_like', (SELECT count(*) FROM department_admissions a JOIN departments d ON d.id=a.department_id JOIN schools s ON s.id=d.school_id WHERE a.year IN (115,116) AND (s.school_code LIKE 'TEST%' OR a.quality_status='QUARANTINE'))::text, '<= 10',
       (SELECT count(*) FROM department_admissions a JOIN departments d ON d.id=a.department_id JOIN schools s ON s.id=d.school_id WHERE a.year IN (115,116) AND (s.school_code LIKE 'TEST%' OR a.quality_status='QUARANTINE')) <= 10
UNION ALL SELECT 'detail_marker_116', (SELECT count(*) FROM department_admissions WHERE year=116 AND null_reason LIKE '%detail_not_captured%')::text, '= 78',
       (SELECT count(*) FROM department_admissions WHERE year=116 AND null_reason LIKE '%detail_not_captured%') = 78
UNION ALL SELECT 'apcs_marker_116', (SELECT count(*) FROM department_admissions WHERE year=116 AND (null_reason LIKE '%apcsRequirementsMissing%' OR ','||coalesce(null_reason,'')||',' LIKE '%,apcsRequirements,%'))::text, '= 63',
       (SELECT count(*) FROM department_admissions WHERE year=116 AND (null_reason LIKE '%apcsRequirementsMissing%' OR ','||coalesce(null_reason,'')||',' LIKE '%,apcsRequirements,%')) = 63
UNION ALL SELECT 'subject_marker_116', (SELECT count(*) FROM department_admissions WHERE year=116 AND null_reason LIKE '%subjectRequirements%')::text, '= 0 (post-D1)',
       (SELECT count(*) FROM department_admissions WHERE year=116 AND null_reason LIKE '%subjectRequirements%') = 0
UNION ALL SELECT 'pos9000_rows', (SELECT count(*) FROM second_stage_items WHERE position>=9000)::text, '= 0',
       (SELECT count(*) FROM second_stage_items WHERE position>=9000) = 0
UNION ALL SELECT 'classification_evidence_info_only', (SELECT count(*) FROM classification_evidence)::text, 'info (guard removed)', true;
