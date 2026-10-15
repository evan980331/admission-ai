/**
 * UTW-114 002 re-key proposals (research_only, offline, no DB, no network).
 * Matches UTW rows to CAC image rows by (normalized name, quota) using
 * visual-002.json readings + candidates OCR corroboration. Proposals are
 * REVIEW-only: nothing is relabeled anywhere; output records the evidence
 * for human confirmation. Blank rows can never match (insufficient).
 * Usage: npx tsx scripts/p5r-rekey-002.ts --utw <utw-114.tsv>
 */
import fs from "node:fs";
import path from "node:path";
import { parseTsv } from "../src/data/sieve/tsv-acquire";
import { proposeRekeys } from "../src/data/sieve/utw-verify";

const ROOT = process.cwd();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const utwPath = arg("--utw") ?? "";
  if (!utwPath || !fs.existsSync(utwPath)) {
    console.error("usage: npx tsx scripts/p5r-rekey-002.ts --utw <university-tw-114-results.tsv>");
    process.exit(2);
  }
  const tsv = parseTsv(fs.readFileSync(utwPath, "utf8")).rows.filter((r) => r["school_key"] === "002");
  const visual = JSON.parse(
    fs.readFileSync(path.join(ROOT, "data", "research", "p5r", "visual-002.json"), "utf8"),
  ) as { code: string; name: string; quota: string; eq: string }[];
  const cand = JSON.parse(
    fs.readFileSync(path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", "114_002.candidates.json"), "utf8"),
  ) as { rows: { department_code: string; anchor_y: number; ocr_words: { t: string; y: number }[] }[] };
  const candByCode = new Map(cand.rows.map((r) => [r.department_code, r]));

  const proposals = [];
  const decisions = proposeRekeys(
    tsv.map((r) => ({
      code: r["dep_key"] ?? "",
      name: (r["dep_name"] ?? "").trim() || null,
      quota: (r["enrollment_114"] ?? "").trim() || null,
    })),
    visual.map((v) => ({ code: v.code, name: v.name, quota: v.quota })),
  );
  const decidedByCode = new Map(decisions.map((d) => [d.utwCode, d]));
  for (const r of tsv) {
    const code = r["dep_key"] ?? "";
    const name = (r["dep_name"] ?? "").trim() || null;
    const quota = (r["enrollment_114"] ?? "").trim() || null;
    const d = decidedByCode.get(code)!;
    if (d.proposal === null) {
      proposals.push({ utwCode: code, utwName: name, utwQuota: quota, proposal: null, reason: d.reason });
      continue;
    }
    const hit = visual.find((v) => v.code === (d.proposal === "keep-code" ? code : d.proposal))!;
    // Corroboration: candidate OCR tokens near the IMAGE row's anchor carry the quota digits.
    const img = candByCode.get(hit.code);
    const corroborated = img && quota
      ? img.ocr_words.some((w) => w.t === quota && Math.abs(w.y - img.anchor_y) <= 30)
      : false;
    proposals.push({
      utwCode: code, utwName: name, utwQuota: quota,
      proposal: d.proposal,
      imageName: hit.name, imageQuota: hit.quota, imageEq: hit.eq,
      candidatesCorroborated: corroborated,
      reason: d.reason,
    });
  }
  const summary = {
    total: proposals.length,
    keepCode: proposals.filter((p) => p.proposal === "keep-code").length,
    rekeyProposed: proposals.filter((p) => typeof p.proposal === "string" && p.proposal !== "keep-code").length,
    nullProposal: proposals.filter((p) => p.proposal === null).length,
  };
  const out = { research_only: true, ts: new Date().toISOString(), method: "exact (normalized-name, quota) match; REVIEW-only, nothing relabeled", summary, proposals };
  const outPath = path.join(ROOT, "data", "research", "p5r", "rekey-002.json");
  fs.writeFileSync(outPath, JSON.stringify(out, null, 1) + "\n");
  console.log(JSON.stringify({ outPath: path.relative(ROOT, outPath), summary }));
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p5r-rekey-002.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
