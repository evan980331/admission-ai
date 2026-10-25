import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { handleFitCheck, type FitCheckData } from "../src/server/fitcheck/service";
import type { AdmissionRulesInput } from "../src/domain/eligibility/engine";

const RULES_001032: AdmissionRulesInput = {
  academicYear: 115, schoolCode: "001", departmentCode: "001032", departmentName: "歷史學系",
  sourceUrl: "https://www.cac.edu.tw/x", dataVersion: "v",
  subjects: [
    { subject: "國文", requirement: "前標", multiplier: 2 },
    { subject: "歷史", requirement: null, multiplier: null },
  ],
  secondStage: [{ name: "審查資料", requirement: null, weight: "40%" }],
  genderRequirement: null,
  hasTechScreening: false,
};

const STD = {
  chinese: { top: 13, high: 12, average: 10, low: 8, bottom: 6 },
  english: { top: 13, high: 12, average: 10, low: 8, bottom: 6 },
  math_a: { top: 12, high: 11, average: 9, low: 7, bottom: 5 },
  math_b: null,
  social: { top: 13, high: 12, average: 10, low: 8, bottom: 6 },
  science: { top: 13, high: 12, average: 10, low: 8, bottom: 6 },
};

const dataFor = (admissions: AdmissionRulesInput[]): FitCheckData => ({
  admissions: async () => admissions,
  standards: async () => STD,
  // Mechanics tests use synthetic standards: explicitly test-trusted so rule
  // logic is exercised. Production route computes real (unverified) trust.
  // These values are synthetic test data, never official 五標.
  standardsTrust: async () => ({ status: "official-verified", detail: "synthetic test standards, trusted for mechanics only", evidence: { values: true, file: false, imported: false } }),
});

const dataUnverified = (admissions: AdmissionRulesInput[]): FitCheckData => ({
  admissions: async () => admissions,
  standards: async () => STD,
});

const baseReq = {
  academicYear: 115,
  programType: "application",
  scores: { academicYear: 115, chinese: 13, english: 12, mathA: 11, mathB: null, social: 12, science: 11, listening: "B" as const, gender: null },
};

describe("fit-check service (mock data, no DB)", () => {
  it("validates year, program, scores, and cross-year mismatch", async () => {
    await expect(handleFitCheck({ ...baseReq, academicYear: 99 }, dataFor([]))).rejects.toThrow(/academicYear/);
    await expect(handleFitCheck({ ...baseReq, programType: "聯考" }, dataFor([]))).rejects.toThrow(/programType/);
    await expect(handleFitCheck({ ...baseReq, scores: { ...baseReq.scores, chinese: 16 } }, dataFor([]))).rejects.toThrow(/score-range/);
    await expect(handleFitCheck({ ...baseReq, scores: { ...baseReq.scores, academicYear: 114 } }, dataFor([]))).rejects.toThrow();
  });
  it("evaluates departments independently with separated tracks", async () => {
    const res = await handleFitCheck(
      { ...baseReq, departmentCodes: ["001032"], interests: ["歷史"] },
      dataFor([RULES_001032]),
    );
    expect(res.eligibility).toHaveLength(1);
    // Unknown subject label (歷史 is not a GSAT key) -> insufficient, never pass-by-default.
    expect(res.eligibility[0]!.status).toBe("insufficient-data");
    expect(res.suitability).toHaveLength(1);
    expect(res.suitability[0]!.matchedKeywords).toEqual(["歷史"]);
    expect(res.probability).toEqual({ available: false, reason: expect.any(String) });
    expect(res.warnings.join("\n")).toMatch(/不可將多校系結果相乘/);
    expect(res.warnings.join("\n")).toMatch(/不等於最終錄取/);
  });
  it("hard fails mark 不符合資格 without fuzzy scores", async () => {
    const res = await handleFitCheck(
      { ...baseReq, scores: { ...baseReq.scores, chinese: 5 } },
      dataFor([RULES_001032]),
    );
    expect(res.eligibility[0]!.status).toBe("fails-thresholds");
    expect(JSON.stringify(res.eligibility[0])).not.toMatch(/probability|機率/);
  });
  it("tech-only departments report insufficient-data, not failure", async () => {
    const tech: AdmissionRulesInput = {
      ...RULES_001032, departmentCode: "008432", departmentName: "產品設計", subjects: [], hasTechScreening: true,
    };
    const res = await handleFitCheck(baseReq, dataFor([tech]));
    expect(res.eligibility[0]!.status).toBe("insufficient-data");
    expect(res.eligibility[0]!.computability).toBe("insufficient");
  });
  it("fully decidable passing case reports meets-thresholds", async () => {
    const clean: AdmissionRulesInput = {
      ...RULES_001032,
      subjects: [{ subject: "國文", requirement: "前標", multiplier: 2 }],
    };
    const res = await handleFitCheck(baseReq, dataFor([clean]));
    expect(res.eligibility[0]!.status).toBe("meets-thresholds");
    expect(res.eligibility[0]!.computability).toBe("computable");
  });
  it("different tracks stay independent across a batch", async () => {
    const second: AdmissionRulesInput = { ...RULES_001032, departmentCode: "001022", departmentName: "外文" };
    const res = await handleFitCheck(baseReq, dataFor([RULES_001032, second]));
    expect(res.eligibility.map((e) => e.departmentCode)).toEqual(["001032", "001022"]);
    expect(res).not.toHaveProperty("jointProbability");
    expect(res).not.toHaveProperty("overallScore");
  });
  it("P0-A: missing trust provider degrades to 無法可靠判定, never 不符合資格", async () => {
    const clean: AdmissionRulesInput = {
      ...RULES_001032,
      subjects: [{ subject: "國文", requirement: "前標", multiplier: 2 }],
    };
    const res = await handleFitCheck(baseReq, dataUnverified([clean]));
    expect(res.eligibility[0]!.status).toBe("insufficient-data");
    expect(res.eligibility[0]!.checks[0]!.verdict).toBe("undecidable");
    expect(res.eligibility[0]!.checks[0]!.reason).toMatch(/五標未驗證/);
    expect(res.warnings.join("\n")).toMatch(/五標未驗證/);
  });
  it("P0-A: explicit unverified trust degrades even failing scores to undecidable", async () => {
    const res = await handleFitCheck(
      { ...baseReq, scores: { ...baseReq.scores, chinese: 5 } },
      {
        admissions: async () => [RULES_001032],
        standards: async () => STD,
        standardsTrust: async () => ({ status: "unverified", detail: "TEST seed values" }),
      },
    );
    expect(res.eligibility[0]!.status).toBe("insufficient-data");
    expect(JSON.stringify(res.eligibility[0])).not.toMatch(/不符合資格/);
  });
  it("P0-A: formal route SQL excludes research_only admissions", () => {
    const route = fs.readFileSync(path.join(process.cwd(), "src", "app", "api", "fit-check", "route.ts"), "utf8");
    expect(route).toMatch(/source_type IN \('official', 'university'\)/);
    expect(route).toMatch(/standardsTrust/);
    expect(route).toMatch(/no source columns/);
  });
});
