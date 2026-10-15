/**
 * P5-Q 008 auto-compare pilot runner (research_only, offline, idempotent).
 *
 * Reads EXISTING local artifacts only. No network, no DB, no writes outside
 * data/research/p5q/<runId>/. Never touches review stores or formal tables.
 * 115 data is a consistency reference, never the answer for 114.
 *
 * Usage: npx tsx scripts/p5q-compare-008.ts [--out data/research/p5q]
 * Outputs (under data/research/p5q/<runId>/):
 *   compare.json / review-queue.json / diff-report.md / run-manifest.json
 * Reruns with identical inputs produce the identical runId and rewrite the
 * same directory (safe rerun, no duplicate records).
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { parseDetailHtml } from "../src/data/importers/official/application115/detail/parser";
import {
  P5Q_CODE_VERSION, compareRows, summarize,
  type CompareRecord, type Ocr114Row, type Ref115,
} from "../src/data/sieve/p5q-compare";

const ROOT = process.cwd();
const A008 = path.join(ROOT, "data", "research", "p5g", "a-008");
const RPT = path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report");
const DEP115 = path.join(ROOT, "data", "raw", "official", "115", "application", "departments");
const P5E_008 = path.join(ROOT, "data", "research", "p5e", "review-008.candidates.json");

const shaFile = (p: string) => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const isCode = (v: unknown): v is string => typeof v === "string" && /^\d{6}$/.test(v);

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const outRoot = path.join(ROOT, arg("--out") ?? path.join("data", "research", "p5q"));

  // ---- 1. Load 114 OCR rows from P5-G A-output tables ----
  const tableFiles = ["a-table0.json", "a-table1.json", "a-table2.json", "a-table3.json"];
  const inputHashes: Record<string, string> = {};
  const rows114: Ocr114Row[] = [];
  const seen: Record<string, number> = {};
  for (const [t, f] of tableFiles.entries()) {
    const p = path.join(A008, f);
    inputHashes[`p5g/a-008/${f}`] = shaFile(p);
    const j = JSON.parse(fs.readFileSync(p, "utf8")) as { data: (string | null)[][] };
    for (const r of j.data) {
      if (!isCode(r[0])) continue;
      const occ = seen[r[0]!] ?? 0;
      seen[r[0]!] = occ + 1;
      rows114.push({ code: r[0]!, occ, table: t, row: r });
    }
  }

  // ---- 2. Provenance files (read-only, hashed) ----
  const metaPath = path.join(RPT, "114_008.png.meta.json");
  const manifestPath = path.join(RPT, "114_008.manifest.json");
  const candPath = path.join(RPT, "114_008.candidates.json");
  inputHashes["report/114_008.png.meta.json"] = shaFile(metaPath);
  inputHashes["report/114_008.manifest.json"] = shaFile(manifestPath);
  inputHashes["report/114_008.candidates.json"] = shaFile(candPath);
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
    sha256: string; sourceUrl: string; sourcePageUrl: string; acquisitionMethod: string; acquisitionNote: string;
  };
  const imageRef = "data/raw/official/114/apply-sieve/report/114_008.png";

  // Region hints (approximate strips; only codes present in the P5-E pack).
  let regions: Record<string, { x0: number; y0: number; x1: number; y1: number }> = {};
  try {
    const pack = JSON.parse(fs.readFileSync(P5E_008, "utf8")) as {
      candidates: { department_code_candidate: string; region_hint: { x0: number; x1: number; y0: number; y1: number } }[];
    };
    inputHashes["p5e/review-008.candidates.json"] = shaFile(P5E_008);
    for (const c of pack.candidates) {
      regions[c.department_code_candidate] = {
        x0: c.region_hint.x0, y0: c.region_hint.y0, x1: c.region_hint.x1, y1: c.region_hint.y1,
      };
    }
  } catch { /* optional */ }
  const coordsOf = (code: string): CompareRecord["coords"] => {
    const rg = regions[code];
    return rg ? { ...rg, source: "P5-E review-008 region_hint (row strip, approximate)" } : null;
  };

  // ---- 3. Load + parse 115_008*.htm offline (same utf8 read as pipeline) ----
  const refs115 = new Map<string, Ref115>();
  const htmFiles = fs.readdirSync(DEP115).filter((f) => /^115_008\d{3}\.htm$/.test(f)).sort();
  const parseErrors: string[] = [];
  for (const f of htmFiles) {
    const code = f.slice(4, 10);
    const p = path.join(DEP115, f);
    inputHashes[`departments/${f}`] = shaFile(p);
    try {
      const r = parseDetailHtml(fs.readFileSync(p, "utf8"), { sourceUrl: "local", dataVersion: "p5q-ref" });
      if (!r.record) { parseErrors.push(`${code}: no record`); continue; }
      refs115.set(code, {
        code,
        quota: r.record.quota,
        genderRequirement: r.record.genderRequirement,
        subjectCount: r.record.subjectRequirements.length,
        multipliers: r.record.subjectRequirements.map((s) => s.multiplier),
      });
    } catch (e) {
      parseErrors.push(`${code}: ${e instanceof Error ? e.message.slice(0, 120) : String(e).slice(0, 120)}`);
    }
  }

  // ---- 4. Compare (quota col index 3 for 008 A-output) ----
  const records = compareRows({ rows114, refs115, quotaIdx: 3, imageRef, coordsOf });
  const summary = summarize(records);
  const queue = records.filter((r) => r.needsHumanReview);

  // ---- 5. Run ID + idempotent output ----
  const runId = crypto.createHash("sha256")
    .update(JSON.stringify({ v: P5Q_CODE_VERSION, inputs: inputHashes }))
    .digest("hex").slice(0, 12);
  const dir = path.join(outRoot, runId);
  fs.mkdirSync(dir, { recursive: true });

  const manifest = {
    research_only: true,
    runId, codeVersion: P5Q_CODE_VERSION,
    ts: new Date().toISOString(),
    inputs: {
      count114Rows: rows114.length, count115Refs: refs115.size,
      imageSha256: meta.sha256, sourceUrl: meta.sourceUrl, sourcePageUrl: meta.sourcePageUrl,
      acquisitionMethod: meta.acquisitionMethod, acquisitionNote: meta.acquisitionNote,
      originVerified: false,
      fileHashes: inputHashes,
    },
    outputs: ["compare.json", "review-queue.json", "diff-report.md", "run-manifest.json"],
    parseErrors,
    summary,
    importEligibility: "NONE: research candidate only; formal historical_results import requires GT freeze + authorization (never performed here)",
  };
  fs.writeFileSync(path.join(dir, "compare.json"), JSON.stringify({ research_only: true, runId, records }, null, 1) + "\n");
  fs.writeFileSync(path.join(dir, "review-queue.json"), JSON.stringify({ research_only: true, runId, count: queue.length, items: queue }, null, 1) + "\n");
  const lines = [
    `# P5-Q 008 compare report (run ${runId})`,
    ``,
    `- research_only; code ${P5Q_CODE_VERSION}; 114 rows=${rows114.length}; 115 refs=${refs115.size}`,
    `- image sha256=${meta.sha256} (canvas-readback re-encode, origin_verified=false)`,
    `- summary: ${JSON.stringify(summary)}`,
    `- parse errors: ${parseErrors.length ? parseErrors.join("; ") : "none"}`,
    ``,
    `## Per-code results`,
    ...records.map((r) =>
      `- ${r.code}${r.occ ? `#${r.occ}` : ""} [t${r.table114 ?? "-"}] ${r.category} conf=${r.confidence} q114=${JSON.stringify(r.quota114)} q115=${JSON.stringify(r.quota115)} eq=${JSON.stringify(r.eq114)} :: ${r.diffTypes.join(", ") || "agree"}`),
    ``,
    `115 is a consistency reference only, never the answer for 114. All rows source-unverified; no import eligibility.`,
  ];
  fs.writeFileSync(path.join(dir, "diff-report.md"), lines.join("\n") + "\n");
  fs.writeFileSync(path.join(dir, "run-manifest.json"), JSON.stringify(manifest, null, 1) + "\n");

  console.log(JSON.stringify({ runId, dir: path.relative(ROOT, dir), summary, parseErrors }, null, 1));
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p5q-compare-008.ts") ?? false;
if (isMain) {
  main().catch((e) => { console.error(String(e).slice(0, 300)); process.exit(1); });
}
