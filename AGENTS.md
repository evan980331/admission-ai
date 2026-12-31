# AGENTS.md — Admission AI 工作準則

## 長期產品原則（跨階段不變）

1. 本專案是「Admission AI 升學輔助平台」，落點分析只是其中一個模組；
   不要做成單純落點查詢網站，也不要把規劃中的功能寫成已完成。
2. 「客觀錄取機率／適合程度／學習歷程證據／申請文章分析／落點分析」是
   五個獨立功能，各自需要獨立驗證；名詞不可混用，未經回測的數字不可
   稱為準確率；無標籤結果前不產機率數字。
3. 官方資料優先；`com.tw` 僅競品／結構／交叉驗證（research-only），
   University TW 僅交叉驗證，未授權不複製進正式表。
4. 所有重要資料保留 `source / source_url / academic_year / retrieved_at / parser_version / data_version`。
5. null = 缺漏，永不補 0、不以跨年值或索引摘要推測填充；選填資料缺漏記 warning，不當 error。
6. 測試資料必須標 `research_only`，絕不假裝成官方資料。
7. 驗證失敗即停：不繞過 validation、不手寫資料、不放寬規則求通過。
8. 寫入端點必須有 authentication（admin token 守衛已實作、fail-closed；
   新增端點須登記 route-guard 分類）；部署清單（含 token 設定實測、
   憑證輪替）全過前不得公開部署，app 僅限本機／受信任網路。

## 現況與現階段任務（P0 checkpoint 後，2026-12-31）

- P0（資料庫補完）+ 修復 A→C 已執行至 checkpoint：
  `department_admissions` 4,644 列（115 `READY`2,206/`PARTIAL`0；
  116 2,240 列 `READY`2,158/`PARTIAL`82 = detail_not_captured71+
  sourceHtmlSha256/evidenceChain7+detail_suspect3+secondStage1（深度盤查整合後，APCS 61 已解除；READY 口徑未含全 null
  的一階權重官方值，derived 見 `v_first_stage_weight_derived`）；
  111–114 NULL 198）；`department_year_identity` 4,644
  （116 系名已依官方索引修正 1,112 列）；`sieve_standard_ocr` 9,622 列
  flagged 0，修復 C 修正 5,198 格／3,839 列、驗收 0/138，殘留 lane3
  再修正 207 格，deep-lane1/deep2/deep3 目視後有標籤 254,152 格
  字形 ai_visual 254,142／unverified 語意 10 格（25/2.5 待裁決），
  歸屬僅 112/113 general 列裁切目視、其餘 program_rule 不得宣稱已驗
  （見 `docs/p0/reports/deep3-coverage.md`）；OCR 禁令分級解除
  （chk/mul/tiebreak 可用、sieve usable-with-risk、dept_name_ocr 維持禁用）；
  `apcs_requirements` 513 列 = 116 官方 126（63 系一覽表）+ 115 假資料
  387 已禁用（不刪列，查詢必須分年，app 查旗標 view）；
  bridge matched 2,117（exact 1,957+pair 81+split 79）；
  schools location/type 64/64（short_name null）。
  git 以 `main` = `b9350bf` 為基線隨修復 checkpoint commit 同步
  （`docs/p0/` 已同步），DB 備份 branch `p0-baseline-20261231`、
  `p0-pre-repair-20261231`（`br-noisy-base-b4yapcry`）。
  細節見 README「目前實際進度」與 `docs/p0/`。
- 舊 P4.1 階段限制（10 校 496 筆、gate FAIL 禁 import）**已由後續階段
  取代，不再適用**；但其精神保留：parser 修復須另開任務並附 regression
  test，不可順手改；正式 import 前須 dry-run 對帳。
- 三項裁決已執行（2026-12-31）：刪 `001012` 52 列測試列
  （second_stage_items 8,319→8,267）；`null_reason` 補標（detail 78、
  APCS 61 降 PARTIAL）；quality v2 規則（缺口可量測才保留 PARTIAL）
  套用。115 READY 2,206、116 READY 2,093／PARTIAL 147，冪等 changed=0。
  （其後 D1 → 2,100／140，修復 A→B → 2,097／143，殘留整合 → 現況 2,158／82，見上。）
  待裁決觀察：115 READY 6 列無 screening_subject_rules 且無標記。
- 桌面 BLOCKED（檔案僅在桌面 `D:\落點`）：116 detail 78 補採集
  （含 021322 原文重採）、一階權重官方值回填（修 candidate/import
  遺漏）、子表 VALUES 產生、111–114 原始照片。
  桌面一鍵包見 `docs/p0/desktop-pack/`。
- 長程模組層（階段 4–10）**已整合進 repo**（`src/domain/`、
  `src/server/analysis|auth|prediction`、compute API、`/analysis` 頁；
  整合測試 12 files／87 tests 全過，見
  `docs/p0/reports/longterm-laneA-app-integration.md`）；
  落點／機率／適合／推薦維持分開、機率 gate 未過前維持 null。
  桌面一鍵包已備；auth 為 admin token 過渡方案（已實作，IdP／MFA／
  owner 隔離／寫入稽核未實作），公開部署仍須過部署清單。

## 資料庫準則
- 年度資料永不覆寫；同校系不同年度 = 不同 record。
- school / department / program 分離；年度、exam_type 不寫死在程式邏輯；
  校碼以官方 inventory 明確列舉，禁止連號生成（010 不存在）。
- 111–114 系名不得用 115 回填值冒充；無同年度 inventory 前標未知。
  `sieve_standard_ocr.dept_name_ref`（回填 9,201 列）同理只是 115 對照。
- `departments.name` 是 115 主檔名，不得當 116 系名顯示；逐年系名用
  `department_year_identity`／`v_department_name_by_year`。跨年同系配對
  只准 `department_identity_bridge_115_116` matched 非空列（2,117：
  exact_unique 1,957／adjudicated_pair 81／split_child 79，split 須
  聚合兄弟組）；merge_multi／regroup_multi 30 與
  insufficient_evidence 9 禁用跨年比較，禁止裸 dept_code 跨年 join。
- `sieve_standard_ocr` 為篩選標準表，非錄取結果；舊 `ocr_cell_results`
  已 superseded，不得作正式資料來源。
- DB 寫入一律先 dry-run、備份 branch 確認後才 apply；刪除類操作須裁決。
- migration 必須可重複部署；005 類 masters 只做冪等 DML，不改既有列。

## 工程準則
- Secrets 只進 `.env.local` / Neon secrets，永不進 Git；憑證曾暴露者
  視為已暴露，輪替未確認前不做需要該憑證的正式寫入。
- 先讀檔再改檔；小範圍 edit；改完跑 `typecheck + lint + test` 相關驗證。
- 只改被指派範圍；不為了更新文件而動業務程式碼、schema 或他人未提交修改。
- 不得 reset、revert、commit、push（除非使用者明確指示；push 授權一次性）。
- Commit 訊息：`feat: ...` / `fix: ...` 簡潔英文。

## 常用指令
- `npm run dev` / `npm run build` / `npm run lint` / `npm test`
- `npm run db:migrate` / `npm run db:seed` / `npm run validate`
- `npm run admission:queue` / `npm run p4:normalize`（唯讀 dry-run）
