# 長程線C：全庫對帳 + 文件同步草案 + 部署前檢查（2026-12-31）

唯讀執行：DB 僅 SELECT（neon_exec.py），repo 未改、未 commit/push。
對帳基準：reports/P0-CHECKPOINT.md 尾段（三項裁決後）+ 任務背景數字。

## 1. 全庫對帳結果

### 與 checkpoint 一致（無差異）
- `department_admissions` 4,644：115 READY 2,206/2,206；116 READY 2,093/
  PARTIAL 147；111–114 quality NULL 198（48/49/50/51）。
- `sieve_standard_ocr` 9,622（111:2,420/112:2,438/113:2,419/114:2,345，
  每年 64 校）；accepted 4,404、pending(clean) 5,215、rejected 3、flagged 0。
- `second_stage_items` 8,267；`departments` 2,284；`schools` 64；
  `admission_programs` 6；`apcs_requirements` 387（116=0）；
  `review_requirements` 4,368；`department_year_identity` 4,566；
  `ocr_cell_results` 57,475（superseded）；`schema_migrations` 21。
- PARTIAL 147 組成經 null_reason 實測：detail 78（76 純 detail + 2 同時
  缺 APCS）、APCS 純缺 61（合計缺 63）、subjectRequirements 8（7+1 含
  secondStageItems）。與裁決報告口徑一致，僅重疊 2 列需註明。
- 115 READY 6 列無 screening_subject_rules 待裁決觀察：實測仍為 6。
- 115/116 quota NULL/0：0 列（null 未被補 0）。

### 差異／新實測（文件需修正，已反映 docs-sync2）
1. `admission_schedule` = **4,446**，非 docs-truth 所寫「與 review 各
   4,368」：116 schedule 全 2,240（含索引重建列），review 116 僅 2,162。
2. 全庫 views = **6**（P0 新增 5 + 既有 `v_admission_115_116` 4,446 列）；
   其餘：wide 4,644、trend 4,644、trend_pivot 2,284、
   historical_unified 1,603、quality_summary 6 列，全部可查。
3. `department_year_identity`：116 = 2,162，**78 detail 列無 identity**
   （docs-truth「待驗證」已實測確認）；111–114 各 48/49/50/51。
4. 約束：全庫 573 項（check 139/FK 41/not-null 309/PK 44/unique 40），
   unvalidated = 0；索引 190（idx_ 前綴 102）。
5. 子表覆蓋（distinct da）：115 review/schedule/second/sequences/
   special 全 2,206、screen_rules 2,200、notices 2,205（1 列缺）、
   apcs 63；116 schedule/notices 2,240、review/sequences 2,162、
   second 2,161、screen_rules 2,154、**special 僅 255**、apcs 0；
   111–114 da 198 列子表全 0。8 張子表孤兒列全 0。
6. 本地 repo clone HEAD = `2c8fce8`，落後任務所述 main `9610cfa`
   （docs/p0 已同步）；本地 README/AGENTS/PROJECT_STATUS 仍為舊版
   （AGENTS 仍 P4.1），未 fetch 驗證遠端，草案以 9610cfa 為準標示。

### 全表列數（44 表）
admission_notices 8,902、admission_preferences 0、admission_programs 6、
admission_schedule 4,446、apcs_requirements 387、backfill_audit 0、
classification_evidence 0、data_import_runs 6、data_sources 13、
department_admissions 4,644、department_year_identity 4,566、
departments 2,284、historical_admission_results 1,405、
historical_field_completeness 21,194、historical_results 198、
historical_source_evidence 22,706、historical_source_evidence_link 4,395、
model_versions 0、ocr_cell_results 57,475、ocr_cells_v2 0、ocr_runs 0、
other_review_decisions 0、review_requirements 4,368、row_source_links 4,368、
schema_migrations 21、schools 64、score_distributions 0、
score_statistics 30、screening_sequences 23,063、
screening_subject_rules 11,763、second_stage_items 8,267、
sieve_standard_ocr 9,622、source_records 2、special_requirements 13,497、
student_* 8 表全 0、tech_screening_groups 125、tech_screening_items 318。

## 2. 文件同步草案（longterm/docs-sync2/，repo 相對路徑）

以 longterm/docs-truth 三份為底（已含三項裁決後狀態），修正上列差異
（schedule 4,446、views 共 6、identity 缺 78 實測、APCS 重疊 2 列、
git main 9610cfa），並補模組進度：
- `README.md`：新增「長程模組層進度（階段 4–10）」段。
- `AGENTS.md`：長程階段改述為模組層已完成未整合、auth 僅設計。
- `PROJECT_STATUS.md`：§4 數字修正、§8 對帳更新、新增 §11 模組層。
- `docs/DEPLOY-CHECKLIST.md`：部署前檢查更新版（見 §3）。
模組層實跑驗證：`node --test` 44 tests 全綠（階段 4–10）。
草案未套用到 repo，待 coordinator/使用者核准後經 GitHub 同步。

## 3. 部署前檢查（結論：不得公開部署）

阻擋未完成：auth 未實作（31 routes grep 無 auth；3 個 review/ocr-review
POST 寫入端點裸露；route-guard 僅模組層完成未整合）、憑證輪替未確認、
secret scan 未跑、備份還原演練未做、research_only/PARTIAL 回傳過濾
未驗證。應完成未完成：rate limit（repo 無）、env 僅 DATABASE_URL
（.env.example 實測）、監控/告警未建、回滾未文件化、IDOR/稽核日誌
（backfill_audit 0 列）、repo 測試本次未重跑。已通過：機率維持 null、
health 端點不洩漏、資料缺口數字已標示。詳見 docs-sync2/docs/DEPLOY-CHECKLIST.md。

紅線遵守：落點/機率/適合/推薦未混用；無 auth 不公開部署結論維持；
null 未補 0（實測 quota 無 0 值填充）。
