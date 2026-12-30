import { Client } from "pg";

async function main() {
  const c = new Client({
    connectionString: process.env.DATABASE_URL_UNPOOLED,
    ssl: { rejectUnauthorized: false },
  });
  await c.connect();

  // Check existing tables
  const tables = await c.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name"
  );
  console.log("=== Tables ===");
  for (const t of tables.rows) console.log("  ", t.table_name);

  // Check schools count
  const schools = await c.query("SELECT count(*) FROM schools");
  console.log("\nschools count:", schools.rows[0].count);

  const depts = await c.query("SELECT count(*) FROM departments");
  console.log("departments count:", depts.rows[0].count);

  for (const y of [111, 112, 113, 114, 115]) {
    const adm = await c.query(
      "SELECT count(*) FROM department_admissions WHERE year = $1",
      [y]
    );
    console.log(`department_admissions ${y}:`, adm.rows[0].count);
  }

  // Sample schools
  const sampleSchools = await c.query(
    "SELECT school_code, name FROM schools ORDER BY school_code LIMIT 30"
  );
  console.log("\nSample schools:");
  for (const s of sampleSchools.rows) {
    console.log("  ", s.school_code, "|", s.name);
  }

  // Check data_sources
  const sources = await c.query("SELECT * FROM data_sources ORDER BY source_name");
  console.log("\n=== data_sources ===");
  for (const s of sources.rows) {
    console.log(
      "  ",
      s.source_name,
      "|",
      s.source_type,
      "|",
      s.academic_year,
      "|",
      s.import_approved
    );
  }

  await c.end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
