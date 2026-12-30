/**
 * P5-E experiment A comparison (research_only).
 * Compares local full-image 1x vs 2x OCR on 001.png:
 * same 47-field GT/denominator/判定, row-band geometry, reading order,
 * cross-row contamination, coordinate mapping (2x halved).
 * Usage: npx tsx scripts/p5e-compare.ts
 * Output: tests/fixtures/sieve/p5e-full2x.json
 */
import fs from "node:fs";
import path from "node:path";
import { standardizeOcrWords, type OcrWord } from "../src/data/sieve/tokens";
import { buildRowBands, bandForCode } from "../src/data/sieve/rows";

const ROOT = path.join(__dirname, "..");
const DIR = path.join(ROOT, "data", "research", "p5e");
const GT = JSON.parse(fs.readFileSync(path.join(ROOT, "tests", "fixtures", "sieve", "groundtruth-114-001.json"), "utf8")) as {
  rows: { code: string; gender?: string; name?: string; quota?: string; s1?: string; eq?: string; exclude: string[] }[];
};
const load = (f: string) => {
  const o = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")) as {
    meta: { elapsed_ms: number; input_sha256: string }; lines: { text: string; words: OcrWord[] }[];
  };
  return o;
};
const sha = "35dcc4d818f0cfb32e677806aaf6a30175ea92903348612f46e0edc20e99b5f4";

const run1x = load("001-full-1x.ocr.json");
const run2x = load("001-full-2x.ocr.json");

// 2x words mapped back to 1x coordinates (halved, rounded).
const words1x = run1x.lines.flatMap((l) => l.words);
const words2xMapped: OcrWord[] = run2x.lines.flatMap((l) => l.words).map((w) => ({
  text: w.text, x: w.x / 2, y: w.y / 2, w: w.w / 2, h: w.h / 2,
}));

const score = (words: OcrWord[]) => {
  const toks = standardizeOcrWords(words, sha);
  const { rows, unassigned } = buildRowBands(toks);
  let exact = 0, total = 0;
  const misses: string[] = [];
  const hits: string[] = [];
  for (const r of GT.rows) {
    if (r.code === "?") continue;
    const band = bandForCode(rows, r.code);
    if (!band) continue;
    const text = band.tokens.map((t) => t.normalized_text).join("");
    const cells: [string, string][] = [];
    if (!r.exclude.includes("gender") && r.gender) cells.push(["gender", r.gender]);
    if (!r.exclude.includes("name") && r.name) cells.push(["name", r.name]);
    if (!r.exclude.includes("quota") && r.quota) cells.push(["quota", r.quota]);
    if (!r.exclude.includes("s1") && r.s1) cells.push(["s1", r.s1]);
    if (!r.exclude.includes("eq") && r.eq) cells.push(["eq", r.eq]);
    for (const [f, want] of cells) {
      total++;
      if (text.includes(want)) { exact++; hits.push(`${r.code}.${f}`); }
      else misses.push(`${r.code}.${f}=${want} <= ${text.slice(0, 90)}`);
    }
  }
  return { exact, total, misses, hits, bands: rows.length, unassigned: unassigned.length };
};

const s1 = score(words1x);
const s2 = score(words2xMapped);

// Reading order: fraction of 2x lines whose word y-order matches x-primary sort.
// Cross-row contamination: bands holding 2+ distinct GT codes.
// Coordinate mapping: for shared code tokens, |2x/2 - 1x| distribution.
const toks1 = standardizeOcrWords(words1x, sha);
const toks2 = standardizeOcrWords(words2xMapped, sha);
const codes = GT.rows.map((r) => r.code).filter((c) => c !== "?");
const coordErr: number[] = [];
for (const c of codes) {
  const a = toks1.find((t) => t.normalized_text === c);
  const b = toks2.find((t) => t.normalized_text === c);
  if (a && b) coordErr.push(Math.hypot(a.bounding_box.x - b.bounding_box.x, a.bounding_box.y - b.bounding_box.y));
}
coordErr.sort((x, y) => x - y);

// Order check: codes sorted by band centerY should be numeric-ish ascending per school block.
const bands2 = buildRowBands(toks2).rows;
const codeOrder2x = bands2.flatMap((b) => b.tokens.filter((t) => /^\d{6}$/.test(t.normalized_text)).map((t) => t.normalized_text));
const bands1 = buildRowBands(toks1).rows;
const multiCode = (rows: typeof bands1) =>
  rows.filter((b) => new Set(b.tokens.filter((t) => /^\d{6}$/.test(t.normalized_text)).map((t) => t.normalized_text)).size > 1)
    .map((b) => `${b.id}@${Math.round(b.centerY)}:[${b.tokens.filter((t) => /^\d{6}$/.test(t.normalized_text)).map((t) => t.normalized_text).join(",")}]`);

const deltaHit = s2.hits.filter((h) => !s1.hits.includes(h));
const deltaMiss = s1.hits.filter((h) => !s2.hits.includes(h));

const report = {
  research_only: true,
  inputs: {
    "1x": { path: "data/raw/official/114/apply-sieve/report/114_001.png", sha256: sha, size: "2008x3011", ms: run1x.meta.elapsed_ms, lines: run1x.lines.length, words: words1x.length },
    "2x": { path: "data/research/p5e/001-full-2x.png", sha256: run2x.meta.input_sha256, size: "4016x6022", method: "PIL LANCZOS 2x", ms: run2x.meta.elapsed_ms, lines: run2x.lines.length, words: run2x.lines.flatMap((l) => l.words).length },
  },
  field47: { "1x": `${s1.exact}/${s1.total}`, "2x": `${s2.exact}/${s2.total}`, newlyHit: deltaHit, newlyMissed: deltaMiss },
  bands: { "1x": s1.bands, "2x": s2.bands },
  multiCodeBands: { "1x": multiCode(bands1), "2x": multiCode(bands2) },
  codeOrder2x: codeOrder2x.slice(0, 30),
  coordMappingErrPx: { n: coordErr.length, median: coordErr[Math.floor(coordErr.length / 2)], max: coordErr[coordErr.length - 1] },
  misses2x: s2.misses,
};
fs.writeFileSync(path.join(ROOT, "tests", "fixtures", "sieve", "p5e-full2x.json"), JSON.stringify(report, null, 1) + "\n");
console.log(`47-field 1x=${s1.exact}/${s1.total} 2x=${s2.exact}/${s2.total} bands 1x=${s1.bands} 2x=${s2.bands}`);
console.log("newlyHit:", JSON.stringify(deltaHit));
console.log("newlyMissed:", JSON.stringify(deltaMiss));
console.log("multiCode1x:", JSON.stringify(multiCode(bands1)), "multiCode2x:", JSON.stringify(multiCode(bands2)));
console.log("coordErr median/max:", report.coordMappingErrPx.median, report.coordMappingErrPx.max);
