-- ============================================================================
-- 03-derived-step1.sql — 衍生表（一）identity + row_source_links（執行包步驟 3）
-- 來源：reports/DB-EXECUTION-PACKAGE.md（步驟對照見 reports/lane2-exec-prep.md）
--       原始 SQL 逐字擷取自 sql/*.sql，未改原檔；本檔為 sql/exec/ 分段版。
-- 目的：Part A: department_year_identity（115/116）；Part B: row_source_links 證據鏈（Q5 守衛通過才寫）。classification_evidence 不在本檔，須等桌面子表重建後另行執行（見 lane2 報告缺口）。
-- 預期影響：INSERT additive、ON CONFLICT DO NOTHING：identity 預期至多 4,368 列（distinct department/year/code；重複 da 時少於 4,368，見 Q4）；links 預期 4,368 減 TEST 列。重跑影響 0 列。
-- 執行前條件：00 的 Q4/Q5 已判讀。Part B 守衛：115 與 116 各恰 1 個 official+非 research_only+import_approved 候選，且其 status 為 rows_mapped/evidence_verified，否則 RAISE 中止 Part B（不可放寬 guard 到 research_only，紅線）。
-- 失敗回滾：Part A/B 各自 transaction：守衛失敗只回滾 Part B（Part A 已 commit；若編輯器把整檔包成一個交易，則全檔回滾，修正 Q5 後重貼即可，兩段皆冪等）。精確刪除本批（先 SELECT 同條件計數核對）：DELETE FROM department_year_identity WHERE identity_notes LIKE 'p0-rebuild%';DELETE FROM row_source_links WHERE notes = 'p0-rebuild'; 或 branch 還原。
-- 【Neon SQL Editor 操作陷阱】多語句貼上時，編輯器可能只顯示最後一支
--   查詢的結果（或在第一支錯誤處停止）。本檔把「摘要/驗證」放在最後一支，
--   整檔貼上至少能看到結論；需要逐支明細時，依編號標記逐段選取執行並存檔。
--   執行前確認編輯器選的是 production branch / neondb，且備份 branch
--   p0-baseline-20261230 存在（見 00 檔頭）。不要把 sql/*.template.sql 或
--   sql/selftest/*.sql 貼進正式 DB（執行包 F3/§1.1）。
-- ============================================================================


-- ================= Part A: department_year_identity =================
BEGIN;

-- 1) department_year_identity (115/116; expected 2206 + 2162 = 4368)
--    Source: department_admissions x departments x schools.
--    identity_confidence stays NULL (not assessed; null != 0/100).
--    TEST fixtures excluded (school_code LIKE 'TEST%').
-- ============================================================
INSERT INTO department_year_identity
  (department_id, academic_year, school_code, department_code_year, department_name_year, group_name_year, identity_notes)
SELECT d.id, a.year, s.school_code, d.department_code, d.name, d.group_name,
       'p0-rebuild: derived from department_admissions'
FROM department_admissions a
JOIN departments d ON d.id = a.department_id
JOIN schools s ON s.id = d.school_id
JOIN admission_programs ap ON ap.id = a.program_id AND ap.program_type = 'application'
WHERE a.year IN (115, 116) AND s.school_code NOT LIKE 'TEST%'
ON CONFLICT (department_id, academic_year, department_code_year) DO NOTHING;

-- ============================================================

COMMIT;

SELECT 'department_year_identity' AS tbl, academic_year AS year, count(*) AS rows
FROM department_year_identity WHERE academic_year IN (115,116)
GROUP BY academic_year ORDER BY academic_year;
-- 預期 115<=2206、116<=2162；等號成立前提：全 application 且無重複 da/TEST（Q4）。

-- ================= Part B: row_source_links（Q5 守衛） =================
-- Pre-check 明細（先看；守衛在下方 transaction 內再次強制檢查）
SELECT academic_year, source_name, tier, status, verification_level,
       research_only, import_approved, created_at
FROM source_records WHERE academic_year IN (115, 116)
ORDER BY academic_year, created_at;

BEGIN;

DO $$
DECLARE
  c115 integer; c116 integer; s115 text; s116 text;
BEGIN
  SELECT count(*), min(status) INTO c115, s115 FROM source_records
   WHERE academic_year=115 AND tier='official'
     AND research_only=FALSE AND import_approved=TRUE;
  SELECT count(*), min(status) INTO c116, s116 FROM source_records
   WHERE academic_year=116 AND tier='official'
     AND research_only=FALSE AND import_approved=TRUE;
  IF c115 <> 1 OR c116 <> 1 THEN
    RAISE EXCEPTION 'Q5 guard failed: candidates 115=%, 116=% (need exactly 1 each); row_source_links NOT written. Do not relax guard to research_only.', c115, c116;
  END IF;
  IF s115 NOT IN ('rows_mapped','evidence_verified')
     OR s116 NOT IN ('rows_mapped','evidence_verified') THEN
    RAISE EXCEPTION 'Q5 guard failed: candidate status 115=%, 116=% (need rows_mapped/evidence_verified); row_source_links NOT written.', s115, s116;
  END IF;
END $$;

INSERT INTO row_source_links (row_id, table_name, source_id, verification_level, notes)
SELECT a.id, 'department_admissions', sr.id, 'structural', 'p0-rebuild'
FROM department_admissions a
JOIN schools s ON s.id = (SELECT d.school_id FROM departments d WHERE d.id = a.department_id)
JOIN LATERAL (
  SELECT id FROM source_records
  WHERE academic_year = a.year AND tier = 'official'
    AND research_only = FALSE AND import_approved = TRUE
  ORDER BY created_at LIMIT 1
) sr ON TRUE
WHERE a.year IN (115, 116) AND s.school_code NOT LIKE 'TEST%'
  -- Q5 守衛雙重嵌入（編輯器若在 DO 錯誤後續跑，本 INSERT 仍寫入 0 列）
  AND (SELECT count(*) FROM source_records WHERE academic_year=115 AND tier='official'
         AND research_only=FALSE AND import_approved=TRUE
         AND status IN ('rows_mapped','evidence_verified')) = 1
  AND (SELECT count(*) FROM source_records WHERE academic_year=116 AND tier='official'
         AND research_only=FALSE AND import_approved=TRUE
         AND status IN ('rows_mapped','evidence_verified')) = 1
ON CONFLICT (row_id, table_name, source_id) DO NOTHING;

-- ============================================================

COMMIT;

-- SUMMARY（最後一支；links 兩年合計預期 4368 減 TEST，identity 見 Part A 後查詢）
SELECT 'department_year_identity' AS tbl, academic_year AS year, count(*) AS rows
FROM department_year_identity WHERE academic_year IN (115,116) GROUP BY academic_year
UNION ALL
SELECT 'row_source_links', a.year, count(*)
FROM row_source_links r JOIN department_admissions a ON a.id = r.row_id
WHERE a.year IN (115,116) GROUP BY a.year
ORDER BY 1, 2;
