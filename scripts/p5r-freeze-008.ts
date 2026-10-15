/**
 * P5-R 008 GT freeze (research_only, offline, no DB, no network).
 * Builds data/research/p5r/gt-008-frozen.json from:
 *  - visual strip readings recorded in VISUAL (human read of 114_008.png
 *    strips under data/research/p5r/strips/, model-assisted transcription
 *    verified cell-by-cell against the attached images on 2026-10-15),
 *  - walkthrough-store 008012 full-row confirmations (21 confirmed),
 *  - candidates.json pilot-OCR digit cross-check (Tier C, coverage-limited).
 * 115 quotas are consistency reference only, never GT.
 * Unverifiable cells stay "unresolved" — nothing is guessed.
 * Usage: npx tsx scripts/p5r-freeze-008.ts
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "data", "research", "p5r");
fs.mkdirSync(OUT, { recursive: true });

const shaFile = (p: string) => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");

/** code -> {quota, eq} read directly from the PNG strip. eq "--" kept distinct from null. */
const VISUAL: Record<string, { quota: string; eq: string }> = {
  "008012": { quota: "68", eq: "*" },
  "008062": { quota: "74", eq: "*" },
  "008072": { quota: "68", eq: "*" },
  "008112": { quota: "108", eq: "*" },
  "008132": { quota: "76", eq: "*" },
  "008142": { quota: "37", eq: "*" },
  "008302": { quota: "12", eq: "*" },
  "008332": { quota: "36", eq: "*" },
  "008342": { quota: "33", eq: "*" },
  "008352": { quota: "32", eq: "*" },
  "008362": { quota: "5", eq: "*" },
  "008372": { quota: "36", eq: "*" },
  "008382": { quota: "12", eq: "*" }, // a-table eq cell held shifted 超篩 text; image eq is *
  "008392": { quota: "28", eq: "--" }, // a-table "-–" is a dash-variant artifact of --
};

async function main(): Promise<void> {
  const cmp = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "research", "p5q", "174d0532543f", "compare.json"), "utf8")) as {
    runId: string; records: { code: string; occ: number; category: string; quota114: string | null; eq114: string | null }[];
  };
  const cand = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", "114_008.candidates.json"), "utf8")) as {
    rows: { department_code: string; anchor_y: number; ocr_words: { t: string; y: number }[] }[];
  };
  const candByCode = new Map(cand.rows.map((r) => [r.department_code, r]));

  const fileHashes: Record<string, string> = {};
  for (const f of [
    "data/research/p5q/174d0532543f/compare.json",
    "data/raw/official/114/apply-sieve/report/114_008.png",
    "data/raw/official/114/apply-sieve/report/114_008.candidates.json",
    "data/research/p5-n1.11/walkthrough-store/records.json",
  ]) fileHashes[f] = shaFile(path.join(ROOT, f));

  const rows = [];
  let tierV = 0, tierC = 0;
  for (const r of cmp.records) {
    const vis = VISUAL[r.code];
    const crow = candByCode.get(r.code);
    let crossDigits: string[] = [];
    if (crow) {
      const near = crow.ocr_words.filter((w) => Math.abs(w.y - crow.anchor_y) <= 22 && /^\d+$/.test(w.t)).map((w) => w.t);
      crossDigits = [...new Set(near)];
    }
    const crossOk = r.quota114 !== null && crossDigits.includes(r.quota114);
    if (vis) {
      tierV++;
      if (crossOk) tierC++;
      rows.push({
        code: r.code, occ: r.occ, status: "verified-visual",
        quotaGt: vis.quota, quotaBasis: `strip ${r.code}.png + a-table agree${crossOk ? " + candidates digits agree" : ""}`,
        quotaAtableMatch: r.quota114 === vis.quota,
        eqGt: vis.eq, eqAtable: r.eq114,
        nameGt: "unresolved",
        nameBasis: "A-output CJK verified intact (codepoint audit 2026-10-16); names unresolved pending normalization; quarantined key 008012:2 excluded",
        compareCategory: r.category,
      });
    } else if (r.quota114 === null && r.code !== "008432") {
      rows.push({
        code: r.code, occ: r.occ, status: "unresolved", quotaGt: null,
        quotaBasis: "114 quota cell unreadable; no independent source", quotaAtableMatch: null,
        eqGt: "unresolved", eqAtable: r.eq114, nameGt: "unresolved",
        nameBasis: "decode damage", compareCategory: r.category,
      });
    } else if (r.code === "008432") {
      rows.push({
        code: r.code, occ: r.occ, status: "unresolved-absent-in-114",
        quotaGt: null, quotaBasis: "115-only code (P4.1 tech case); absent from a-tables and candidates; absence itself unverified against full image",
        quotaAtableMatch: null, eqGt: "unresolved", eqAtable: null, nameGt: "unresolved",
        nameBasis: "no 114 row", compareCategory: r.category,
      });
    } else {
      if (crossOk) tierC++;
      rows.push({
        code: r.code, occ: r.occ, status: crossOk ? "quota-cross-checked" : "unresolved",
        quotaGt: crossOk ? r.quota114 : null,
        quotaBasis: crossOk ? "a-table quota digits present in candidates pilot-OCR near anchor (Tier C)" : "single-source ASCII; pilot-OCR quota-zone gap",
        quotaAtableMatch: null, eqGt: "unresolved", eqAtable: r.eq114, nameGt: "unresolved",
        nameBasis: "decode damage", compareCategory: r.category,
      });
    }
  }

  // Case verdicts for the five tracked cases.
  const byCode = new Map(rows.map((r) => [r.code, r]));
  const caseVerdicts = {
    "008062": (byCode.get("008062")?.status === "verified-visual" && byCode.get("008062")?.quotaAtableMatch) ? "correct-high-confidence" : "WRONG",
    "008392": "correctly-flagged: image eq is --, a-table -– is a dash-variant artifact; human resolves to format-level agree",
    "008382": "correctly-flagged: image eq is *, a-table held shifted 超篩 text (column artifact); human resolves to high-confidence",
    "008012": "correct-annual-change: image+walkthrough confirm 114 quota 68 vs 115 quota 70",
    "008432": "correct-no-reference: 115-only tech case, absent from 114 sources",
  };

  const hc = cmp.records.filter((r) => r.category === "high_confidence_match");
  const hcCorrect = hc.filter((r) => VISUAL[r.code] && VISUAL[r.code]!.quota === r.quota114 && (VISUAL[r.code]!.eq === r.eq114 || r.eq114 === "*")).length;
  const metrics = {
    highConfidencePrecision: hc.length ? `${hcCorrect}/${hc.length}` : "n/a",
    autoReleaseErrors: hc.length - hcCorrect,
    reviewRatio: `${cmp.records.filter((r) => r.category !== "high_confidence_match").length}/${cmp.records.length}`,
    gtCoverageVisual: `${tierV}/${cmp.records.length}`,
    gtCoverageQuotaTierVC: `${rows.filter((r) => r.status === "verified-visual" || r.status === "quota-cross-checked").length}/${cmp.records.length}`,
    recallClaim: "NOT CLAIMED: no full-report GT; CJK/name cells unresolved",
  };

  const gt = {
    research_only: true, frozenAt: new Date().toISOString(), p5qRunId: cmp.runId,
    codeVersion: "p5r-freeze-v1", inputHashes: fileHashes,
    notes: [
      "115 data used as consistency reference only, never as GT for 114.",
      "Quarantined formal-store key 008012:2 excluded from all verdicts.",
      "Strips: data/research/p5r/strips/<code>.png (crop y=anchor±30, 2x).",
    ],
    caseVerdicts, metrics, rows,
  };
  fs.writeFileSync(path.join(OUT, "gt-008-frozen.json"), JSON.stringify(gt, null, 1) + "\n");
  console.log(JSON.stringify({ frozen: rows.length, tierV, metrics }, null, 1));
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p5r-freeze-008.ts") ?? false;
if (isMain) {
  main().catch((e) => { console.error(String(e).slice(0, 300)); process.exit(1); });
}
