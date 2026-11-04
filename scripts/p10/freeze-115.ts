/**
 * P11.0 — 115 freeze fingerprint.
 *
 * Prints a deterministic digest of every 115 row plus child-table counts so the
 * historical import can prove 115 was not modified.
 *
 * Usage:
 *   npx tsx scripts/p10/freeze-115.ts            # print
 *   npx tsx scripts/p10/freeze-115.ts --save     # write baseline JSON
 *   npx tsx scripts/p10/freeze-115.ts --check    # compare against baseline
 */

import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const BASELINE = path.join(process.cwd(), "data/research/p10-official/freeze-115.json");

async function fingerprint(client: pg.Client) {
  const admissions = await client.query(
    `SELECT md5(coalesce(string_agg(t, '|' ORDER BY t), '')),
            count(*)::int AS n
       FROM (
         SELECT concat_ws('~', id, year, department_id, program_id,
                coalesce(quota::text,''), coalesce(chinese_requirement,''),
                coalesce(english_requirement,''), coalesce(math_a_requirement,''),
                coalesce(math_b_requirement,''), coalesce(social_requirement,''),
                coalesce(science_requirement,''), coalesce(english_listening_requirement,''),
                coalesce(screening_ratio_1::text,''), coalesce(screening_score_1,''),
                coalesce(final_quota::text,''), coalesce(superscreen_marker,''),
                coalesce(admission_result_type,''), updated_at::text) AS t
           FROM department_admissions WHERE year = 115
       ) s`,
  );
  const counts = await client.query(
    `SELECT
       (SELECT count(*)::int FROM department_admissions WHERE year = 115) AS admissions_115,
       (SELECT count(*)::int FROM screening_subject_rules r
          JOIN department_admissions da ON da.id = r.admission_id WHERE da.year = 115) AS rules_115,
       (SELECT count(*)::int FROM second_stage_items ssi
          JOIN department_admissions da ON da.id = ssi.admission_id WHERE da.year = 115) AS second_stage_115,
       (SELECT count(*)::int FROM tech_screening_groups t JOIN department_admissions da ON da.id = t.admission_id
          WHERE da.year = 115) AS tech_groups_115,
       (SELECT count(*)::int FROM tech_screening_items i JOIN department_admissions da ON da.id = i.admission_id
          WHERE da.year = 115) AS tech_items_115`,
  );
  return {
    generatedAt: new Date().toISOString(),
    admissionsDigest: admissions.rows[0].md5 as string,
    counts: counts.rows[0] as Record<string, number>,
  };
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set");
    process.exit(2);
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const fp = await fingerprint(client);
    console.log(JSON.stringify(fp, null, 2));

    if (process.argv.includes("--save")) {
      fs.mkdirSync(path.dirname(BASELINE), { recursive: true });
      fs.writeFileSync(BASELINE, JSON.stringify(fp, null, 2) + "\n");
      console.log(`baseline written: ${path.relative(process.cwd(), BASELINE)}`);
    }

    if (process.argv.includes("--check")) {
      if (!fs.existsSync(BASELINE)) {
        console.error("no baseline; run with --save first");
        process.exit(2);
      }
      const base = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
      const same =
        base.admissionsDigest === fp.admissionsDigest &&
        JSON.stringify(base.counts) === JSON.stringify(fp.counts);
      console.log(same ? "115 UNCHANGED" : "115 CHANGED");
      if (!same) {
        console.log("baseline:", JSON.stringify(base));
        process.exit(1);
      }
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
