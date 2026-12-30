/**
 * P0-I.1 READ-ONLY audit for the admission-results inventory (part B).
 * SELECT only; never INSERT/UPDATE/DELETE/DDL. Prints, per result class:
 * row counts by year, source attribution (source_type), and field-level
 * null coverage, so the research report can state evidence, not guesses.
 * No credentials are printed. Exits 2 when DATABASE_URL is absent.
 * Usage: npx tsx scripts/p0i-results-inventory.ts [--json out.json]
 */
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ path: ".env.local" });
dotenv.config();

const DRAFT_SAFE = true; // marker: this script has no write path at all.

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set; results inventory unverifiable (never guessed).");
    process.exit(2);
  }
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, statement_timeout: 20000 });
  await client.connect();
  const out: Record<string, unknown> = { generatedAt: new Date().toISOString(), mode: "read-only inventory audit (no writes)" };
  try {
    await client.query("BEGIN READ ONLY");
    const q = async (name: string, sql: string, params: unknown[] = []) => {
      const r = await client.query(sql, params);
      out[name] = r.rows;
    };

    // --- Class 1/3: historical_results (stage-1 counts / final admission) ---
    await q("historical_results_total", "SELECT count(*)::int AS c FROM historical_results");
    await q("historical_results_by_year", "SELECT year, count(*)::int AS c FROM historical_results GROUP BY 1 ORDER BY 1");
    await q("historical_results_by_source", `
      SELECT s.source_type, s.source_name, count(h.id)::int AS c
      FROM historical_results h LEFT JOIN data_sources s ON s.id = h.source_id
      GROUP BY 1, 2 ORDER BY 3 DESC`);
    await q("historical_results_field_coverage", `
      SELECT count(*)::int AS rows,
             count(*) FILTER (WHERE quota IS NOT NULL)::int AS quota_n,
             count(*) FILTER (WHERE applicants IS NOT NULL)::int AS applicants_n,
             count(*) FILTER (WHERE screened IS NOT NULL)::int AS screened_n,
             count(*) FILTER (WHERE second_stage IS NOT NULL)::int AS second_stage_n,
             count(*) FILTER (WHERE admitted IS NOT NULL)::int AS admitted_n,
             count(*) FILTER (WHERE waitlisted IS NOT NULL)::int AS waitlisted_n,
             count(*) FILTER (WHERE minimum_score IS NOT NULL)::int AS minimum_score_n,
             count(*) FILTER (WHERE average_score IS NOT NULL)::int AS average_score_n,
             count(*) FILTER (WHERE source_id IS NOT NULL)::int AS source_id_n
      FROM historical_results`);

    // --- Class 2: rules side (NOT results; recorded to prevent conflation) ---
    await q("admissions_by_year", "SELECT year, count(*)::int AS c, count(*) FILTER (WHERE quota IS NOT NULL)::int AS quota_n, count(*) FILTER (WHERE screening_ratio_1 IS NOT NULL)::int AS ratio1_n, count(*) FILTER (WHERE final_quota IS NOT NULL)::int AS final_quota_n FROM department_admissions GROUP BY 1 ORDER BY 1");
    await q("subject_rules_by_year", "SELECT a.year, count(r.id)::int AS c FROM screening_subject_rules r JOIN department_admissions a ON a.id = r.admission_id GROUP BY 1 ORDER BY 1");
    await q("second_stage_by_year", "SELECT a.year, count(i.id)::int AS c FROM second_stage_items i JOIN department_admissions a ON a.id = i.admission_id GROUP BY 1 ORDER BY 1");
    await q("admissions_source_attribution", "SELECT a.year, s.source_type, count(*)::int AS c FROM department_admissions a LEFT JOIN data_sources s ON s.id = a.source_id GROUP BY 1, 2 ORDER BY 1, 3 DESC");

    // --- Never-results tables (must stay quarantined) ---
    await q("score_statistics", "SELECT year, exam_type, count(*)::int AS c FROM score_statistics GROUP BY 1, 2 ORDER BY 1");
    await q("score_distributions_count", "SELECT count(*)::int AS c FROM score_distributions");
    await q("verified_score_standards_exists", "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'verified_score_standards') AS e");
    await q("data_sources", "SELECT source_type, count(*)::int AS c FROM data_sources GROUP BY 1 ORDER BY 2 DESC");
    await q("data_import_runs", "SELECT academic_year, status, records_processed, error_count, parser_version, data_version FROM data_import_runs ORDER BY started_at DESC LIMIT 8");

    // --- Local research artefacts (offline, read file system) ---
    const localPaths = {
      canonical114Historical: "data/processed/historical/114/canonical-records.json",
      inventoryDoc: "data/research/p5r/admission-results-inventory.md",
    };
    out.localArtifacts = Object.fromEntries(
      Object.entries(localPaths).map(([k, p]) => [k, { path: p, exists: fs.existsSync(path.join(process.cwd(), p)) }]),
    );
    out.writePathDeclared = DRAFT_SAFE;
    await client.query("ROLLBACK");
  } finally {
    await client.end();
  }
  const text = JSON.stringify(out, null, 1);
  const file = arg("--json");
  if (file) {
    fs.mkdirSync(path.dirname(path.join(process.cwd(), file)), { recursive: true });
    fs.writeFileSync(path.join(process.cwd(), file), text + "\n");
  }
  console.log(text);
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p0i-results-inventory.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
