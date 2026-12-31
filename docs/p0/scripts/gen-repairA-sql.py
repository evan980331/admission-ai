#!/usr/bin/env python3
"""Generate sql/repairA.sql (stage A stopgap markers, 2026-12-31).

Embeds the official 116 index manual-capture (2,240 code/name/quota rows from
repo docs/research/116-school-data-manual-capture.md) as a VALUES CTE so the
identity_mismatch predicate is deterministic and auditable in one file.
This generator only writes the .sql file; it never touches the DB.
"""
import re

SRC = "/home/hatch/workspace/admission-ai/docs/research/116-school-data-manual-capture.md"
OUT = "/home/hatch/workspace/admission-ai-p0-work/sql/repairA.sql"

rows = []
for line in open(SRC, encoding="utf-8"):
    m = re.match(r"^(.*?)\s*\((\d{6})\)\t(\d+)\t", line)
    if m:
        rows.append((m.group(2), m.group(1).strip(), int(m.group(3))))
assert len(rows) == 2240 and len({r[0] for r in rows}) == 2240, len(rows)
esc = lambda s: s.replace("'", "''")
vals = ",\n".join(f"('{c}','{esc(n)}',{q})" for c, n, q in rows)

# Shared classification CTE. Corrected logic (see reports/repairA.md):
# only identity_mismatch token is added. The apcs token is NOT touched:
# cross-checked against index names, the 63 token rows are exactly
# index-APCS 50 + index-資安 13, while DB-name APCS READY 27 / non-APCS
# PARTIAL 24 are artefacts of the wrong DB names (all 51 identity-mismatch).
CTE = f"""WITH idx(code,name,quota) AS (VALUES
{vals}
),
base AS (
  SELECT a.id, d.department_code AS code, d.name AS db_name, idx.name AS idx_name,
         a.quota AS db_quota, idx.quota AS idx_quota,
         a.quality_status AS qs, a.null_reason AS nr,
         (d.name <> idx.name) AS name_mismatch,
         (a.quota IS DISTINCT FROM idx.quota) AS quota_mismatch,
         (d.name <> idx.name OR a.quota IS DISTINCT FROM idx.quota) AS identity_mismatch,
         (a.quality_status='READY' AND d.name LIKE '%APCS%') AS dbname_apcs_ready,
         (a.null_reason='apcsRequirementsMissing' AND d.name NOT LIKE '%APCS%'
          AND d.name NOT LIKE '%資安%') AS dbname_nonapcs_partial,
         (idx.name LIKE '%APCS%') AS idx_name_apcs,
         (idx.name LIKE '%資安%') AS idx_name_zian,
         (a.null_reason LIKE '%apcsRequirements%') AS has_apcs_token
  FROM idx JOIN departments d ON d.department_code = idx.code
  JOIN department_admissions a ON a.department_id = d.id AND a.year = 116
),
fin AS (
  SELECT *,
    NULLIF(array_to_string(
      CASE WHEN identity_mismatch
             AND NOT ('identity_mismatch' = ANY(
               CASE WHEN nr IS NULL THEN ARRAY[]::text[]
                    ELSE string_to_array(nr, ',') END))
           THEN (CASE WHEN nr IS NULL THEN ARRAY[]::text[]
                      ELSE string_to_array(nr, ',') END)
                || 'identity_mismatch'::text
           ELSE (CASE WHEN nr IS NULL THEN ARRAY[]::text[]
                      ELSE string_to_array(nr, ',') END)
      END, ','), '') AS new_reason
  FROM base
),
fin2 AS (
  SELECT *, CASE WHEN new_reason IS NULL THEN 'READY' ELSE 'PARTIAL' END AS new_status
  FROM fin
)"""

header = """-- ============================================================================
-- repairA.sql — 階段 A 止血標記（admission-ai，2026-12-31）
-- 產出：dry-run 已驗證（SELECT only，見 reports/repairA.md）；本檔由 coordinator
--       統一執行，執行前確認備份 branch p0-pre-repair-20261231 存在。
-- 依據：reports/ai-audit-verify-20261231.md + lane1-116 + lane3-apcs，
--       及本階段新增對帳（索引系名 × apcs 標記，見 §1 Q2）。
--
-- 【與原計劃 A1 的差異 — 執行前必讀】
-- 原計劃「APCS READY 27 降 PARTIAL+apcs null_reason、PARTIAL 24 非 APCS
-- 解除誤標」以 DB 系名分類；但 DB 系名正是 identity 錯位項。全量對帳顯示：
--   * DB 系名 APCS 的 READY 27 列：27/27 identity_mismatch，索引系名
--     0/27 含 APCS（真系非 APCS 組）→ 加 apcs 標記會製造新假標記。
--   * PARTIAL 24 列（DB 系名非 APCS/資安）：24/24 identity_mismatch，
--     索引系名 24/24 為 APCS/資安組 → 其 apcsRequirementsMissing 標記
--     對「代碼所指真系」是正確的，解除會製造假 READY/漏標。
--   * apcs 標記共 63 列 = 索引 APCS 50 + 索引資安 13，索引兩者皆無者 0 列；
--     索引 APCS 50 列全為 PARTIAL+標記，READY 漏標 0 列。
-- 故本檔修正為：27 與 24 皆由 identity_mismatch 降級/補標，apcs token
-- 原封不動。淨效果與原計劃的狀態面相同（27 降 PARTIAL、24 不升 READY），
-- 但不寫入錯誤原因。若 coordinator 仍要字面執行原計劃，勿用本檔，另行裁決。
--
-- 內容：
--   §1 preflight SELECT（唯讀，可單獨先跑）
--   §2 guard（pre-state 或 post-state 二擇一，否則 RAISE 中止；冪等重跑安全）
--   §3 audit 表 repair_audit_20261231 保存 before/after（1,113 列）
--   §4 UPDATE department_admissions（116 年 1,113 列：READY→PARTIAL 1,081，
--      PARTIAL 補 identity_mismatch token 32；其餘年度 0 列）
--   §5 COMMENT 禁用標記（apcs_requirements 假表、OCR 使用禁令、裸 code join）
--   §6 封裝 views（apcs 旗標、identity 橋接、歷史結果橋接、OCR guarded、
--      placement 子組鍵）
--   §7 post-verify SELECT
-- 回滾：見檔尾註解（audit 表逐列還原 + DROP views + COMMENT 清除；
--       或 branch p0-pre-repair-20261231 還原）。
-- 紅線：null 不補 0；不寫正式值；不刪 apcs_requirements 列（僅禁用標記）；
--       落點/機率/適合/推薦不混用；quality 規則 v4 必須把 identity_mismatch
--       與 apcsRequirementsMissing 列為 preserved token，否則重跑 v3 會把
--       1,081 列洗回 READY（見 reports/repairA.md）。
-- ============================================================================
"""

preflight = f"""
-- ----------------------------------------------------------------------------
-- §1 PREFLIGHT（SELECT only；dry-run 驗證即本段 + §7 期望值對照）
-- 期望（pre-state）：total116=2240 ready=2100 partial=140
--   name_mismatch=1112 quota_mismatch=3 identity_union=1113
--   identity_ready=1081 identity_partial=32
--   dbname_apcs_ready=27（全 identity、索引 APCS 0）
--   dbname_nonapcs_partial=24（全 identity、索引 APCS/資安 24）
--   apcs_token=63（索引 APCS 50 + 資安 13，皆無 0）
--   changed=1113 ready_to_partial=1081 partial_to_ready=0
--   final READY=1019 PARTIAL=1221
-- ----------------------------------------------------------------------------
{CTE}
SELECT 'Q1_counts' AS q, count(*) AS total116,
  count(*) FILTER (WHERE qs='READY') AS ready_before,
  count(*) FILTER (WHERE qs='PARTIAL') AS partial_before,
  count(*) FILTER (WHERE name_mismatch) AS name_mismatch,
  count(*) FILTER (WHERE quota_mismatch) AS quota_mismatch,
  count(*) FILTER (WHERE identity_mismatch) AS identity_union,
  count(*) FILTER (WHERE identity_mismatch AND qs='READY') AS identity_ready,
  count(*) FILTER (WHERE identity_mismatch AND qs='PARTIAL') AS identity_partial,
  count(*) FILTER (WHERE dbname_apcs_ready) AS dbname_apcs_ready27,
  count(*) FILTER (WHERE dbname_apcs_ready AND identity_mismatch) AS apcs27_x_identity,
  count(*) FILTER (WHERE dbname_apcs_ready AND idx_name_apcs) AS apcs27_idx_apcs,
  count(*) FILTER (WHERE dbname_nonapcs_partial) AS dbname_nonapcs_partial24,
  count(*) FILTER (WHERE dbname_nonapcs_partial AND identity_mismatch) AS partial24_x_identity,
  count(*) FILTER (WHERE dbname_nonapcs_partial AND (idx_name_apcs OR idx_name_zian)) AS partial24_idx_apcs_zian,
  count(*) FILTER (WHERE has_apcs_token) AS apcs_token_total,
  count(*) FILTER (WHERE has_apcs_token AND idx_name_apcs) AS token_idx_apcs,
  count(*) FILTER (WHERE has_apcs_token AND idx_name_zian AND NOT idx_name_apcs) AS token_idx_zian,
  count(*) FILTER (WHERE has_apcs_token AND NOT idx_name_apcs AND NOT idx_name_zian) AS token_idx_neither,
  count(*) FILTER (WHERE idx_name_apcs) AS idx_apcs_total,
  count(*) FILTER (WHERE idx_name_apcs AND qs='READY') AS idx_apcs_ready_missed,
  count(*) FILTER (WHERE qs IS DISTINCT FROM new_status OR nr IS DISTINCT FROM new_reason) AS changed_rows,
  count(*) FILTER (WHERE qs='READY' AND new_status='PARTIAL') AS ready_to_partial,
  count(*) FILTER (WHERE qs='PARTIAL' AND new_status='READY') AS partial_to_ready,
  count(*) FILTER (WHERE new_status='READY') AS final_ready,
  count(*) FILTER (WHERE new_status='PARTIAL') AS final_partial
FROM fin2;

{CTE}
SELECT 'Q2_transition' AS q, qs AS before_status, new_status, count(*) AS n,
  count(*) FILTER (WHERE nr IS DISTINCT FROM new_reason) AS reason_changed
FROM fin2 GROUP BY qs, new_status ORDER BY qs, new_status;

{CTE}
SELECT 'Q3_final_distribution' AS q, new_status,
  coalesce(new_reason, '<NULL>') AS new_reason, count(*) AS n
FROM fin2 GROUP BY new_status, new_reason ORDER BY n DESC;

SELECT 'Q4_apcs_fake_table' AS q, count(*) AS apcs_rows,
  count(DISTINCT admission_id) AS apcs_admissions,
  count(*) FILTER (WHERE subject ~ 'APCS|程式設計|觀念題|實作題|級分') AS apcs_keyword_hits
FROM apcs_requirements;

SELECT 'Q5_bridge_coverage' AS q, count(*) AS har_total,
  count(i.id) AS bridge_matched,
  count(*) FILTER (WHERE i.id IS NULL) AS bridge_unmatched_must_stay_unmatched
FROM historical_admission_results har
LEFT JOIN department_year_identity i
  ON i.academic_year = har.admission_year AND i.school_code = har.school_code
 AND i.department_code_year = har.department_code;

SELECT 'Q6_placement_subgroups' AS q, count(*) AS dup_groups, sum(n) AS rows_in_dup_groups
FROM (SELECT dept_code, academic_year, block_category, gender, count(*) AS n
      FROM sieve_standard_ocr GROUP BY 1,2,3,4 HAVING count(*) > 1) g;
"""

body = f"""
BEGIN;

-- ----------------------------------------------------------------------------
-- §2 GUARD：只接受 pre-state（READY 2100/PARTIAL 140/identity token 0）或
--    post-state（READY 1019/PARTIAL 1221/identity token 1113，冪等重跑）。
--    其他狀態代表 DB 已被別的流程改動，中止並人工對帳。
-- ----------------------------------------------------------------------------
DO $$
DECLARE r116 int; p116 int; tok int; total116 int;
BEGIN
  SELECT count(*) FILTER (WHERE quality_status='READY'),
         count(*) FILTER (WHERE quality_status='PARTIAL'),
         count(*) FILTER (WHERE null_reason LIKE '%identity_mismatch%'),
         count(*)
    INTO r116, p116, tok, total116
  FROM department_admissions WHERE year = 116;
  IF total116 <> 2240 THEN
    RAISE EXCEPTION 'repairA guard: 116 total % <> 2240', total116;
  END IF;
  IF NOT ((r116=2100 AND p116=140 AND tok=0) OR (r116=1019 AND p116=1221 AND tok=1113)) THEN
    RAISE EXCEPTION 'repairA guard: unexpected 116 state READY=% PARTIAL=% identity_token=%', r116, p116, tok;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- §3 AUDIT 表：before/after 逐列保存（回滾依據）。batch 主鍵防重複寫入。
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS repair_audit_20261231 (
  batch           text NOT NULL,
  admission_id    uuid NOT NULL,
  department_code text NOT NULL,
  academic_year   integer NOT NULL,
  before_quality  text,
  before_null_reason text,
  after_quality   text,
  after_null_reason  text,
  db_name         text,
  index_name      text,
  db_quota        integer,
  index_quota     integer,
  applied_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (batch, admission_id)
);
COMMENT ON TABLE repair_audit_20261231 IS
  'repairA 2026-12-31 before/after audit for department_admissions quality markers. Rollback source; do not edit.';

{CTE}
INSERT INTO repair_audit_20261231
  (batch, admission_id, department_code, academic_year,
   before_quality, before_null_reason, after_quality, after_null_reason,
   db_name, index_name, db_quota, index_quota)
SELECT 'repairA-20261231', id, code, 116, qs, nr, new_status, new_reason,
       db_name, idx_name, db_quota, idx_quota
FROM fin2
WHERE qs IS DISTINCT FROM new_status OR nr IS DISTINCT FROM new_reason
ON CONFLICT (batch, admission_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- §4 UPDATE：116 年 1,113 列（READY→PARTIAL 1,081 + PARTIAL 補 token 32）。
--    只改 quality_status / null_reason；不動系名、名額、detail 欄位
--    （identity 重建屬階段 B，需官方索引再驗）。
-- ----------------------------------------------------------------------------
{CTE}
UPDATE department_admissions a
SET quality_status = f.new_status,
    null_reason    = f.new_reason,
    updated_at     = now()
FROM fin2 f
WHERE a.id = f.id
  AND (a.quality_status IS DISTINCT FROM f.new_status
       OR a.null_reason IS DISTINCT FROM f.new_reason);
"""

comments_views = """
-- ----------------------------------------------------------------------------
-- §5 COMMENT 禁用標記（契約層；app 端下架見 repairA-app-overlay）
-- ----------------------------------------------------------------------------
COMMENT ON TABLE apcs_requirements IS
  'DISABLED 2026-12-31 (repairA): 387 rows are mis-ingested 分則 table headers (校系代碼/甄試費/甄試日期...), zero APCS content. DO NOT display, DO NOT derive hasApcsRequirement from row presence/content. Presence only proves 115 host set (63 depts); use v_apcs_requirement_flag. Rows retained for audit; rebuild from official 簡章 in stage B/D.';
COMMENT ON COLUMN apcs_requirements.subject IS
  'DISABLED: header labels, not APCS subjects. See table comment (repairA).';
COMMENT ON COLUMN apcs_requirements.requirement IS
  'DISABLED: header values (fees/dates/codes), not APCS 級分 requirements. See table comment (repairA).';

COMMENT ON TABLE sieve_standard_ocr IS
  'OCR USE BAN 2026-12-31 (repairA): general rows (~7,856) failed content-level re-verification (row error ~45-49% pending, ~44-56% accepted-general). Until stage C re-verification: mul_* NULL must NOT be read as no-multiplier, chk_* ''--''/NULL must NOT be read as no-check, tiebreak_star must NOT be used for 超額篩選, dept_name_ocr/instrument text must NOT be used as formal names, flagged=0 does NOT mean correct. Use v_sieve_ocr_guarded (usable columns masked) and v_placement_sieve_guarded (subgroup key).';
COMMENT ON COLUMN sieve_standard_ocr.tiebreak_star IS
  'BANNED until stage C re-verification: false-positive rate ~15.6%/row (general). Do not use for 超額篩選.';
COMMENT ON COLUMN sieve_standard_ocr.dept_name_ocr IS
  'Cross-check only, ~46% erroneous (other block ~94%). Formal names come from same-year official inventory via department_year_identity.';

COMMENT ON TABLE historical_admission_results IS
  'BARE department_code JOIN BANNED 2026-12-31 (repairA): codes are re-assigned across years (111-113 bare join: 141 rows, only 21 same dept). Join ONLY via department_year_identity (academic_year + school_code + department_code_year) or v_historical_results_bridged; unmatched rows stay unmatched, never fall back to bare code.';
COMMENT ON TABLE department_year_identity IS
  'Identity bridge: (academic_year, school_code, department_code_year) -> department_id. 116 rows currently copy the wrong 115 name mapping for 1,112 codes (identity_mismatch, repairA); rebuild from verified official 116 index in stage B before cross-year comparison.';
COMMENT ON COLUMN department_admissions.null_reason IS
  'Comma tokens. repairA tokens: identity_mismatch = 116 code->name/quota disagrees with official 116 index (1,113 rows; cross-year comparison invalid until stage B rebuild). apcsRequirementsMissing = APCS/資安 dept (by code/index name) without captured APCS requirement detail (63 rows, verified correct by code; do NOT re-derive from departments.name while identity is mismatched). Quality rule v4 must preserve both tokens.';

-- ----------------------------------------------------------------------------
-- §6 封裝 VIEWS
-- ----------------------------------------------------------------------------
-- (a) APCS 旗標：取代假表 presence。116 以 apcs token 為準（索引驗證 63 列
--     精確）；115 以宿主 presence 為準（內容假、宿主集合真，63 系）；
--     系名含 APCS 為跨年保底（過度標記方向安全：fit-check 判 undecidable，
--     不會假放行）。has_apcs_requirement=true 只表示「含 APCS 規則且本引擎
--     未收集 APCS 成績」，不表示已知級分門檻。
CREATE OR REPLACE VIEW v_apcs_requirement_flag AS
SELECT a.id AS admission_id, a.year AS academic_year, d.department_code,
  (a.null_reason LIKE '%apcsRequirements%'
   OR d.name LIKE '%APCS%'
   OR (a.year = 115 AND EXISTS (SELECT 1 FROM apcs_requirements x
                                WHERE x.admission_id = a.id))
  ) AS has_apcs_requirement,
  CASE WHEN a.null_reason LIKE '%apcsRequirements%' THEN 'null_reason_token'
       WHEN a.year = 115 AND EXISTS (SELECT 1 FROM apcs_requirements x
                                     WHERE x.admission_id = a.id)
            THEN '115_host_presence_content_disabled'
       WHEN d.name LIKE '%APCS%' THEN 'department_name'
       ELSE 'none' END AS flag_basis,
  'unavailable_disabled_fake_table'::text AS apcs_detail_status
FROM department_admissions a
JOIN departments d ON d.id = a.department_id;
COMMENT ON VIEW v_apcs_requirement_flag IS
  'repairA: sole sanctioned APCS presence flag. apcs_requirements content is disabled fake data; detail thresholds unavailable until official rebuild.';

-- (b) Identity 橋接：跨年連接唯一入口。current_* 為 departments 現行值，
--     year_* 為當年值；116 identity_mismatch 列以 null_reason token 揭露。
CREATE OR REPLACE VIEW v_department_identity_bridge AS
SELECT i.department_id, i.academic_year, i.school_code,
  i.department_code_year, i.department_name_year, i.group_name_year,
  i.identity_confidence, i.identity_notes,
  d.department_code AS current_department_code, d.name AS current_department_name,
  a.id AS admission_id, a.quality_status, a.null_reason,
  (a.null_reason LIKE '%identity_mismatch%') AS is_identity_mismatch
FROM department_year_identity i
JOIN departments d ON d.id = i.department_id
LEFT JOIN department_admissions a
  ON a.department_id = i.department_id AND a.year = i.academic_year;
COMMENT ON VIEW v_department_identity_bridge IS
  'repairA: cross-year joins must go through this bridge (year+school+code_year). Bare department_code joins banned. 116 mismatch rows flagged is_identity_mismatch.';

-- (c) 歷史結果橋接：HAR 經 identity 對映 department_id；對不到者
--     bridge_status=unmatched 且 department_id NULL，禁止裸 code 補連。
CREATE OR REPLACE VIEW v_historical_results_bridged AS
SELECT har.*,
  i.department_id AS bridged_department_id,
  i.department_name_year AS bridged_department_name_year,
  CASE WHEN i.id IS NULL THEN 'unmatched' ELSE 'matched' END AS bridge_status
FROM historical_admission_results har
LEFT JOIN department_year_identity i
  ON i.academic_year = har.admission_year AND i.school_code = har.school_code
 AND i.department_code_year = har.department_code;
COMMENT ON VIEW v_historical_results_bridged IS
  'repairA: historical_admission_results via identity bridge only. Expect matched=198, unmatched=1207 (stay unmatched).';

-- (d) OCR guarded：general 列 chk/mul/tiebreak usable 欄遮罩為 NULL
--     （raw 保留稽核）；非 general 列 usable=raw 但仍標 caution。
--     null 保留語義：遮罩 NULL = 不可用/未重驗，永不解讀為無要求。
CREATE OR REPLACE VIEW v_sieve_ocr_guarded AS
SELECT id, academic_year, school_code, dept_code, dept_code_inferred,
  gender, block_category, block_title, quota, review_status,
  sieve_1, sieve_2, sieve_3, sieve_4, sieve_5, sieve_6,
  chk_chinese AS chk_chinese_raw, chk_english AS chk_english_raw,
  chk_math_a AS chk_math_a_raw, chk_math_b AS chk_math_b_raw,
  chk_social AS chk_social_raw, chk_science AS chk_science_raw,
  chk_listening AS chk_listening_raw,
  mul_chinese AS mul_chinese_raw, mul_english AS mul_english_raw,
  mul_math_a AS mul_math_a_raw, mul_math_b AS mul_math_b_raw,
  mul_social AS mul_social_raw, mul_science AS mul_science_raw,
  mul_combo AS mul_combo_raw, tiebreak_star AS tiebreak_star_raw,
  CASE WHEN block_category='general' THEN NULL ELSE chk_chinese END AS chk_chinese_usable,
  CASE WHEN block_category='general' THEN NULL ELSE chk_english END AS chk_english_usable,
  CASE WHEN block_category='general' THEN NULL ELSE chk_math_a END AS chk_math_a_usable,
  CASE WHEN block_category='general' THEN NULL ELSE chk_math_b END AS chk_math_b_usable,
  CASE WHEN block_category='general' THEN NULL ELSE chk_social END AS chk_social_usable,
  CASE WHEN block_category='general' THEN NULL ELSE chk_science END AS chk_science_usable,
  CASE WHEN block_category='general' THEN NULL ELSE mul_chinese END AS mul_chinese_usable,
  CASE WHEN block_category='general' THEN NULL ELSE mul_english END AS mul_english_usable,
  CASE WHEN block_category='general' THEN NULL ELSE mul_math_a END AS mul_math_a_usable,
  CASE WHEN block_category='general' THEN NULL ELSE mul_math_b END AS mul_math_b_usable,
  CASE WHEN block_category='general' THEN NULL ELSE mul_social END AS mul_social_usable,
  CASE WHEN block_category='general' THEN NULL ELSE mul_science END AS mul_science_usable,
  CASE WHEN block_category='general' THEN NULL ELSE tiebreak_star END AS tiebreak_star_usable,
  CASE WHEN block_category='general' THEN 'quarantined_pending_reverify'
       ELSE 'caution_unverified_block' END AS ocr_use_status,
  source_file, parser_version
FROM sieve_standard_ocr;
COMMENT ON VIEW v_sieve_ocr_guarded IS
  'repairA OCR ban enforcement: general chk/mul/tiebreak usable columns masked NULL until stage C re-verification. Raw columns audit-only.';

-- (e) Placement 子組鍵：同 (dept_code, year, block, gender) 多列 = 術科
--     樂器子組共用代碼（67 組/1,016 列），非重複列、不可刪除，也不可
--     逐列當一年。subgroup_seq 僅區分同年子組，不保證跨年同一樂器；
--     multi_subgroup 列須由 placement 排除於 median/yearsCompared
--     （app 端修正見 longterm/app-integration placement.ts）。
CREATE OR REPLACE VIEW v_placement_sieve_guarded AS
SELECT s.id, s.academic_year, s.school_code, s.dept_code, s.gender,
  s.block_category, s.block_title, s.quota, s.review_status,
  s.sieve_1, s.sieve_2, s.sieve_3, s.sieve_4, s.sieve_5, s.sieve_6,
  s.dept_code || '|' || s.academic_year || '|' || s.block_category || '|'
    || coalesce(s.gender,'') || '|'
    || row_number() OVER (PARTITION BY s.dept_code, s.academic_year,
                            s.block_category, s.gender ORDER BY s.id)
    AS subgroup_key,
  count(*) OVER (PARTITION BY s.dept_code, s.academic_year,
                   s.block_category, s.gender) AS subgroup_count_same_year,
  CASE WHEN count(*) OVER (PARTITION BY s.dept_code, s.academic_year,
                             s.block_category, s.gender) > 1
       THEN 'multi_subgroup_exclude_from_median'
       ELSE 'single' END AS placement_row_use,
  s.source_file, s.parser_version
FROM sieve_standard_ocr s;
COMMENT ON VIEW v_placement_sieve_guarded IS
  'repairA placement subgroup key: multi-subgroup same-year rows (67 groups/1016 rows) must not each count as a year in median/yearsCompared.';
"""

post = """
-- ----------------------------------------------------------------------------
-- §7 POST-VERIFY（交易內；期望值不符時 coordinator 應 ROLLBACK 而非 COMMIT）
-- 期望：116 READY=1019 PARTIAL=1221 identity_token=1113 apcs_token=63
--       audit_rows=1113 comments_present=3 views_present=5
--       bridge matched=198 unmatched=1207
-- ----------------------------------------------------------------------------
SELECT 'post_116' AS q,
  count(*) FILTER (WHERE quality_status='READY') AS ready116,
  count(*) FILTER (WHERE quality_status='PARTIAL') AS partial116,
  count(*) FILTER (WHERE null_reason LIKE '%identity_mismatch%') AS identity_token,
  count(*) FILTER (WHERE null_reason LIKE '%apcsRequirements%') AS apcs_token
FROM department_admissions WHERE year = 116;

SELECT 'post_audit' AS q, count(*) AS audit_rows
FROM repair_audit_20261231 WHERE batch = 'repairA-20261231';

SELECT 'post_comments_views' AS q,
  (obj_description('public.apcs_requirements'::regclass) IS NOT NULL)::int
  + (obj_description('public.sieve_standard_ocr'::regclass) IS NOT NULL)::int
  + (obj_description('public.historical_admission_results'::regclass) IS NOT NULL)::int
    AS comments_present_of_3,
  (SELECT count(*) FROM pg_views WHERE schemaname='public' AND viewname IN
    ('v_apcs_requirement_flag','v_department_identity_bridge',
     'v_historical_results_bridged','v_sieve_ocr_guarded',
     'v_placement_sieve_guarded')) AS views_present_of_5;

SELECT 'post_bridge' AS q,
  count(*) FILTER (WHERE bridge_status='matched') AS matched,
  count(*) FILTER (WHERE bridge_status='unmatched') AS unmatched
FROM v_historical_results_bridged;

COMMIT;

-- ============================================================================
-- 回滾（手動，勿與上段一併執行）：
-- BEGIN;
-- UPDATE department_admissions a
-- SET quality_status = r.before_quality, null_reason = r.before_null_reason,
--     updated_at = now()
-- FROM repair_audit_20261231 r
-- WHERE r.batch='repairA-20261231' AND a.id = r.admission_id;
-- DROP VIEW IF EXISTS v_placement_sieve_guarded, v_sieve_ocr_guarded,
--   v_historical_results_bridged, v_department_identity_bridge,
--   v_apcs_requirement_flag;
-- COMMENT ON TABLE apcs_requirements IS NULL;
-- COMMENT ON TABLE sieve_standard_ocr IS NULL;
-- COMMENT ON TABLE historical_admission_results IS NULL;
-- COMMENT ON TABLE department_year_identity IS NULL;
-- COMMENT ON COLUMN department_admissions.null_reason IS NULL;
-- -- audit 表保留稽核；確認無需後再 DROP TABLE repair_audit_20261231;
-- COMMIT;
-- 或整體還原備份 branch p0-pre-repair-20261231。
-- app 端回滾：git revert overlay 對應 commit（本階段未 commit）。
-- ============================================================================
"""

with open(OUT, "w", encoding="utf-8") as f:
    f.write(header + preflight + body + comments_views + post)
print("wrote", OUT)
