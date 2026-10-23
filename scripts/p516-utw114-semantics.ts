/**
 * P5.16 UTW-114 field semantics verification (read-only, no DB writes).
 * Verifies field semantics, identification, duplicates, and conflicts between
 * the UTW-114 third-party TSV and the DB year-114 records.
 *
 * Source is third-party (FingerTips mirror of university-tw-114-results.tsv),
 * NOT official-verified. Structure validation is separate from content truth.
 *
 * Usage:
 *   DATABASE_URL=... DATABASE_URL_UNPOOLED=... npx tsx scripts/p516-utw114-semantics.ts
 *
 * Output: data/research/p5r/p516-utw114-semantics.json
 */
import { Client } from "pg";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { writeFileSync } from "node:fs";

const ROOT = process.cwd();
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL!;
const RECORDS_PATH = join(ROOT, "data", "research", "p5r", "acquired", "university-tw-114-results", "records.json");
const MANIFEST_PATH = join(ROOT, "data", "research", "p5r", "acquired", "university-tw-114-results", "manifest.json");
const OUT_PATH = join(ROOT, "data", "research", "p5r", "p516-utw114-semantics.json");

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

  const dbRows = await c.query(
    `SELECT da.id, s.school_code, d.department_code, d.name, da.quota,
            da.first_stage_weight, da.second_stage_weight, da.source_url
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

  // Field semantics analysis
  const fieldStats: Record<string, { present: number; null: number; empty: number; sample: string[] }> = {};
  const fields = ["schoolKey", "depKey", "depName", "enrollment", "subjects", "rates", "filters", "excess"];
  for (const f of fields) fieldStats[f] = { present: 0, null: 0, empty: 0, sample: [] };

  let newCount = 0, sameCount = 0, conflictCount = 0, duplicateCount = 0;
  let unmappableCount = 0;
  const seenKeys = new Set<string>();
  const diffs: any[] = [];

  for (const cand of candidates) {
    // Field semantics
    if (cand.schoolKey && cand.schoolKey.trim() !== "") fieldStats.schoolKey.present++;
    else { fieldStats.schoolKey.null++; fieldStats.schoolKey.empty++; }

    if (cand.depKey && cand.depKey.trim() !== "") fieldStats.depKey.present++;
    else { fieldStats.depKey.null++; fieldStats.depKey.empty++; }

    if (cand.depName && cand.depName.trim() !== "") fieldStats.depName.present++;
    else { fieldStats.depName.null++; fieldStats.depName.empty++; }

    if (cand.enrollment && cand.enrollment.trim() !== "") fieldStats.enrollment.present++;
    else { fieldStats.enrollment.null++; fieldStats.enrollment.empty++; }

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

  const pendingCount = candidates.length - (newCount + sameCount + conflictCount + duplicateCount + unmappableCount);

  const report = {
    generatedAt: new Date().toISOString(),
    source: "university-tw-114-results (third-party, FingerTips mirror; NOT official-verified)",
    manifest,
    parser: "tsv-acquire-v0.1.0",
    dryRun: true,
    totalCandidates: candidates.length,
    fieldSemantics: fieldStats,
    counts: {
      new: newCount,
      same: sameCount,
      conflict: conflictCount,
      duplicate: duplicateCount,
      unmappable: unmappableCount,
      pending: pendingCount,
    },
    dbYear114Rows: dbRows.rows.length,
    identification: {
      usesSchoolKey: true,
      usesDepKey: true,
      uniqueConstraint: "schoolKey+depKey (not enforced in TSV, enforced in DB)",
      duplicateInTSV: duplicateCount,
    },
    note:
      "Structure validation only. Third-party values are candidates/cross-checks; " +
      "never official-verified. No DB writes performed. Do not auto-promote to official.",
    diffsSample: diffs.slice(0, 50),
  };

  writeFileSync(OUT_PATH, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({
    dryRun: true,
    totalCandidates: report.totalCandidates,
    counts: report.counts,
    dbYear114Rows: report.dbYear114Rows,
    sourceTier: manifest?.tier,
    fieldSemantics: report.fieldSemantics,
    outPath: OUT_PATH,
  }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });