/**
 * UTW-114 x CAC closure (research_only, offline, no DB, no network).
 * Reads an explicit --input TSV (third-party mirror, hash recorded, never
 * committed) + frozen GT (008 only) + p5q compare + a-table names.
 * Writes closure JSON under data/research/p5r/. CAC absence never implies
 * UTW error. Same code + different group names refuses correspondence.
 * Usage: npx tsx scripts/p5r-verify-utw-008.ts --input <utw-114.tsv> [--school 008]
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
  const school = arg("--school") ?? "008";
  if (!/^(001|002|008)$/.test(school)) {
    console.error("--school must be one of 001, 002, 008 (reports with P5-G A-output)");
    process.exit(2);
  }
  const tsv = parseTsv(fs.readFileSync(input, "utf8"));
  const rowsSchool = tsv.filter((r) => r["school_key"] === school);

  // Frozen GT exists for 008 only; other schools get visual=null (no GT claims).
  const gtPath = path.join(ROOT, "data", "research", "p5r", "gt-008-frozen.json");
  const gtByCode = new Map<string, { code: string; status: string; quotaGt: string | null; eqGt: string | null }>();
  if (school === "008") {
    const gt = JSON.parse(fs.readFileSync(gtPath, "utf8")) as { rows: { code: string; status: string; quotaGt: string | null; eqGt: string | null }[] };
    for (const r of gt.rows) gtByCode.set(r.code, r);
  }
  const runIds: Record<string, string> = { "008": "174d0532543f", "001": "85d8205a4104", "002": "97f41b500d2c" };
  const cmp = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "research", "p5q", runIds[school]!, "compare.json"), "utf8")) as { runId: string; records: { code: string; quota114: string | null }[] };
  const atableByCode = new Map(cmp.records.map((r) => [r.code, r.quota114 ?? null]));

  // CAC-side group names from A-output col2 (col0=code, col3=quota).
  const atableNames = new Map<string, string | null>();
  for (const f of fs.readdirSync(path.join(ROOT, "data", "research", "p5g", `a-${school}`)).filter((f) => /^a-table\d+\.json$/.test(f)).sort()) {
    const j = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "research", "p5g", `a-${school}`, f), "utf8")) as { data: (string | null)[][] };
    for (const r of j.data) {
      if (typeof r[0] === "string" && /^\d{6}$/.test(r[0]) && !atableNames.has(r[0])) {
        atableNames.set(r[0], r[2] ?? null);
      }
    }
  }

  const blank = (v: string | undefined): string | null => {
    if (v === undefined) return null;
    const t = v.trim();
    return t === "" ? null : t;
  };
  const records = rowsSchool.map((r) => {
    const code = r["dep_key"] ?? "";
    const utw: UtwRow = {
      code, enroll: blank(r["enrollment_114"]), filter1: blank(r["filter_1"]),
      filter2: blank(r["filter_2"]), filter3: blank(r["filter_3"]), excess: blank(r["filter_excess"]),
      name: blank(r["dep_name"]),
    };
    const g = gtByCode.get(code);
    const cac: CacEvidence = {
      present: atableByCode.has(code),
      gtQuota: g && g.status === "verified-visual" ? g.quotaGt : null,
      gtEq: g && g.status === "verified-visual" ? g.eqGt : null,
      atableQuota: atableByCode.get(code) ?? null,
      name: atableNames.get(code) ?? null,
    };
    return verifyRow(utw, cac);
  });

  const summary = summarizeBuckets(records);
  const out = {
    research_only: true,
    ts: new Date().toISOString(),
    school,
    inputs: {
      utwTsvSha256: sha(input),
      utwTsvRowsSchool: rowsSchool.length,
      gtFile: school === "008" ? "data/research/p5r/gt-008-frozen.json" : null,
      gtNote: school === "008" ? undefined : "no frozen GT for this school; visual strip readings recorded separately, not as GT",
      p5qRunId: cmp.runId,
      tierNote: "all UTW values stay third_party; CAC absence never implies UTW error",
    },
    summary,
    records,
  };
  const outPath = path.join(ROOT, "data", "research", "p5r", `utw-cac-closure-${school}.json`);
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
