/**
 * UTW-114 x CAC-008 closure (research_only, offline, no DB, no network).
 * Reads an explicit --input TSV (third-party mirror, hash recorded, never
 * committed) + frozen GT + p5q compare. Writes closure JSON under
 * data/research/p5r/. CAC absence never implies UTW error.
 * Usage: npx tsx scripts/p5r-verify-utw-008.ts --input <utw-114.tsv>
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { summarizeBuckets, verifyRow, type CacEvidence, type UtwRow } from "../src/data/sieve/utw-verify";

const ROOT = process.cwd();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function parseTsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  const head = lines[0]!.split("\t");
  return lines.slice(1).map((l) => {
    const cells = l.split("\t");
    const o: Record<string, string> = {};
    head.forEach((h, i) => { o[h] = cells[i] ?? ""; });
    return o;
  });
}

async function main(): Promise<void> {
  const input = arg("--input") ?? "";
  if (!input || !fs.existsSync(input)) {
    console.error("usage: npx tsx scripts/p5r-verify-utw-008.ts --input <university-tw-114-results.tsv>");
    process.exit(2);
  }
  const sha = (p: string) => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
  const tsv = parseTsv(fs.readFileSync(input, "utf8"));
  const rows008 = tsv.filter((r) => r["school_key"] === "008");

  const gt = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "research", "p5r", "gt-008-frozen.json"), "utf8")) as {
    rows: { code: string; status: string; quotaGt: string | null; eqGt: string | null }[];
  };
  const gtByCode = new Map(gt.rows.map((r) => [r.code, r]));
  const cmp = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "research", "p5q", "174d0532543f", "compare.json"), "utf8")) as {
    runId: string; records: { code: string; quota114: string | null }[];
  };
  const atableByCode = new Map(cmp.records.map((r) => [r.code, r.quota114 ?? null]));

  const blank = (v: string | undefined): string | null => {
    if (v === undefined) return null;
    const t = v.trim();
    return t === "" ? null : t;
  };
  const records = rows008.map((r) => {
    const code = r["dep_key"] ?? "";
    const utw: UtwRow = {
      code, enroll: blank(r["enrollment_114"]), filter1: blank(r["filter_1"]),
      filter2: blank(r["filter_2"]), filter3: blank(r["filter_3"]), excess: blank(r["filter_excess"]),
    };
    const g = gtByCode.get(code);
    const cac: CacEvidence = {
      present: atableByCode.has(code),
      gtQuota: g && g.status === "verified-visual" ? g.quotaGt : null,
      gtEq: g && g.status === "verified-visual" ? g.eqGt : null,
      atableQuota: atableByCode.get(code) ?? null,
    };
    return verifyRow(utw, cac);
  });

  const summary = summarizeBuckets(records);
  const out = {
    research_only: true,
    ts: new Date().toISOString(),
    inputs: {
      utwTsvSha256: sha(input),
      utwTsvRows008: rows008.length,
      gtFile: "data/research/p5r/gt-008-frozen.json",
      p5qRunId: cmp.runId,
      tierNote: "all UTW values stay third_party; CAC absence never implies UTW error",
    },
    summary,
    records,
  };
  const outPath = path.join(ROOT, "data", "research", "p5r", "utw-cac-closure-008.json");
  fs.writeFileSync(outPath, JSON.stringify(out, null, 1) + "\n");
  console.log(JSON.stringify({ outPath: path.relative(ROOT, outPath), summary }, null, 1));
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p5r-verify-utw-008.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
