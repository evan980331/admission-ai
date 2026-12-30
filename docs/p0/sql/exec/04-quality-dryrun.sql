-- ============================================================================
-- 04-quality-dryrun.sql — quality 重算 dry-run，只 SELECT（執行包步驟 8）
-- 來源：reports/DB-EXECUTION-PACKAGE.md（步驟對照見 reports/lane2-exec-prep.md）
--       原始 SQL 逐字擷取自 sql/*.sql，未改原檔；本檔為 sql/exec/ 分段版。
-- 目的：預覽 115/116 quality_status current→new 分布、PARTIAL 原因碼、子表/證據覆蓋與 05 守衛預檢；零寫入。
-- 預期影響：0 列寫入。子表齊全時多數轉 READY；PARTIAL 應可逐列歸因。若某一整年全 PARTIAL 且原因含 evidenceChain，先回 Q5/F2，不要進 05。
-- 執行前條件：桌面子表重建（10 表）+ classification_evidence（衍生表二）已完成才有意義；未完成時本檔仍可跑（唯讀），但分布只反映缺子表現況，05 守衛會擋。001 校 drift 裁決已定（執行包步驟 8 說明）。
-- 失敗回滾：唯讀，無回滾需求。
-- 【Neon SQL Editor 操作陷阱】多語句貼上時，編輯器可能只顯示最後一支
--   查詢的結果（或在第一支錯誤處停止）。本檔把「摘要/驗證」放在最後一支，
--   整檔貼上至少能看到結論；需要逐支明細時，依編號標記逐段選取執行並存檔。
--   執行前確認編輯器選的是 production branch / neondb，且備份 branch
--   p0-baseline-20261230 存在（見 00 檔頭）。不要把 sql/*.template.sql 或
--   sql/selftest/*.sql 貼進正式 DB（執行包 F3/§1.1）。
-- ============================================================================


-- (1) current -> new 分布（quality-recompute STEP 1 原文）
WITH scored AS (
  SELECT a.id, a.year, a.quality_status AS current_status,
    CASE
      WHEN s.school_code LIKE 'TEST%' OR a.quality_status = 'QUARANTINE' THEN 'QUARANTINE'
      WHEN a.quota IS NULL OR a.source_url IS NULL OR a.source_html_sha256 IS NULL
        OR a.parser_version IS NULL
        OR NOT EXISTS (SELECT 1 FROM second_stage_items si WHERE si.admission_id = a.id)
        OR NOT EXISTS (SELECT 1 FROM review_requirements rr WHERE rr.admission_id = a.id)
        OR ((SELECT count(*) FROM row_source_links) > 0
            AND NOT EXISTS (SELECT 1 FROM row_source_links r WHERE r.row_id = a.id))
      THEN 'PARTIAL'
      ELSE 'READY'
    END AS new_status
  FROM department_admissions a
  JOIN departments d ON d.id = a.department_id
  JOIN schools s ON s.id = d.school_id
  WHERE a.year IN (115, 116)
)
SELECT year, current_status, new_status, count(*) AS rows
FROM scored GROUP BY year, current_status, new_status
ORDER BY year, new_status, current_status;

-- (2) PARTIAL/QUARANTINE 原因碼分布（與 05 UPDATE 的 null_reason 同邏輯）
WITH scored AS (
  SELECT a.year,
    CASE
      WHEN s.school_code LIKE 'TEST%' OR a.quality_status = 'QUARANTINE' THEN 'QUARANTINE'
      WHEN a.quota IS NULL OR a.source_url IS NULL OR a.source_html_sha256 IS NULL
        OR a.parser_version IS NULL
        OR NOT EXISTS (SELECT 1 FROM second_stage_items si WHERE si.admission_id = a.id)
        OR NOT EXISTS (SELECT 1 FROM review_requirements rr WHERE rr.admission_id = a.id)
        OR ((SELECT count(*) FROM row_source_links) > 0
            AND NOT EXISTS (SELECT 1 FROM row_source_links r WHERE r.row_id = a.id))
      THEN 'PARTIAL' ELSE 'READY' END AS new_status,
    CASE
      WHEN s.school_code LIKE 'TEST%' THEN 'test_fixture_not_official'
      WHEN a.quality_status = 'QUARANTINE' THEN a.null_reason
      ELSE NULLIF(concat_ws(',',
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
             THEN 'evidenceChain' END), '')
    END AS new_reason
  FROM department_admissions a
  JOIN departments d ON d.id = a.department_id
  JOIN schools s ON s.id = d.school_id
  WHERE a.year IN (115, 116)
)
SELECT year, new_status, new_reason, count(*) AS rows
FROM scored WHERE new_status <> 'READY'
GROUP BY year, new_status, new_reason
ORDER BY year, rows DESC;

-- (3) 覆蓋率明細（逐年）
SELECT a.year, count(*) AS admissions,
       count(DISTINCT si.admission_id) AS with_stage2,
       count(DISTINCT rr.admission_id) AS with_review,
       count(DISTINCT r.row_id) AS with_evidence_link
FROM department_admissions a
LEFT JOIN second_stage_items si ON si.admission_id = a.id
LEFT JOIN review_requirements rr ON rr.admission_id = a.id
LEFT JOIN row_source_links r ON r.row_id = a.id
WHERE a.year IN (115,116)
GROUP BY a.year ORDER BY a.year;

-- (4) GATE 預檢（最後一支；與 05 內建守衛同一門檻，任一 pass=false 不要跑 05）

SELECT 'da_115_116_total' AS gate_check,
       (SELECT count(*) FROM department_admissions WHERE year IN (115,116))::text AS actual,
       '= 4368' AS requirement,
       (SELECT count(*) FROM department_admissions WHERE year IN (115,116)) = 4368 AS pass
UNION ALL SELECT 'stage2_coverage',
       round(100.0 * (SELECT count(DISTINCT a.id) FROM department_admissions a
                      JOIN second_stage_items si ON si.admission_id=a.id
                      WHERE a.year IN (115,116))
             / NULLIF((SELECT count(*) FROM department_admissions WHERE year IN (115,116)),0), 1)::text || '%',
       '>= 80% (子表已重建)',
       (SELECT count(DISTINCT a.id) FROM department_admissions a
        JOIN second_stage_items si ON si.admission_id=a.id WHERE a.year IN (115,116))
       >= 0.80 * (SELECT count(*) FROM department_admissions WHERE year IN (115,116))
UNION ALL SELECT 'review_coverage',
       round(100.0 * (SELECT count(DISTINCT a.id) FROM department_admissions a
                      JOIN review_requirements rr ON rr.admission_id=a.id
                      WHERE a.year IN (115,116))
             / NULLIF((SELECT count(*) FROM department_admissions WHERE year IN (115,116)),0), 1)::text || '%',
       '>= 80% (子表已重建)',
       (SELECT count(DISTINCT a.id) FROM department_admissions a
        JOIN review_requirements rr ON rr.admission_id=a.id WHERE a.year IN (115,116))
       >= 0.80 * (SELECT count(*) FROM department_admissions WHERE year IN (115,116))
UNION ALL SELECT 'classification_evidence_rows',
       (SELECT count(*) FROM classification_evidence)::text,
       '> 0 (衍生表二已執行)',
       (SELECT count(*) FROM classification_evidence) > 0
UNION ALL SELECT 'evidence_links_both_years_or_none',
       '115=' || (SELECT count(*) FROM row_source_links r JOIN department_admissions a ON a.id=r.row_id WHERE a.year=115)::text
       || ' 116=' || (SELECT count(*) FROM row_source_links r JOIN department_admissions a ON a.id=r.row_id WHERE a.year=116)::text,
       '全 0，或兩年覆蓋各 >=95% (防 F2 單年全 PARTIAL)',
       (SELECT count(*) FROM row_source_links) = 0
       OR ((SELECT count(DISTINCT r.row_id) FROM row_source_links r JOIN department_admissions a ON a.id=r.row_id WHERE a.year=115)
           >= 0.95 * (SELECT count(*) FROM department_admissions WHERE year=115)
           AND (SELECT count(DISTINCT r.row_id) FROM row_source_links r JOIN department_admissions a ON a.id=r.row_id WHERE a.year=116)
           >= 0.95 * (SELECT count(*) FROM department_admissions WHERE year=116))
UNION ALL SELECT 'quarantine_new_rows',
       (SELECT count(*) FROM department_admissions a
        JOIN departments d ON d.id=a.department_id JOIN schools s ON s.id=d.school_id
        WHERE a.year IN (115,116) AND (s.school_code LIKE 'TEST%' OR a.quality_status='QUARANTINE'))::text,
       '<= 10 (預期約 1 TEST)',
       (SELECT count(*) FROM department_admissions a
        JOIN departments d ON d.id=a.department_id JOIN schools s ON s.id=d.school_id
        WHERE a.year IN (115,116) AND (s.school_code LIKE 'TEST%' OR a.quality_status='QUARANTINE')) <= 10;
