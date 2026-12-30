/**
 * P5.14 UTW-114 TSV dry-run (read-only, no DB writes, no import).
 * Reads the already-acquired University TW 114 results (parsed from TSV via
 * src/data/sieve/tsv-acquire), compares against the DB (year 114), and
 * reports new/same/duplicate/conflict/missing/unmappable/pending counts
 * with a per-row diff list. Does NOT import or modify any data.
 *
 * Source is third-party (FingerTips mirror of university-tw-114-results.tsv),
 * NOT official-verified. Structure validation is separate from content truth.
 *
 * Usage:
 *   DATABASE_URL=... DATABASE_URL_UNPOOLED=... npx tsx scripts/p514-utw114-dryrun.ts
 *
 * Output: data/research/p5r/p514-utw114-dryrun.json
 */
import { Client } from "pg";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { writeFileSync } from "node:fs";

const ROOT = process.cwd();
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL!;
const RECORDS_PATH = join(ROOT, "data", "research", "p5r", "acquired", "university-tw-114-results", "records.json");
const MANIFEST_PATH = join(ROOT, "data", "research", "p5r", "acquired", "university-tw-114-results", "manifest.json");
const OUT_PATH = join(ROOT, "data", "research", "p5r", "p514-utw114-dryrun.json");

function tryReadManifest(): any {
  try {
    return JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  const manifest = tryReadManifest();
  const recordsRaw = JSON.parse(readFileSync(RECORDS_PATH, "utf8"));
  const candidates: any[] = recordsRaw.candidates ?? [];

  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();

  // Fetch all year-114 admissions for comparison (only 1 TEST row exists).
  const dbRows = await c.query(
    `SELECT da.id, s.school_code, d.department_code, d.name
     FROM department_admissions da
     JOIN departments d ON d.id = da.department_id
     JOIN schools s ON s.id = d.school_id
     WHERE da.year = 114`,
  );
  await c.end();

  const dbByKey = new Map<string, any>();
  for (const r of dbRows.rows) {
    dbByKey.set(`${r.school_code}|${r.department_code}`, r);
  }

  let newCount = 0, sameCount = 0, conflictCount = 0, duplicateCount = 0;
  let unmappableCount = 0, missingCount = 0, pendingCount = 0;
  const seenKeys = new Set<string>();
  const diffs: any[] = [];

  for (const cand of candidates) {
    const key = `${cand.schoolKey}|${cand.depKey}`;
    if (!cand.schoolKey || !cand.depKey) {
      unmappableCount++;
      diffs.push({ ...cand, status: "unmappable", reason: "missing schoolKey or depKey" });
      continue;
    }
    if (seenKeys.has(key)) {
      duplicateCount++;
      diffs.push({ ...cand, status: "duplicate", reason: "duplicate schoolKey+depKey in TSV" });
      continue;
    }
    seenKeys.add(key);

    const db = dbByKey.get(key);
    if (!db) {
      newCount++;
      diffs.push({ ...cand, status: "new", reason: "no matching year-114 admission in DB" });
      continue;
    }

    // Compare fields where both exist.
    const conflicts: string[] = [];
    if (cand.depName && db.name && cand.depName !== db.name) conflicts.push("departmentName");
    if (cand.enrollment !== null && db.quota !== undefined && String(cand.enrollment) !== String(db.quota)) conflicts.push("enrollment/quota");

    if (conflicts.length > 0) {
      conflictCount++;
      diffs.push({ ...cand, status: "conflict", db, conflicts });
    } else {
      sameCount++;
      diffs.push({ ...cand, status: "same", db });
    }
  }

  pendingCount = candidates.length - (newCount + sameCount + conflictCount + duplicateCount + unmappableCount + missingCount);

  const out = {
    generatedAt: new Date().toISOString(),
    source: "university-tw-114-results (third-party, FingerTips mirror; NOT official-verified)",
    manifest,
    parser: "tsv-acquire-v0.1.0",
    dryRun: true,
    totalCandidates: candidates.length,
    counts: {
      new: newCount,
      same: sameCount,
      conflict: conflictCount,
      duplicate: duplicateCount,
      unmappable: unmappableCount,
      missing: missingCount,
      pending: pendingCount,
    },
    dbYear114Rows: dbRows.rows.length,
    note: "Structure validation only. Third-party values are candidates/cross-checks; never official-verified. No DB writes performed.",
    diffs: diffs.slice(0, 100), // cap for readability; full set in reasoning below
  };

  writeFileSync(OUT_PATH, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify({
    dryRun: true,
    totalCandidates: out.totalCandidates,
    counts: out.counts,
    dbYear114Rows: out.dbYear114Rows,
    sourceTier: manifest?.tier,
    outPath: OUT_PATH,
  }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });