import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { standardizeOcrWords } from "../src/data/sieve/tokens";
import { bandForCode, buildRowBands } from "../src/data/sieve/rows";
import { calibrateColumns, labelColumnsByHeader } from "../src/data/sieve/columns";
import { resolveBandCells } from "../src/data/sieve/fields";

/**
 * P5-C QUALITY test (not a behavior lock). Ground truth: human-transcribed
 * tests/fixtures/sieve/groundtruth-114-001.json; per-field evidence:
 * tests/fixtures/sieve/p5c-attribution.json (regenerate with
 * `npx tsx scripts/p5c-attribute.ts` on the same dataset).
 *
 * - Same dataset, same 47-field denominator, same band-join判定 as the
 *   P5-B acceptance floor. Numbers are comparable across runs.
 * - Reports (console): field precision, per-category error rates,
 *   full-row exact rate, unverifiable share; verifiable vs non-verifiable
 *   split. Assertions below pin the BASELINE only; any change in these
 *   numbers must come with an updated attribution, never a redefinition
 *   of the denominator.
 * - Skips (with reason) when the ignored pilot OCR capture is absent.
 */

const OCR_PATH = path.join(__dirname, "..", "data", "raw", "official", "114", "apply-sieve", "report", "114_001.ocr.json");
const ATTR_PATH = path.join(__dirname, "fixtures", "sieve", "p5c-attribution.json");
const SHA = "35dcc4d818f0cfb32e677806aaf6a30175ea92903348612f46e0edc20e99b5f4";

const hasOcr = fs.existsSync(OCR_PATH);
const runIfOcr = hasOcr ? describe : describe.skip;

interface AttrRecord {
  code: string;
  field: string;
  expected: string;
  verifiable: boolean;
  bandId: string | null;
  bandY: [number, number] | null;
  bandText: string | null;
  bandTokens: { raw: string; norm: string; x: number; y: number; w: number; h: number }[] | null;
  category: string;
  reason: string;
}

runIfOcr("P5-C quality: 001 per-field attribution", () => {
  const attr = JSON.parse(fs.readFileSync(ATTR_PATH, "utf8")) as {
    summary: { denominator: number; hits: number; byCategory: Record<string, number> };
    records: AttrRecord[];
  };
  const ocr = JSON.parse(fs.readFileSync(OCR_PATH, "utf8")) as {
    words: { text: string; x: number; y: number; w: number; h: number }[];
  }[];
  const toks = standardizeOcrWords(ocr.flatMap((l) => l.words), SHA);
  const { rows } = buildRowBands(toks);

  it("same denominator (47) and baseline precision 9/47 recomputed live", () => {
    const verifiable = attr.records.filter((r) => r.verifiable);
    expect(verifiable.length).toBe(47);
    let exact = 0;
    for (const r of verifiable) {
      const band = bandForCode(rows, r.code);
      expect(band, `band anchors ${r.code}`).not.toBeNull();
      if ((band!.tokens.map((t) => t.normalized_text).join("") ?? "").includes(r.expected)) exact++;
    }
    expect(attr.summary.denominator).toBe(47);
    expect(attr.summary.hits).toBe(9);
    expect(exact).toBe(9);
    const byCat: Record<string, number> = {};
    for (const r of verifiable) byCat[r.category] = (byCat[r.category] ?? 0) + 1;
    expect(byCat).toEqual({ hit: 9, "ocr-char-error": 10, "ocr-gap-missing-token": 11, "digit-split-merge": 10, "special-value-error": 7 });
    const nonVer = attr.records.filter((r) => !r.verifiable);
    expect(attr.records.length).toBe(60);
    expect(nonVer.length).toBe(13);
    // Full-row exact rate: rows whose every verifiable field hits.
    const codes = [...new Set(verifiable.map((r) => r.code))];
    const fullRows = codes.filter((c) => verifiable.filter((r) => r.code === c).every((r) => r.category === "hit"));
    console.log(`QUALITY precision=${exact}/47 verifiable=${verifiable.length}/60 full-rows=${fullRows.length}/${codes.length}`);
    console.log(`QUALITY by-category ${JSON.stringify(byCat)}`);
    expect(fullRows.length).toBe(0);
  });

  it("every verifiable record carries case-level evidence (no aggregates alone)", () => {
    for (const r of attr.records.filter((x) => x.verifiable)) {
      expect(r.bandId, `${r.code}.${r.field} band`).not.toBeNull();
      expect(r.bandY, `${r.code}.${r.field} coords`).not.toBeNull();
      expect(r.bandTokens!.length, `${r.code}.${r.field} tokens`).toBeGreaterThan(0);
      expect(r.reason.length, `${r.code}.${r.field} reason`).toBeGreaterThan(20);
      expect(r.category, `${r.code}.${r.field} category`).not.toBe("other-undecided");
    }
  });

  it("column localization improves via header-zone calibration (P5-C fix)", () => {
    const fullBins = calibrateColumns(toks, 2008);
    expect(fullBins.length).toBe(1); // documented failure mode, unchanged default
    const headerZone = toks.filter((t) => {
      const cy = t.bounding_box.y + t.bounding_box.h / 2;
      return cy >= 150 && cy < 250;
    });
    const zoned = calibrateColumns(toks, 2008, { yRange: { yMin: 150, yMax: 250 } });
    expect(zoned.length).toBeGreaterThanOrEqual(4);
    const cols = labelColumnsByHeader(zoned, headerZone);
    const sems = new Set(cols.map((c) => c.semantic).filter(Boolean));
    for (const s of ["code", "name", "check", "mult"]) expect(sems.has(s)).toBe(true);
    console.log(`QUALITY columns full-page=${fullBins.length}bin vs header-zone=${zoned.length}bins [${[...sems].join(",")}]`);
  });

  it("cell resolution keeps raw 益 and documents the merged gender bin (no guessing)", () => {
    const headerZone = toks.filter((t) => {
      const cy = t.bounding_box.y + t.bounding_box.h / 2;
      return cy >= 150 && cy < 250;
    });
    const cols = labelColumnsByHeader(calibrateColumns(toks, 2008, { yRange: { yMin: 150, yMax: 250 } }), headerZone);
    const band = bandForCode(rows, "001242")!;
    const cells = resolveBandCells(band, cols);
    const codeCell = cells.find((c) => c.semantic === "code")!;
    expect(codeCell.text).toContain("001242");
    // Honest limitation: gender merges into the code bin on this layout, so
    // no gender-semantic cell exists and no vocab hint fires here. The raw
    // 益 token is preserved untouched; triage lives in the attribution
    // fixture (001242.gender = ocr-char-error, needs_review).
    expect(cols.some((c) => c.semantic === "gender")).toBe(false);
    expect(codeCell.text).toContain("益");
    const raw = band.tokens.find((t) => t.normalized_text === "益")!;
    expect(raw.raw_text).toBe("益");
    const attr242 = attr.records.find((r) => r.code === "001242" && r.field === "gender")!;
    expect(attr242.category).toBe("ocr-char-error");
  });
});
