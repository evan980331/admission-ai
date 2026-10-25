# Admission AI — 資料品質稽核報告（2026-10-23）

> 唯讀稽核，未修改正式招生資料。依據：Git HEAD、實際 DB（Neon production）、程式碼、測試結果。

## 1. 專案目前狀態與 Git commit

- Branch: main（worktree 有大量未提交變更，未 commit/push）
- HEAD: `63f6a1e fix(research): assert the pipeline is tracked, not that it is untracked`
- 測試：`npm test` → 1067 passed / 86 files；`typecheck` exit 0；`lint` 0 warnings
- DB migrations 已套用 7 筆（001–007）

## 2. 各年度資料覆蓋及入庫統計

| 年度 | department_admissions | 備註 |
|---|---|---|
| 114 | 1 | TEST 種子（research_only） |
| 115 | 2206 | 全台 64 校 |

- schools: 67（含 TEST 種子）
- departments: 2211（2206 + 5 TEST）
- 備註：README 仍以「10 校 496 筆」描述 P3 範圍，但 DB/管線實際已擴至 64 校 2206 筆，README 需更新。

## 3. 資料庫表格、關聯與缺值品質

- 孤兒紀錄：department_admissions→departments 0；departments→schools 0
- NULL 統計（115, n=2206/2207）：
  - chinese_requirement 1198、english 1109、math_a 1453、math_b 1880、social 1850、science 1621
  - screening_ratio_1/2/3：2206/2207/2207（幾乎全 NULL）
  - screening_score_1/2/3：2207 全 NULL
  - first_stage_weight：7 NULL；second_stage_weight：2207 全 NULL
  - source_url：1 NULL
- second_stage_items：4178 筆，115 年；分布 1 項 320、2 項 1809、3 項 71、4 項 3、5 項 3；1 筆 admission 無 SSI
- screening_subject_rules：5965；7 admissions 無 SSR
- tech_screening_groups：65；items 170；2142 admissions 無 tech；weight_status shared 47 / attributed_to_stage2 18；65 items multiplier NULL
- apcs_requirements：387；special_requirements：6 kinds × 2206；review_requirements：2206
- data_sources：5 筆，僅 1 筆有 retrieved_at/parser_version；4 筆 official 來源缺追溯欄位
- data_import_runs：4 筆；115 兩次 run records_inserted=0（skip-if-identical reconcile）

## 4. 一階篩選資料品質

- 檢定欄位以 text 儲存（NULL = 缺漏，未補 0）— 符合原則。
- screening_ratio/screening_score 全 NULL：一階超篩倍率與分數未結構化入庫，僅 screening_subject_rules 有 multiplier。
- special_requirements 全 2206 筆皆 6 種 kind，可能為 placeholder 全填，需驗證是否每校系皆適用。

## 5. 二階甄試資料品質

- second_stage_items.item_type 全 NULL（4178）→ 無法區分項目類型。
- weight 全為 text 百分比（如 "25%"），requirement 部分 NULL。
- second_stage_weight（department_admissions）全 NULL。
- 1 筆 admission 無任何 SSI；7 筆無 SSR。

## 6. 跨年度校系映射品質

- DB 僅 114 TEST 1 筆，無正式跨年度映射表。
- 研究層 rekey（002452→002382）為 provisional，未入 DB，需人工確認。

## 7. 原始來源追溯與自動化流程

- source_url 1 NULL（可追溯性缺口）。
- data_sources 4 筆 official 缺 retrieved_at/parser_version。
- data_import_runs 記錄 parser_version/data_version，但 reconcile 0 inserted。

## 8. 測試執行結果與驗證範圍

- `npm test`: 1067 passed / 86 files
- `npm run typecheck`: exit 0
- `npm run lint`: 0 warnings

## 9. 問題清單（P0/P1/P2）

### P0
| ID | 問題 | 範圍 | 數量 | 建議 |
|---|---|---|---|---|
| P0-1 | second_stage_weight 全 NULL | 115 | 2207 | 補解析/入庫 |
| P0-2 | screening_ratio/screening_score 全 NULL | 115 | 2206/2207 | 結構化超篩 |
| P0-3 | second_stage_items.item_type 全 NULL | 115 | 4178 | 補類型欄位 |
| P0-4 | source_url NULL | 115 | 1 | 修補追溯 |
| P0-5 | data_sources official 缺 retrieved_at/parser_version | — | 4 | 補追溯 |

### P1
| ID | 問題 | 範圍 | 數量 |
|---|---|---|---|
| P1-1 | 1 admission 無 SSI | 115 | 1 |
| P1-2 | 7 admissions 無 SSR | 115 | 7 |
| P1-3 | 2142 admissions 無 tech screening | 115 | 2142（多數無術科，需區分） |
| P1-4 | 65 tech items multiplier NULL | 115 | 65 |
| P1-5 | Big5 mojibake in departments.name | 115 | 全域 |
| P1-6 | README 範圍描述過時（10校 vs 64校） | docs | — |

### P2
| ID | 問題 |
|---|---|
| P2-1 | special_requirements 6 kinds × 2206 可能為 placeholder 全填 |
| P2-2 | 114 僅 TEST 1 筆，無正式歷史資料 |
| P2-3 | 跨年度映射僅研究層，未入 DB |

## 10. 尚無法確認的項目

- tech_screening 是否適用僅 64 校中的術科系（需比對 source）。
- special_requirements 全填是否正確。
- item_type 語意（需 parser/version）。

## 11. 下一階段修復順序與驗收條件

1. 補 item_type / second_stage_weight / screening_ratio 解析與入庫（P0），附 regression test。
2. 修 source_url NULL 與 data_sources 追溯欄位。
3. 區分 tech 適用範圍，補測試。
4. 更新 README 範圍描述。
5. 跨年度映射人工確認後再入 DB。
EOF
## 12. P5.7 根因調查摘要

- second_stage_weight：fromDetail.ts 固定 null（來源無整體二階佔比，個別 weight 已存子表）→ 語意正確。
- screening_ratio/score：detail normalizer 故意 null（明細頁為每科倍率）→ 語意正確。
- item_type：fromDetail.ts 固定 null；來源未提供分類 → 待 P5.8 規則分類。
- multiplier NULL（65）：parser toRatio 回 null → 來源缺值/不適用，需逐筆確認。
- source_url NULL（1）：TEST-CS 種子（research_only）。
- data_sources official 4 筆缺追溯 → 人工補，不可虛構。
- tech 2142 無 tech → 多數不適用，需建立適用性分類。

正式資料未變更。

## P5.14 回填整合驗證與 UTW-114 dry-run（2026-10-23）

- item_type 回填 dry-run：4178 筆，0 符合自動回填（4096 缺 evidenceVerified、82 無 ruleId/other）。evidenceVerified 不會從 sourceText 自動推導，需獨立驗證步驟。
- 回填執行層：src/data/backfill/itemTypeBackfillExecutor.ts，交易 + WHERE item_type IS NULL 條件更新 + 回滾 + auth 閘門。
- UTW-114 dry-run：2674 筆皆 new（DB 114 僅 1 TEST 筆），source tier third_party，未匯入。
- 正式資料未變更。

## P5.15 證據鏈與歷史來源整合（2026-10-23）

- 來源分級：official/official_mirror/third_party/unverified；狀態五層（source_exists→source_acquired→content_parsed→rows_mapped→evidence_verified）。
- 115 年證據：4200 筆項目，4108 rule_matched、92 source_present、0 evidence_verified、0 可自動回填。evidenceVerified 不會從 sourceText 自動推導。
- 82 筆 other：全為 pending，0 人工分類，0 未通過，待人工裁決（docs/other-review-list.md）。
- 111-114 年：0 年度符合正式匯入條件。UTW-114 為 third_party；CAC 官方頁面受 robots 阻擋未取得。
- 回填安全：真實 PostgreSQL 交易整合測試 7/7 通過（dryRun 不寫入、未授權拒絕、IS NULL 條件更新、異常回滾、冪等、既有值不覆蓋）。
- 正式資料未變更。

## P5.16 證據鏈端到端驗收（2026-10-23）

- 資料差異 4178→4200：22 筆測試資料（非 NULL item_type），未刪除，詳見 p516-data-diff-report.json。
- 分類品質：review 2208/interview 1753/written 133/practical 13/portfolio 1/other 92；source 4200/0；alreadyTyped 21；inconsistent 10；backfillEligible 0。
- 證據鏈：evidenceVerified 0/backfillEligible 0；typeMismatches 10；exclusionReasons: evidence_not_verified 4097/no_rule_match 82/already_typed 21。
- UTW-114：2674 筆皆 new，third_party，未升格。
- other 複核：92 筆全 pending，docs/other-review-export.md。
- 正式資料未變更。

## P6.2 分類證據獨立驗證與安全回填準備（2026-10-24，程式+測試+報告）

### 獨立證據驗證流程

- 新增 src/data/evidence/evidence-service.ts P6.2 批次評估：inventoryEvidenceCandidates、generateEvidenceVerificationReport、writeEvidenceVerificationReport
- 新增 scripts/p62-evidence-verification.ts CLI：盤點候選、批次證據檢查、產出 JSON/Markdown 報告、預設 dry-run
- 五層來源鏈：source_exists → source_acquired → content_parsed → rows_mapped → evidence_verified
- 驗證政策：分類規則命中本身不是獨立證據；第三方不得自動升級；P6.1 照片 origin_verified=false 不作正式證據；受損文字或來源不明保留未驗證；不可虛構 verifier/source hash/URL/方法

### 盤點結果（115 年，dry-run，唯讀）

| 指標 | 數量 |
|------|------|
| 候選項目總數 | 4,231 |
| 已有獨立證據 (evidence_verified) | 0 |
| 可安全回填候選 | 0 |
| 已填 item_type（測試資料等） | 46 |
| 測試資料 | 27 |
| 原始文字受損 | 0 |
| 校系／管道映射不確定 | 0 |
| 分類器 rule_matched | 4,133 |
| 分類器 other（無規則命中） | 98 |

排除原因：evidence not independently verified 4,231 / no rule match 98 / already typed 46 / test data 27

### 回填候選評估

- 可安全回填候選：0 筆（所有項目均未通過獨立證據驗證）
- 排除候選：4,231 筆
- 預設不執行正式回填；正式資料未變更

### 測試

- 	ests/evidence/p62-evidence-verification.test.ts（36 項單元測試）
- 	ests/evidence/p62-evidence-verification-integration.test.ts（整合測試，需 DB，交易回滾）
- 全量 
pm test：1,171 passed / 98 files；	ypecheck exit 0；lint 零警告

### 交付物

- scripts/p62-evidence-verification.ts（CLI）
- data/research/p62/evidence-verification-*.json（JSON 報告）
- data/research/p62/evidence-verification-*.md（Markdown 報告）
- 正式資料：零變更（dry-run，ROLLBACK）

### 未解決的資料取得或證據缺口

- classification_evidence 表未入庫（migration 008 尚未應用），所有證據狀態為 unverified
- 0 evidence_verified → 0 可回填，需人工獨立驗證後才能回填
- 98 筆 classifier 'other' 需人工複核（docs/other-review-list.md）
- 46 筆已填 item_type（含 27 筆測試資料），排除自動回填

## P6.3 111～114 年歷史招生資料自動取得與一、二階整合（2026-10-24）

### 來源發現結果（111–114 年）

| 年度 | 來源數 | 已取得 | 未取得 | 可匯入正式表 |
|------|--------|--------|--------|-------------|
| 111 | 5 | 3 | 2 | 0 |
| 112 | 6 | 3 | 3 | 0 |
| 113 | 6 | 4 | 2 | 0 |
| 114 | 6 | 4 | 2 | 0 |

來源層級分布：官方 7 / 第三方 4 / 大學 12，共 23 筆
已取得本地檔案：14 筆；可匯入正式表：0

### 封鎖原因

- CAC 官方頁面（111–114）：robots.txt Disallow:/，fail-closed，不自動抓取
- UTW-114 TSV：third_party，無官方交叉驗證，不升格
- 所有歷史年度：0 evidence_verified，0 可匯入

### 跨年度映射結果

- 從處理後的大學來源 JSON 載入 838 筆年度行
- 映射提案總數：625
- 已確認：240；代碼重編嫌疑：8；未解決：377；需人工複核：385
- 代碼重編案例：學校 003（多組代碼跨年重編）、學校 006、學校 001

### 政策聲明

- 第三方來源不得自動升級為官方
- 母體未知時不虛構完成率
- 所有歷史來源保持 research_only，不得匯入正式表
- migration 008 尚未套用至 production


## P6.4 111～114 年歷史招生資料實際取得與可用資料集建立（2026-10-24）

### 來源取得結果

| 年度 | 來源數 | 已取得 | 解析記錄數 | 可匯入正式表 |
|------|--------|--------|-----------|-------------|
| 111 | 5 | 3 | 287 | 0 |
| 112 | 6 | 4 | 242 | 0 |
| 113 | 6 | 4 | 246 | 0 |
| 114 | 6 | 3 | 250 | 0 |

已取得本地檔案：14（NCHU xlsx ×4, NCCU PDF ×4, NTU PDF ×4, CEEC xls ×2）
來源層級：university 12 / official 7 / third_party 4
可匯入正式表：0（所有來源為 research_only）

### 跨年度系所映射

- 映射提案：503（confirmed 92 / code_reuse_suspected 384 / unresolved 27）
- 需人工複核：411
- 代碼重編案例：85（跨多個學校）

### UTW-114 第三方來源

- 原始檔未在本地（source_exists only，未下載）
- 無法進行交叉比對，狀態明確標記為「未取得」

### Dry-run 匯入

- 候選總數：827
- 可匯入：0（全部因來源層級為 university 而排除）
- 正式資料：零變更

### 政策聲明

- 第三方來源不得自動升級為官方
- 母體未知時不虛構完成率
- 所有歷史來源保持 research_only，不得匯入正式表
- migration 008 尚未套用至 production


## P6.5 歷史招生資料可信度稽核、觀測單位統一與模型資料集準備（2026-10-24）

### 歷史資料稽核結果（111–114 年）

| 指標 | 數量 |
|------|------|
| 原始記錄總數 | 1,025 |
| 去重後唯一記錄 | 847 |
| 重複移除 | 178 |
| 高品質 | 167 |
| 中品質 | 185 |
| 低品質 | 299 |
| 排除 | 196 |
| 學校層級統計 | 20 |
| 系組層級統計 | 0 |
| 管道層級統計 | 827 |
| 未知單位 | 0 |
| SHA 已驗證 | 14 |
| SHA 無法驗證 | 9 |
| SHA 未預期不符 | 0 |

### 研究資格分類

| 用途 | 符合筆數 |
|------|---------|
| 描述性統計 | 603 |
| 歷史趨勢比較 | 346 |
| 模型特徵候選 | 163 |
| 模型訓練 | 0 |

0 筆符合模型訓練資格：無官方層級經過獨立驗證的歷史記錄。

### 跨年度映射稽核

- mapping 提案總數：503
- 研究可用映射：92
- 需人工複核：411
- 代碼重編候選：384

### 政策聲明

- 0 筆符合模型訓練資格，缺乏官方層級經過獨立驗證的歷史記錄
- 0 個系組層級統計，無法進行系組級趨勢分析
- 第三方和大學來源維持 research_only，不升格為官方
- 不修改 production schema，不匯入正式資料

## P6.6 規則型一階落點基線與資料缺口（2026-10-25，唯讀）

### 115 年實際資料狀態

以下數量由 production DB `BEGIN READ ONLY` 查得。115 年共有 2,207 筆 `department_admissions`；其中 2,206 筆來源層級為 `official`，另 1 筆為非官方測試列，規則覆蓋統計只納入 2,206 筆 CAC 官方列。

| 表／資料 | 實際數量 | 覆蓋與限制 |
|---|---:|---|
| `department_admissions` | 2,206 official；另 1 test | 官方列皆為 `application` 管道；學校／系組／年度／管道需以複合鍵識別 |
| `screening_subject_rules` | 5,965 列／2,200 系 | 6 系無子規則列；1,807 列 requirement null、2,588 列 multiplier null、896 列 score_method null；所有列 status=`active` |
| `screening_sequences` | 11,796 列 | over_quota 4,150 列／2,206 系；tie_break 7,646 列／2,132 系 |
| 序列 parser 對照 | over_quota 4,053／4,150（97.66%）；tie_break 6,873／7,646（89.89%） | 未辨識描述保留原文並回報規則不完整，不做推測 |
| `second_stage_items` | 4,230 列／2,206 系 | 存在不代表具備二階結果 |
| `tech_screening_groups`／`apcs_requirements` | 65 groups／387 rows | 未提供對應考生成績時不判通過 |
| gender special rule | 2,206 rows 有 source_text | 來源文字尚未獨立核驗；評估中維持 unknown |
| 逐系來源 | CAC source URL 2,206／2,206 | 每筆有 `department_admissions.source_url`；原始 HTML 未在目前工作目錄，未重新抓取 |
| `data_sources` metadata | registry URL 缺 2,206；retrieved_at 缺 2,206；parser_version 缺 2,190；data_version 缺 0 | URL 可逐系追溯，但批次取得／解析證據不完整 |
| production source evidence tables | `source_records`、`row_source_links` 均不存在 | migration 008 未部署；本階段不改 schema |

詳見 [規則型一階落點基線規格](./architecture/rule-based-admission-baseline.md)。115 年 001／001012 CAC URL 與 DB 中原始科目／序列文字已固定於 `tests/fixtures/eligibility/official-115-001012-rules.json`；它驗證規則重建與資料一致性，並保留目前 parser 無法重建的 tie-break 原文，不代表已重新取得原始 HTML 或驗證招生預測準確率。

### P6.6 工程交付與界線

- 新增純函數 `rule-screening.ts`、整合基線 `admission-baseline.ts` 及唯讀 CLI `scripts/p66-rule-baseline.ts`；CLI 要求明確 JSON 輸入及精確年度／管道／校系鍵，DB 不可用時直接失敗，不退回模擬資料。
- 一階標準、每科倍率、採計係數、超額／同分序列、來源文字及資料限制分開輸出；倍率計算名額參考而非分數權重，也不推定個人通過。
- `null`／`--`／0／unknown／not_applicable 分開處理；只有來源明確的 `not_applicable` 可作不適用判定。缺少年度／管道、mapping、考生成績或 parser 覆蓋時明確回報 invalid、undecidable 或 rule-incomplete。
- 既有 fit-check 權重參考改讀 score_method，不再把篩選倍率乘上考生成績；API probability 保持 `available: false`。首頁與 metadata 明確表示機率模型未建立。
- 研究-only 合成輸入僅測程式機制，沒有虛構官方分數或結果；同屆競爭資料及正式截點缺失時 `selectionOutcome` 固定不可判定。
- 111–114 年資料依規格的「本地可完成／合法公開／操作者瀏覽器／需授權／不適合作個人標籤」分流；個人機率模型資料需求與開訓門檻列於規格文件。
- DB 僅唯讀查詢，無 migration、DDL、INSERT、UPDATE、DELETE 或正式資料匯入。
