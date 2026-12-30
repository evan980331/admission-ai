import { Client } from "pg";
import * as fs from "node:fs";
import * as path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const client = new Client({ connectionString: url });

async function main() {
  await client.connect();
  console.log("Connected to Neon");

  // 1. List all tables
  const tablesRes = await client.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
  );
  console.log("\n=== TABLES ===");
  for (const t of tablesRes.rows) {
    console.log("  - " + t.table_name);
  }

  // 2. List all columns for key tables
  const keyTables = [
    'schools','departments','department_admissions','historical_results',
    'screening_subject_rules','screening_sequences','second_stage_items',
    'apcs_requirements','review_requirements','special_requirements',
    'tech_screening_groups','tech_screening_items',
    'admission_schedule','admission_notices',
    'data_sources','data_import_runs','schema_migrations','model_versions',
    'source_records','row_source_links','classification_evidence',
    'other_review_decisions','backfill_audit',
    'department_year_identity','historical_source_evidence',
    'historical_source_evidence_link','historical_field_completeness',
    'historical_admission_results'
  ];

  for (const table of keyTables) {
    try {
      const colsRes = await client.query(
        "SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position",
        [table]
      );
      console.log("\n=== " + table + " (" + colsRes.rows.length + " columns) ===");
      for (const c of colsRes.rows) {
        console.log("    " + c.column_name + ": " + c.data_type + " " + (c.is_nullable === 'YES' ? 'NULL' : 'NOT NULL') + " " + (c.column_default ? 'DEFAULT ' + c.column_default : ''));
      }
    } catch (e) {
      console.log("\n=== " + table + ": NOT FOUND ===");
    }
  }

  // 3. Row counts for key tables
  console.log("\n=== ROW COUNTS ===");
  for (const table of keyTables) {
    try {
      const countRes = await client.query('SELECT COUNT(*) as cnt FROM "' + table + '"');
      console.log("  " + table + ": " + countRes.rows[0].cnt);
    } catch (e) {
      // table doesn't exist
    }
  }

  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
