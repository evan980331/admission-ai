/**
 * Five-year quality report assembler (research_only, offline, no DB).
 * Reads history-run outputs + closures + acquired manifests already on disk
 * and writes data/research/p5r/quality-111-115.json. Every ratio carries its
 * denominator; unknown mothers stay unknown. Re-runnable (overwrites).
 * Usage: npx tsx scripts/p5r-quality-report.ts
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const P5R = path.join(ROOT, "data", "research", "p5r");
const HIST = path.join(P5R, "history");

const read = (p: string): unknown | null => {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as unknown;
  } catch {
    return null;
  }
};

async function main(): Promise<void> {
  const history = (read(path.join(HIST, "quality.json")) ?? {}) as {
    years?: Record<string, { source: string; rows: number; keep: number; duplicate: number; needsReview: number; missingVs115: number; extraVs115: number; gapsUnverified: boolean }>;
  };
  const closures: Record<string, Record<string, number> | null> = {};
  for (const n of ["001", "002", "008"]) {
    const c = read(path.join(P5R, `utw-cac-closure-${n}.json`)) as { summary?: Record<string, number> } | null;
    closures[n] = c?.summary ?? null;
  }
  const years: Record<string, unknown> = {};
  for (const [year, h] of Object.entries(history.years ?? {})) {
    const acq = read(path.join(P5R, "acquired", h.source, "manifest.json")) as { sha256?: string; bytes?: number } | null;
    years[year] = {
      source: h.source,
      sourceSha256: acq?.sha256 ?? null,
      sourceBytes: acq?.bytes ?? null,
      acquiredRows: h.rows,
      parsedUniqueDeps: h.keep,
      duplicateRows: h.duplicate,
      needsReview: h.needsReview,
      missingVs115denominator: "115 Neon departments (2206 + TEST excluded)",
      missingVs115: h.missingVs115,
      extraVs115: h.extraVs115,
      gapsUnverified: h.gapsUnverified,
      motherPopulation: "unknown (no verified collegeList); no completion rate",
    };
  }
  const out = {
    research_only: true,
    ts: new Date().toISOString(),
    pipeline: "history-pipeline-v0.1.0",
    years,
    closures,
    finalScores: "unconfirmed everywhere in scope (see utw-dictionary.md); count: unknown",
    importableNow: "zero rows (authorization pending; see import-authorization-plan.md)",
  };
  fs.writeFileSync(path.join(P5R, "quality-111-115.json"), JSON.stringify(out, null, 1) + "\n");
  console.log(JSON.stringify({ outPath: "data/research/p5r/quality-111-115.json", years: Object.keys(years) }));
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p5r-quality-report.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
