import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * P5-D contrast-evidence test (reads committed results only; runs no OCR).
 * Pins the experiment's comparability guarantees, not its exact numbers:
 * same 22-case subset, identical判定 rule, and the headline findings that
 * the report depends on (B head-to-head gains with zero regress, star/dash
 * unrecoverable, E triage-safe profile). Re-running scripts/p5d-run.ts must
 * refresh p5d-results.json deliberately; this test then re-verifies.
 */

const RES = path.join(__dirname, "fixtures", "sieve", "p5d-results.json");

interface Results {
  research_only: boolean;
  rule: string;
  subset: { id: string; expected: string }[];
  summary: Record<string, { n: number; hits: number; missed: number; wrongvalue: number }>;
  cer: Record<string, number>;
  digitPrec: Record<string, string>;
  starHit: Record<string, string>;
  dashHit: Record<string, string>;
  delta: Record<string, { improve: string[]; regress: string[] }>;
  perCase: Record<string, { expected: string; kind: string; pilot: { text: string; hit: boolean }; runs: Record<string, { text: string; hit: boolean; ms: number; sha: string }> }>;
}

describe("P5-D contrast evidence (001, committed results)", () => {
  const r = JSON.parse(fs.readFileSync(RES, "utf8")) as Results;

  it("subset fixed at 22 cases covering all six required classes", () => {
    expect(r.research_only).toBe(true);
    expect(r.subset.length).toBe(22);
    const kinds = new Set(Object.values(r.perCase).map((p) => p.kind));
    for (const k of ["name", "gender", "quota", "s1", "eq", "dash"]) expect(kinds.has(k)).toBe(true);
    // Every expected value comes from the existing GT (spot-check controls).
    expect(r.perCase["001592.s1"]!.expected).toBe("(英文+自然)26");
    expect(r.perCase["001242.quota"]!.expected).toBe("51");
  });

  it("same-case same-rule head-to-head: B gains with zero regress vs A", () => {
    expect(r.summary["A"]!.n).toBe(22);
    expect(r.summary["B"]!.n).toBe(22);
    expect(r.summary["B"]!.hits).toBeGreaterThan(r.summary["A"]!.hits + 4);
    expect(r.delta["B"]!.regress.length).toBe(0);
    expect(r.cer["B"]!).toBeLessThan(r.cer["A"]!);
  });

  it("star and dash are unrecoverable by every variant (no掩蓋)", () => {
    for (const v of ["PILOT", "A", "B", "C", "D"]) {
      expect(r.starHit[v]).toBe("0/2");
      expect(r.dashHit[v]).toBe("0/3");
    }
  });

  it("E (zone-crop 2x) never fills a wrong value (triage-safe, context loss noted)", () => {
    expect(r.summary["E"]!.n).toBe(13);
    expect(r.summary["E"]!.wrongvalue).toBe(0);
    expect(r.summary["E"]!.hits).toBeGreaterThanOrEqual(8);
  });

  it("no GT patching: recorded texts are raw OCR joins", () => {
    // B genuinely recovers exact strings (not substring luck on junk).
    expect(r.perCase["001042.name"]!.runs["B"]!.text).toBe("哲學系");
    expect(r.perCase["001412.name"]!.runs["B"]!.text).toBe("森林環境暨資源學系");
    expect(r.perCase["001012.quota"]!.runs["B"]!.text).toBe("23");
  });
});
