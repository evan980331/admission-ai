/** P0-E operator-verified tables: correctness, trust gating, isolation. */
import { describe, expect, it } from "vitest";
import { handleFitCheck, type FitCheckData } from "../src/server/fitcheck/service";
import type { AdmissionRulesInput } from "../src/domain/eligibility/engine";
import { VERIFIED_TABLES, VERIFIED_YEARS, verifiedStandards } from "../src/domain/eligibility/verified-standards";

const RULES: AdmissionRulesInput = {
  academicYear: 115, schoolCode: "001", departmentCode: "001032", departmentName: "歷史學系",
  sourceUrl: "https://www.cac.edu.tw/x", dataVersion: "v",
  subjects: [{ subject: "國文", requirement: "前標", multiplier: 2 }],
  secondStage: [], genderRequirement: null, hasTechScreening: false,
};
const SCORES = {
  academicYear: 115, chinese: 13, english: 12, mathA: 11, mathB: null,
  social: 12, science: 11, listening: "B" as const, gender: null,
};

describe("verified tables correctness", () => {
  it("covers exactly 111/114/115 with 30 operator-checked cells each, no backfill", () => {
    expect(VERIFIED_YEARS).toEqual([111, 114, 115]);
    for (const y of VERIFIED_YEARS) {
      const t = VERIFIED_TABLES[y]!;
      expect(Object.keys(t.subjects).sort()).toEqual(["chinese", "english", "math_a", "math_b", "science", "social"]);
      expect(t.verification.by).toBe("operator-manual-pdf-check");
      expect(t.source.scale).toBe("gsat-15");
    }
    expect(VERIFIED_TABLES[115]!.verification.sha256).toBe("cb2740cbd8d96d350dd628e43f24e3466e04221cda096e8c4528b33b5b05d886");
    expect(VERIFIED_TABLES[115]!.verification.pdfBytes).toBe(47581);
    expect(VERIFIED_TABLES[114]!.verification.sha256).toBe("83d8453f4d143d746a2dc604973a29fa628ec0328b7d5abee413a94a9e8571bc");
    expect(VERIFIED_TABLES[111]!.verification.sha256).toBe("784898a1b58c46042bf45ed899bf3e408d53e0028b648426def8f9386381dbf1");
    expect(VERIFIED_TABLES[111]!.verification.fileEvidence).toBe("frozen-not-cell-verified");
    expect(verifiedStandards(112)).toBeNull();
    expect(verifiedStandards(113)).toBeNull();
    expect(verifiedStandards(115)).not.toBeNull();
  });
  it("all values are in 0-15 級分 scale (no 60-point mixing)", () => {
    for (const t of Object.values(VERIFIED_TABLES)) {
      for (const row of Object.values(t.subjects)) {
        expect(row).toHaveLength(5);
        for (const n of row) {
          expect(Number.isInteger(n)).toBe(true);
          expect(n).toBeGreaterThanOrEqual(0);
          expect(n).toBeLessThanOrEqual(15);
        }
      }
    }
  });
  it("spot-checks against the operator checklist (115/114/111)", () => {
    expect(VERIFIED_TABLES[115]!.subjects.chinese).toEqual([13, 12, 10, 9, 7]);
    expect(VERIFIED_TABLES[115]!.subjects.math_b).toEqual([11, 9, 5, 3, 2]);
    expect(VERIFIED_TABLES[114]!.subjects.math_a).toEqual([11, 9, 6, 4, 3]);
    expect(VERIFIED_TABLES[111]!.subjects.science).toEqual([14, 12, 10, 7, 5]);
    // 115 must not equal 114 wholesale (no backfill across years).
    expect(VERIFIED_TABLES[115]!.subjects.math_b).not.toEqual(VERIFIED_TABLES[114]!.subjects.math_b);
  });
});

describe("trusted path with verified tables", () => {
  const verifiedData = (year: number): FitCheckData => {
    const v = verifiedStandards(year)!;
    return {
      admissions: async () => [{ ...RULES, academicYear: year }],
      standards: async () => v.levels,
      standardsTrust: async () => v.trust,
    };
  };
  it("verified 115 data passes formal verification (meets-thresholds)", async () => {
    const res = await handleFitCheck({ academicYear: 115, programType: "application", scores: SCORES }, verifiedData(115));
    expect(res.eligibility[0]!.status).toBe("meets-thresholds");
    expect(res.eligibility[0]!.provenance.standardsTrust).toMatchObject({ status: "official-verified" });
  });
  it("unverified year 112 (no table) stays undecidable even with passing scores", async () => {
    const res = await handleFitCheck(
      { academicYear: 112, programType: "application", scores: { ...SCORES, academicYear: 112 } },
      {
        admissions: async () => [{ ...RULES, academicYear: 112 }],
        standards: async () => verifiedStandards(115)!.levels,
        standardsTrust: async () => ({ status: "unverified", detail: "no verified table for 112" }),
      },
    );
    expect(res.eligibility[0]!.status).toBe("insufficient-data");
  });
  it("synthetic TEST-shaped data can never carry official-verified trust", async () => {    const res = await handleFitCheck({ academicYear: 115, programType: "application", scores: SCORES }, {
      admissions: async () => [RULES],
      standards: async () => ({
        chinese: { top: 13, high: 12, average: 10, low: 9, bottom: 7 },
      }),
    });
    // No trust provider -> fail-closed default.
    expect(res.eligibility[0]!.status).toBe("insufficient-data");
    expect(res.warnings.join("\n")).toMatch(/五標未驗證/);
  });
});

describe("P0-F evidence levels (additive, never merged)", () => {
  it("verified provider reports values+file evidence (import pending)", () => {
    const v = verifiedStandards(115)!;
    expect(v.trust).toMatchObject({
      status: "official-verified",
      evidence: { values: true, file: true, imported: false },
    });
    expect(v.trust.detail).toMatch(/frozen/);
  });
  it("engine gate reads status only; evidence stays informational (documented contract)", async () => {
    // Same verdicts whether or not evidence flags ride along: gating is
    // status-based by design; tightening the gate needs a separate review.
    const res = await handleFitCheck({ academicYear: 115, programType: "application", scores: SCORES }, {
      admissions: async () => [RULES],
      standards: async () => verifiedStandards(115)!.levels,
      standardsTrust: async () => verifiedStandards(115)!.trust,
    });
    expect(res.eligibility[0]!.status).toBe("meets-thresholds");
    expect(res.eligibility[0]!.provenance.standardsTrust).toMatchObject({
      evidence: { values: true, file: true, imported: false },
    });
  });
});
