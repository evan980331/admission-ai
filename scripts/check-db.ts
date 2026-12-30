import { Client } from "pg";

async function main() {
  const c = new Client({
    connectionString: process.env.DATABASE_URL_UNPOOLED,
    ssl: { rejectUnauthorized: false },
  });
  await c.connect();

  const queries: [string, string][] = [
    ["115 department_admissions", "SELECT count(*) FROM department_admissions WHERE year = 115"],
    ["115 screening_subject_rules", "SELECT count(*) FROM screening_subject_rules WHERE year = 115"],
    ["115 second_stage_items", "SELECT count(*) FROM second_stage_items ssi JOIN department_admissions da ON da.id = ssi.admission_id WHERE da.year = 115"],
    ["115 tech_screening_groups", "SELECT count(*) FROM tech_screening_groups tsg JOIN department_admissions da ON da.id = tsg.admission_id WHERE da.year = 115"],
    ["115 tech_screening_items", "SELECT count(*) FROM tech_screening_items tsi JOIN department_admissions da ON da.id = tsi.admission_id WHERE da.year = 115"],
    ["115 screening rules with multiplier", "SELECT count(*) FROM screening_subject_rules WHERE year = 115 AND multiplier IS NOT NULL"],
    ["115 departments with tech", "SELECT count(DISTINCT da.id) FROM department_admissions da JOIN tech_screening_groups tsg ON tsg.admission_id = da.id WHERE da.year = 115"],
    ["115 admissions with second_stage_items", "SELECT count(DISTINCT da.id) FROM department_admissions da JOIN second_stage_items ssi ON ssi.admission_id = da.id WHERE da.year = 115"],
  ];

  for (const [label, sql] of queries) {
    const r = await c.query(sql);
    console.log(`${label}: ${r.rows[0].count}`);
  }

  // Sample some screening rules to understand the data structure
  const sample = await c.query(
    "SELECT subject, requirement, multiplier, score_method FROM screening_subject_rules WHERE year = 115 LIMIT 10"
  );
  console.log("\nSample screening rules:");
  for (const row of sample.rows) {
    console.log(`  ${row.subject} | ${row.requirement} | mult=${row.multiplier} | method=${row.score_method}`);
  }

  await c.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
