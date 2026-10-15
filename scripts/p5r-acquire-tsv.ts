/**
 * Third-party TSV acquisition runner (research_only, offline, no DB, no network).
 * Reads an explicit --input TSV file (never committed; hash recorded) and a
 * --year, writes parsed candidates + manifest + coverage under
 * data/research/p5r/acquired/<sourceName>/.
 * Idempotent: same input bytes overwrite the same directory, no duplicates.
 * Usage: npx tsx scripts/p5r-acquire-tsv.ts --input <file.tsv> --year 111 --source cac-111-sieve-results
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { acquireTsv, TSV_PARSER_VERSION } from "../src/data/sieve/tsv-acquire";

const ROOT = process.cwd();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const input = arg("--input") ?? "";
  const year = Number(arg("--year") ?? "");
  const sourceName = arg("--source") ?? "";
  if (!input || !fs.existsSync(input) || !Number.isInteger(year) || year < 100 || year > 130 || !sourceName) {
    console.error("usage: npx tsx scripts/p5r-acquire-tsv.ts --input <file.tsv> --year <YYY> --source <name>");
    process.exit(2);
  }
  const bytes = fs.readFileSync(input);
  const text = bytes.toString("utf8");
  const sourceUrl = arg("--url") ?? null;
  const { candidates, manifest, coverage } = acquireTsv(year, text, { sourceName, sourceUrl });
  const dir = path.join(ROOT, "data", "research", "p5r", "acquired", sourceName);
  fs.mkdirSync(dir, { recursive: true });
  const fullManifest = {
    research_only: true,
    ...manifest,
    retrievedAt: new Date().toISOString(),
    sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.length,
    tier: "third_party (never official; promotion forbidden)",
  };
  fs.writeFileSync(path.join(dir, "records.json"), JSON.stringify({ research_only: true, parser: TSV_PARSER_VERSION, candidates }, null, 1) + "\n");
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(fullManifest, null, 1) + "\n");
  fs.writeFileSync(path.join(dir, "coverage.json"), JSON.stringify({ research_only: true, coverage }, null, 1) + "\n");
  console.log(JSON.stringify({ dir: path.relative(ROOT, dir), coverage }, null, 1));
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p5r-acquire-tsv.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
