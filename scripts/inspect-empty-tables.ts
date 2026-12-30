import { Client } from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const client = new Client({ connectionString: process.env.DATABASE_URL });

async function main() {
  await client.connect();
  console.log("Connected to Neon\n");

  const emptyTables = [
    'department_year_identity',
    'historical_source_evidence',
    'historical_source_evidence_link',
    'historical_field_completeness',
    'historical_admission_results'
  ];

  for (const table of emptyTables) {
    try {
      // Check if table exists
      const existsRes = await client.query(
        "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1)",
        [table]
      );
      const exists = existsRes.rows[0].exists;
      console.log(table + ": exists = " + exists);

      if (exists) {
        // Try to select from it
        try {
          const countRes = await client.query('SELECT COUNT(*) as cnt FROM "' + table + '"');
          console.log("  row count: " + countRes.rows[0].cnt);
        } catch (e) {
          console.log("  select error: " + e.message);
        }

        // Check columns
        const colsRes = await client.query(
          "SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position",
          [table]
        );
        console.log("  columns (" + colsRes.rows.length + "):");
        for (const c of colsRes.rows) {
          console.log("    - " + c.column_name + " (" + c.data_type + ")");
        }
      }
    } catch (e) {
      console.log(table + ": error - " + e.message);
    }
  }

  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
