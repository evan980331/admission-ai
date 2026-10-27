import { describe, expect, it } from "vitest";
import {
  computeRisk,
  checkProvenance,
  countByRiskLevel,
  type RiskLevel,
} from "@/lib/ocr-review";

describe("ocr-review risk scoring", () => {
  const baseRec: any = {
    academicYear: 114,
    schoolCode: "001",
    departmentCode: "001032",
    reviewReasons: [],
    eqFlag: "*",
    rowLocation: { imagePath: "data/raw/official/114/apply-sieve/report/114_001.png" },
    provenance: {
      sourceUrl: "https://example.com/1.png",
      sourcePageUrl: "https://example.com/1.htm",
      sha256: "a".repeat(64),
      academicYear: 114,
      schoolCode: "001",
      capturedAt: "2026-10-27T00:00:00Z",
      parserVersion: "v1",
    },
  };

  it("low risk for clean record", () => {
    const r = computeRisk(baseRec);
    expect(r.level).toBe("low");
    expect(r.score).toBe(0);
    expect(r.reasons).toHaveLength(0);
  });

  it("medium risk for missing fields", () => {
    const rec = { ...baseRec, reviewReasons: ["missing-fields:gender", "missing-fields:quota"] };
    const r = computeRisk(rec);
    expect(r.level).toBe("medium");
    expect(r.score).toBe(6);
    expect(r.reasons.some((x) => x.startsWith("missing-fields"))).toBe(true);
  });

  it("high risk for multiple missing fields", () => {
    const rec = { ...baseRec, reviewReasons: ["missing-fields:gender", "missing-fields:quota", "missing-fields:name", "missing-fields:check"] };
    const r = computeRisk(rec);
    expect(r.level).toBe("high");
    expect(r.score).toBe(12);
  });

  it("medium risk for eq-unknown", () => {
    const rec = { ...baseRec, reviewReasons: ["eq-unknown:W"] };
    const r = computeRisk(rec);
    expect(r.level).toBe("medium");
    expect(r.score).toBe(4);
    expect(r.reasons.some((x) => x.startsWith("rule-conflicts"))).toBe(true);
  });

  it("high risk for multiple eq-unknowns", () => {
    const rec = { ...baseRec, reviewReasons: ["eq-unknown:W", "eq-unknown:*"] };
    const r = computeRisk(rec);
    expect(r.level).toBe("high");
    expect(r.score).toBe(8);
  });

  it("medium risk for code unreliable", () => {
    const rec = { ...baseRec, reviewReasons: ["code-unreliable"] };
    const r = computeRisk(rec);
    expect(r.level).toBe("medium");
    expect(r.score).toBe(5);
  });

  it("medium risk for implausible eq flag", () => {
    const rec = { ...baseRec, eqFlag: "W" };
    const r = computeRisk(rec);
    expect(r.level).toBe("medium");
    expect(r.score).toBe(4);
    expect(r.reasons.some((x) => x.startsWith("implausible-eq"))).toBe(true);
  });

  it("missing image path adds risk", () => {
    const rec = { ...baseRec, rowLocation: {} };
    const r = computeRisk(rec);
    expect(r.reasons.some((x) => x === "missing-image-path")).toBe(true);
  });

  it("incomplete provenance adds risk", () => {
    const rec = { ...baseRec, provenance: { ...baseRec.provenance, sha256: undefined } };
    const r = computeRisk(rec);
    expect(r.reasons.some((x) => x.startsWith("provenance-incomplete"))).toBe(true);
  });
});

describe("ocr-review provenance check", () => {
  const completeRec: any = {
    provenance: {
      sourceUrl: "https://example.com/1.png",
      sourcePageUrl: "https://example.com/1.htm",
      sha256: "a".repeat(64),
      academicYear: 114,
      schoolCode: "001",
      capturedAt: "2026-10-27T00:00:00Z",
      parserVersion: "v1",
    },
    rowLocation: { imagePath: "data/raw/official/114/apply-sieve/report/114_001.png" },
  };

  it("complete provenance returns no missing fields", () => {
    const r = checkProvenance(completeRec);
    expect(r.complete).toBe(true);
    expect(r.missing).toHaveLength(0);
  });

  it("missing sha256 is detected", () => {
    const rec = { ...completeRec, provenance: { ...completeRec.provenance, sha256: undefined } };
    const r = checkProvenance(rec);
    expect(r.complete).toBe(false);
    expect(r.missing).toContain("provenance.sha256");
  });

  it("missing image path is detected", () => {
    const rec = { ...completeRec, rowLocation: undefined };
    const r = checkProvenance(rec);
    expect(r.complete).toBe(false);
    expect(r.missing).toContain("rowLocation.imagePath");
  });
});

describe("ocr-review risk level counting", () => {
  it("countByRiskLevel returns all levels", () => {
    const counts = countByRiskLevel();
    expect(counts.high).toBeGreaterThanOrEqual(0);
    expect(counts.medium).toBeGreaterThanOrEqual(0);
    expect(counts.low).toBeGreaterThanOrEqual(0);
    const total = counts.high + counts.medium + counts.low;
    expect(total).toBeGreaterThan(0);
  });
});
