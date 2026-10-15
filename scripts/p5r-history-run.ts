/**
 * Unified 111-115 history run (research_only, offline except read-only Neon
 * department universe for gap comparison; no DB writes).
 * Reads p5r/acquired/<source>/{records,manifest}.json, emits per-year
 * canonical records, variant arbitration, 115-universe gaps, and a review
 * queue under data/research/p5r/history/<year>/. Idempotent: same inputs
 * overwrite the same files, no duplicates, frozen evidence untouched.
 * Usage: npx tsx scripts/p5r-history-run.ts --years 111,112,113,114,115 [--offline]
 *   --offline skips the Neon universe read (gaps marked unverified instead).
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import dotenv from "dotenv";
import { assertReadOnly } from "../src/data/sieve/import-plan";
import { arbitrateVariants, toCanonical, HISTORY_PIPELINE_VERSION } from "../src/data/sieve/history-pipeline";
import type { TsvCandidate } from "../src/data/sieve/tsv-acquire";

dotenv.config({ path: ".env.local" });
dotenv.config();

const ROOT = process.cwd();
const ACQ = path.join(ROOT, "data", "research", "p5r", "acquired");
const OUT = path.join(ROOT, "data", "research", "p5r", "history");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const SOURCES: Record<string, string> = {
  "111": "cac-111-sieve-results",
  "112": "cac-112-sieve-results",
  "113": "cac-113-sieve-results",
  "114": "university-tw-114-results",
  "115": "university-tw-115-full",
};

async function universe115(offline: boolean): Promise<Map<string, string> | null> {
  if (offline || !process.env.DATABASE_URL) return null;
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const sql = `SELECT d.department_code AS code, d.name AS name FROM departments d JOIN schools s ON s.id = d.school_id WHERE d.department_code NOT LIKE 'TEST%'`;
    assertReadOnly(sql);
    const r = await client.query(sql);
    const m = new Map<string, string>();
    for (const row of r.rows) m.set(row.code as string, row.name as string);
    return m;
  } finally {
    await client.end();
  }
}

async function main(): Promise<void> {
  const years = (arg("--years") ?? "111,112,113,114,115").split(",").map((s) => s.trim()).filter(Boolean);
  const offline = process.argv.includes("--offline");
  const uni = await universe115(offline);
  const report: Record<string, unknown> = { research_only: true, version: HISTORY_PIPELINE_VERSION, years: {} };
  for (const year of years) {
    const source = SOURCES[year];
    if (!source) {
      console.error(`unknown year ${year}; want one of ${Object.keys(SOURCES).join(",")}`);
      process.exit(2);
    }
    const dir = path.join(ACQ, source);
    const recPath = path.join(dir, "records.json");
    const manPath = path.join(dir, "manifest.json");
    if (!fs.existsSync(recPath) || !fs.existsSync(manPath)) {
      console.error(`missing acquired artifacts for ${source}; run p5r-acquire-tsv first`);
      process.exit(2);
    }
    const manifest = JSON.parse(fs.readFileSync(manPath, "utf8")) as { sha256: string };
    const recs = JSON.parse(fs.readFileSync(recPath, "utf8")) as { candidates: TsvCandidate[] };
    const provenance = { sourceName: source, sha256: manifest.sha256 };
    const canonical = recs.candidates.map((c) => toCanonical(Number(year), c, provenance));
    const verdicts = arbitrateVariants(canonical);
    const keep = verdicts.filter((v) => v.type === "keep").length;
    const dup = verdicts.filter((v) => v.type === "duplicate").length;
    const review = verdicts.filter((v) => v.type === "needs_review");
    // Gaps vs 115 universe (missing/extra codes are review leads, never errors).
    let gaps: { missingVs115: string[]; extraVs115: string[]; unverified: boolean };
    if (!uni) {
      gaps = { missingVs115: [], extraVs115: [], unverified: true };
    } else {
      const codes = new Set(canonical.map((c) => c.depKey));
      gaps = {
        missingVs115: [...uni.keys()].filter((c) => !codes.has(c)).sort(),
        extraVs115: [...codes].filter((c) => !uni.has(c)).sort(),
        unverified: false,
      };
    }
    const ydir = path.join(OUT, year);
    fs.mkdirSync(ydir, { recursive: true });
    fs.writeFileSync(path.join(ydir, "canonical.json"), JSON.stringify({ research_only: true, count: canonical.length, records: canonical }, null, 1) + "\n");
    const needItems = [];
    const dupItems: string[] = [];
    for (const v of verdicts) {
      if (v.type === "needs_review") needItems.push({ identityKey: v.record.identityKey, diffVs: v.diffVs, diffFields: v.diffFields });
      else if (v.type === "duplicate") dupItems.push(v.record.identityKey);
    }
    fs.writeFileSync(path.join(ydir, "arbitration.json"), JSON.stringify({
      research_only: true,
      summary: { keep, duplicate: dup, needsReview: review.length },
      needsReview: needItems,
      duplicates: dupItems,
    }, null, 1) + "\n");
    fs.writeFileSync(path.join(ydir, "gaps-vs-115.json"), JSON.stringify({ research_only: true, gaps }, null, 1) + "\n");
    (report.years as Record<string, unknown>)[year] = {
      source, rows: canonical.length, keep, duplicate: dup, needsReview: review.length,
      missingVs115: gaps.missingVs115.length, extraVs115: gaps.extraVs115.length,
      gapsUnverified: gaps.unverified,
    };
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "quality.json"), JSON.stringify({ ...report, ts: new Date().toISOString() }, null, 1) + "\n");
  console.log(JSON.stringify(report, null, 1));
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p5r-history-run.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
