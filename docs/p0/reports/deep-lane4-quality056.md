# 深度盤查線4：quality v4 防洗白 + 056 校 20 列複核（2026-12-31）

狀態：**dry-run 完成，未寫 DB**（僅 SELECT，經 `scripts/neon_exec.py`；apply 與
056 修正皆為 gated 草案、預設 ROLLBACK、未執行）。產物：
`sql/deep-lane4-quality-v4-dryrun.sql`（4 SELECT，已實跑）、
`sql/deep-lane4-quality-v4-apply-draft.sql`（未執行）、
`sql/deep-lane4-056-corrections-draft.sql`（未執行）、
證據裁切 `reports/deep-lane4-evidence/056_{111,112,113,114}_{L,R}.png`。
三支 SQL pglast 解析全 PASS（4/7/8 statements）。

## 結論先行

1. **v3 現在重跑會洗白**：實跑 v3 dry-run，116 quota_index_mismatch 3 列
   （011352/013012/015012）PARTIAL→READY（v3 preserved 清單不含此 token，
   且 quota 非 null 就被當完整），apcs gate 亦已失效（marker 0 ≠ 63）。
   v4 core 規則下此 3 列保留 PARTIAL，狀態變化 0。
2. **v4 分兩 scope、同一套 token 計算**：core = 現行 READY 口徑 +
   fail-closed preserved 規則（與現況 116 READY 2,158/PARTIAL 82、
   115 READY 2,206 完全一致，僅 1 列 reason 補 token）；strict = core +
   一階權重官方完整性 + APCS 明細可用性（116 READY **0**/PARTIAL 2,240；
   115 READY **2,137**/PARTIAL 69）。strict 執行使 READY-only API 116 全滅，
   屬裁決事項，本線不執行、不預設。
3. **056 校 general 20 列目視定版**：13 列全對、7 列錯、共 **33 格**待修正
   （chk 13 格、mul 20 格；quota/sieve/tiebreak/gender/code/系名 20/20 全對）。
   錯誤集中 112/113 年幾何串列；7 列錯列中 5 列 review_status=accepted，
   再次證明 accepted ≠ 正確。修正草案已備 before-guard，未執行。

## 1. quality v4 規則

### 1.1 Token 三分類（防洗白核心）

| 分類 | Token | 清除條件 |
|---|---|---|
| 不可自動清除（preserved，fail-closed） | `identity_mismatch`、`quota_index_mismatch`、**任何未知 token** | 只能由裁決更新（官方證據確認後）移除；recompute 永遠保留。DB 內部檢查（quota 非 null、系名存在）不構成清除證據 |
| 條件清除（缺口可量測才保留） | `detail_not_captured`/`techScreening`/`admissionScheduleDates`/`quotaIndexSummaryUnverified` | detail 完整：sha+parser+二階+審查+序列+evidence 全有 |
| 〃 | `apcsRequirementsMissing`/`apcsRequirements` | **僅** 116 官方 APCS 列存在（`apcs_detail_status='available_official_116_table'`）；115 假表 387 列永遠不清 token |
| 〃 | `subjectRequirements`/`screeningSubjectRules` | 有 screening_subject_rules，或純術科豁免（tech items+二階+學測檢定全 null，D1 口徑） |
| 〃 | `secondStageRowCountDrift` | 無 position≥9000 測試列 |
| 〃 | `firstStageWeightMissing`/`firstStageWeightSourceBlankUnverified` | 官方 `first_stage_weight` 非 null；**derived view 永遠不清**，null 永不補 0，explicit `0%` 通過 |
| 直接計算 | `quota`/`sourceUrl`/`sourceHtmlSha256`/`parserVersion`/`secondStageItems`/`reviewRequirements`/`screeningSequences`/`evidenceChain`/`screeningSubjectRules`/`identityMissing` | 逐列查欄位/子表/identity 列（identity 須有列+逐年系名+逐年代碼） |

判定必查四項落點：APCS 查 flag view 的 `apcs_detail_status`（不用
`has_apcs_requirement` 布林——實測它因 `null_reason IS NULL` 呈三值：
READY 列為 NULL、detail 列為 false，語意不可靠，v4 已避開，建議日後修 view
以 coalesce 定義）；detail 查 sha/parser+四子表；一階權重查官方欄
（空白型以 derived view 的 `source_blank_unverified_not_zero` 分流 token，
不寫值）；identity 查 identity 列 + preserved `identity_mismatch`
（現況 0 列，但規則先行，防 repairA 型標記被未來 recompute 洗掉）。

`identity_confidence` NULL（115 全 2,206 列；116 全 85）只作 warning 計數、
不擋 READY：它是 provenance 完整度問題，與系名對照正確性不同層；
若裁決要擋，115 READY 將歸零，須另行明示。

### 1.2 Dry-run 結果 vs 現況（實跑）

| 年 | 現況 READY/PARTIAL | v4 core | v4 strict | strict 狀態變化 |
|---|---|---|---|---|
| 115 | 2,206 / 0 | 2,206 / 0（變化 0） | **2,137 / 69** | 69 READY→PARTIAL |
| 116 | 2,158 / 82 | 2,158 / 82（變化 0） | **0 / 2,240** | 2,158 READY→PARTIAL |

core 唯一差異：009432 reason `secondStageItems` →
`secondStageItems,screeningSubjectRules`（無二階/tech/rules，純術科豁免
不成立，缺口可量測故補 token；狀態不變）。detail 78 列 core reason 與現況
token 集合相同（順序正規化）。preserved token 列：116 共 81 列
（detail 群 78 + quota 3）。

strict token 分布（實跑）：

| 年 | Token | 列 |
|---|---|---|
| 116 | firstStageWeightMissing | 2,233（detail 78 + quota 3 + 009432 + READY 中 2,151） |
| 116 | firstStageWeightSourceBlankUnverified | 7（008432/020672/023292/031242/033222/044102/050772） |
| 116 | detail 群（detail_not_captured 等 10 token） | 各 78 |
| 116 | secondStageItems / screeningSubjectRules | 各 79（detail 78 + 009432） |
| 116 | quota_index_mismatch | 3 |
| 115 | apcsRequirementsMissing | 63（APCS 宿主、明細為禁用假表） |
| 115 | firstStageWeightSourceBlankUnverified | 6（008432/009432/020672/023292/031222/050752） |

strict reason 型態：116 單 token 權重缺失 2,151 列、detail 全群+權重 78、
空白型 7、權重+quota 3、二階+科目+權重 1；115 APCS 63、空白型 6
（兩集合不重疊）。與 residual-lane4 預測一致（嚴格標記 116 READY 歸零、
空白型 7、Missing 2,233），新增的是 115 APCS 63 列 strict 降級——
現行 115 READY 口徑同樣未含 APCS 明細可用性，文件揭露時須一併說明。

### 1.3 Apply 草案與執行門檻

`deep-lane4-quality-v4-apply-draft.sql`：pre-state guard（115 READY 2,206 /
116 2,158+82，不符 RAISE）、audit 表 `quality_v4_audit_20261231` 保存
before/after、僅更新變化列、預設 scope=`core` 且結尾 ROLLBACK。
警告：`neon_exec.py --batch` 會剝除 ROLLBACK 並提交，**禁止**以 --batch
跑草案；正式執行須單 session psql、確認備份 branch、裁決 scope 後改 COMMIT。
建議順序：core 可先行（零狀態衝擊、封死 v3 洗白路徑，v3 SQL 應標 superseded）；
strict 待桌面一階權重回填時程裁決，或先在 API/文件揭露 READY 口徑不含
權重與 115 APCS 明細。

## 2. 056 校 general 20 列 AI 目視複核

方法：20 列 = 111–114 各 5 列（056012 圖文傳播藝術、056022 廣播電視、
056032 電影、056042 戲劇男/女），與 residual-lane3「056 general 20 列」
同一集合。證據為原圖（`png/` 預處理官方篩選標準表）左右裁切逐格對 DB：
code/gender/系名/quota/chk×7/mul×7/sieve_1–6/tiebreak 全欄。
DB mul NULL 對應原圖 `--`（無倍率）為正確表示，不算缺漏、不補值。
系名經原圖逐年確認（非僅 dept_name_ref 的 115 回填）。

| id | 年/代碼/性別 | 結論 |
|---|---|---|
| 1906 | 111/056012/無 | ✔ 全對（chk 國英社自均標、combo 3、sieve 國英社自43、tie --） |
| 1907 | 111/056022/無 | ✔ 全對（國英社均標、combo 3、國英社40、tie *） |
| 1908 | 111/056032/無 | ✔ 全對（國英均標、mul 3/3、(國文+英文)26、tie *） |
| 1909 | 111/056042/男 | ✔ 全對（國英社後標、英聽 B、mul 9/9/9、(國英社)24、tie --；mul 9 為原圖真值） |
| 1910 | 111/056042/女 | ✔ 全對（同上、sieve 34、tie *） |
| 4305 | 112/056012/無 | ✘ 1 格：chk_social `--`→**均標**（原圖國英社自皆均標）；其餘對 |
| 4306 | 112/056022/無 | ✔ 全對 |
| 4307 | 112/056032/無 | ✘ 2 格：mul_chinese 1.0→**3.0**、mul_english 1.0→**3.0** |
| 4308 | 112/056042/男 | ✘ 7 格：chk 國 `--`→**後標**、英 均標→**後標**、社 均標→**後標**；mul 國/英/社 NULL→**9/9/9**、mul_math_b 1.0→**NULL**（串欄碎片） |
| 4309 | 112/056042/女 | ✘ 7 格：同 4308（sieve 33、tie * 本身正確） |
| 6741 | 113/056012/無 | ✔ 全對（國英社均標、combo 3、國英社38） |
| 6742 | 113/056022/無 | ✔ 全對（quota 14、國英社39） |
| 6743 | 113/056032/無 | ✘ 2 格：mul_chinese NULL→**3.0**、mul_english NULL→**3.0** |
| 6744 | 113/056042/男 | ✘ 7 格：同 4308 型（chk 後/後/後、mul 9/9/9、math_b 1.0→NULL） |
| 6745 | 113/056042/女 | ✘ 7 格：同上，惟 mul_math_b 為 15.0→**NULL** |
| 9107 | 114/056012/無 | ✔ 全對（國英後標、combo 3、國英24） |
| 9108 | 114/056022/無 | ✔ 全對 |
| 9109 | 114/056032/無 | ✔ 全對（mul 3/3、(國文+英文)25） |
| 9110 | 114/056042/男 | ✔ 全對（後標×3、英聽 B、mul 9/9/9、sieve 21、tie --） |
| 9111 | 114/056042/女 | ✔ 全對（sieve 28、tie *） |

彙總：正確 13/20 列；錯誤 7 列 33 格（chk 13、mul 20；listening 0——
lane3 未定版估計 chk 5/mul 16/listening 1 為低估，bitmap 碎片掩蓋了
chk 整欄錯位）。錯誤型態單一：112/113 幾何串列使戲劇系 chk 右移一欄
（後標讀成均標/漏國文）且 mul 9/9/9 壓縮成 math_b 碎片 1.0/15.0；
電影系 mul 3/3 讀成 1/1 或漏值。quota（lane3 已修 143→14 型）、sieve、
tiebreak 本次全對，證明串列只傷 chk/mul 欄區。

修正草案 `sql/deep-lane4-056-corrections-draft.sql`：5 支 before-guarded
UPDATE（4305/4307/4308+4309+6744/6745/6743）+ 對帳 SELECT，結尾 ROLLBACK，
未執行；guard 不命中即停查、不強寫。執行後建議同步 audit
（比照 lane3 audit 表格式）並保留本報告為定版證據；review_status 不因
本次複核批量改（佇列語意，見 residual-integration 分級原則）。

## 3. 殘留 / 待裁決

1. v4 scope 裁決：core 先行封洗白（建議）vs strict 一次到位（116 API 全滅）；
   v3 SQL 標 superseded 防誤跑。
2. 一階權重桌面回填（2,162 列）+ 空白型旗標（116 的 7 + 115 的 6）：
   回填後 strict 預期 116 READY ≈2,151、115 READY 2,137（APCS 63 仍擋，
   待 115 APCS 官方明細重建）。
3. 056 修正草案執行裁決（33 格）；同型串列是否波及其他校 general 列，
   本線未擴查——112/113 幾何偏移校（如 laneD 提及 056 chk 11 欄型）
   建議以「chk 均標但 mul 串欄」特徵程式掃描候選後再目視。
4. `v_apcs_requirement_flag.has_apcs_requirement` 三值語意修正（coalesce），
   避免消費端把 NULL 當 false 或 true。
5. identity_confidence 115 全 null 的 provenance 補齊或文件揭露。

DB 修改 0、repo 修改 0；產物僅本報告 + 3 支 SQL + 8 張證據裁切，
全在 admission-ai-p0-work。
