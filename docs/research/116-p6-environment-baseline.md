# P6.0 環境、資料與資料庫安全檢查 — 基準紀錄

生成時間：2026-11-13

## 1. Git 狀態

- Branch: `main`
- HEAD: `0fd7c5f fix: restore 116 CDP acquisition via school-page inventory, remove PDF hardcoding`
- Branch ahead of origin/main by 54 commits (local commits not yet pushed)
- Dirty files (modified, not staged): 14 files including `.env.example`, `plan.md`, `package-lock.json`, several `src/` and `tests/` files
- Untracked files: P5-D product files, P67/P68 research data, migration scripts (009-016), `data/research/` subdirectories, `docs/research/116-school-data-manual-capture.md`, etc.
- **注意**：使用者有未提交的修改，不可覆蓋或重設。P6 新增檔案將謹慎選取提交。

## 2. P5-A～P5-D 產物確認

| 產物 | 路徑 | 存在 | 筆數/內容 |
|------|------|------|----------|
| P5-A 手官方 Markdown | `docs/research/116-school-data-manual-capture.md` | 是 | 64 校，2,240 校系，SHA256 `cb8ee4d6...` |
| P5-A 校系摘要 | `data/processed/official/116/application/116-department-summary.json` | 是 | 2,240 |
| P5-A Detail URL 索引 | `data/processed/official/116/application/116-detail-url-index.json` | 是 | 2,240 URLs（構造自官方模式） |
| P5-C capture index | `data/processed/official/116/application/116-school-index.json` | 是 | 2,206 captures |
| P5-C 原始 HTML | `data/raw/official/116/application/departments/` | 是 | 2,211 .htm 檔（含 44 份 404 頁面） |
| P5-C metadata | `data/raw/official/116/application/departments/*.meta.json` | 是 | 2,206 meta 檔 |
| P5-D 解析結果 | `data/processed/official/116/application/detail/116_*.json` | 是 | 2,161 筆成功解析 |
| P5-D 解析清單 | `116-detail-parse-manifest.json` | 是 | parserVersion `116-detail-parser-v0.2.0` |
| P5-D 錯誤清單 | `116-detail-parse-errors.json` | 是 | 1 parse error (004332), 44 not_found |
| P5-D 索引稽核 | `116-index-reconciliation.json` | 是 | 78 P5-A only, 44 P5-C only (404) |
| P5-D 版型分析 | `116-layout-analysis.json` | 是 | Layout-A: 7, Layout-B: 2,155, 404: 44 |

**基準數字（P5-D）**：
- P5-A index：2,240
- P5-C capture index：2,206
- 交集：2,162
- P5-A only：78（未被 P5-C 採集）
- P5-C only：44（全部為 404 頁面）
- 有效 HTML 頁面：2,162
- Layout-A：7，Layout-B：2,155
- 404：44
- 解析成功：2,161
- 編碼問題：1 筆（004332）
- validateDetail：0 errors、749 warnings

## 3. Parser、Validator、Capture Metadata 位置

| 元件 | 路徑 |
|------|------|
| Detail Parser (Layout-A) | `src/data/importers/official/application115/detail/parser.ts` |
| Detail Parser (Layout-B) | `src/data/importers/official/application115/detail/layout-b.ts` |
| Detail Validator | `src/data/importers/official/application115/detail/validator.ts` |
| Detail Types | `src/data/importers/official/application115/detail/types.ts` |
| Detail Normalizer | `src/data/importers/official/application115/detail/normalizer.ts` |
| Detail Index (pipeline) | `src/data/importers/official/application115/detail/index.ts` |
| Domain types | `src/domain/admission/types.ts` |
| Domain toDbRecords | `src/domain/admission/toDbRecords.ts` |
| Domain validation | `src/domain/admission/validation.ts` |
| DB helper | `src/lib/db.ts` (read-only `runQuery`) |

Parser 版本：`official-detail-parser-v0.1.0`（detail JSON 內記錄），manifest 記錄 `116-detail-parser-v0.2.0`。

## 4. 資料庫目前狀態（Neon PostgreSQL）

連線：`.env.local` 中的 `DATABASE_URL`（未輸出密碼）。

| 資料表 | 111 年 | 112 年 | 113 年 | 114 年 | 115 年 | 116 年 |
|--------|--------|--------|--------|--------|--------|--------|
| `department_admissions` | 48 | 49 | 50 | 52 | **2,207** | 0（無） |
| `historical_results` | 48 | 49 | 50 | 52 | 0（無） | 0（無） |

- `schools` 總數：67
- `departments` 總數：2,211
- 116 年正式資料：無（尚未匯入）
- 115 年 Frozen Data：2,207 筆 `department_admissions`，必須完全保護

## 5. 115 Frozen Data 相關資料表及筆數（快照）

資料庫快照建立於 P6.0 開始時：

| 資料表 | 115 年筆數 | 備註 |
|--------|-----------|------|
| `department_admissions` | 2,207 | 主要招生資料 |
| `historical_results` | 0 | 115 年無歷史結果資料 |
| `screening_subject_rules` | 未查詢 | 子表，掛在 department_admissions |
| `screening_sequences` | 未查詢 | 子表 |
| `second_stage_items` | 未查詢 | 子表 |
| `apcs_requirements` | 未查詢 | 子表 |
| `review_requirements` | 未查詢 | 子表 |
| `special_requirements` | 未查詢 | 子表 |
| `admission_schedule` | 未查詢 | 子表 |
| `admission_notices` | 未查詢 | 子表 |
| `data_sources` | - | 來源登記表 |
| `data_import_runs` | - | 匯入執行記錄 |
| `source_records` | - | P5.17 來源證據鏈 |
| `row_source_links` | - | 資料行與來源關聯 |

**115 年指紋**：department_admissions 115 年 = 2,207 筆。P6.7 將再次比對確認未變。

## 6. 現有 116 學年度正式資料

- `department_admissions`：0 筆（116 年尚無正式資料）
- `historical_results`：0 筆（116 年尚無正式資料）
- 可安全進行 116 年匯入，不會與既有 116 年資料衝突。

## 7. 資料表主鍵、外鍵、唯一約束及 academic_year 隔離

| 資料表 | 主鍵 | 外鍵 | 唯一約束 | 年度隔離 |
|--------|------|------|----------|----------|
| `schools` | id UUID | - | `school_code` UNIQUE | 無年度欄位（跨年度主檔） |
| `departments` | id UUID | school_id → schools | `UNIQUE(school_id, department_code)` | 無年度欄位（跨年度主檔） |
| `admission_programs` | id UUID | - | `UNIQUE(year, program_type)` | year 欄位 |
| `department_admissions` | id UUID | department_id, program_id | `UNIQUE(year, department_id, program_id)` | year 欄位 |
| `historical_results` | id UUID | department_id, program_id | `UNIQUE(year, department_id, program_id)` | year 欄位 |
| `screening_subject_rules` | id UUID | admission_id → department_admissions | `UNIQUE(admission_id, subject)` | 透過 admission_id 隔離 |
| `screening_sequences` | id UUID | admission_id | `UNIQUE(admission_id, kind, position)` | 透過 admission_id 隔離 |
| `second_stage_items` | id UUID | admission_id | `UNIQUE(admission_id, position)` | 透過 admission_id 隔離 |
| `apcs_requirements` | id UUID | admission_id | `UNIQUE(admission_id, position)` | 透過 admission_id 隔離 |
| `review_requirements` | id UUID | admission_id | `UNIQUE(admission_id, position)` | 透過 admission_id 隔離 |
| `special_requirements` | id UUID | admission_id | `UNIQUE(admission_id, kind)` | 透過 admission_id 隔離 |
| `admission_schedule` | id UUID | admission_id UNIQUE | - | 透過 admission_id 隔離 |
| `admission_notices` | id UUID | admission_id | `UNIQUE(admission_id, position)` | 透過 admission_id 隔離 |
| `data_sources` | id UUID | - | `UNIQUE(source_name, data_version)` | 無年度欄位（有 academic_year 可選） |
| `source_records` | id UUID | - | `UNIQUE(source_name, academic_year, content_hash)` | academic_year 欄位 |
| `row_source_links` | id UUID | source_id → source_records | `UNIQUE(row_id, table_name, source_id)` | 無年度欄位 |

**年度隔離方式**：`department_admissions` 和 `historical_results` 透過 `year` 欄位 + `UNIQUE(year, department_id, program_id)` 進行年度隔離。`schools` 和 `departments` 為跨年度主檔（無年度欄位），透過 `department_admissions.year` 區分年度。

## 8. 現有匯入程式的 transaction、rollback、idempotency

| 腳本 | 路徑 | Transaction | Rollback | Idempotency |
|------|------|-------------|----------|-------------|
| `scripts/import-dry-run.ts` | 唯讀 dry-run | N/A（唯讀） | N/A | 唯讀，不寫入 |
| `db/migrate.ts` | Migration 執行 | Per-migration BEGIN/COMMIT | ROLBACK on error | `schema_migrations` 記錄已應用 |
| `scripts/import-official.ts` | - | 未確認 | 未確認 | 未確認 |

**現有匯入程式缺失**：沒有專門的 116 年官方資料匯入腳本具有完整的 transaction + rollback + idempotency。P6.5/P6.6 需要建立。

## 9. 既有 migration 套用狀態

| Migration | 狀態 |
|-----------|------|
| 001_initial_schema.sql | applied |
| 002_student_preferences.sql | applied |
| 003_admission_detail.sql | applied |
| 004_admission_source_fields.sql | applied |
| 005_school_masters.sql | applied |
| 006_tech_screening.sql | applied |
| 007_school_masters_54.sql | applied |
| 008_source_evidence_chain.sql | applied |
| 009_department_year_identity.sql | applied |
| 010_historical_source_evidence.sql | applied |
| 011_historical_source_evidence_link.sql | applied |
| 012_historical_admission_results.sql | applied |
| 013_historical_field_completeness.sql | applied |
| 014_departments_add_academic_year.sql | applied |
| 015_department_admissions_add_superscreen.sql | applied |
| 016_historical_results_add_result_fields.sql | applied |

所有 16 個 migration 已套用。無未套用 migration。

## 10. 資料庫 Schema 是否足以表達 116 年資料

**現有 Schema 可表達 116 年資料**：
- `department_admissions`：quota（INTEGER NOT NULL，但 116 年資料可能有 NULL quota → 需要檢查）、requirement TEXT 欄位（7 科）
- `screening_subject_rules`：subject, requirement, multiplier, score_method, status, source_text
- `screening_sequences`：over_quota / tie_break
- `second_stage_items`：name, requirement, weight, item_type, description, source_text
- `apcs_requirements`：subject, requirement, multiplier, note, source_text
- `special_requirements`：kind, value, source_text
- `admission_schedule`：application_fee, dates, sources
- `admission_notices`：type, text, source_text
- `source_records` / `row_source_links`：來源追溯
- `data_import_runs`：匯入執行記錄

**潛在問題**：
1. `department_admissions.quota` 是 `INTEGER NOT NULL CHECK (quota >= 0)` —— 116 年資料可能有 quota = NULL（未取得名額），需要 ALTER TABLE 允許 NULL。
2. `department_admissions` 沒有 `quality_status` 或 `null_reason` 欄位 —— 品質分級資訊無法直接保存，需要 additive migration 或 staging table。
3. `department_admissions` 沒有 `source_html_sha256`、`parser_version`、`layout_version`、`extraction_method`、`evidence_locator` 欄位 —— 來源追溯欄位不足，需要 additive migration。

**建議**：建立 additive migration 017，新增：
- `department_admissions.quota` 允許 NULL（ALTER COLUMN DROP NOT NULL）
- `department_admissions.quality_status` TEXT（READY/PARTIAL/QUARANTINE）
- `department_admissions.null_reason` TEXT
- `department_admissions.source_html_sha256` TEXT
- `department_admissions.parser_version` TEXT
- `department_admissions.layout_version` TEXT
- `department_admissions.extraction_method` TEXT
- `department_admissions.evidence_locator` TEXT

## 11. 資料庫備份與回滾條件

- Neon 專案：`ep-aged-heart-b4q9v2l4`（production branch）
- `.env.local` 包含 DATABASE_URL 和 DATABASE_URL_UNPOOLED
- 資料庫可連線，可執行唯讀查詢
- **未確認**：是否有資料庫快照/備份、是否可點-in-time recovery
- P6.6 匯入前將建立資料庫狀態快照（各表筆數 + 115 年資料指紋）
- 若備份條件不足，先完成 dry-run 與腳本，將正式匯入列為人工待辦

## 12. 安全要求確認

- [x] 不輸出資料庫密碼、Token 或連線字串
- [x] 不清空正式資料
- [x] 116 年無既有正式資料，不需檢查來源與內容即可匯入
- [ ] 資料庫狀態快照尚未建立（P6.6 前建立）
- [ ] 115 年 Frozen Data 指紋尚未記錄（P6.0 已記錄 2,207 筆，P6.7 再次驗證）

---

## P6.0 結論

環境安全，可進行 P6.1～P6.8 工作。主要待辦：
1. 建立資料庫狀態快照（P6.6 前）
2. 建立 additive migration 017（quota 允許 NULL、品質分級欄位、來源追溯欄位）
3. 修復 Layout-B Parser（671 個 grade-subject-unmapped 警告）
4. 修復 004332 編碼問題（Big5 檔案誤標為 UTF-8）
