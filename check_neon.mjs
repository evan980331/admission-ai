import { Client } from "pg";
import fs from "node:fs";

try {
  const env = fs.readFileSync(".env.local", "utf8");
  const match = env.match(/DATABASE_URL=(.+)/);
  if (!match) {
    console.log("No DATABASE_URL found in .env.local");
    process.exit(0);
  }
  const client = new Client({ connectionString: match[1].trim() });
  await client.connect();
  console.log("Connected to Neon");

  // Check historical_field_completeness
  const r1 = await client.query(
    `SELECT field_name, field_status, COUNT(*) as cnt 
     FROM historical_field_completeness 
     GROUP BY field_name, field_status 
     ORDER BY field_name, field_status`
  );
  console.log("\n=== historical_field_completeness ===");
  r1.rows.forEach(r => console.log(`  ${r.field_name} | ${r.field_status} | ${r.cnt}`));

  // Check historical_source_evidence
  const r2 = await client.query(
    `SELECT field_name, field_status, COUNT(*) as cnt 
     FROM historical_source_evidence 
     GROUP BY field_name, field_status 
     ORDER BY field_name, field_status`
  );
  console.log("\n=== historical_source_evidence ===");
  r2.rows.forEach(r => console.log(`  ${r.field_name} | ${r.field_status} | ${r.cnt}`));

  // Check historical_admission_results
  const r3 = await client.query(
    `SELECT admission_year, school_code, department_code, quota, result_type 
     FROM historical_admission_results 
     ORDER BY admission_year, school_code, department_code 
     LIMIT 20`
  );
  console.log("\n=== historical_admission_results (first 20) ===");
  r3.rows.forEach(r => console.log(`  ${r.admission_year} | ${r.school_code} | ${r.department_code} | quota=${r.quota} | ${r.result_type}`));

  // Count total
  const r4 = await client.query(`SELECT COUNT(*) as cnt FROM historical_admission_results`);
  console.log(`\nTotal admission results: ${r4.rows[0].cnt}`);

  // Check data_sources
  const r5 = await client.query(`SELECT id, source_name, source_type, parser_version, data_version FROM data_sources`);
  console.log("\n=== data_sources ===");
  r5.rows.forEach(r => console.log(`  ${r.id} | ${r.source_name} | ${r.source_type} | ${r.parser_version} | ${r.data_version}`));

  await client.end();
} catch (e) {
  console.log("Error:", e.message);
}
