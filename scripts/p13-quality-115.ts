/**
 * P13.C — record 115 quality_status from the per-school gate reports.
 *
 * Input: data/research/p13-completion/gate-115/<school>.json
 * (each produced by `normalize-admission-115.ts --school <code>`).
 *
 * A school whose gate report has 0 errors is READY; otherwise PARTIAL with
 * null_reason derived from the failing checks. No rule is changed and no
 * admission row is created or deleted; only quality_status/null_reason are
 * written. TEST fixtures keep their QUARANTINE marker.
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const { Client } = pg;
const APPLY = process.argv.includes("--apply");
const DIR = path.join(process.cwd(), "data", "research", "p13-completion", "gate-115");

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL not set");
    process.exit(1);
  }
  const files = fs.readdirSync(DIR).filter((f) => /^\d{3}\.json$/.test(f));
  const verdicts: { school: string; status: "READY" | "PARTIAL"; reasons: string[]; errors: number }[] = [];
  for (const f of files) {
    const school = f.slice(0, 3);
    const j = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
    const errors = Number(j.errors ?? 0);
    const reasons = [...new Set(
      (j.error_details ?? [])
        .filter((i: any) => i.level === "error")
        .map((i: any) => String(i.check)),
    )] as string[];
    verdicts.push({ school, status: errors === 0 ? "READY" : "PARTIAL", reasons, errors });
  }
  const ready = verdicts.filter((v) => v.status === "READY");
  const partial = verdicts.filter((v) => v.status === "PARTIAL");
  console.log(`gate reports: ${verdicts.length} (READY schools ${ready.length}, PARTIAL ${partial.length})`);
  for (const p of partial) console.log(`  PARTIAL ${p.school}: ${p.reasons.join(",") || "unknown"}`);

  const client = new Client({ connectionString: url });
  await client.connect();

  const reasonFor = (v: { reasons: string[] }) => {
    const map: Record<string, string> = {
      "db-raw-drift": "secondStageRowCountDrift",
      "raw-missing": "rawMissing",
      "raw-reparse": "reparseFailed",
      "raw-revalidate": "revalidateFailed",
      "tech-unmapped-subject": "techUnmappedSubject",
    };
    const out = [...new Set(v.reasons.map((r) => map[r] ?? r))];
    return out.join(",") || "gateFailed";
  };

  try {
    await client.query("BEGIN");
    const res = await client.query(
      `UPDATE department_admissions da
       SET quality_status = v.status,
           null_reason = CASE WHEN v.status = 'READY' THEN NULL ELSE v.reason END,
           updated_at = now()
       FROM (SELECT unnest($1::text[]) AS school, unnest($2::text[]) AS status, unnest($3::text[]) AS reason) v
       JOIN departments d ON d.department_code LIKE v.school || '%'
       WHERE da.year = 115 AND da.department_id = d.id
         AND NOT EXISTS (
           SELECT 1 FROM schools s WHERE s.id = d.school_id AND s.school_code LIKE 'TEST%'
         )`,
      [verdicts.map((v) => v.school), verdicts.map((v) => v.status), verdicts.map((v) => reasonFor(v))],
    );
    await client.query("COMMIT");
    console.log(`apply: updated ${res.rowCount} rows`);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }

  const after = (await client.query(
    `SELECT quality_status, count(*)::int n FROM department_admissions WHERE year = 115 GROUP BY 1 ORDER BY 1`)).rows;
  console.log("115 quality distribution:", JSON.stringify(after));
  await client.end();
  fs.writeFileSync(path.join(DIR, "verdicts.json"), JSON.stringify({ generatedAt: new Date().toISOString(), verdicts }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
