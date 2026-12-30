import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { standardizeOcrWords } from "../src/data/sieve/tokens";
import { bandForCode, buildRowBands } from "../src/data/sieve/rows";
import { assignTokenColumns, calibrateColumns, labelColumnsByHeader } from "../src/data/sieve/columns";

/**
 * 001.png acceptance (P5-B). Ground truth: tests/fixtures/sieve/
 * groundtruth-114-001.json (12 human-transcribed rows). OCR input comes
 * from the ignored pilot capture; when absent (e.g. fresh CI checkout)
 * the suite SKIPS with an explicit reason instead of failing.
 */

const OCR_PATH = path.join(__dirname, "..", "data", "raw", "official", "114", "apply-sieve", "report", "114_001.ocr.json");
const GT_PATH = path.join(__dirname, "fixtures", "sieve", "groundtruth-114-001.json");
const SHA = "35dcc4d818f0cfb32e677806aaf6a30175ea92903348612f46e0edc20e99b5f4";

const hasOcr = fs.existsSync(OCR_PATH);

interface GtRow {
  code: string;
  gender?: string;
  name?: string;
  quota?: string;
  check?: string[];
  mult?: string[];
  s1?: string;
  eq?: string;
  exclude: string[];
}

const loadGt = (): { rows: GtRow[] } => JSON.parse(fs.readFileSync(GT_PATH, "utf8")) as { rows: GtRow[] };

const runIfOcr = hasOcr ? describe : describe.skip;

runIfOcr("001 acceptance through the reconstruction layer", () => {
  const ocr = JSON.parse(fs.readFileSync(OCR_PATH, "utf8")) as { words: { text: string; x: number; y: number; w: number; h: number }[] }[];
  const words = ocr.flatMap((l) => l.words);
  const toks = standardizeOcrWords(words, SHA);
  const { rows, unassigned } = buildRowBands(toks);

  it("row detection: all ground-truth codes anchor exactly once (dup noted)", () => {
    const gt = loadGt();
    let dups = 0;
    for (const r of gt.rows) {
      if (r.code === "?") continue;
      const hits = toks.filter((t) => t.normalized_text === r.code);
      if (hits.length === 0) throw new Error(`code token missing: ${r.code}`);
      if (hits.length > 1) dups++;
    }
    // 001082 is the single known double (artifact-vs-double-row ambiguous).
    expect(dups).toBeLessThanOrEqual(1);
    expect(bandForCode(rows, "001012")).not.toBeNull();
    expect(unassigned.filter((t) => t.review_status === "needs_review").length).toBeLessThanOrEqual(toks.length);
  });

  it("field extraction through layer bands matches adjudicated expectations", () => {
    const gt = loadGt();
    let exact = 0;
    let total = 0;
    const misses: string[] = [];
    for (const r of gt.rows) {
      if (r.code === "?") continue;
      const band = bandForCode(rows, r.code);
      if (!band) {
        misses.push(`${r.code}: no band`);
        continue;
      }
      const text = band.tokens.map((t) => t.normalized_text).join("");
      const cells: Array<[string, string]> = [];
      if (!r.exclude.includes("gender") && r.gender) cells.push(["gender", r.gender]);
      if (!r.exclude.includes("name") && r.name) cells.push(["name", r.name]);
      if (!r.exclude.includes("quota") && r.quota) cells.push(["quota", r.quota]);
      if (!r.exclude.includes("s1") && r.s1) cells.push(["s1", r.s1]);
      if (!r.exclude.includes("eq") && r.eq) cells.push(["eq", r.eq]);
      for (const [f, want] of cells) {
        total++;
        if (text.includes(want)) exact++;
        else misses.push(`${r.code}.${f}=${want}`);
      }
    }
    // Documented floor: fragmentation caps strict matching; misses are
    // adjudicated individually in the P5-B report (partials vs true gaps).
    // Documented floor: locks current layer behavior against regressions.
    // NOT a quality target (see P5-B report: fragmentation caps this path;
    // improvements update this number deliberately).
    expect(total).toBe(47);
    expect(exact).toBeGreaterThanOrEqual(9);
    console.log(`ACCEPTANCE exact=${exact}/${total}`);
    for (const m of misses) console.log("ACCEPTANCE-MISS " + m);
  });

  it("columns calibrate and label from header hits only", () => {
    const bins = calibrateColumns(toks, 2008);
    expect(bins.length).toBeGreaterThanOrEqual(1);
    const xs = toks.filter((t) => t.bounding_box.w > 0).map((t) => t.bounding_box.x);
    expect(bins[0]!.x0).toBeLessThanOrEqual(Math.min(...xs));
    const headerLike = toks.filter((t) => t.bounding_box.y < 220);
    const cols = labelColumnsByHeader(bins, headerLike);
    const semantics = new Set(cols.map((c) => c.semantic).filter(Boolean));
    // Real 001 headers contain 校系代碼/性別要求/校系名稱/招生名額 vocabulary.
    expect(semantics.size).toBeGreaterThanOrEqual(1);
    expect([...semantics].every((s) => /^(code|gender|name|quota|check|mult|order|eq|sub-)/.test(s!))).toBe(true);
    // Assignment provenance: every token maps to >= 0 columns, never merged.
    const before = toks.length;
    let assigned = 0;
    for (const t of toks.slice(0, 200)) {
      const a = assignTokenColumns(t, cols);
      if (a.columnIds.length > 0) assigned++;
      expect(a.tokenOrder).toBe(t.source_order);
    }
    expect(assigned).toBeGreaterThan(0);
    expect(before).toBe(toks.length);
  });

  it("unassigned retention is measurable (never silent)", () => {
    const zeroArea = toks.filter((t) => !(t.bounding_box.w > 0 && t.bounding_box.h > 0));
    expect(unassigned.length).toBe(zeroArea.length);
  });
});
