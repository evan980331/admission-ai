import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * P5-E evidence test (reads committed/file products only; runs no OCR).
 * - Full-image 2x on 001 improves 9/47 -> 16/47 on the SAME denominator,
 *   with geometry faithful (sub-pixel coord mapping, ordered codes).
 * - 002/008 candidate packs contain zero confirmed values (no GT invented).
 */

const FIX = path.join(__dirname, "fixtures", "sieve");
const P5E = path.join(__dirname, "..", "data", "research", "p5e");

describe("P5-E experiment A: full-image 2x (001)", () => {
  const r = JSON.parse(fs.readFileSync(path.join(FIX, "p5e-full2x.json"), "utf8")) as {
    research_only: boolean;
    field47: { "1x": string; "2x": string; newlyHit: string[]; newlyMissed: string[] };
    multiCodeBands: { "1x": string[]; "2x": string[] };
    codeOrder2x: string[];
    coordMappingErrPx: { n: number; median: number; max: number };
  };
  it("same denominator, 2x improves without hiding regress", () => {
    expect(r.research_only).toBe(true);
    expect(r.field47["1x"]).toBe("9/47");
    expect(r.field47["2x"]).toBe("16/47");
    expect(r.field47.newlyHit.length).toBe(9);
    // Regressions are recorded, not hidden (resolution-dependent trades).
    expect(r.field47.newlyMissed.sort()).toEqual(["001052.s1", "001322.name"]);
  });
  it("geometry faithful: ordered codes, no cross-row merge, sub-pixel mapping", () => {
    expect(r.multiCodeBands["1x"]).toEqual([]);
    expect(r.multiCodeBands["2x"]).toEqual([]);
    const order = r.codeOrder2x.slice(0, 5);
    expect(order).toEqual(["001012", "001022", "001032", "001042", "001052"]);
    expect(r.coordMappingErrPx.median).toBeLessThan(1);
    expect(r.coordMappingErrPx.max).toBeLessThan(2);
  });
});

describe("P5-E experiment B: candidate packs are not ground truth", () => {
  for (const n of ["002", "008"]) {
    it(`${n}: every value unconfirmed, specials never merged`, () => {
      const p = JSON.parse(fs.readFileSync(path.join(P5E, `review-${n}.candidates.json`), "utf8")) as {
        kind: string; confirmed_ground_truth_count: number;
        candidates: { code_confirmed: boolean; review_status: string; full2x_ocr: string; fields: { value: null; status: string }[] }[];
      };
      expect(p.kind).toMatch(/NOT ground truth/);
      expect(p.confirmed_ground_truth_count).toBe(0);
      expect(p.candidates.length).toBeGreaterThanOrEqual(3);
      for (const c of p.candidates) {
        expect(c.code_confirmed).toBe(false);
        expect(c.review_status).toBe("needs_review");
        for (const f of c.fields) {
          expect(f.value).toBeNull();
          expect(f.status).toBe("needs_review");
        }
      }
      expect(fs.existsSync(path.join(P5E, `review-${n}.html`))).toBe(true);
    });
  }
});
