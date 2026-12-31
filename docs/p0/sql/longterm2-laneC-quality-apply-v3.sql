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

-- APPLY: run with neon_exec.py --batch (single transaction).
DO $$
DECLARE total int; det int; ap int; subj int; pos int; quar int;
BEGIN
  SELECT count(*) INTO total FROM department_admissions WHERE year IN (115,116);
  SELECT count(*) INTO det FROM department_admissions WHERE year=116 AND null_reason LIKE '%detail_not_captured%';
  SELECT count(*) INTO ap FROM department_admissions WHERE year=116 AND (null_reason LIKE '%apcsRequirementsMissing%' OR ','||coalesce(null_reason,'')||',' LIKE '%,apcsRequirements,%');
  SELECT count(*) INTO subj FROM department_admissions WHERE year=116 AND null_reason LIKE '%subjectRequirements%';
  SELECT count(*) INTO pos FROM second_stage_items WHERE position>=9000;
  SELECT count(*) INTO quar FROM department_admissions a JOIN departments d ON d.id=a.department_id JOIN schools s ON s.id=d.school_id
   WHERE a.year IN (115,116) AND (s.school_code LIKE 'TEST%' OR a.quality_status='QUARANTINE');
  IF total <> 4446 OR det <> 78 OR ap <> 63 OR subj <> 0 OR pos <> 0 OR quar > 10 THEN
    RAISE EXCEPTION 'laneC quality v3 pre-guard: total=% detail=% apcs=% subject=% pos9000=% quar=%', total, det, ap, subj, pos, quar;
  END IF;
  IF (SELECT count(DISTINCT a.id) FROM department_admissions a JOIN second_stage_items si ON si.admission_id=a.id WHERE a.year IN (115,116)) < 0.80*total
     OR (SELECT count(DISTINCT a.id) FROM department_admissions a JOIN review_requirements rr ON rr.admission_id=a.id WHERE a.year IN (115,116)) < 0.80*total THEN
    RAISE EXCEPTION 'laneC quality v3 pre-guard: child coverage <80%%';
  END IF;
  IF (SELECT count(DISTINCT r.row_id) FROM row_source_links r JOIN department_admissions a ON a.id=r.row_id WHERE a.year=115) < 0.95*2206
     OR (SELECT count(DISTINCT r.row_id) FROM row_source_links r JOIN department_admissions a ON a.id=r.row_id WHERE a.year=116) < 0.95*2240 THEN
    RAISE EXCEPTION 'laneC quality v3 pre-guard: evidence coverage <95%%';
  END IF;
END $$;
UPDATE department_admissions a
SET quality_status = v.new_status, null_reason = v.new_reason, updated_at = now()
FROM (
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
) v
WHERE a.id = v.id
  AND (a.quality_status IS DISTINCT FROM v.new_status OR a.null_reason IS DISTINCT FROM v.new_reason);
DO $$
DECLARE r115 int; p115 int; r116 int; p116 int; hist int; det int; ap int;
BEGIN
  SELECT count(*) INTO r115 FROM department_admissions WHERE year=115 AND quality_status='READY';
  SELECT count(*) INTO p115 FROM department_admissions WHERE year=115 AND quality_status='PARTIAL';
  SELECT count(*) INTO r116 FROM department_admissions WHERE year=116 AND quality_status='READY';
  SELECT count(*) INTO p116 FROM department_admissions WHERE year=116 AND quality_status='PARTIAL';
  SELECT count(*) INTO hist FROM department_admissions WHERE year IN (111,112,113,114) AND quality_status IS NULL;
  SELECT count(*) INTO det FROM department_admissions WHERE year=116 AND quality_status='PARTIAL' AND null_reason LIKE '%detail_not_captured%';
  SELECT count(*) INTO ap FROM department_admissions WHERE year=116 AND quality_status='PARTIAL' AND (null_reason LIKE '%apcsRequirementsMissing%' OR ','||coalesce(null_reason,'')||',' LIKE '%,apcsRequirements,%');
  IF r115 <> 2206 OR p115 <> 0 OR r116 <> 2093 OR p116 <> 147 OR hist <> 198 OR det <> 78 OR ap <> 63 THEN
    RAISE EXCEPTION 'laneA quality v2 post-assert: 115R=% 115P=% 116R=% 116P=% histNull=% detail=% apcs=%', r115, p115, r116, p116, hist, det, ap;
  END IF;
END $$;
SELECT year, quality_status, count(*) AS rows FROM department_admissions
GROUP BY year, quality_status ORDER BY year, quality_status;
SELECT quality_status, null_reason, count(*) AS rows FROM department_admissions
WHERE year=116 GROUP BY quality_status, null_reason ORDER BY rows DESC;
