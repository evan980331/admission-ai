// P10.0 Migration SQL Generator
// Generates migration SQL for the completeness management system
// Read-only: No DB writes, no modifications to original files.
// All SQL uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS for safety.

import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = process.cwd();
const SQL_DIR = path.join(ROOT, "data", "research", "p10-field-completeness", "sql");

// Migration SQL content
const migrationSQLs: Array<{ filename: string; content: string; description: string }> = [];

// Migration 017: Create historical_field_completeness table
migrationSQLs.push({
  filename: "017_historical_field_completeness.sql",
  description: "欄位級完整度追蹤表",
  content: [
    "-- 017_historical_field_completeness.sql",
    "-- P10.0: 欄位級完整度追蹤表",
    "-- 向下相容：CREATE TABLE IF NOT EXISTS，不影響現有表",
    "-- 每筆資料單位：一個欄位在特定年度×學校×科系×管道下的完整度狀態",
    "",
    "CREATE TABLE IF NOT EXISTS historical_field_completeness (",
    "  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),",
    "  admission_year  INTEGER NOT NULL CHECK (admission_year BETWEEN 100 AND 200),",
    "  school_code     TEXT NOT NULL,",
    "  department_code TEXT NOT NULL,",
    "  program_type    TEXT NOT NULL,",
    "  field_name      TEXT NOT NULL,",
    "  field_status    TEXT NOT NULL CHECK (field_status IN (",
    "    'verified','extracted','missing_source','not_collected',",
    "    'ocr_failed','manual_review','not_applicable','unknown'",
    "  )),",
    "  confidence      NUMERIC CHECK (confidence >= 0 AND confidence <= 100),",
    "  source_text     TEXT,",
    "  standardized_value TEXT,",
    "  source_image_id TEXT,",
    "  source_hash     TEXT,",
    "  bbox_x          INTEGER,",
    "  bbox_y          INTEGER,",
    "  verification_source TEXT,",
    "  verified_at     TIMESTAMPTZ,",
    "  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),",
    "  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),",
    "  UNIQUE (admission_year, school_code, department_code, program_type, field_name)",
    ");",
    "",
    "CREATE INDEX IF NOT EXISTS idx_hfc_year ON historical_field_completeness (admission_year);",
    "CREATE INDEX IF NOT EXISTS idx_hfc_school ON historical_field_completeness (school_code);",
    "CREATE INDEX IF NOT EXISTS idx_hfc_dept ON historical_field_completeness (department_code);",
    "CREATE INDEX IF NOT EXISTS idx_hfc_program ON historical_field_completeness (program_type);",
    "CREATE INDEX IF NOT EXISTS idx_hfc_field ON historical_field_completeness (field_name);",
    "CREATE INDEX IF NOT EXISTS idx_hfc_status ON historical_field_completeness (field_status);",
    "CREATE INDEX IF NOT EXISTS idx_hfc_confidence ON historical_field_completeness (confidence);",
  ].join("\n"),
});

// Migration 018: Create historical_source_evidence table
migrationSQLs.push({
  filename: "018_historical_source_evidence.sql",
  description: "欄位級來源證據表",
  content: [
    "-- 018_historical_source_evidence.sql",
    "-- P10.0: 欄位級來源證據表",
    "-- 取代 source_records + row_source_links 職能",
    "-- 每筆資料單位：一個欄位在特定來源圖片中的證據記錄",
    "",
    "CREATE TABLE IF NOT EXISTS historical_source_evidence (",
    "  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),",
    "  admission_year  INTEGER NOT NULL CHECK (admission_year BETWEEN 100 AND 200),",
    "  school_code     TEXT NOT NULL,",
    "  department_code TEXT NOT NULL,",
    "  field_name      TEXT NOT NULL,",
    "  source_image_id TEXT NOT NULL,",
    "  source_hash     TEXT NOT NULL,",
    "  source_type     TEXT NOT NULL CHECK (source_type IN ('photo','official_doc','university_doc')),",
    "  source_url      TEXT,",
    "  page_number     INTEGER,",
    "  bbox_x          INTEGER,",
    "  bbox_y          INTEGER,",
    "  bbox_width      INTEGER,",
    "  bbox_height     INTEGER,",
    "  ocr_confidence  NUMERIC CHECK (ocr_confidence >= 0 AND ocr_confidence <= 100),",
    "  extraction_method TEXT,",
    "  original_text   TEXT,",
    "  standardized_value TEXT,",
    "  field_status    TEXT NOT NULL CHECK (field_status IN (",
    "    'verified','extracted','missing_source','not_collected',",
    "    'ocr_failed','manual_review','not_applicable','unknown'",
    "  )),",
    "  verified_by     TEXT,",
    "  verified_at     TIMESTAMPTZ,",
    "  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),",
    "  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),",
    "  UNIQUE (admission_year, school_code, department_code, field_name, source_image_id)",
    ");",
    "",
    "CREATE INDEX IF NOT EXISTS idx_hse_year ON historical_source_evidence (admission_year);",
    "CREATE INDEX IF NOT EXISTS idx_hse_school ON historical_source_evidence (school_code);",
    "CREATE INDEX IF NOT EXISTS idx_hse_dept ON historical_source_evidence (department_code);",
    "CREATE INDEX IF NOT EXISTS idx_hse_field ON historical_source_evidence (admission_year, school_code, department_code, field_name);",
    "CREATE INDEX IF NOT EXISTS idx_hse_hash ON historical_source_evidence (source_hash);",
    "CREATE INDEX IF NOT EXISTS idx_hse_status ON historical_source_evidence (field_status);",
  ].join("\n"),
});

// Migration 019: Create historical_source_evidence_link table
migrationSQLs.push({
  filename: "019_historical_source_evidence_link.sql",
  description: "證據與資料行連結表",
  content: [
    "-- 019_historical_source_evidence_link.sql",
    "-- P10.0: 證據與資料行的欄位級連結表",
    "-- 支援同一欄位有多個來源證據",
    "",
    "CREATE TABLE IF NOT EXISTS historical_source_evidence_link (",
    "  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),",
    "  evidence_id      UUID NOT NULL REFERENCES historical_source_evidence(id) ON DELETE CASCADE,",
    "  table_name       TEXT NOT NULL CHECK (table_name IN (",
    "    'department_admissions','screening_subject_rules','second_stage_items',",
    "    'screening_sequences','apcs_requirements','review_requirements',",
    "    'special_requirements','tech_screening_items','historical_admission_results'", 
    "  )),",
    "  row_id           UUID NOT NULL,",
    "  field_name       TEXT NULL,",
    "  verification_level TEXT NOT NULL CHECK (verification_level IN (",
    "    'none','structural','cross_checked','primary_verified'", 
    "  )),",
    "  linked_at        TIMESTAMPTZ NOT NULL DEFAULT now(),",
    "  notes            TEXT,",
    "  UNIQUE (evidence_id, table_name, row_id, field_name)",
    ");",
    "",
    "CREATE INDEX IF NOT EXISTS idx_hsel_row ON historical_source_evidence_link (row_id, table_name);",
    "CREATE INDEX IF NOT EXISTS idx_hsel_evidence ON historical_source_evidence_link (evidence_id);",
    "CREATE INDEX IF NOT EXISTS idx_hsel_field ON historical_source_evidence_link (table_name, row_id, field_name);",
  ].join("\n"),
});

// Migration 020: Create historical_admission_results table
migrationSQLs.push({
  filename: "020_historical_admission_results.sql",
  description: "歷史錄取結果表（與招生規則分離）",
  content: [
    "-- 020_historical_admission_results.sql",
    "-- P10.0: 歷史錄取結果表",
    "-- 與招生規則（department_admissions）嚴格分離",
    "-- result_type 區分 aggregate（校系層級彙總統計）/ individual（個別考生層級記錄，嚴禁）",
    "",
    "CREATE TABLE IF NOT EXISTS historical_admission_results (",
    "  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),",
    "  admission_year     INTEGER NOT NULL CHECK (admission_year BETWEEN 100 AND 200),",
    "  school_code        TEXT NOT NULL,",
    "  department_code    TEXT NOT NULL,",
    "  program_type       TEXT NOT NULL,",
    "  result_type        TEXT NOT NULL CHECK (result_type IN ('aggregate','individual')),",
    "  -- 招生統計 (類別 B)",
    "  quota              INTEGER CHECK (quota IS NULL OR quota >= 0),",
    "  applicants_count   INTEGER CHECK (applicants_count IS NULL OR applicants_count >= 0),",
    "  first_stage_pass_count INTEGER CHECK (first_stage_pass_count IS NULL OR first_stage_pass_count >= 0),",
    "  second_stage_registered_count INTEGER CHECK (second_stage_registered_count IS NULL OR second_stage_registered_count >= 0),",
    "  admitted_count     INTEGER CHECK (admitted_count IS NULL OR admitted_count >= 0),",
    "  regular_admission_count INTEGER CHECK (regular_admission_count IS NULL OR regular_admission_count >= 0),",
    "  waitlist_count     INTEGER CHECK (waitlist_count IS NULL OR waitlist_count >= 0),",
    "  final_admission_count INTEGER CHECK (final_admission_count IS NULL OR final_admission_count >= 0),",
    "  -- 錄取分數 (類別 D)",
    "  minimum_admission_score TEXT,",
    "  admission_score_distribution TEXT,",
    "  -- 來源",
    "  source_id          UUID REFERENCES data_sources(id) ON DELETE SET NULL,",
    "  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),",
    "  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),",
    "  UNIQUE (admission_year, school_code, department_code, program_type, result_type)",
    ");",
    "",
    "CREATE INDEX IF NOT EXISTS idx_har_year ON historical_admission_results (admission_year);",
    "CREATE INDEX IF NOT EXISTS idx_har_school ON historical_admission_results (school_code);",
    "CREATE INDEX IF NOT EXISTS idx_har_dept ON historical_admission_results (department_code);",
    "CREATE INDEX IF NOT EXISTS idx_har_type ON historical_admission_results (result_type);",
  ].join("\n"),
});

// Migration 021: departments ADD academic_year
migrationSQLs.push({
  filename: "021_departments_add_academic_year.sql",
  description: "departments 新增 academic_year 欄位",
  content: [
    "-- 021_departments_add_academic_year.sql",
    "-- P10.0: departments 新增 academic_year 欄位",
    "-- 現有資料 academic_year = NULL，表示「跨年度主檔」",
    "-- 向下相容：不影響現有查詢",
    "",
    "ALTER TABLE departments",
    "  ADD COLUMN IF NOT EXISTS academic_year INTEGER CHECK (academic_year BETWEEN 100 AND 200);",
    "",
    "CREATE INDEX IF NOT EXISTS idx_departments_academic_year ON departments (academic_year);",
  ].join("\n"),
});

// Migration 022: department_admissions ADD superscreen fields
migrationSQLs.push({
  filename: "022_department_admissions_add_superscreen.sql",
  description: "department_admissions 新增超篩欄位",
  content: [
    "-- 022_department_admissions_add_superscreen.sql",
    "-- P10.0: department_admissions 新增超篩欄位與結果類型欄位",
    "",
    "ALTER TABLE department_admissions",
    "  ADD COLUMN IF NOT EXISTS admission_result_type TEXT CHECK (admission_result_type IN ('aggregate','individual')),",
    "  ADD COLUMN IF NOT EXISTS superscreen_marker TEXT CHECK (superscreen_marker IN ('*','--')),",
    "  ADD COLUMN IF NOT EXISTS superscreen_subjects TEXT;",
    "",
    "CREATE INDEX IF NOT EXISTS idx_dept_adm_result_type ON department_admissions (admission_result_type);",
  ].join("\n"),
});

// Migration 023: historical_results ADD result fields
migrationSQLs.push({
  filename: "023_historical_results_add_result_fields.sql",
  description: "historical_results 新增結果欄位",
  content: [
    "-- 023_historical_results_add_result_fields.sql",
    "-- P10.0: historical_results 新增結果類型欄位",
    "-- 與 historical_admission_results 相容",
    "",
    "ALTER TABLE historical_results",
    "  ADD COLUMN IF NOT EXISTS admission_result_type TEXT CHECK (admission_result_type IN ('aggregate','individual')),",
    "  ADD COLUMN IF NOT EXISTS result_year INTEGER CHECK (result_year BETWEEN 100 AND 200),",
    "  ADD COLUMN IF NOT EXISTS result_source TEXT;",
    "",
    "CREATE INDEX IF NOT EXISTS idx_hist_result_type ON historical_results (admission_result_type);",
  ].join("\n"),
});

// Rollback SQL
const rollbackSQL = [
  "-- P10.0 回滾 SQL（僅供審查，禁止執行）",
  "-- 回滾順序與建立順序相反",
  "-- 注意：DROP TABLE 會刪除所有資料，請謹慎執行",
  "",
  "-- 步驟 023: historical_results 移除欄位（無法簡單回滾 ADD COLUMN，需手動處理）",
  "-- ALTER TABLE historical_results DROP COLUMN IF EXISTS admission_result_type;",
  "-- ALTER TABLE historical_results DROP COLUMN IF EXISTS result_year;",
  "-- ALTER TABLE historical_results DROP COLUMN IF EXISTS result_source;",
  "",
  "-- 步驟 022: department_admissions 移除欄位",
  "-- ALTER TABLE department_admissions DROP COLUMN IF EXISTS admission_result_type;",
  "-- ALTER TABLE department_admissions DROP COLUMN IF EXISTS superscreen_marker;",
  "-- ALTER TABLE department_admissions DROP COLUMN IF EXISTS superscreen_subjects;",
  "",
  "-- 步驟 021: departments 移除欄位",
  "-- ALTER TABLE departments DROP COLUMN IF EXISTS academic_year;",
  "",
  "-- 步驟 020: 刪除 historical_admission_results 表",
  "-- DROP TABLE IF EXISTS historical_admission_results;",
  "",
  "-- 步驟 019: 刪除 historical_source_evidence_link 表",
  "-- DROP TABLE IF EXISTS historical_source_evidence_link;",
  "",
  "-- 步驟 018: 刪除 historical_source_evidence 表",
  "-- DROP TABLE IF EXISTS historical_source_evidence;",
  "",
  "-- 步驟 017: 刪除 historical_field_completeness 表",
  "-- DROP TABLE IF EXISTS historical_field_completeness;",
].join("\n");

// Import plan SQL
const importPlanSQL = [
  "-- P10.0 匯入資格檢查 SQL（僅供審查，禁止執行）",
  "-- 檢查各欄位是否符合匯入門檻",
  "",
  "-- 1. 系所代碼：必須 100% verified",
  "SELECT 'department_code' as field_name,",
  "       COUNT(*) as total,",
  "       COUNT(*) FILTER (WHERE field_status = 'verified') as verified,",
  "       CASE WHEN COUNT(*) FILTER (WHERE field_status = 'verified') = COUNT(*) ",
  "            THEN 'ELIGIBLE' ELSE 'BLOCKED' END as import_status",
  "FROM historical_field_completeness",
  "WHERE field_name = 'department_code'",
  "GROUP BY field_name;",
  "",
  "-- 2. 招生名額：必須 90% verified+extracted",
  "SELECT 'quota' as field_name,",
  "       COUNT(*) as total,",
  "       COUNT(*) FILTER (WHERE field_status IN ('verified','extracted')) as verified_plus_extracted,",
  "       CASE WHEN COUNT(*) FILTER (WHERE field_status IN ('verified','extracted'))::numeric / COUNT(*) >= 0.90 ",
  "            THEN 'ELIGIBLE' ELSE 'BLOCKED' END as import_status",
  "FROM historical_field_completeness",
  "WHERE field_name = 'quota'",
  "GROUP BY field_name;",
  "",
  "-- 3. 檢定標準：必須 70% verified+extracted",
  "SELECT 'check_standards' as field_name,",
  "       COUNT(*) as total,",
  "       COUNT(*) FILTER (WHERE field_status IN ('verified','extracted')) as verified_plus_extracted,",
  "       CASE WHEN COUNT(*) FILTER (WHERE field_status IN ('verified','extracted'))::numeric / COUNT(*) >= 0.70 ",
  "            THEN 'ELIGIBLE' ELSE 'BLOCKED' END as import_status",
  "FROM historical_field_completeness",
  "WHERE field_name LIKE '%requirement'",
  "GROUP BY field_name;",
  "",
  "-- 4. 檢查無孤兒資料（系所代碼無對應 departments 記錄）",
  "SELECT 'orphan_departments' as check_type,",
  "       COUNT(*) as count",
  "FROM historical_field_completeness hfc",
  "LEFT JOIN departments d ON hfc.department_code = d.department_code",
  "WHERE d.id IS NULL;",
  "",
  "-- 5. 檢查無跨年度重複",
  "SELECT 'cross_year_dup' as check_type,",
  "       COUNT(*) as count",
  "FROM (",
  "  SELECT admission_year, school_code, department_code, COUNT(*) as cnt",
  "  FROM historical_field_completeness",
  "  GROUP BY admission_year, school_code, department_code",
  "  HAVING COUNT(*) > 1",
  ") t;",
  "",
  "-- 6. 檢查 115 年資料未變",
  "SELECT 'year_115_dept_adm' as check_type,",
  "       COUNT(*) as count",
  "FROM department_admissions",
  "WHERE year = 115;",
].join("\n");

// Write all SQL files
fs.mkdirSync(SQL_DIR, { recursive: true });

for (const m of migrationSQLs) {
  fs.writeFileSync(path.join(SQL_DIR, m.filename), m.content);
  console.log("Generated: " + m.filename + " (" + m.description + ")");
}

fs.writeFileSync(path.join(SQL_DIR, "rollback.sql"), rollbackSQL);
console.log("Generated: rollback.sql");

fs.writeFileSync(path.join(SQL_DIR, "import-readiness-check.sql"), importPlanSQL);
console.log("Generated: import-readiness-check.sql");

console.log("\nMigration SQL generation complete. " + (migrationSQLs.length + 2) + " files in " + SQL_DIR);
