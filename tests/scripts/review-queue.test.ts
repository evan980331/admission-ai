import { describe, expect, it } from "vitest";
import {
  computeRisk,
  checkProvenance,
  countByStatus,
  countByRiskLevel,
  getReviewQueueSummary,
  type RiskLevel,
} from "@/lib/ocr-review";

describe("review queue classification logic", () => {
  const makeRec = (over: any = {}): any => ({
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
    ...over,
  });

  it("clean record is low risk", () => {
    const r = computeRisk(makeRec());
    expect(r.level).toBe("low");
    expect(r.score).toBe(0);
  });

  it("multiple missing fields = high risk", () => {
    const rec = makeRec({ reviewReasons: ["missing-fields:gender", "missing-fields:quota", "missing-fields:name"] });
    const r = computeRisk(rec);
    expect(r.level).toBe("high");
    expect(r.score).toBeGreaterThanOrEqual(9);
  });

  it("eq-unknown = medium risk", () => {
    const rec = makeRec({ reviewReasons: ["eq-unknown:W"] });
    const r = computeRisk(rec);
    expect(r.level).toBe("medium");
    expect(r.score).toBe(4);
  });

  it("two eq-unknowns = high risk", () => {
    const rec = makeRec({ reviewReasons: ["eq-unknown:W", "eq-unknown:*"] });
    const r = computeRisk(rec);
    expect(r.level).toBe("high");
    expect(r.score).toBe(8);
  });

  it("code-unreliable = medium risk", () => {
    const rec = makeRec({ reviewReasons: ["code-unreliable"] });
    const r = computeRisk(rec);
    expect(r.level).toBe("medium");
    expect(r.score).toBe(5);
  });

  it("code-unreliable + missing fields = high risk", () => {
    const rec = makeRec({ reviewReasons: ["code-unreliable", "missing-fields:gender", "missing-fields:quota"] });
    const r = computeRisk(rec);
    expect(r.level).toBe("high");
    expect(r.score).toBe(11);
  });

  it("no-subject-rules + missing image = high risk", () => {
    const rec = makeRec({
      reviewReasons: ["no-subject-rules"],
      rowLocation: {},
    });
    const r = computeRisk(rec);
    expect(r.level).toBe("high");
    expect(r.reasons.some((x) => x === "missing-image-path")).toBe(true);
    expect(r.reasons.some((x) => x.startsWith("rule-conflicts"))).toBe(true);
  });

  it("countByRiskLevel sums to total candidates", () => {
    const counts = countByRiskLevel();
    const total = counts.high + counts.medium + counts.low;
    expect(total).toBeGreaterThan(0);
    expect(total).toBe(1603); // actual candidate count
  });

  it("getReviewQueueSummary returns all distributions", () => {
    const summary = getReviewQueueSummary();
    expect(summary.total).toBe(1603);
    expect(summary.high + summary.medium + summary.low).toBe(summary.total);
    expect(summary.byYear["111"]).toBeGreaterThan(0);
    expect(summary.byYear["112"]).toBeGreaterThan(0);
    expect(summary.byYear["113"]).toBeGreaterThan(0);
    expect(summary.byYear["114"]).toBeGreaterThan(0);
    expect(Object.keys(summary.byReason).length).toBeGreaterThan(0);
  });
});
