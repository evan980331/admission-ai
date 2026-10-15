/**
 * P5-R Neon read-only audit (SELECT only; never INSERT/UPDATE/DELETE/DDL).
 * Legal path: pg.Client with DATABASE_URL from .env.local, client.end() after.
 * Prints table counts, FK orphan counts, 008432/009432 rows, and one
 * application-path probe (schools->departments->admissions->programs join).
 * No credentials are printed. Exits 2 when DATABASE_URL is absent.
 * Usage: npx tsx scripts/p5r-neon-audit.ts
 */
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set; Neon audit unverifiable (never guessed).");
    process.exit(2);
  }
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const q = async (name: string, sql: string, params: unknown[] = []) => {
      const r = await client.query(sql, params);
      console.log(`${name} ${JSON.stringify(r.rows)}`);
    };
    await q("schools", "SELECT count(*) AS c FROM schools");
    await q("departments", "SELECT count(*) AS c FROM departments");
    await q("programs_115", "SELECT count(*) AS c FROM admission_programs WHERE year = 115");
    await q("admissions_115", "SELECT count(*) AS c FROM department_admissions WHERE year = 115");
    await q("subject_rules_115", "SELECT count(*) AS c FROM screening_subject_rules r JOIN department_admissions a ON a.id = r.admission_id WHERE a.year = 115");
    await q("second_stage_115", "SELECT count(*) AS c FROM second_stage_items i JOIN department_admissions a ON a.id = i.admission_id WHERE a.year = 115");
    await q("tech_groups_115", "SELECT count(*) AS c FROM tech_screening_groups g JOIN department_admissions a ON a.id = g.admission_id WHERE a.year = 115");
    await q("tech_items_115", "SELECT count(*) AS c FROM tech_screening_items i JOIN tech_screening_groups g ON g.id = i.group_id JOIN department_admissions a ON a.id = g.admission_id WHERE a.year = 115");
    await q("historical_results", "SELECT count(*) AS c FROM historical_results");
    await q("orphan_admissions", "SELECT count(*) AS c FROM department_admissions a LEFT JOIN departments d ON d.id = a.department_id WHERE d.id IS NULL");
    await q("orphan_departments", "SELECT count(*) AS c FROM departments d LEFT JOIN schools s ON s.id = d.school_id WHERE s.id IS NULL");
    await q("dup_admissions_115", "SELECT d.department_code, count(*) AS n FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = 115 GROUP BY 1 HAVING count(*) > 1");
    await q("tech_rows", "SELECT s.school_code, d.department_code, a.quota FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id WHERE a.year = 115 AND d.department_code IN ('008432','009432') ORDER BY 2");
    await q("tech_subjects", "SELECT d.department_code, count(r.id) AS subjects FROM screening_subject_rules r JOIN department_admissions a ON a.id = r.admission_id JOIN departments d ON d.id = a.department_id WHERE a.year = 115 AND d.department_code IN ('008432','009432') GROUP BY 1");
    await q("tech_groups", "SELECT d.department_code, g.weight, g.weight_status FROM tech_screening_groups g JOIN department_admissions a ON a.id = g.admission_id JOIN departments d ON d.id = a.department_id WHERE a.year = 115 AND d.department_code IN ('008432','009432') ORDER BY 1");
    await q("app_probe", "SELECT s.school_code, d.department_code, d.name FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = 115 AND p.program_type = 'application' ORDER BY 1, 2 LIMIT 3");
    await q("import_runs", "SELECT academic_year, status, records_processed, records_updated, error_count, parser_version, data_version, started_at, finished_at FROM data_import_runs ORDER BY started_at DESC LIMIT 8");
  } finally {
    await client.end();
  }
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p5r-neon-audit.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
