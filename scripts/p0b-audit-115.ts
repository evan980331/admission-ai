/**
 * P0-B 115 official-data integrity audit (READ-ONLY, re-runnable).
 * Only SELECTs inside BEGIN READ ONLY ... ROLLBACK plus local file reads.
 * Writes NOTHING to the database; prints one JSON document to stdout.
 * Needs DATABASE_URL in the environment (same convention as db/seed.ts).
 * Usage: npx tsx scripts/p0b-audit-115.ts
 */
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ path: ".env.local" });
dotenv.config();

const ROOT = process.cwd();

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = new pg.Client({ connectionString: url, statement_timeout: 20000 });
  await client.connect();
  const out: Record<string, unknown> = { generatedAt: new Date().toISOString(), year: 115 };
  try {
    await client.query("BEGIN READ ONLY");
    const q = async (k: string, sql: string, params: unknown[] = []) => {
      out[k] = (await client.query(sql, params)).rows;
    };
    await q("programs", "SELECT ap.program_type, COUNT(*) c FROM department_admissions a JOIN admission_programs ap ON ap.id=a.program_id WHERE a.year=115 GROUP BY 1");
    await q("universe", "SELECT COUNT(*) depts, COUNT(DISTINCT d.school_id) schools FROM department_admissions a JOIN departments d ON d.id=a.department_id WHERE a.year=115");
    await q("dup_keys", "SELECT year, department_id, program_id, COUNT(*) c FROM department_admissions GROUP BY 1,2,3 HAVING COUNT(*)>1");
    await q("orphans", "SELECT (SELECT COUNT(*) FROM department_admissions a LEFT JOIN departments d ON d.id=a.department_id WHERE d.id IS NULL) AS dept, (SELECT COUNT(*) FROM department_admissions a LEFT JOIN admission_programs p ON p.id=a.program_id WHERE p.id IS NULL) AS prog");
    await q("quota", "SELECT COUNT(*) total, COUNT(quota) nonnull, COUNT(*) FILTER (WHERE quota IS NULL) nulls FROM department_admissions WHERE year=115");
    await q("subject_rules", "SELECT COUNT(*) total, COUNT(requirement) req, COUNT(multiplier) mult, COUNT(*) FILTER (WHERE requirement='') req_empty FROM screening_subject_rules s JOIN department_admissions a ON a.id=s.admission_id WHERE a.year=115");
    await q("sequences", "SELECT kind, COUNT(*) total, COUNT(subjects) subjects_nonnull, COUNT(description) descr FROM screening_sequences q JOIN department_admissions a ON a.id=q.admission_id WHERE a.year=115 GROUP BY 1");
    await q("stage2", "SELECT COUNT(*) total, COUNT(requirement) req, COUNT(weight) w FROM second_stage_items x JOIN department_admissions a ON a.id=x.admission_id WHERE a.year=115");
    await q("specials", "SELECT kind, COUNT(*) total, COUNT(value) nonnull, COUNT(*) FILTER (WHERE value='') empty FROM special_requirements sp JOIN department_admissions a ON a.id=sp.admission_id WHERE a.year=115 GROUP BY 1 ORDER BY 1");
    await q("sources", "SELECT ds.source_type, ds.data_version, ds.parser_version, COUNT(*) c FROM department_admissions a LEFT JOIN data_sources ds ON ds.id=a.source_id WHERE a.year=115 GROUP BY 1,2,3");
    await q("children", "SELECT (SELECT COUNT(DISTINCT admission_id) FROM screening_subject_rules) AS subj_depts, (SELECT COUNT(DISTINCT admission_id) FROM screening_sequences) AS seq_depts, (SELECT COUNT(DISTINCT admission_id) FROM second_stage_items) AS stage2_depts, (SELECT COUNT(DISTINCT admission_id) FROM special_requirements) AS special_depts");
    await client.query("ROLLBACK");
  } finally {
    await client.end();
  }
  const depDir = path.join(ROOT, "data", "raw", "official", "115", "application", "departments");
  const files = fs.readdirSync(depDir);
  out["local_files"] = {
    htm: files.filter((f) => f.endsWith(".htm")).length,
    meta: files.filter((f) => f.endsWith(".htm.meta.json")).length,
  };
  console.log(JSON.stringify(out, null, 1));
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p0b-audit-115.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
