-- deep-integration fix: review VALUES tuples had 11 values for 12 columns (missing restriction NULL); added NULL x7. Original file unchanged.
-- deep-integration note: DA guard LIKE changed to '%detail_not_captured%' (quality v4 normalized token order; original prefix guard would miss all 7)
-- deep-lane5 detail78 dry-run (2026-12-31) — DO NOT EXECUTE without coordinator review.
-- Scope: 7 rows full official detail (中山醫6 from official university PDF; 021322 from CAC cached official page)
--        + 靜宜7 school-level schedule dates from official common-info PDF (partial only).
-- Third-party data: NONE inserted. Existing index_summary notices/special_requirements preserved.
-- Quality: rows stay PARTIAL; null_reason reduced to 'sourceHtmlSha256,evidenceChain'
--          (no raw HTML sha available from PDF/cache text; coordinator decides READY promotion
--           after desktop CAC capture or quality-v4 rule). 靜宜 rows: null_reason unchanged.
-- Provenance values are explicit; parser_version marks manual official-source parse, not CDP parser.
BEGIN;

-- deep-integration before audit (14 rows: 7 full + 7 partial)
CREATE TABLE IF NOT EXISTS deep_lane5_before_da_20261231 AS
SELECT i.department_code_year AS code, da.* FROM department_admissions da
JOIN departments d ON d.id=da.department_id
JOIN department_year_identity i ON i.department_id=d.id AND i.academic_year=116
WHERE da.year=116 AND i.department_code_year IN ('026272','026282','026292','026302','026312','026322','021322','018382','018392','018402','018412','018422','018432','018442');
CREATE TABLE IF NOT EXISTS deep_lane5_before_schedule_20261231 AS
SELECT i.department_code_year AS code, sch.* FROM admission_schedule sch
JOIN department_admissions da ON da.id=sch.admission_id
JOIN departments d ON d.id=da.department_id
JOIN department_year_identity i ON i.department_id=d.id AND i.academic_year=116
WHERE da.year=116 AND i.department_code_year IN ('026272','026282','026292','026302','026312','026322','021322','018382','018392','018402','018412','018422','018432','018442');

-- ===== before-state =====
SELECT i.department_code_year AS code, da.quality_status, da.null_reason, da.quota
FROM department_admissions da
JOIN departments d ON d.id=da.department_id
JOIN department_year_identity i ON i.department_id=d.id AND i.academic_year=116
WHERE da.year=116 AND i.department_code_year IN ('026272','026282','026292','026302','026312','026322','021322',
 '018382','018392','018402','018412','018422','018432','018442')
ORDER BY code;

-- screening_subject_rules (021322 英文倍率/採計方式官方為 --，null 不補值)
INSERT INTO screening_subject_rules (admission_id, position, subject, requirement, multiplier, score_method, status, source_text)
SELECT a.id, v.position::int, v.subject::text, v.requirement::text, v.multiplier::numeric, v.score_method::text, v.status::text, v.source_text::text
FROM (VALUES
(116,'026','026272',1,'國文','底標',10,'*1.00','active','國文|底標|10|*1.00'),
(116,'026','026272',2,'英文',NULL,NULL,'*1.00','active','英文|||*1.00'),
(116,'026','026272',3,'社會',NULL,3,'*1.00','active','社會||3|*1.00'),
(116,'026','026282',1,'國文',NULL,NULL,'*1.00','active','國文|||*1.00'),
(116,'026','026282',2,'英文',NULL,NULL,'*1.00','active','英文|||*1.00'),
(116,'026','026282',3,'社會','底標',3,'*1.00','active','社會|底標|3|*1.00'),
(116,'026','026292',1,'國文',NULL,NULL,'*1.00','active','國文|||*1.00'),
(116,'026','026292',2,'英文',NULL,NULL,'*1.00','active','英文|||*1.00'),
(116,'026','026292',3,'社會','底標',3,'*1.00','active','社會|底標|3|*1.00'),
(116,'026','026302',1,'國文',NULL,NULL,'*1.00','active','國文|||*1.00'),
(116,'026','026302',2,'英文','後標',5,'*1.50','active','英文|後標|5|*1.50'),
(116,'026','026302',3,'數學A','後標',3,'*1.50','active','數學A|後標|3|*1.50'),
(116,'026','026302',4,'自然',NULL,NULL,'*1.00','active','自然|||*1.00'),
(116,'026','026312',1,'國文',NULL,NULL,'*1.00','active','國文|||*1.00'),
(116,'026','026312',2,'英文','底標',5,'*1.50','active','英文|底標|5|*1.50'),
(116,'026','026312',3,'數學A','後標',5,'*1.50','active','數學A|後標|5|*1.50'),
(116,'026','026312',4,'自然',NULL,NULL,'*1.00','active','自然|||*1.00'),
(116,'026','026322',1,'英文','後標',8,'*1.50','active','英文|後標|8|*1.50'),
(116,'026','026322',2,'數學B','後標',3,'*1.25','active','數學B|後標|3|*1.25'),
(116,'021','021322',1,'英文','均標',NULL,NULL,'active','英文|均標||')
) AS v(year, school_code, department_code, position, subject, requirement, multiplier, score_method, status, source_text)
  JOIN schools s ON s.school_code=v.school_code
  JOIN departments d ON d.school_id=s.id AND d.department_code=v.department_code
  JOIN department_admissions a ON a.department_id=d.id AND a.year=v.year
  JOIN admission_programs ap ON ap.id=a.program_id AND ap.program_type='application'
ON CONFLICT (admission_id, subject) DO NOTHING;

-- screening_sequences
INSERT INTO screening_sequences (admission_id, kind, position, subjects, description, source_text)
SELECT a.id, v.kind::text, v.position::int, v.subjects::text, v.description::text, v.source_text::text
FROM (VALUES
(116,'026','026272','over_quota',1,NULL,'一、學測國文、英文、社會之級分總和','一、學測國文、英文、社會之級分總和'),
(116,'026','026272','tie_break',1,NULL,'一、審查資料','一、審查資料'),
(116,'026','026272','tie_break',2,NULL,'二、面試','二、面試'),
(116,'026','026272','tie_break',3,NULL,'三、學測社會級分','三、學測社會級分'),
(116,'026','026272','tie_break',4,NULL,'四、學測國文級分','四、學測國文級分'),
(116,'026','026282','over_quota',1,NULL,'一、學測國文、英文、社會之級分總和','一、學測國文、英文、社會之級分總和'),
(116,'026','026282','tie_break',1,NULL,'一、面試','一、面試'),
(116,'026','026282','tie_break',2,NULL,'二、學測國文級分','二、學測國文級分'),
(116,'026','026282','tie_break',3,NULL,'三、審查資料','三、審查資料'),
(116,'026','026282','tie_break',4,NULL,'四、學測社會級分','四、學測社會級分'),
(116,'026','026292','over_quota',1,NULL,'一、學測國文、英文、社會之級分總和','一、學測國文、英文、社會之級分總和'),
(116,'026','026292','tie_break',1,NULL,'一、面試','一、面試'),
(116,'026','026292','tie_break',2,NULL,'二、學測國文級分','二、學測國文級分'),
(116,'026','026292','tie_break',3,NULL,'三、審查資料','三、審查資料'),
(116,'026','026292','tie_break',4,NULL,'四、學測社會級分','四、學測社會級分'),
(116,'026','026302','over_quota',1,NULL,'一、學測國文、英文、數學A、自然之級分總和','一、學測國文、英文、數學A、自然之級分總和'),
(116,'026','026302','over_quota',2,NULL,'二、學測數學A級分','二、學測數學A級分'),
(116,'026','026302','over_quota',3,NULL,'三、學測英文級分','三、學測英文級分'),
(116,'026','026302','tie_break',1,NULL,'一、面試','一、面試'),
(116,'026','026302','tie_break',2,NULL,'二、學測英文級分','二、學測英文級分'),
(116,'026','026302','tie_break',3,NULL,'三、學測數學A級分','三、學測數學A級分'),
(116,'026','026302','tie_break',4,NULL,'四、審查資料','四、審查資料'),
(116,'026','026312','over_quota',1,NULL,'一、學測國文、英文、數學A、自然之級分總和','一、學測國文、英文、數學A、自然之級分總和'),
(116,'026','026312','over_quota',2,NULL,'二、學測數學A級分','二、學測數學A級分'),
(116,'026','026312','over_quota',3,NULL,'三、學測英文級分','三、學測英文級分'),
(116,'026','026312','tie_break',1,NULL,'一、面試','一、面試'),
(116,'026','026312','tie_break',2,NULL,'二、學測英文級分','二、學測英文級分'),
(116,'026','026312','tie_break',3,NULL,'三、學測數學A級分','三、學測數學A級分'),
(116,'026','026312','tie_break',4,NULL,'四、審查資料','四、審查資料'),
(116,'026','026322','over_quota',1,NULL,'一、學測英文、數學B之級分總和','一、學測英文、數學B之級分總和'),
(116,'026','026322','over_quota',2,NULL,'二、學測英文級分','二、學測英文級分'),
(116,'026','026322','over_quota',3,NULL,'三、學測數學B級分','三、學測數學B級分'),
(116,'026','026322','tie_break',1,NULL,'一、面試','一、面試'),
(116,'026','026322','tie_break',2,NULL,'二、學測英文級分','二、學測英文級分'),
(116,'026','026322','tie_break',3,NULL,'三、學測數學B級分','三、學測數學B級分'),
(116,'026','026322','tie_break',4,NULL,'四、學科能力測驗成績','四、學科能力測驗成績'),
(116,'021','021322','over_quota',1,NULL,'(無)','(無)'),
(116,'021','021322','tie_break',1,NULL,'一、指定項目甄試成績','一、指定項目甄試成績')
) AS v(year, school_code, department_code, kind, position, subjects, description, source_text)
  JOIN schools s ON s.school_code=v.school_code
  JOIN departments d ON d.school_id=s.id AND d.department_code=v.department_code
  JOIN department_admissions a ON a.department_id=d.id AND a.year=v.year
  JOIN admission_programs ap ON ap.id=a.program_id AND ap.program_type='application'
ON CONFLICT (admission_id, kind, position) DO NOTHING;

-- second_stage_items (學測佔比見報告；first_stage_weight 維持 null，與全116一致)
INSERT INTO second_stage_items (admission_id, position, name, requirement, weight, item_type, description, source_text)
SELECT a.id, v.position::int, v.name::text, v.requirement::text, v.weight::text, v.item_type::text, v.description::text, v.source_text::text
FROM (VALUES
(116,'026','026272',1,'審查資料',NULL,'45%',NULL,NULL,'審查資料||45%'),
(116,'026','026272',2,'面試',NULL,'35%',NULL,NULL,'面試||35%'),
(116,'026','026282',1,'審查資料',NULL,'35%',NULL,NULL,'審查資料||35%'),
(116,'026','026282',2,'面試',NULL,'45%',NULL,NULL,'面試||45%'),
(116,'026','026292',1,'審查資料',NULL,'35%',NULL,NULL,'審查資料||35%'),
(116,'026','026292',2,'面試',NULL,'45%',NULL,NULL,'面試||45%'),
(116,'026','026302',1,'審查資料',NULL,'40%',NULL,NULL,'審查資料||40%'),
(116,'026','026302',2,'面試',NULL,'40%',NULL,NULL,'面試||40%'),
(116,'026','026312',1,'審查資料',NULL,'40%',NULL,NULL,'審查資料||40%'),
(116,'026','026312',2,'面試',NULL,'40%',NULL,NULL,'面試||40%'),
(116,'026','026322',1,'審查資料',NULL,'30%',NULL,NULL,'審查資料||30%'),
(116,'026','026322',2,'面試',NULL,'40%',NULL,NULL,'面試||40%'),
(116,'021','021322',1,'審查資料',NULL,'70%',NULL,NULL,'審查資料||70%'),
(116,'021','021322',2,'面試',NULL,'30%',NULL,NULL,'面試||30%')
) AS v(year, school_code, department_code, position, name, requirement, weight, item_type, description, source_text)
  JOIN schools s ON s.school_code=v.school_code
  JOIN departments d ON d.school_id=s.id AND d.department_code=v.department_code
  JOIN department_admissions a ON a.department_id=d.id AND a.year=v.year
  JOIN admission_programs ap ON ap.id=a.program_id AND ap.program_type='application'
ON CONFLICT (admission_id, position) DO NOTHING;

-- review_requirements (structural fields null, same as existing READY rows)
INSERT INTO review_requirements (admission_id, position, category_code, category_name, required, minimum_count, maximum_count, description, restriction, source_text)
SELECT a.id, v.position::int, v.category_code::text, v.category_name::text, v.required::text, v.minimum_count::int, v.maximum_count::int, v.description::text, v.restriction::text, v.source_text::text
FROM (VALUES
(116,'026','026272',1,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'修課紀錄(A)、課程學習成果(B)、多元表現(F、G、H、M、N)、學習歷程自述(O、P)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。'),
(116,'026','026282',1,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'修課紀錄(A)、課程學習成果(B、E)、多元表現(F、G、H、I、N)、學習歷程自述(O、P、Q)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。'),
(116,'026','026292',1,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'修課紀錄(A)、課程學習成果(B、E)、多元表現(F、G、H、I、N)、學習歷程自述(O、P、Q)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。'),
(116,'026','026302',1,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'修課紀錄(A)、課程學習成果(B)、多元表現(G、J、L、M、N)、學習歷程自述(P、Q)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。'),
(116,'026','026312',1,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'修課紀錄(A)、課程學習成果(B)、多元表現(G、J、L、M、N)、學習歷程自述(P、Q)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。'),
(116,'026','026322',1,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'修課紀錄(A)、課程學習成果(B)、多元表現(F、G、H、I、N)、學習歷程自述(O、P、Q)、其他(R.其他有利審查資料)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。'),
(116,'021','021322',1,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'修課紀錄(A)、課程學習成果(B、C、E)、多元表現(G、J、L、N)、學習歷程自述(O、P、Q)、其他(R.體驗學習報告書)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。')
) AS v(year, school_code, department_code, position, category_code, category_name, required, minimum_count, maximum_count, description, restriction, source_text)
  JOIN schools s ON s.school_code=v.school_code
  JOIN departments d ON d.school_id=s.id AND d.department_code=v.department_code
  JOIN department_admissions a ON a.department_id=d.id AND a.year=v.year
  JOIN admission_programs ap ON ap.id=a.program_id AND ap.program_type='application'
ON CONFLICT (admission_id, position) DO NOTHING;

-- admission_notices position=2 review_items (position=1 index_summary preserved)
INSERT INTO admission_notices (admission_id, position, type, text, source_text)
SELECT a.id, v.position::int, v.type::text, v.text::text, v.source_text::text
FROM (VALUES
(116,'026','026272',2,'review_items','修課紀錄(A)、課程學習成果(B)、多元表現(F、G、H、M、N)、學習歷程自述(O、P)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。','修課紀錄(A)、課程學習成果(B)、多元表現(F、G、H、M、N)、學習歷程自述(O、P)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。'),
(116,'026','026282',2,'review_items','修課紀錄(A)、課程學習成果(B、E)、多元表現(F、G、H、I、N)、學習歷程自述(O、P、Q)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。','修課紀錄(A)、課程學習成果(B、E)、多元表現(F、G、H、I、N)、學習歷程自述(O、P、Q)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。'),
(116,'026','026292',2,'review_items','修課紀錄(A)、課程學習成果(B、E)、多元表現(F、G、H、I、N)、學習歷程自述(O、P、Q)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。','修課紀錄(A)、課程學習成果(B、E)、多元表現(F、G、H、I、N)、學習歷程自述(O、P、Q)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。'),
(116,'026','026302',2,'review_items','修課紀錄(A)、課程學習成果(B)、多元表現(G、J、L、M、N)、學習歷程自述(P、Q)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。','修課紀錄(A)、課程學習成果(B)、多元表現(G、J、L、M、N)、學習歷程自述(P、Q)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。'),
(116,'026','026312',2,'review_items','修課紀錄(A)、課程學習成果(B)、多元表現(G、J、L、M、N)、學習歷程自述(P、Q)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。','修課紀錄(A)、課程學習成果(B)、多元表現(G、J、L、M、N)、學習歷程自述(P、Q)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。'),
(116,'026','026322',2,'review_items','修課紀錄(A)、課程學習成果(B)、多元表現(F、G、H、I、N)、學習歷程自述(O、P、Q)、其他(R.其他有利審查資料)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。','修課紀錄(A)、課程學習成果(B)、多元表現(F、G、H、I、N)、學習歷程自述(O、P、Q)、其他(R.其他有利審查資料)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。'),
(116,'021','021322',2,'review_items','修課紀錄(A)、課程學習成果(B、C、E)、多元表現(G、J、L、N)、學習歷程自述(O、P、Q)、其他(R.體驗學習報告書)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。','修課紀錄(A)、課程學習成果(B、C、E)、多元表現(G、J、L、N)、學習歷程自述(O、P、Q)、其他(R.體驗學習報告書)
※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表(第21頁)。')
) AS v(year, school_code, department_code, position, type, text, source_text)
  JOIN schools s ON s.school_code=v.school_code
  JOIN departments d ON d.school_id=s.id AND d.department_code=v.department_code
  JOIN department_admissions a ON a.department_id=d.id AND a.year=v.year
  JOIN admission_programs ap ON ap.id=a.program_id AND ap.program_type='application'
ON CONFLICT (admission_id, position) DO NOTHING;

-- admission_schedule UPDATE only-null (fee already present and matches official; not overwritten)
UPDATE admission_schedule sch SET
  notification_date=COALESCE(sch.notification_date, v.notif::date),
  notification_source=COALESCE(sch.notification_source, v.src),
  material_deadline=COALESCE(sch.material_deadline, v.mat::date),
  material_deadline_source=COALESCE(sch.material_deadline_source, v.src),
  second_stage_date=COALESCE(sch.second_stage_date, v.ssd::date),
  second_stage_date_source=COALESCE(sch.second_stage_date_source, v.src),
  result_date=COALESCE(sch.result_date, v.res::date),
  result_date_source=COALESCE(sch.result_date_source, v.src),
  recheck_deadline=COALESCE(sch.recheck_deadline, v.rec::date),
  recheck_deadline_source=COALESCE(sch.recheck_deadline_source, v.src)
FROM (VALUES
('026272','2027-03-31','2027-05-04','2027-05-15','2027-05-27','2027-05-28','https://oaa.csmu.edu.tw/var/file/19/1019/img/2149/253987425.pdf L3125-L3242 ;甄試日期 116.5.15至116.5.16'),
('026282','2027-03-31','2027-05-04','2027-05-15','2027-05-27','2027-05-28','https://oaa.csmu.edu.tw/var/file/19/1019/img/2149/253987425.pdf L3245-L3356 ;甄試日期 116.5.15至116.5.16'),
('026292','2027-03-31','2027-05-04','2027-05-16','2027-05-27','2027-05-28','https://oaa.csmu.edu.tw/var/file/19/1019/img/2149/253987425.pdf L3359-L3467 ;甄試日期 116.5.16'),
('026302','2027-03-31','2027-05-04','2027-05-15','2027-05-27','2027-05-28','https://oaa.csmu.edu.tw/var/file/19/1019/img/2149/253987425.pdf L3470-L3578 ;甄試日期 116.5.15'),
('026312','2027-03-31','2027-05-04','2027-05-16','2027-05-27','2027-05-28','https://oaa.csmu.edu.tw/var/file/19/1019/img/2149/253987425.pdf L3581-L3688 ;甄試日期 116.5.16'),
('026322','2027-03-31','2027-05-04','2027-05-15','2027-05-27','2027-05-28','https://oaa.csmu.edu.tw/var/file/19/1019/img/2149/253987425.pdf L3691-L3813 ;甄試日期 116.5.15至116.5.16'),
('021322','2027-03-30','2027-05-04','2027-05-17','2027-05-27','2027-05-28','https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html/116_021322.htm?v=1.0 ;甄試日期 116.5.17至116.5.18')
) AS v(code, notif, mat, ssd, res, rec, src)
JOIN departments d ON d.department_code=v.code
JOIN department_admissions a ON a.department_id=d.id AND a.year=116
JOIN admission_programs ap ON ap.id=a.program_id AND ap.program_type='application'
WHERE sch.admission_id=a.id;

-- 靜宜7 校級日期 (official common-info; recheck/ssd-per-dept NOT filled; quality unchanged)
UPDATE admission_schedule sch SET
  notification_date=COALESCE(sch.notification_date, v.notif::date),
  notification_source=COALESCE(sch.notification_source, v.src),
  material_deadline=COALESCE(sch.material_deadline, v.mat::date),
  material_deadline_source=COALESCE(sch.material_deadline_source, v.src),
  result_date=COALESCE(sch.result_date, v.res::date),
  result_date_source=COALESCE(sch.result_date_source, v.src)
FROM (VALUES
('018382','2027-03-30','2027-05-05','2027-05-28','http://adms.pu.edu.tw/var/file/123/1123/img/687/752176059.pdf common-info only: 通知116/3/30,上傳截止116/5/5,放榜116/5/28;面試116/5/21-22校級,未寫入青年組ssd'),
('018392','2027-03-30','2027-05-05','2027-05-28','http://adms.pu.edu.tw/var/file/123/1123/img/687/752176059.pdf common-info only: 通知116/3/30,上傳截止116/5/5,放榜116/5/28;面試116/5/21-22校級,未寫入青年組ssd'),
('018402','2027-03-30','2027-05-05','2027-05-28','http://adms.pu.edu.tw/var/file/123/1123/img/687/752176059.pdf common-info only: 通知116/3/30,上傳截止116/5/5,放榜116/5/28;面試116/5/21-22校級,未寫入青年組ssd'),
('018412','2027-03-30','2027-05-05','2027-05-28','http://adms.pu.edu.tw/var/file/123/1123/img/687/752176059.pdf common-info only: 通知116/3/30,上傳截止116/5/5,放榜116/5/28;面試116/5/21-22校級,未寫入青年組ssd'),
('018422','2027-03-30','2027-05-05','2027-05-28','http://adms.pu.edu.tw/var/file/123/1123/img/687/752176059.pdf common-info only: 通知116/3/30,上傳截止116/5/5,放榜116/5/28;面試116/5/21-22校級,未寫入青年組ssd'),
('018432','2027-03-30','2027-05-05','2027-05-28','http://adms.pu.edu.tw/var/file/123/1123/img/687/752176059.pdf common-info only: 通知116/3/30,上傳截止116/5/5,放榜116/5/28;面試116/5/21-22校級,未寫入青年組ssd'),
('018442','2027-03-30','2027-05-05','2027-05-28','http://adms.pu.edu.tw/var/file/123/1123/img/687/752176059.pdf common-info only: 通知116/3/30,上傳截止116/5/5,放榜116/5/28;面試116/5/21-22校級,未寫入青年組ssd')
) AS v(code, notif, mat, res, src)
JOIN departments d ON d.department_code=v.code
JOIN department_admissions a ON a.department_id=d.id AND a.year=116
JOIN admission_programs ap ON ap.id=a.program_id AND ap.program_type='application'
WHERE sch.admission_id=a.id;

-- 026272 requirement+provenance (source_url kept as CAC detail URL; official source in evidence_locator)
UPDATE department_admissions a SET chinese_requirement=COALESCE(chinese_requirement,'底標'),
  parser_version='deep-lane5-manual-parse-v1',
  extraction_method='official-university-pdf-manual-parse',
  evidence_locator='csmu-pdf:L3125-L3242; report:reports/deep-lane5-detail78.md ; source=https://oaa.csmu.edu.tw/var/file/19/1019/img/2149/253987425.pdf',
  acquisition_method='web_text_fetch',
  source_captured_at='2026-12-31T00:00:00+08:00'::timestamptz,
  null_reason='sourceHtmlSha256,evidenceChain'
FROM departments d
JOIN admission_programs ap ON ap.program_type='application'
WHERE a.department_id=d.id AND a.program_id=ap.id AND a.year=116
  AND d.department_code='026272'
  AND a.quality_status='PARTIAL' AND a.null_reason LIKE '%detail_not_captured%';

-- 026282 requirement+provenance (source_url kept as CAC detail URL; official source in evidence_locator)
UPDATE department_admissions a SET social_requirement=COALESCE(social_requirement,'底標'),
  parser_version='deep-lane5-manual-parse-v1',
  extraction_method='official-university-pdf-manual-parse',
  evidence_locator='csmu-pdf:L3245-L3356; report:reports/deep-lane5-detail78.md ; source=https://oaa.csmu.edu.tw/var/file/19/1019/img/2149/253987425.pdf',
  acquisition_method='web_text_fetch',
  source_captured_at='2026-12-31T00:00:00+08:00'::timestamptz,
  null_reason='sourceHtmlSha256,evidenceChain'
FROM departments d
JOIN admission_programs ap ON ap.program_type='application'
WHERE a.department_id=d.id AND a.program_id=ap.id AND a.year=116
  AND d.department_code='026282'
  AND a.quality_status='PARTIAL' AND a.null_reason LIKE '%detail_not_captured%';

-- 026292 requirement+provenance (source_url kept as CAC detail URL; official source in evidence_locator)
UPDATE department_admissions a SET social_requirement=COALESCE(social_requirement,'底標'),
  parser_version='deep-lane5-manual-parse-v1',
  extraction_method='official-university-pdf-manual-parse',
  evidence_locator='csmu-pdf:L3359-L3467; report:reports/deep-lane5-detail78.md ; source=https://oaa.csmu.edu.tw/var/file/19/1019/img/2149/253987425.pdf',
  acquisition_method='web_text_fetch',
  source_captured_at='2026-12-31T00:00:00+08:00'::timestamptz,
  null_reason='sourceHtmlSha256,evidenceChain'
FROM departments d
JOIN admission_programs ap ON ap.program_type='application'
WHERE a.department_id=d.id AND a.program_id=ap.id AND a.year=116
  AND d.department_code='026292'
  AND a.quality_status='PARTIAL' AND a.null_reason LIKE '%detail_not_captured%';

-- 026302 requirement+provenance (source_url kept as CAC detail URL; official source in evidence_locator)
UPDATE department_admissions a SET english_requirement=COALESCE(english_requirement,'後標'), math_a_requirement=COALESCE(math_a_requirement,'後標'),
  parser_version='deep-lane5-manual-parse-v1',
  extraction_method='official-university-pdf-manual-parse',
  evidence_locator='csmu-pdf:L3470-L3578; report:reports/deep-lane5-detail78.md ; source=https://oaa.csmu.edu.tw/var/file/19/1019/img/2149/253987425.pdf',
  acquisition_method='web_text_fetch',
  source_captured_at='2026-12-31T00:00:00+08:00'::timestamptz,
  null_reason='sourceHtmlSha256,evidenceChain'
FROM departments d
JOIN admission_programs ap ON ap.program_type='application'
WHERE a.department_id=d.id AND a.program_id=ap.id AND a.year=116
  AND d.department_code='026302'
  AND a.quality_status='PARTIAL' AND a.null_reason LIKE '%detail_not_captured%';

-- 026312 requirement+provenance (source_url kept as CAC detail URL; official source in evidence_locator)
UPDATE department_admissions a SET english_requirement=COALESCE(english_requirement,'底標'), math_a_requirement=COALESCE(math_a_requirement,'後標'),
  parser_version='deep-lane5-manual-parse-v1',
  extraction_method='official-university-pdf-manual-parse',
  evidence_locator='csmu-pdf:L3581-L3688; report:reports/deep-lane5-detail78.md ; source=https://oaa.csmu.edu.tw/var/file/19/1019/img/2149/253987425.pdf',
  acquisition_method='web_text_fetch',
  source_captured_at='2026-12-31T00:00:00+08:00'::timestamptz,
  null_reason='sourceHtmlSha256,evidenceChain'
FROM departments d
JOIN admission_programs ap ON ap.program_type='application'
WHERE a.department_id=d.id AND a.program_id=ap.id AND a.year=116
  AND d.department_code='026312'
  AND a.quality_status='PARTIAL' AND a.null_reason LIKE '%detail_not_captured%';

-- 026322 requirement+provenance (source_url kept as CAC detail URL; official source in evidence_locator)
UPDATE department_admissions a SET english_requirement=COALESCE(english_requirement,'後標'), math_b_requirement=COALESCE(math_b_requirement,'後標'),
  parser_version='deep-lane5-manual-parse-v1',
  extraction_method='official-university-pdf-manual-parse',
  evidence_locator='csmu-pdf:L3691-L3813; report:reports/deep-lane5-detail78.md ; source=https://oaa.csmu.edu.tw/var/file/19/1019/img/2149/253987425.pdf',
  acquisition_method='web_text_fetch',
  source_captured_at='2026-12-31T00:00:00+08:00'::timestamptz,
  null_reason='sourceHtmlSha256,evidenceChain'
FROM departments d
JOIN admission_programs ap ON ap.program_type='application'
WHERE a.department_id=d.id AND a.program_id=ap.id AND a.year=116
  AND d.department_code='026322'
  AND a.quality_status='PARTIAL' AND a.null_reason LIKE '%detail_not_captured%';

-- 021322 requirement+provenance (source_url kept as CAC detail URL; official source in evidence_locator)
UPDATE department_admissions a SET english_requirement=COALESCE(english_requirement,'均標'),
  parser_version='deep-lane5-manual-parse-v1',
  extraction_method='official-cac-cached-page-manual-parse',
  evidence_locator='cac-cache:116_021322.htm crawled 2026-12-05; report:reports/deep-lane5-detail78.md ; source=https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html/116_021322.htm?v=1.0',
  acquisition_method='web_cache_text_fetch',
  source_captured_at='2026-12-31T00:00:00+08:00'::timestamptz,
  null_reason='sourceHtmlSha256,evidenceChain'
FROM departments d
JOIN admission_programs ap ON ap.program_type='application'
WHERE a.department_id=d.id AND a.program_id=ap.id AND a.year=116
  AND d.department_code='021322'
  AND a.quality_status='PARTIAL' AND a.null_reason LIKE '%detail_not_captured%';

-- ===== verification (expect: 7 rows child counts >0; weights incl. GSAT sum 100 per report) =====
SELECT i.department_code_year AS code, da.quality_status, da.null_reason,
  da.chinese_requirement AS zh, da.english_requirement AS en, da.math_a_requirement AS ma,
  da.math_b_requirement AS mb, da.social_requirement AS so, da.science_requirement AS sc,
  (SELECT count(*) FROM screening_subject_rules t WHERE t.admission_id=da.id) AS ssr,
  (SELECT count(*) FROM screening_sequences t WHERE t.admission_id=da.id) AS seq,
  (SELECT count(*) FROM second_stage_items t WHERE t.admission_id=da.id) AS ssi,
  (SELECT count(*) FROM review_requirements t WHERE t.admission_id=da.id) AS rev,
  (SELECT count(*) FROM admission_notices t WHERE t.admission_id=da.id) AS notices,
  sch.notification_date, sch.material_deadline, sch.second_stage_date, sch.result_date, sch.recheck_deadline
FROM department_admissions da
JOIN departments d ON d.id=da.department_id
JOIN department_year_identity i ON i.department_id=d.id AND i.academic_year=116
LEFT JOIN admission_schedule sch ON sch.admission_id=da.id
WHERE da.year=116 AND i.department_code_year IN ('026272','026282','026292','026302','026312','026322','021322',
 '018382','018392','018402','018412','018422','018432','018442')
ORDER BY code;
SELECT quality_status, null_reason, count(*) AS n FROM department_admissions
WHERE year=116 GROUP BY 1,2 ORDER BY n DESC;

COMMIT;
