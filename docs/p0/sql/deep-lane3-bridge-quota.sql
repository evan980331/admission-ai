-- deep-lane3 bridge multi + quota fix (2026-12-31) -- NOT EXECUTED, default ROLLBACK
-- Evidence: reports/deep-lane3-bridge-quota.md
-- merge/regroup predecessor SETS only; matched_code_115 stays NULL (no representative hard-pairing).
-- quota 011352:86->23, 013012:60->7, 015012:80->64 (official index + official total 50606 proof);
-- english_listening '頂標'->NULL + delete invalid ssr 英聽 rows (official 27 = A11+B15+C1);
-- quality stays PARTIAL, null_reason quota_index_mismatch -> detail_suspect_manual_local
-- (remaining detail fingerprint identical across 3 rows, desktop re-capture still required).
BEGIN;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM department_identity_bridge_115_116 WHERE match_type='merge_multi' AND matched_code_115 IS NULL;
  IF n<>18 THEN RAISE EXCEPTION 'guard merge_multi=% expected 18', n; END IF;
  SELECT count(*) INTO n FROM department_identity_bridge_115_116 WHERE match_type='regroup_multi' AND matched_code_115 IS NULL;
  IF n<>12 THEN RAISE EXCEPTION 'guard regroup_multi=% expected 12', n; END IF;
  SELECT count(*) INTO n FROM department_identity_bridge_115_116 WHERE match_type='insufficient_evidence';
  IF n<>9 THEN RAISE EXCEPTION 'guard insufficient=% expected 9', n; END IF;
  SELECT sum(quota) INTO n FROM department_admissions WHERE year=116;
  IF n<>50738 THEN RAISE EXCEPTION 'guard quota total116=% expected 50738 (pre-fix)', n; END IF;
END $$;
CREATE TABLE IF NOT EXISTS deep_lane3_before_bridge_20261231 AS
  SELECT * FROM department_identity_bridge_115_116
  WHERE match_type IN ('merge_multi','regroup_multi','insufficient_evidence');
CREATE TABLE IF NOT EXISTS deep_lane3_before_da_quota3_20261231 AS
  SELECT i.department_code_year AS code, da.*
  FROM department_admissions da
  JOIN department_year_identity i ON i.department_id=da.department_id AND i.academic_year=da.year
  WHERE da.year=116 AND i.department_code_year IN ('011352','013012','015012');
CREATE TABLE IF NOT EXISTS deep_lane3_before_ssr_quota3_20261231 AS
  SELECT i.department_code_year AS code, r.*
  FROM screening_subject_rules r
  JOIN department_admissions da ON da.id=r.admission_id
  JOIN department_year_identity i ON i.department_id=da.department_id AND i.academic_year=da.year
  WHERE da.year=116 AND i.department_code_year IN ('011352','013012','015012');
CREATE TABLE IF NOT EXISTS department_identity_bridge_multi_115_116 (
  code_116 text NOT NULL,
  code_115 text NOT NULL,
  group_key text NOT NULL,
  relation text NOT NULL CHECK (relation IN ('merge_predecessor','regroup_group_member')),
  comparison_scope text NOT NULL CHECK (comparison_scope IN ('group_total','none_partial')),
  confidence text NOT NULL CHECK (confidence IN ('高','中','低')),
  basis text NOT NULL,
  provenance text NOT NULL DEFAULT 'deep-lane3-20261231; residual-lane2 adjudication + official 115/116 index names; MOE 116核定一覽表 ODS not machine-readable in this env',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (code_116, code_115)
);
COMMENT ON TABLE department_identity_bridge_multi_115_116 IS
  'Multi-predecessor bridge edges for merge/regroup rows. Group-total comparison only (see v_bridge_multi_group_totals); never use as per-row matched predecessor. insufficient_evidence 9 rows intentionally absent.';
INSERT INTO department_identity_bridge_multi_115_116
  (code_116, code_115, group_key, relation, comparison_scope, confidence, basis) VALUES
('014422','014422','TKU-EE','regroup_group_member','group_total','中','電機三組(資訊/通訊/系統)改A/B/C組;指紋三組全同無法區分個別對應'),
('014422','014432','TKU-EE','regroup_group_member','group_total','中','電機三組(資訊/通訊/系統)改A/B/C組;指紋三組全同無法區分個別對應'),
('014422','014442','TKU-EE','regroup_group_member','group_total','中','電機三組(資訊/通訊/系統)改A/B/C組;指紋三組全同無法區分個別對應'),
('014432','014422','TKU-EE','regroup_group_member','group_total','中','電機三組改A/B/C;指紋全同無法區分'),
('014432','014432','TKU-EE','regroup_group_member','group_total','中','電機三組改A/B/C;指紋全同無法區分'),
('014432','014442','TKU-EE','regroup_group_member','group_total','中','電機三組改A/B/C;指紋全同無法區分'),
('014442','014422','TKU-EE','regroup_group_member','group_total','中','電機三組改A/B/C;指紋全同無法區分'),
('014442','014432','TKU-EE','regroup_group_member','group_total','中','電機三組改A/B/C;指紋全同無法區分'),
('014442','014442','TKU-EE','regroup_group_member','group_total','中','電機三組改A/B/C;指紋全同無法區分'),
('017392','017312','PCCU-ARCH-LAND','regroup_group_member','group_total','中','建築及都市設計學系+景觀學系重組為建築組/景觀建築組四組;個別前身無法單一歸屬'),
('017392','017322','PCCU-ARCH-LAND','regroup_group_member','group_total','中','建築及都市設計學系+景觀學系重組為建築組/景觀建築組四組;個別前身無法單一歸屬'),
('017402','017312','PCCU-ARCH-LAND','regroup_group_member','group_total','中','同上重組'),
('017402','017322','PCCU-ARCH-LAND','regroup_group_member','group_total','中','同上重組'),
('017412','017312','PCCU-ARCH-LAND','regroup_group_member','group_total','中','同上重組;景觀建築組名近景觀學系但隸屬建築及都市設計學系'),
('017412','017322','PCCU-ARCH-LAND','regroup_group_member','group_total','中','同上重組;景觀建築組名近景觀學系但隸屬建築及都市設計學系'),
('017422','017312','PCCU-ARCH-LAND','regroup_group_member','group_total','中','同上重組'),
('017422','017322','PCCU-ARCH-LAND','regroup_group_member','group_total','中','同上重組'),
('027342','027332','MERGE-027342','merge_predecessor','group_total','高','生物醫學科技全英語學士班兩組(生醫8+生醫工程9)併為一組17,名額合計相等'),
('027342','027342','MERGE-027342','merge_predecessor','group_total','高','生物醫學科技全英語學士班兩組(生醫8+生醫工程9)併為一組17,名額合計相等'),
('031112','031102','MERGE-031112','merge_predecessor','group_total','中','諮商與應用心理學系公費生A組3+B組1併為公費生5'),
('031112','031112','MERGE-031112','merge_predecessor','group_total','中','諮商與應用心理學系公費生A組3+B組1併為公費生5'),
('034262','034272','MERGE-034262','merge_predecessor','group_total','高','管理學院會計與資訊管理國際學士班兩組(5+5)併為一班8'),
('034262','034282','MERGE-034262','merge_predecessor','group_total','高','管理學院會計與資訊管理國際學士班兩組(5+5)併為一班8'),
('042442','042432','DYU-AI-DESIGN','regroup_group_member','group_total','低','AI創新設計兩組全改名(商業視覺/創新數位媒體->智慧廣告/智慧電商),名額22->9;指紋全同,個別對應證據不足'),
('042442','042442','DYU-AI-DESIGN','regroup_group_member','group_total','低','AI創新設計兩組全改名(商業視覺/創新數位媒體->智慧廣告/智慧電商),名額22->9;指紋全同,個別對應證據不足'),
('042452','042432','DYU-AI-DESIGN','regroup_group_member','group_total','低','同上重組,個別對應證據不足'),
('042452','042442','DYU-AI-DESIGN','regroup_group_member','group_total','低','同上重組,個別對應證據不足'),
('046312','046312','MERGE-046312','merge_predecessor','group_total','高','都市設計與永續發展學系兩組(16+10)併為一系26,合計相等'),
('046312','046322','MERGE-046312','merge_predecessor','group_total','高','都市設計與永續發展學系兩組(16+10)併為一系26,合計相等'),
('046482','046492','MERGE-046482','merge_predecessor','group_total','高','智慧醫療與永續管理學系兩組(15+17)併為一系34'),
('046482','046502','MERGE-046482','merge_predecessor','group_total','高','智慧醫療與永續管理學系兩組(15+17)併為一系34'),
('050842','050822','USC-FASHION-KH','regroup_group_member','group_total','中','服飾設計與經營學系(高雄)兩組重組為不分組+創意設計組;合計24=24;指紋全同無法區分'),
('050842','050832','USC-FASHION-KH','regroup_group_member','group_total','中','服飾設計與經營學系(高雄)兩組重組為不分組+創意設計組;合計24=24;指紋全同無法區分'),
('050852','050822','USC-FASHION-KH','regroup_group_member','group_total','中','同上重組'),
('050852','050832','USC-FASHION-KH','regroup_group_member','group_total','中','同上重組'),
('051562','051562','MERGE-051562','merge_predecessor','group_total','中','美術+書畫116合併更名美術暨書畫學系(系主任公開說明);甲組二階無素描,同美術藝術創作組+書畫乙組;名額9+3->11'),
('051562','051592','MERGE-051562','merge_predecessor','group_total','中','美術+書畫116合併更名美術暨書畫學系(系主任公開說明);甲組二階無素描,同美術藝術創作組+書畫乙組;名額9+3->11'),
('051572','051572','MERGE-051572','merge_predecessor','group_total','中','同上合併;乙組二階含素描,同美術應用藝術組+書畫甲組;名額3+3->5'),
('051572','051582','MERGE-051572','merge_predecessor','group_total','中','同上合併;乙組二階含素描,同美術應用藝術組+書畫甲組;名額3+3->5'),
('056062','056102','MERGE-056062','merge_predecessor','group_total','高','中國音樂學系撥弦組5+作曲組1併撥弦及作曲組6,合計相等'),
('056062','056062','MERGE-056062','merge_predecessor','group_total','高','中國音樂學系撥弦組5+作曲組1併撥弦及作曲組6,合計相等'),
('056072','056092','MERGE-056072','merge_predecessor','group_total','高','中國音樂學系彈弦組5+聲樂組1併彈弦及聲樂組6,合計相等'),
('056072','056072','MERGE-056072','merge_predecessor','group_total','高','中國音樂學系彈弦組5+聲樂組1併彈弦及聲樂組6,合計相等'),
('056082','056082','MERGE-056082','merge_predecessor','group_total','高','中國音樂學系管樂組5+擊樂組2併管樂及擊樂組6'),
('056082','056132','MERGE-056082','merge_predecessor','group_total','高','中國音樂學系管樂組5+擊樂組2併管樂及擊樂組6'),
('056092','056112','MERGE-056092','merge_predecessor','group_total','高','中國音樂學系擦弦組(一)8+(二)3併擦弦組10'),
('056092','056122','MERGE-056092','merge_predecessor','group_total','高','中國音樂學系擦弦組(一)8+(二)3併擦弦組10'),
('059042','059062','MERGE-059042','merge_predecessor','group_total','中','企業管理學系兩組(創新創業10+文創管理9)併為不分組14'),
('059042','059072','MERGE-059042','merge_predecessor','group_total','中','企業管理學系兩組(創新創業10+文創管理9)併為不分組14'),
('059172','059182','MERGE-059172','merge_predecessor','group_total','中','文學系18+文學系藝文創作組18併文學與創作學系22'),
('059172','059192','MERGE-059172','merge_predecessor','group_total','中','文學系18+文學系藝文創作組18併文學與創作學系22'),
('059322','059352','MERGE-059322','merge_predecessor','group_total','中','音樂跨域設計與藝術管理學程兩組(7+9)併為不分組10'),
('059322','059362','MERGE-059322','merge_predecessor','group_total','中','音樂跨域設計與藝術管理學程兩組(7+9)併為不分組10'),
('079172','079242','MERGE-079172','merge_predecessor','group_total','中','音樂應用學系兩組(跨域5+表演2)併為不分組6'),
('079172','079252','MERGE-079172','merge_predecessor','group_total','中','音樂應用學系兩組(跨域5+表演2)併為不分組6'),
('110092','110102','MERGE-110092','merge_predecessor','group_total','中','資訊傳播學系18+電影與創意媒體學系24併電影與傳播媒體學系41,合計接近'),
('110092','110112','MERGE-110092','merge_predecessor','group_total','中','資訊傳播學系18+電影與創意媒體學系24併電影與傳播媒體學系41,合計接近'),
('130062','130072','MERGE-130062','merge_predecessor','group_total','高','資訊應用學系動畫與視覺特效組12+數位遊戲開發組5併動畫設計與遊戲開發組17,合計相等'),
('130062','130082','MERGE-130062','merge_predecessor','group_total','高','資訊應用學系動畫與視覺特效組12+數位遊戲開發組5併動畫設計與遊戲開發組17,合計相等'),
('134322','134292','MERGE-134322','merge_predecessor','group_total','中','財務金融學系兩組(智能投資28+金融科技28)併為不分組65'),
('134322','134302','MERGE-134322','merge_predecessor','group_total','中','財務金融學系兩組(智能投資28+金融科技28)併為不分組65'),
('151112','151092','NUU-EE-C-PARTIAL','regroup_group_member','none_partial','中','電機工程學系A47+B18->A34+B15+C15;名額重分配拆出C組,單一前身無法歸屬'),
('151112','151102','NUU-EE-C-PARTIAL','regroup_group_member','none_partial','中','電機工程學系A47+B18->A34+B15+C15;名額重分配拆出C組,單一前身無法歸屬')
ON CONFLICT (code_116, code_115) DO NOTHING;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM department_identity_bridge_multi_115_116;
  IF n<>63 THEN RAISE EXCEPTION 'guard multi edges=% expected 63', n; END IF;
  SELECT count(DISTINCT code_116) INTO n FROM department_identity_bridge_multi_115_116;
  IF n<>30 THEN RAISE EXCEPTION 'guard multi code116=% expected 30', n; END IF;
END $$;
CREATE OR REPLACE VIEW v_bridge_multi_group_totals AS
WITH g116 AS (
  SELECT m.group_key, sum(da.quota) AS quota_116_total, count(DISTINCT m.code_116) AS n_116
  FROM (SELECT DISTINCT group_key, code_116 FROM department_identity_bridge_multi_115_116 WHERE comparison_scope='group_total') m
  JOIN department_year_identity i ON i.academic_year=116 AND i.department_code_year=m.code_116
  JOIN department_admissions da ON da.department_id=i.department_id AND da.year=116
  GROUP BY m.group_key
), g115 AS (
  SELECT m.group_key, sum(da.quota) AS quota_115_total, count(DISTINCT m.code_115) AS n_115
  FROM (SELECT DISTINCT group_key, code_115 FROM department_identity_bridge_multi_115_116 WHERE comparison_scope='group_total') m
  JOIN department_year_identity i ON i.academic_year=115 AND i.department_code_year=m.code_115
  JOIN department_admissions da ON da.department_id=i.department_id AND da.year=115
  GROUP BY m.group_key
)
SELECT g116.group_key, g116.n_116, g116.quota_116_total, g115.n_115, g115.quota_115_total
FROM g116 JOIN g115 USING (group_key);
COMMENT ON VIEW v_bridge_multi_group_totals IS 'Group-total quota comparison for merge/regroup clusters only; per-row cross-year comparison remains disabled for these 30 rows.';
-- quota fix (guarded on exact pre-fix values)
DO $$
DECLARE n int;
BEGIN
  WITH fix(code, old_q, new_q) AS (VALUES ('011352',86,23),('013012',60,7),('015012',80,64)),
  upd AS (
    UPDATE department_admissions da
    SET quota=f.new_q, english_listening_requirement=NULL,
        null_reason='detail_suspect_manual_local', quality_status='PARTIAL'
    FROM fix f
    JOIN department_year_identity i ON i.academic_year=116 AND i.department_code_year=f.code
    WHERE da.department_id=i.department_id AND da.year=116
      AND da.quota=f.old_q AND da.english_listening_requirement='頂標'
      AND da.null_reason='quota_index_mismatch'
    RETURNING da.id
  )
  SELECT count(*) INTO n FROM upd;
  IF n<>3 THEN RAISE EXCEPTION 'guard quota update rows=% expected 3', n; END IF;
  WITH del AS (
    DELETE FROM screening_subject_rules r
    USING department_admissions da
    JOIN department_year_identity i ON i.department_id=da.department_id AND i.academic_year=da.year
    WHERE r.admission_id=da.id AND da.year=116
      AND i.department_code_year IN ('011352','013012','015012')
      AND r.subject='英聽' AND r.requirement='頂標' AND r.multiplier=0.5
    RETURNING r.id
  )
  SELECT count(*) INTO n FROM del;
  IF n<>3 THEN RAISE EXCEPTION 'guard ssr delete rows=% expected 3', n; END IF;
END $$;
-- reconciliation (expected: total 50606, listening non-null 27, matched 2117, multi 63)
SELECT sum(quota) AS quota_total_116 FROM department_admissions WHERE year=116;
SELECT count(*) AS english_listening_nonnull_116 FROM department_admissions WHERE year=116 AND english_listening_requirement IS NOT NULL;
SELECT count(matched_code_115) AS bridge_matched FROM department_identity_bridge_115_116;
SELECT * FROM v_bridge_multi_group_totals ORDER BY group_key;
ROLLBACK;
