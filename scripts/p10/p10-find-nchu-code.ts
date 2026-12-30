import { Client } from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const client = new Client({ connectionString: process.env.DATABASE_URL });

async function main() {
  await client.connect();
  
  // Find NCHU school code
  const schoolsRes = await client.query(
    "SELECT school_code, name FROM schools WHERE name LIKE '%中興%' OR name LIKE '%中興大學%' OR school_code = '005'"
  );
  console.log("Schools matching 中興 or code 005:");
  for (const s of schoolsRes.rows) {
    console.log("  school_code=" + s.school_code + " name=" + s.name);
  }
  
  // Check what schools have NCHU-like names
  const allSchoolsRes = await client.query(
    "SELECT school_code, name FROM schools ORDER BY school_code"
  );
  console.log("\nAll schools:");
  for (const s of allSchoolsRes.rows) {
    console.log("  " + s.school_code + ": " + s.name);
  }
  
  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
