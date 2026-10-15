/**
 * Image backfill task list (research_only, offline, no DB, no network).
 * Derives OCR-coverage gaps from A-output tables vs manifest deptCounts and,
 * optionally, vs a UTW TSV (--utw) for code-level task rows.
 * Tasks are manual-open + CDP readback jobs for the capture queue; this file
 * never captures anything itself.
 * Usage: npx tsx scripts/p5r-image-tasks.ts [--utw <utw-114.tsv>]
 */
import fs from "node:fs";
import path from "node:path";
import { parseTsv } from "../src/data/sieve/tsv-acquire";

const ROOT = process.cwd();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const utwPath = arg("--utw") ?? "";
  const utwCodes = new Map<string, string>();
  if (utwPath) {
    if (!fs.existsSync(utwPath)) {
      console.error(`--utw file missing: ${utwPath}`);
      process.exit(2);
    }
    for (const r of parseTsv(fs.readFileSync(utwPath, "utf8")).rows) {
      if (r["school_key"] === "002" && r["dep_key"] && !utwCodes.has(r["dep_key"]!)) {
        utwCodes.set(r["dep_key"]!, r["dep_name"] ?? "");
      }
    }
  }
  const tasks: { school: string; kind: string; detail: string; codes?: string[] }[] = [];
  for (const n of ["001", "002", "008"]) {
    const aDir = path.join(ROOT, "data", "research", "p5g", `a-${n}`);
    const aCodes = new Set<string>();
    if (fs.existsSync(aDir)) {
      for (const f of fs.readdirSync(aDir).filter((x) => /^a-table\d+\.json$/.test(x))) {
        const j = JSON.parse(fs.readFileSync(path.join(aDir, f), "utf8")) as { data: (string | null)[][] };
        for (const r of j.data) {
          if (typeof r[0] === "string" && /^\d{6}$/.test(r[0])) aCodes.add(r[0]);
        }
      }
    }
    if (n === "002" && utwCodes.size > 0) {
      const missing = [...utwCodes.keys()].filter((c) => !aCodes.has(c)).sort();
      tasks.push({
        school: n,
        kind: "ocr-strip-backlog",
        detail: `A-output covers ${aCodes.size} codes; UTW lists ${utwCodes.size}; ${missing.length} codes need strip OCR from the already-captured 114_002.png (p5r/strips-002 currently holds 6)`,
        codes: missing,
      });
    } else {
      tasks.push({
        school: n,
        kind: "coverage-note",
        detail: `A-output covers ${aCodes.size} codes; manifest deptCount is the denominator; no per-code gap without a second source`,
      });
    }
  }
  const outPath = path.join(ROOT, "data", "research", "p5r", "image-task-list.json");
  fs.writeFileSync(outPath, JSON.stringify({ research_only: true, ts: new Date().toISOString(), tasks }, null, 1) + "\n");
  console.log(JSON.stringify({ outPath: path.relative(ROOT, outPath), tasks: tasks.length }));
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p5r-image-tasks.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
