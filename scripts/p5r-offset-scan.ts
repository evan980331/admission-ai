/**
 * Offset scanner (research_only, offline, no DB, no network).
 * Compares UTW dep_names against A-output names over shared codes and
 * reports maximal shifted runs (dropped/inserted-row signature) instead of
 * N individual mismatches. Never re-pairs rows, never edits evidence.
 * UTW TSV path is explicit (--utw); A-output comes from data/research/p5g.
 * Usage: npx tsx scripts/p5r-offset-scan.ts --utw <utw-114.tsv> --school 001
 */
import fs from "node:fs";
import path from "node:path";
import { detectOffset } from "../src/data/sieve/history-pipeline";
import { parseTsv } from "../src/data/sieve/tsv-acquire";

const ROOT = process.cwd();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const utwPath = arg("--utw") ?? "";
  const school = arg("--school") ?? "";
  if (!utwPath || !fs.existsSync(utwPath) || !/^\d{3}$/.test(school)) {
    console.error("usage: npx tsx scripts/p5r-offset-scan.ts --utw <tsv> --school <NNN>");
    process.exit(2);
  }
  const tsv = parseTsv(fs.readFileSync(utwPath, "utf8")).rows.filter((r) => r["school_key"] === school);
  const utw = new Map(tsv.map((r) => [r["dep_key"] ?? "", (r["dep_name"] ?? "").trim() || null]));
  const aDir = path.join(ROOT, "data", "research", "p5g", `a-${school}`);
  const aNames = new Map<string, string | null>();
  if (fs.existsSync(aDir)) {
    for (const f of fs.readdirSync(aDir).filter((x) => /^a-table\d+\.json$/.test(x)).sort()) {
      const j = JSON.parse(fs.readFileSync(path.join(aDir, f), "utf8")) as { data: (string | null)[][] };
      for (const r of j.data) {
        if (typeof r[0] === "string" && /^\d{6}$/.test(r[0]) && !aNames.has(r[0])) aNames.set(r[0], r[2]);
      }
    }
  }
  const codes = [...new Set([...utw.keys(), ...aNames.keys()])].filter((c) => utw.has(c) && aNames.has(c)).sort();
  const events = detectOffset(codes, (c) => utw.get(c) ?? null, (c) => aNames.get(c) ?? null);
  const out = { research_only: true, school, compared: codes.length, events };
  const outPath = path.join(ROOT, "data", "research", "p5r", `offset-scan-${school}.json`);
  fs.writeFileSync(outPath, JSON.stringify(out, null, 1) + "\n");
  console.log(JSON.stringify({ outPath: path.relative(ROOT, outPath), compared: codes.length, events: events.length }));
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p5r-offset-scan.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
