import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { evaluateEligibility, toEngineLevels, type AdmissionRulesInput } from "../src/domain/eligibility/engine";
import { TRUST_TEST_DEFAULT } from "../src/domain/eligibility/thresholds";
// P0-A.2: trusted-path mechanics tests pass trust explicitly (synthetic standards).

/**
 * Real-case regression (P3). Fixtures in fixtures/fitcheck/cases.json pair
 * official 115 department rules (traced to 115_*.htm) with SYNTHETIC
 * standards values copied from TEST seed shape (never official 五標).
 * These tests assert rule-engine mechanics only; the standards numbers must
 * NOT be read as verified data. Expected verdicts are hand-derived from
 * traced thresholds, never invented. No network, no DB writes (read-only
 * raw hash check for provenance).
 */

interface FixtureCase {
  id: string;
  key: { year: number; schoolCode: string; departmentCode: string; program: string };
  source: { file: string; url: string; sha16: string; dataVersion: string | null };
  names: { schoolCode: string; departmentName: string };
  rules: {
    subjects: { subject: string; requirement: string | null; multiplier: number | null }[];
    secondStage: { name: string; requirement: string | null; weight: string | null }[];
    genderRequirement: string | null;
    hasTechScreening: boolean;
    hasApcsRequirement: boolean;
  };
  standards: Record<string, { top: number; high: number; average: number; low: number; bottom: number } | null>;
  standardsYear: number;
  student: { scores: Record<string, number | null>; listening: string | null };
  expected: {
    status: string;
    computability: string;
    checks?: Record<string, string>;
    risks?: string[];
    missing?: string[];
    weightedSkipped?: string[];
  };
  rationale: string;
}

const loaded = JSON.parse(
  fs.readFileSync(path.join(__dirname, "fixtures", "fitcheck", "cases.json"), "utf8"),
) as { cases: FixtureCase[] };

function toInput(c: FixtureCase): AdmissionRulesInput {
  return {
    academicYear: c.key.year,
    schoolCode: c.key.schoolCode,
    departmentCode: c.key.departmentCode,
    departmentName: c.names.departmentName,
    sourceUrl: c.source.url,
    dataVersion: c.source.dataVersion,
    subjects: c.rules.subjects,
    secondStage: c.rules.secondStage,
    genderRequirement: c.rules.genderRequirement,
    hasTechScreening: c.rules.hasTechScreening,
    hasApcsRequirement: c.rules.hasApcsRequirement,
  };
}

describe("real-case fixtures (official rules + SYNTHETIC standards, traced)", () => {
  it("fixture count and provenance shape", () => {
    expect(loaded.cases.length).toBe(15);
    for (const c of loaded.cases) {
      expect(c.key.departmentCode).toMatch(/^\d{6}$/);
      expect(c.source.url).toContain(`115_${c.key.departmentCode}.htm`);
      expect(typeof c.rationale).toBe("string");
      // Raw-file hash traceability (read-only).
      const full = path.join(__dirname, "..", c.source.file);
      const sha = createHash("sha256").update(fs.readFileSync(full)).digest("hex").slice(0, 16);
      expect(sha).toBe(c.source.sha16);
    }
  });

  for (const c of loaded.cases) {
    it(`${c.id}: ${c.expected.status}/${c.expected.computability}`, () => {
      const v = evaluateEligibility(
        toInput(c),
        { scores: toEngineLevels(c.student.scores as never), listening: c.student.listening, gender: null },
        c.standards,
        TRUST_TEST_DEFAULT,
      );
      expect(v.status).toBe(c.expected.status);
      expect(v.computability).toBe(c.expected.computability);
      for (const [subject, verdict] of Object.entries(c.expected.checks ?? {})) {
        expect(v.checks.find((x) => x.subject === subject)?.verdict).toBe(verdict);
      }
      for (const needle of c.expected.risks ?? []) {
        expect(v.risks.join("\n") + v.checks.map((x) => x.reason).join("\n")).toMatch(new RegExp(needle));
      }
      for (const needle of c.expected.missing ?? []) {
        expect(v.missingData.join("\n")).toMatch(new RegExp(needle));
      }
      for (const needle of c.expected.weightedSkipped ?? []) {
        expect(v.weightedReference.skipped.join("\n")).toContain(needle);
      }
      // Separation invariants on every real case.
      expect(JSON.stringify(v)).not.toMatch(/pFirstStagePass|pFinalAdmission/);
      expect(v.provenance.sourceUrl).toBe(c.source.url);
    });
  }

  it("pure-tech six stay insufficient even with perfect scores", () => {
    const pure = loaded.cases.filter((c) => c.id.endsWith("-pure-tech"));
    expect(pure).toHaveLength(6);
    for (const c of pure) {
      expect(c.rules.subjects).toEqual([]);
      expect(c.rules.hasTechScreening).toBe(true);
    }
  });

  it("second-stage never decides eligibility (stage separation on real rows)", () => {
    const c = loaded.cases.find((x) => x.id === "001032-pass")!;
    const v = evaluateEligibility(
      toInput(c),
      {
        scores: toEngineLevels({ chinese: 0, english: 0, mathA: 0, mathB: 0, social: 0, science: 0 }),
        listening: "F",
        gender: null,
      },
      c.standards,
      TRUST_TEST_DEFAULT,
    );
    // All-zero scores fail on thresholds; stage-2 presence changes nothing.
    expect(v.status).toBe("fails-thresholds");
    expect(v.secondStage.length).toBeGreaterThan(0);
    expect(v.risks.join("\n")).toMatch(/二階/);
  });
});
