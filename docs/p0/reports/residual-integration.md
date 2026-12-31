# 殘留五線整合執行報告（2026-12-31）

前置：修復 A→C 已執行（116 READY 2,097／PARTIAL 143、bridge exact 1,957／
base 124／none 159、APCS 116 = 0、schools location 64/64 null、OCR 禁令中）。
備份 branch `p0-pre-repair-20261231` 已存在。五線報告：
`residual-lane1-app-join.md`、`residual-lane2-bridge.md`、
`residual-lane3-sieve.md`、`residual-lane4-weight.md`、`residual-lane5-web.md`。
執行方式：`scripts/neon_exec.py --batch`（單 transaction，剝除
BEGIN/COMMIT/ROLLBACK；dry-run 草案的 ROLLBACK 因此不生效、直接提交，
執行前已逐檔檢查 guard／before／冪等）。

## 1. 已驗證 SQL 草案執行

| 檔案 | 結果 |
|---|---|
| `sql/residual-lane2-bridge.sql` | UPDATE 283；matched 非空 1,957 → **2,117**（adjudicated_pair 81、split_child 79、merge_multi 18、regroup_multi 12、new_no_predecessor 84、insufficient_evidence 9；base_only／none 歸 0）。before 全表 `bridge_before_residual_lane2_20261231`（2,240 列）。guard 分布不符即整批失敗；重跑 guard 擋下（非冪等、但安全） |
| `sql/residual-lane3-sieve.sql` | audit INSERT 207、主欄位 UPDATE 合計 204 格 + extra_fields 3 格 = **207 格全數 guard 命中**（sieve 166／quota 19／mul 18／bot_mul 3／chk_listening 1）。before/after 在 `sieve_standard_ocr_residual_lane3_audit`。before-guard 冪等（重跑更新 0） |
| `sql/residual-lane5-web-dryrun.sql` §1–2 | APCS INSERT **126 列**（63 系 × 程式識讀／程式實作，官方「--」→ NULL 不補 0）；schools UPDATE **64**（location + school_type，教育部名錄本部縣市區；short_name 無官方來源維持 null）。before：`lane5_before_schools` 64、`lane5_before_da116` 2,240。NOT EXISTS／location IS NULL 冪等 |
| 同檔 §3 detail 021322 | **評估後不入庫**（見下） |

detail 021322 評估：官方分則頁快取全文摘要已取得（英文均標、學測 0%、
審查 70%／面試 30%、審查項目、費 1,100、日期群、名額 1 與 DB 相符），
但 repo 內無原文、無 screening 倍率／超篩序列／tie-break／source_text
原文格式與 sha/parser provenance。以摘要值拼湊子表會破壞 parser 格式
一致性與 READY 口徑（且 first_stage_weight 單列官方值混入全 null 年度
需另行標記）。結論：維持 PARTIAL、併入桌面 CDP 補採清單（78 列，
021322 以既有 source_url 重採原文後套同一 parser），不猜格式入庫。

## 2. 整合 SQL（`sql/residual-integration.sql` + apcs-flag-fix）

- **APCS quality 解除**：61 列僅缺 APCS 者 PARTIAL → READY（token
  `apcsRequirementsMissing` 清除）；detail 內 2 列（012182／026312）
  移除 `apcsRequirements` token、維持 PARTIAL。116 新分布
  **READY 2,158／PARTIAL 82**（detail 78 + quota_index_mismatch 3 +
  secondStageItems 1）。guard/assert 在 transaction 內，不符整批回滾
  （首跑因 view 欄型別 numeric(8,1) 失敗、整批回滾後修正重跑成功，
  證明 atomicity）。
- **APCS 旗標 view 更新**：`v_apcs_requirement_flag` 改以真實列判定
  （116 官方表 63 系 `available_official_116_table`；115 宿主 presence
  63 系維持 disabled；系名 fallback 改用逐年 identity 名，消除 116
  以 115 主檔名誤判的 27 列 over-flag）。表 COMMENT 改混合 provenance
  明示（116 官方／115 假表禁用，查詢必須分年）。
- **一階權重 derived view**：嚴格 PARTIAL 標記**不執行**（116 READY
  歸 0，待裁決）。建 `v_first_stage_weight_derived`
  （100 − Σ二階 − tech_shared，provenance=`derived_non_official`）：
  116 derived 非 null **2,154**、空白型 7 列維持 null
  （`source_blank_unverified_not_zero`，不寫 0）、無二階不可推導 79
  （detail 78 + 009432）；115 回測 derived = 官方 **2,200/2,200**、
  空白型 6。官方 `first_stage_weight` 116 仍全 null，未寫入推導值。
- **bridge COMMENT**：match_type 語意與跨年比較限制寫入表註解
  （split_child 多對一須聚合兄弟組；merge/regroup matched null 禁用
  跨年比較；insufficient 9 待教育部調整核定表）。

## 3. OCR 禁令分級解除

證據：repairC 修正 5,198 格、驗收殘餘 0/138 列；lane3 再修正 207 格、
驗收 sieve 殘餘 2/114 = 1.8%（列 3.1%），均 < 5%；閉集池
（chk/mul/tiebreak/quota/gender/listening/bot）hash 層交叉檢查、
分歧全數定版。未達標部分：sieve 剩 **5,612 格未驗證**（推估 60–100
格爛讀）、code 3,244 格未逐格驗（抽樣 96/96）、instrument 空值 78。

分級處置（已執行）：
- **解除**：`v_sieve_ocr_guarded` chk/mul/tiebreak usable 欄全 block
  解遮罩，`ocr_use_status` 改
  `graded_lift_chk_mul_tiebreak_reverified_sieve_residual_risk`，新增
  `chk_mul_tiebreak_use_status=usable_reverified`。
- **維持限制**：sieve 值 usable-with-risk
  （`sieve_use_status=usable_with_residual_risk_5612_unverified_cells`，
  揭露、不得作硬性篩選唯一依據）；`dept_name_ocr` 維持禁用正式系名；
  instrument 空值維持 NULL；表 COMMENT 同步改分級語意。
- **review_status 不批量改**：accepted 4,404／pending 5,215／rejected 3
  維持原值。理由：review_status 是審查佇列狀態，pending-clean 列的
  sieve 格含未驗證格，批量標 accepted 會冒充逐格認證；分級狀態以
  guarded view 欄位表達，不污染佇列語意。

## 4. App overlay 組裝

- lane1 overlay 13 檔（12 src + 1 test）組裝入 checkpoint snapshot：
  repo-base 7 檔與 remote `db6ae0a` blob SHA 逐檔比對一致（無
  divergence）；detail／fit-check／db-adapters／services 與
  checkpoint 現行版 diff 僅逐年系名改動。116 列表／詳情／fit-check／
  子表 route 改 join `v_department_name_by_year` + source 標記；
  departments／suitability 選填 year。
- APCS app 同步：`/api/apcs-requirements` 改服務 116 官方列
  （非 116／無明細回 410 + dataStatus，year filter 為 guard）；
  詳情 API 回 116 requirements、詳情頁呈現門檻表（115 維持下架說明）。
- OCR 契約同步：`contracts.ts` 新增 `OCR_GRADED_USE_20261231`
  （舊 `OCR_USE_BAN_20261231` 保留為 alias）、services warning 改
  分級解除語意。
- 驗證：組裝環境（repo → app-integration → repairA → 本 overlay）
  vitest department-name 10 + placement 9 全 PASS；tsc 本次觸及檔案
  0 錯（scripts/ 既有錯不變）。

## 5. 全庫對帳（執行後實測）

- `department_admissions` 4,644：115 READY 2,206／PARTIAL 0；
  **116 READY 2,158／PARTIAL 82**（detail 78／quota 不符 3／
  secondStage 1）；111–114 NULL 198。READY 口徑仍未含一階權重
  （116 官方值全 null，derived view 另行揭露）。
- bridge 2,240，matched **2,117**；merge/regroup 30 + insufficient 9
  跨年比較維持禁用，new 84 無前身。
- `apcs_requirements` 513：116 官方 126（63 系、requirement 非 null
  116、multiplier 非 null 98，其餘官方未設）；115 假表 387 禁用保留。
- `schools` 64：location 64／school_type 64／short_name 0。
- derived view：116 2,154／7／79；115 equals-official 2,200／空白 6。
- sieve 9,622（accepted 4,404／pending 5,215／rejected 3／flagged 0），
  lane3 audit 207；guarded view usable 已解遮罩。
- 子表：departments 2,284、identity 4,644、second_stage_items 8,267、
  screening_subject_rules 11,763、review_requirements 4,368、
  admission_schedule 4,446、admission_notices 8,902。views 共 13
  （新增 derived）。

## 殘留（未解／待裁決）

1. detail 78（含 021322）桌面 CDP 補採；quota 不符 3 列官方頁確認後
   一次修正（名額＋英聽頂標＋倍率 0.5 同簇）；009432 二階缺失查原文。
2. 一階權重官方值：桌面 detail JSON 修 candidate/import 遺漏後回填
   2,162 列 + derived diff；嚴格 PARTIAL 標記時點與空白型旗標待裁決。
3. bridge merge/regroup 30 列多前身 schema 或代表前身裁決；
   insufficient 9 列待教育部 116 增設調整核定表（ODS）複核。
4. sieve 未驗證 5,612 格續掃（分組掃描每批約 960 格）；
   056 校 general 20 列、id7420 原圖人工複核；mul「25」字形裁決。
5. review_requirements 結構欄 4,368 null 可程式解析回填（階段 D）；
   schools short_name 無官方來源維持 null。
6. quality v4 須保留 token 規則並納入 APCS 真實列判定，防重跑洗白；
   憑證輪替未確認、部署清單未全過，禁止公開部署（不變）。
