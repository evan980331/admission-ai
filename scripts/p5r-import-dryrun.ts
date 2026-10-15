/**
 * Historical import DRY-RUN preview (research_only).
 * Read-only on Neon: resolves department/program UUIDs via SELECT only
 * (assertReadOnly-guarded), then builds preview INSERTs with planPreview.
 * This file contains NO write path: no INSERT/UPDATE/DELETE/DDL is ever
 * executed. Output: data/research/p5r/import-preview-<year>-<school>.{sql,json}.
 * Execution of the preview requires separate authorization (pending).
 * Usage: npx tsx scripts/p5r-import-dryrun.ts --closure <closure.json> --year 114 --school 008
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import dotenv from "dotenv";
import { assertReadOnly, planPreview, type PreviewRow } from "../src/data/sieve/import-plan";

dotenv.config({ path: ".env.local" });
dotenv.config();

const ROOT = process.cwd();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const closurePath = arg("--closure") ?? "";
  const year = Number(arg("--year") ?? "");
  const school = arg("--school") ?? "";
  if (!closurePath || !fs.existsSync(closurePath) || !Number.isInteger(year) || !/^\d{3}$/.test(school)) {
    console.error("usage: npx tsx scripts/p5r-import-dryrun.ts --closure <closure.json> --year <YYY> --school <NNN>");
    process.exit(2);
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set; mapping needs read-only DB (never guessed).");
    process.exit(2);
  }
  const closure = JSON.parse(fs.readFileSync(closurePath, "utf8")) as {
    records: { code: string; bucket: string }[];
  };
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const q = async (sql: string, params: unknown[] = []) => {
      assertReadOnly(sql);
      return client.query(sql, params);
    };
    const deptIds = new Map<string, string>();
    const dr = await q(`SELECT d.department_code AS code, d.id AS id FROM departments d JOIN schools s ON s.id = d.school_id WHERE s.school_code = $1`, [school]);
    for (const r of dr.rows) deptIds.set(r.code as string, r.id as string);
    const programIds = new Map<string, string>();
    const pr = await q(`SELECT year, id FROM admission_programs WHERE program_type = 'application'`);
    for (const r of pr.rows) programIds.set(String(r.year), r.id as string);
    const existing = await q(
      `SELECT d.department_code AS code FROM historical_screening_rules h JOIN departments d ON d.id = h.department_id WHERE h.year = $1`,
      [year],
    ).catch(() => ({ rows: [] as { code: string }[] }));
    const alreadyLoaded = new Set((existing.rows as { code: string }[]).map((r) => r.code));

    // Planner input: closure-verified rows only; subject-level expansion is a
    // separate authorized step, so preview rows here are header-level probes
    // (one row per verified bucket member) to validate mapping + uniqueness.
    const rows: PreviewRow[] = closure.records
      .filter((r) => r.code.startsWith(school))
      .map((r) => ({
        year, depKey: r.code, subject: "__header__", requirement: null, multiplier: null,
        threshold: null, sequenceNo: null, rawText: `closure bucket ${r.bucket}`,
        bucket: r.bucket, tier: "official", kind: "human_confirmed",
        sourceId: "00000000-0000-0000-0000-000000000000", fileSha256: "pending-authorization",
      }));
    const { statements, issues, skipped } = planPreview(rows, deptIds, programIds);
    const blocked = [...alreadyLoaded].filter((c) => rows.some((r) => r.depKey === c));
    const outBase = path.join(ROOT, "data", "research", "p5r", `import-preview-${year}-${school}`);
    fs.writeFileSync(outBase + ".sql", `-- DRY-RUN PREVIEW ONLY — execution pending authorization.\n` + statements.join("\n") + "\n");
    fs.writeFileSync(outBase + ".json", JSON.stringify({
      research_only: true, ts: new Date().toISOString(), year, school,
      mappedDepts: deptIds.size, alreadyLoadedInTarget: blocked,
      statements: statements.length, issues, skipped,
      note: "header-level mapping probes; subject expansion + real source_id/sha require the authorized import plan",
    }, null, 1) + "\n");
    console.log(JSON.stringify({ preview: outBase, statements: statements.length, issues: issues.length, skipped, alreadyLoaded: blocked.length }));
  } finally {
    await client.end();
  }
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p5r-import-dryrun.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
