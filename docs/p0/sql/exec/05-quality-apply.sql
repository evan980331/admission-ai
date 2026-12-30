-- ============================================================================
-- 05-quality-apply.sql — quality 重算 UPDATE（執行包步驟 9）
-- 來源：reports/DB-EXECUTION-PACKAGE.md（步驟對照見 reports/lane2-exec-prep.md）
--       原始 SQL 逐字擷取自 sql/*.sql，未改原檔；本檔為 sql/exec/ 分段版。
-- 目的：把 04 審查通過的 new_status/new_reason 寫入 department_admissions（僅 115/116）；111-114 不動、QUARANTINE 不降級。
-- 預期影響：UPDATE 至多 4,368 列（IS DISTINCT FROM 守衛，重跑影響 0 列）；updated_at 同步更新。預期分布 = 04 的 new_status 分布。
-- 執行前條件：04 已在同一資料狀態下跑完並審查通過（分布/原因碼/GATE 全 pass）；桌面子表+classification 已載入。建議先匯出快照 SELECT id, year, quality_status, null_reason FROM department_admissions WHERE year IN (115,116); 或經裁決啟用下方註解的備份表（會使表總數 43→44，驗收後再刪）。內建守衛與 04 GATE 同門檻，任一不過 RAISE 中止、整段回滾；門檻為安全閘，若 04 證明低覆蓋屬合法事實，須先裁決記錄再改門檻，不可直接刪守衛。
-- 失敗回滾：transaction 內失敗自動回滾。已 commit 後回滾：以快照逐列還原（UPDATE department_admissions a SET quality_status=b.quality_status, null_reason=b.null_reason FROM quality_snapshot_20261230 b WHERE b.id=a.id;）或 branch 還原（連帶還原子表載入，須重跑）。
-- 【Neon SQL Editor 操作陷阱】多語句貼上時，編輯器可能只顯示最後一支
--   查詢的結果（或在第一支錯誤處停止）。本檔把「摘要/驗證」放在最後一支，
--   整檔貼上至少能看到結論；需要逐支明細時，依編號標記逐段選取執行並存檔。
--   執行前確認編輯器選的是 production branch / neondb，且備份 branch
--   p0-baseline-20261230 存在（見 00 檔頭）。不要把 sql/*.template.sql 或
--   sql/selftest/*.sql 貼進正式 DB（執行包 F3/§1.1）。
-- ============================================================================


-- 【可選，經裁決才取消註解；預設不建表】
-- CREATE TABLE IF NOT EXISTS quality_snapshot_20261230 AS
-- SELECT id, year, quality_status, null_reason, updated_at
-- FROM department_admissions WHERE year IN (115,116);

BEGIN;

DO $$
DECLARE
  total integer; stage2_cov numeric; review_cov numeric;
  links_total integer; cov115 numeric; cov116 numeric; quar integer; class_n integer;
BEGIN
  SELECT count(*) INTO total FROM department_admissions WHERE year IN (115,116);
  IF total <> 4368 THEN
    RAISE EXCEPTION 'quality guard: da 115+116 = % (expected 4368); re-baseline before apply.', total;
  END IF;
  SELECT count(DISTINCT a.id)::numeric / total INTO stage2_cov
    FROM department_admissions a JOIN second_stage_items si ON si.admission_id=a.id
   WHERE a.year IN (115,116);
  SELECT count(DISTINCT a.id)::numeric / total INTO review_cov
    FROM department_admissions a JOIN review_requirements rr ON rr.admission_id=a.id
   WHERE a.year IN (115,116);
  IF stage2_cov < 0.80 OR review_cov < 0.80 THEN
    RAISE EXCEPTION 'quality guard: coverage stage2=%, review=% (<80%%); child rebuild incomplete, UPDATE aborted.', stage2_cov, review_cov;
  END IF;
  SELECT count(*) INTO class_n FROM classification_evidence;
  IF class_n = 0 THEN
    RAISE EXCEPTION 'quality guard: classification_evidence empty; run derived step 2 first.';
  END IF;
  SELECT count(*) INTO links_total FROM row_source_links;
  IF links_total > 0 THEN
    SELECT count(DISTINCT r.row_id)::numeric
           / (SELECT count(*) FROM department_admissions WHERE year=115) INTO cov115
      FROM row_source_links r JOIN department_admissions a ON a.id=r.row_id WHERE a.year=115;
    SELECT count(DISTINCT r.row_id)::numeric
           / (SELECT count(*) FROM department_admissions WHERE year=116) INTO cov116
      FROM row_source_links r JOIN department_admissions a ON a.id=r.row_id WHERE a.year=116;
    IF cov115 < 0.95 OR cov116 < 0.95 THEN
      RAISE EXCEPTION 'quality guard: evidence coverage 115=%, 116=% (<95%%); F2 single-year trap, UPDATE aborted.', cov115, cov116;
    END IF;
  END IF;
  SELECT count(*) INTO quar FROM department_admissions a
    JOIN departments d ON d.id=a.department_id JOIN schools s ON s.id=d.school_id
   WHERE a.year IN (115,116) AND (s.school_code LIKE 'TEST%' OR a.quality_status='QUARANTINE');
  IF quar > 10 THEN
    RAISE EXCEPTION 'quality guard: QUARANTINE rows = % (>10); investigate before apply.', quar;
  END IF;
END $$;

UPDATE department_admissions a
SET quality_status = v.new_status,
    null_reason = v.new_reason,
    updated_at = now()
FROM (
  SELECT a2.id,
    CASE
      WHEN s.school_code LIKE 'TEST%' OR a2.quality_status = 'QUARANTINE' THEN 'QUARANTINE'
      WHEN a2.quota IS NULL OR a2.source_url IS NULL OR a2.source_html_sha256 IS NULL
        OR a2.parser_version IS NULL
        OR NOT EXISTS (SELECT 1 FROM second_stage_items si WHERE si.admission_id = a2.id)
        OR NOT EXISTS (SELECT 1 FROM review_requirements rr WHERE rr.admission_id = a2.id)
        OR ((SELECT count(*) FROM row_source_links) > 0
            AND NOT EXISTS (SELECT 1 FROM row_source_links r WHERE r.row_id = a2.id))
      THEN 'PARTIAL'
      ELSE 'READY'
    END AS new_status,
    CASE
      WHEN s.school_code LIKE 'TEST%' THEN 'test_fixture_not_official'
      WHEN a2.quality_status = 'QUARANTINE' THEN a2.null_reason
      ELSE NULLIF(concat_ws(',',
        CASE WHEN a2.quota IS NULL THEN 'quota' END,
        CASE WHEN a2.source_url IS NULL THEN 'sourceUrl' END,
        CASE WHEN a2.source_html_sha256 IS NULL THEN 'sourceHtmlSha256' END,
        CASE WHEN a2.parser_version IS NULL THEN 'parserVersion' END,
        CASE WHEN NOT EXISTS (SELECT 1 FROM second_stage_items si WHERE si.admission_id = a2.id)
             THEN 'secondStageItems' END,
        CASE WHEN NOT EXISTS (SELECT 1 FROM review_requirements rr WHERE rr.admission_id = a2.id)
             THEN 'reviewRequirements' END,
        CASE WHEN (SELECT count(*) FROM row_source_links) > 0
              AND NOT EXISTS (SELECT 1 FROM row_source_links r WHERE r.row_id = a2.id)
             THEN 'evidenceChain' END
      ), '')
    END AS new_reason
  FROM department_admissions a2
  JOIN departments d ON d.id = a2.department_id
  JOIN schools s ON s.id = d.school_id
  WHERE a2.year IN (115, 116)
) v
WHERE a.id = v.id
  AND (a.quality_status IS DISTINCT FROM v.new_status
       OR a.null_reason IS DISTINCT FROM v.new_reason)
  -- GATE 守衛雙重嵌入（編輯器若在 DO 錯誤後續跑，本 UPDATE 仍影響 0 列）
  AND (SELECT count(*) FROM department_admissions WHERE year IN (115,116)) = 4368
  AND (SELECT count(DISTINCT a3.id) FROM department_admissions a3
       JOIN second_stage_items si ON si.admission_id=a3.id WHERE a3.year IN (115,116))
      >= 0.80 * (SELECT count(*) FROM department_admissions WHERE year IN (115,116))
  AND (SELECT count(DISTINCT a3.id) FROM department_admissions a3
       JOIN review_requirements rr ON rr.admission_id=a3.id WHERE a3.year IN (115,116))
      >= 0.80 * (SELECT count(*) FROM department_admissions WHERE year IN (115,116))
  AND (SELECT count(*) FROM classification_evidence) > 0
  AND ((SELECT count(*) FROM row_source_links) = 0
       OR ((SELECT count(DISTINCT r.row_id) FROM row_source_links r
            JOIN department_admissions a3 ON a3.id=r.row_id WHERE a3.year=115)
           >= 0.95 * (SELECT count(*) FROM department_admissions WHERE year=115)
           AND (SELECT count(DISTINCT r.row_id) FROM row_source_links r
            JOIN department_admissions a3 ON a3.id=r.row_id WHERE a3.year=116)
           >= 0.95 * (SELECT count(*) FROM department_admissions WHERE year=116)))
  AND (SELECT count(*) FROM department_admissions a3
       JOIN departments d3 ON d3.id=a3.department_id
       JOIN schools s3 ON s3.id=d3.school_id
       WHERE a3.year IN (115,116)
         AND (s3.school_code LIKE 'TEST%' OR a3.quality_status='QUARANTINE')) <= 10;

COMMIT;

-- 驗證：115/116 分布應等於 04 new_status；111-114 NULL 應仍 198
SELECT year, quality_status, count(*) AS rows
FROM department_admissions WHERE year IN (115, 116)
GROUP BY year, quality_status ORDER BY year, quality_status;

-- SUMMARY（最後一支）
SELECT (SELECT count(*) FROM department_admissions WHERE year IN (111,112,113,114) AND quality_status IS NULL) AS historical_quality_null_expected_198,
       (SELECT count(*) FROM department_admissions WHERE year IN (115,116) AND quality_status='READY') AS ready_115_116,
       (SELECT count(*) FROM department_admissions WHERE year IN (115,116) AND quality_status='PARTIAL') AS partial_115_116,
       (SELECT count(*) FROM department_admissions WHERE year IN (115,116) AND quality_status='QUARANTINE') AS quarantine_115_116;
