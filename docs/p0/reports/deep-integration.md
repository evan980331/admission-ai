# 深度盤查整合執行報告（2026-12-31）

前置：殘留五線整合後（116 READY 2,158／PARTIAL 82、review 4,368、
116 quota 總和 50,738）。五線報告 `deep-lane1-sieve.md`、
`deep-lane2-review.md`、`deep-lane3-bridge-quota.md`、
`deep-lane4-quality056.md`、`deep-lane5-detail78.md` + 方法稽核
`deep-method-audit.md`。執行方式：每步先 SELECT/dry-run 驗證，
`scripts/neon_exec.py --batch` 單 transaction 套用 COMMIT 版
（`sql/deep-integration/`，原檔未覆寫）；before/audit 表保留。
使用者要求：AI 目視判斷、程式僅輔助；C 類（program_rule）
不得稱 AI 確認（見 §7 三級揭露）。

## 1. lane1 sieve/code/frag 修正 241 格

- before 驗證：241 格 guard 全吻合（mismatch 0）。
- 套用：audit INSERT 241 + UPDATE **241**（每格 rowCount=1）；
  after 驗證 mismatch 0。sieve 201／code 7／碎片 33。
- dept_code 7 格（198/3281/3287/5720/5726/1201/1344）連動重算
  `dept_name_ref`（115 dept-name-map lookup，**program_rule**，
  audit method=`program_rule_dept_name_map_115` 另記 7 列）：
  ref 非空 9,194 → **9,201**；usable=(dept_name_ocr=ref)，
  其中 3 列 true、4 列 false（OCR 系名與新碼 115 名不一致，
  不猜測改名）。ref 仍為 115 對照名，非歷史正式系名。
- audit 表 `sieve_standard_ocr_deep_lane1_audit` 共 248 列
  （ai_visual_original_crop 208、ai_visual_row_crop 33、
  program_rule 7）。

## 2. lane3 bridge multi + quota 3 列

- dry-run SELECT 全符（merge18/regroup12/insufficient9、
  quota 50,738→模擬 50,606、英聽頂標 3、邊 63）。
- 套用：before 表 bridge 39／da 3／ssr 15；
  `department_identity_bridge_multi_115_116` INSERT **63 邊**
  （30 個 116 碼、23 group_key）、view
  `v_bridge_multi_group_totals` **22 群組**（151112
  none_partial 排除）；`matched_code_115` 維持 NULL，
  matched 總數 2,117 不變，insufficient 9 不入表。
- quota UPDATE **3**（011352 86→23、013012 60→7、
  015012 80→64）、英聽「頂標」→NULL、ssr 英聽規則
  DELETE **3**；116 quota 總和 **50,606**（官方總量閉合）、
  英聽非空 **27**（A11+B15+C1）。三列維持 PARTIAL，
  null_reason=`detail_suspect_manual_local`（detail 指紋
  污染簇未重採，不洗白）。

## 3. lane4 056 修正 33 格 + quality v4 core

- 056 的 33 格與 lane1 碎片 33 格為**同一集合**（id
  4305/4307/4308/4309/6743/6744/6745），已於 §1 以
  ai_visual_row_crop 套用；本步驗證 after 值全符
  （chk 後標×3/mul 9/9/9、電影 mul 3/3 等）、audit 33 格，
  **不重複執行** lane4 draft（guard 已不命中屬預期）。
- quality v4 dry-run：core 狀態變化 0（115 READY 2,206；
  116 READY 2,158／PARTIAL 82）；strict 僅揭露不執行
  （116 READY 0、115 READY 2,137）。
- core 套用：`quality_v4_audit_20261231` INSERT **79**、
  UPDATE **79**（detail 71+7 列 reason token 順序正規化、
  009432 補 `screeningSubjectRules`），**狀態變化 0、
  counts 不變**。preserved fail-closed 生效：
  `detail_suspect_manual_local`（未知 token）3 列與
  detail 群 78 列均保留 PARTIAL，v3 洗白路徑封死；
  v3 SQL 應標 superseded 不再使用。

## 4. lane5 detail78 補採（7 完整 + 7 部分）

- before 驗證：14 列 PARTIAL、子表 0（notices 1）、
  department_code 唯一。before 表 da 14／schedule 14。
- 整合修正兩處（原檔未改，註記於整合版 SQL）：
  (a) DA guard `LIKE 'detail_not_captured%'` 因 quality v4
  token 順序正規化已失效，改 `'%detail_not_captured%'`；
  (b) review VALUES 每 tuple 少一 NULL（11 值/12 欄），
  補 restriction NULL ×7。首跑 batch 因 (b) 整批回滾、
  DB 未變，修正後重跑成功（atomicity 驗證）。
- 套用：INSERT ssr **20**／seq **38**／ssi **14**／
  review **7**／notices **7**；schedule UPDATE **7+7**
  （中山醫/海大完整日期 + 靜宜校級三日期）；DA UPDATE
  **7**（檢定+provenance，null_reason 縮為
  `sourceHtmlSha256,evidenceChain`，**維持 PARTIAL**）。
- 116 PARTIAL 82 組成更新：detail_not_captured **71**
  （含靜宜 7 部分補採）+ sourceHtmlSha256/evidenceChain
  **7** + detail_suspect **3** + secondStage **1**。
  未補採 64 列維持桌面 CDP 待辦。

## 5. lane2 review 結構欄回填（語意變更）

- lane5 先行使 review 4,368 → 4,375（+7 DA、+72 token）；
  整合版 guard/expectation 據此調整（原檔未改）。
  解析前置驗證：token 44,228、DA 4,302 有代碼。
- 套用：before 快照 `review_requirements_before_deep_lane2`
  **4,375** 列；INSERT 展開 **44,228**、DELETE blob
  **4,302**、position 歸位 UPDATE 44,228。
- 結果：**44,301 列**（coded 44,228 + 無代碼 blob 73；
  DA 覆蓋 4,375；115: 22,199/22,161、116: 22,102/22,067）。
  lane2 原範圍口徑 4,368→44,229，差額 = lane5 新增
  7 DA 展開 72 列。required/min/max/description/
  restriction 維持 NULL（0 列有值，不猜值）。
- method=**program_rule**（regex 解析 source_text，C 類），
  category_code 欄位 COMMENT 已明標非 ai_visual 逐列確認。
- 文件/UI 同步：PROJECT_STATUS/README 列數更新；
  app db-adapters 註記更新（category_name 已逐項有值，
  fallback 僅剩 73 無代碼列；與 second_stage「審查資料」
  重複計項風險仍在，UI 需分組/去重，parser
  fromDetail/validation 同步仍待做，見殘留）。

## 6. 全庫對帳（2026-12-31 實測）

| 項目 | 數字 |
|---|---|
| department_admissions | 4,644（115 READY 2,206；116 READY 2,158／PARTIAL 82；111–114 NULL 198） |
| 116 quota 總和／英聽非空 | **50,606**／27 |
| schools／departments／identity | 64／2,284／4,644（115:2,206、116:2,240、111–114:198） |
| bridge | 2,240（matched 2,117；merge18/regroup12/insufficient9/new84）；multi 63 邊/30 碼、group view 22 |
| review_requirements | **44,301**（coded 44,228、uncoded 73、DA 4,375；before 4,375） |
| sieve_standard_ocr | 9,622；dept_name_ref 非空 9,201（usable true 2,220／false 6,981） |
| 子表 | ssi 8,281（+14）、ssr 11,780（+20−3）、seq 23,101（+38）、notices 8,909（+7）、schedule 4,446、apcs 513 |
| quality audit | 79 列、狀態變化 0 |
| first_stage_weight 116 非空 | 0（derived view 另揭露，非官方） |
| detail_not_captured 116 | 71 |

exec logs：`reports/deep-integration-*.log`；
SQL：`sql/deep-integration/00–06*.sql`。

## 7. 方法三級揭露（deep-method-audit 結論入 checkpoint）

**C 類（program_rule）不得稱 AI 確認／AI 盤點完成。**
整合層標籤應以三級揭露取代 `usable_reverified` 式表述：

| 級 | 範圍（格/列數） | 說明 |
|---|---|---|
| **ai_visual** | repairC hash verdict 11,001 格；residual-lane3 修正 207 格（目視池含 group sheets 960 格等）；**deep-lane1 目視 9,691 格**（sieve 5,732/code 3,292/instrument 78/碎片 109/程式層抽樣 480，修正 241 格）；deep-lane4 056 二十列全欄（33 格，與 lane1 碎片重疊）；detail 7 列官方原文 manual-parse；驗收抽樣 repairC 138 列、lane3 64 列 | AI 實際目視原圖裁切/讀官方原文逐格/列定值。各線目視格數**未去重**（056 等重疊），不宣稱 distinct 總數；可確認者：原未驗證池 8,965 格（sieve 5,612+code 3,244+instrument 78+碎片 31）已由 deep-lane1 超集目視全覆蓋，程式層抽樣 480 格推翻 0（殘餘錯誤率 95% 上界 <0.63%） |
| **program_rule** | OCR 程式定值 231,376 格（shape dash 161,862＋程式確認 65,284＋模板 kNN 4,230，deep 前口徑 91.0%）；review 44,228 token regex 解析；identity 116 系名複製 1,112 列；bridge exact 1,957；derived 一階權重 2,154 列公式；quality 狀態 4,446 列規則判定（v4 core）；dept_name_ref 9,201 lookup；APCS 126 列轉錄（B/C）；schools location/type 64 列 | 程式規則/regex/多數決/kNN/公式定值，AI 設計規則+抽樣/彙總驗證。**不得表述為 AI 逐格確認** |
| **unverified** | detail 71 列（64 未採+靜宜 7 僅校級日期）；insufficient bridge 9；quota 3 列 detail 污染簇；116 一階權重官方值全缺；115 APCS 明細假表 63 系；review required/min/max/restriction 與 116 說明段；OCR 程式層未抽樣部分（kNN-agree 約 3,884 格等，僅抽樣驗收）；bridge 中/低信心 62 筆待 MOE ODS | 誠實保留/null，不猜值；桌面補採或官方來源到位後才定版 |

AI 目視格數總計（報告口徑，未去重）：repairC 11,001 +
lane3 目視池（修正 207 格所屬池）+ deep-lane1 **9,691** +
056 二十列 + 驗收抽樣列。deep 前稽核估 OCR AI 目視
13,811 格（5.4%）；deep-lane1 新增目視 9,691 格覆蓋
原未驗證池全量，惟程式定值 231,376 格仍屬 program_rule，
不因抽樣推翻 0 而升級為 ai_visual。

## 8. 殘留

- detail 71 列桌面 CDP 補採（64 全缺 + 靜宜 7 系所分則）；
  7 完整列待桌面補 CAC 原頁 sha 或 quality 規則裁決才升 READY。
- quota 3 列 detail 桌面重採；insufficient 9 + bridge
  中/低信心待 MOE 核定一覽表 ODS。
- 一階權重官方值桌面回填 + strict 標記裁決（strict 現況
  116 READY 0／115 READY 2,137，含 115 APCS 63）。
- review parser（fromDetail blob／validation warn）與 UI
  分組/去重同步；73 無代碼列歸屬；116 說明段補採。
- OCR 程式層（shape 欄位歸屬串列候選、kNN/多數決 hash）
  逐 hash 目視為後續工作，未做不得宣稱已驗。
- 憑證輪替未確認、部署禁令不變（auth 未全驗證不得公開）。
