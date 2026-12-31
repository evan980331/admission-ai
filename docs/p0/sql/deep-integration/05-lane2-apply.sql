-- deep-integration: lane5 executed first (+7 review blob rows, +72 tokens); guard/expectations adjusted 4368->4375, 44229->44301. Original file unchanged.
-- deep-lane2: review_requirements 結構欄回填（category_code/category_name）
-- 狀態：草案，未執行。預設 ROLLBACK（dry-run diff）；coordinator 核准後
--       將最後 ROLLBACK 改 COMMIT 才寫入。執行前先建 backup branch。
--
-- Provenance（官方優先）：
--   1. 每列代碼來自 DB 既有 source_text，即甄選會校系分則「審查資料項目」
--      原文；逐列官方 URL 在 department_admissions.source_url
--      （cac.edu.tw apply115/apply116 分則頁），本表無 source_url 欄，
--      以 admission_id join 回溯，不另造 URL。
--   2. A-Q 代碼名稱：115 學年度大學申請入學招生簡章「貳、分則 乙、
--      審查資料項目內容對照表」（官方簡章，學校轉載件：
--      https://www.ksvs.khc.edu.tw/var/file/4/1004/img/2/653313300.pdf ）。
--      116 對照表未取得官方 PDF；第三方整理與 115 逐項一致、且 116
--      source_text 自引「乙、審查資料項目內容對照表（第21頁）」，
--      僅作交叉驗證。R/S/T 名稱取分則原文 token（校系自訂）。
--   3. required/minimum_count/maximum_count/restriction/description
--      不回填（理由見 reports/deep-lane2-review.md §4），維持 NULL，
--      null 不補 0、不猜值。research_only 資料未使用。
--
-- 語意變更（須 coordinator 裁決）：1 列/DA 原文 blob -> 1 列/審查項目
--   （position 依原文順序）。預期 4,368 -> 44,229 列
--   （44,156 代碼列 + 73 無代碼列原樣保留）。source_text 全文複製到
--   每列保留 provenance；無 FK 指向本表 id（已查 pg_constraint）。
--   app 影響：evidence adapter 改為逐項（預期效果）、詳情頁列數增加、
--   文件列數與 fromDetail parser 須同步（見報告 §6）。

BEGIN;

-- 守衛：狀態與盤查時一致才繼續，否則整批 abort（fail-closed）
DO $$
BEGIN
  IF (SELECT count(*) FROM review_requirements) <> 4375 THEN
    RAISE EXCEPTION 'guard: row count <> 4375 (4368 + lane5 7 full-detail rows)';
  END IF;
  IF EXISTS (SELECT 1 FROM review_requirements
             WHERE category_code IS NOT NULL OR position <> 1) THEN
    RAISE EXCEPTION 'guard: already backfilled or unexpected shape';
  END IF;
END $$;

-- before 快照（dry-run 時隨 ROLLBACK 消失；正式執行保留供回滾比對）
CREATE TABLE review_requirements_before_deep_lane2 AS
SELECT * FROM review_requirements;

-- 解析：head = 第一行、※ 之前；A-Q 組 [^)]*；其他組貪婪到行尾 )
-- （R/S/T 名稱含巢狀括號，如 S.自傳（學生自述），不可用 [^)]*，
--  否則漏後續 S/T token——實測漏 23 列）
WITH base AS (
  SELECT rr.admission_id, rr.source_text,
         split_part(split_part(rr.source_text, E'\n', 1), '※', 1) AS head
  FROM review_requirements rr
),
grp AS (
  SELECT b.admission_id, b.source_text, m[1] AS grp_name, m[2] AS inside,
         CASE m[1] WHEN '修課紀錄' THEN 1 WHEN '課程學習成果' THEN 2
                   WHEN '多元表現' THEN 3 ELSE 4 END AS grp_ord
  FROM base b,
       LATERAL regexp_matches(b.head,
         '(修課紀錄|課程學習成果|多元表現|學習歷程自述)\(([^)]*)\)', 'g') m
  UNION ALL
  SELECT b.admission_id, b.source_text, '其他',
         (regexp_match(b.head, '其他\((.*)\)\s*$'))[1], 5
  FROM base b WHERE b.head ~ '其他\(.*\)\s*$'
),
tok AS (
  SELECT g.admission_id, g.source_text, g.grp_name,
         trim(t) AS token,
         row_number() OVER (PARTITION BY g.admission_id
                            ORDER BY g.grp_ord, ord) AS pos
  FROM grp g,
       LATERAL unnest(string_to_array(g.inside, '、'))
         WITH ORDINALITY AS u(t, ord)
),
parsed AS (
  SELECT admission_id, source_text, pos,
         left(token, 1) AS code,
         CASE left(token, 1)
           WHEN 'A' THEN '修課紀錄'
           WHEN 'B' THEN '書面報告'
           WHEN 'C' THEN '實作作品'
           WHEN 'D' THEN '自然科學領域探究與實作成果，或特殊類型班級之相關課程學習成果'
           WHEN 'E' THEN '社會領域探究活動成果，或特殊類型班級之相關課程學習成果'
           WHEN 'F' THEN '高中自主學習計畫與成果'
           WHEN 'G' THEN '社團活動經驗'
           WHEN 'H' THEN '擔任幹部經驗'
           WHEN 'I' THEN '服務學習經驗'
           WHEN 'J' THEN '競賽表現'
           WHEN 'K' THEN '非修課紀錄之成果作品'
           WHEN 'L' THEN '檢定證照'
           WHEN 'M' THEN '特殊優良表現證明'
           WHEN 'N' THEN '多元表現綜整心得'
           WHEN 'O' THEN '高中學習歷程反思'
           WHEN 'P' THEN '就讀動機'
           WHEN 'Q' THEN '未來學習計畫與生涯規劃'
           ELSE substring(token FROM 3)  -- R/S/T：分則自訂名（原文）
         END AS name
  FROM tok
  WHERE token ~ '^[A-Q]$' OR token ~ '^[R-T]\..+'
)
INSERT INTO review_requirements
  (admission_id, position, category_code, category_name,
   required, minimum_count, maximum_count, description, restriction,
   source_text)
SELECT admission_id, pos + 100, code, name,
       NULL, NULL, NULL, NULL, NULL, source_text
FROM parsed;

-- 刪除已展開 DA 的原 blob 列（無代碼 73 列不動，維持 position=1 blob）
DELETE FROM review_requirements r
WHERE r.position = 1
  AND EXISTS (SELECT 1 FROM review_requirements x
              WHERE x.admission_id = r.admission_id AND x.position > 100);

UPDATE review_requirements SET position = position - 100
WHERE position > 100;

-- provenance 註記（欄位級）
COMMENT ON COLUMN review_requirements.category_code IS
  'A-T 代碼，解析自甄選會分則原文 source_text（逐列 URL 見 department_admissions.source_url）；deep-lane2 2026-12-31；method=program_rule (regex parse, C類) NOT ai_visual per-row confirmation';
COMMENT ON COLUMN review_requirements.category_name IS
  'A-Q 依簡章分則乙、審查資料項目內容對照表；R/S/T 為分則自訂名（原文）';
COMMENT ON COLUMN review_requirements.required IS
  'NULL=分則未逐項標必備/選備（116 說明段未採集），不推論';
COMMENT ON COLUMN review_requirements.minimum_count IS
  'NULL=無逐項件數下限；大項上限（課程成果3件/多元10件）非逐代碼值，不填';
COMMENT ON COLUMN review_requirements.maximum_count IS
  'NULL=無逐項件數上限，理由同 minimum_count';

-- dry-run diff / 驗收查詢（COMMIT 前後皆可跑）
SELECT count(*) AS total_rows,
       count(category_code) AS coded_rows,
       count(DISTINCT admission_id) AS da_covered
FROM review_requirements;
-- 預期（deep-integration, lane5 先行 +7 DA/+72 token）：44301 / 44228 / 4375；lane2 原範圍 44229/44156/4368
SELECT da.year, count(*) AS rows, count(rr.category_code) AS coded
FROM review_requirements rr
JOIN department_admissions da ON da.id = rr.admission_id
GROUP BY da.year ORDER BY da.year;
-- 預期：115 = 22199/22161；116 = 22102/22067（差額為無代碼 blob 38/35）
SELECT category_code, count(*) AS n FROM review_requirements
WHERE category_code IS NOT NULL GROUP BY 1 ORDER BY 1;

-- 選配（預設不執行，coordinator 裁決）：description 填 115 說明段
-- （2,168 DA；116 說明段 DB 全缺，維持 NULL）。注意 evidence adapter
-- 以 description ?? source_text 為 requirementText，填後逐項列共用
-- 同一 DA 說明段；不填則 fallback 全文 source_text，兩者皆可用。
-- UPDATE review_requirements rr
-- SET description = substring(rr.source_text FROM '說明：(.*)$')
-- FROM department_admissions da
-- WHERE da.id = rr.admission_id AND da.year = 115
--   AND rr.category_code IS NOT NULL
--   AND rr.source_text LIKE '%說明：%';

COMMIT;
