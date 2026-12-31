import { describe, expect, it } from "vitest";
import {
  departmentRowToProfile, requirementRowsToRequirements, sieveRowToStandard,
  type SieveRow,
} from "@/server/analysis/db-adapters";
import { isUsableStandard } from "@/domain/algorithm-ready/contracts";

const baseRow: SieveRow = {
  academic_year: 113, school_code: "001", dept_code: "001012", gender: "無",
  block_category: "general", quota: "21", review_status: "accepted",
  source_file: "113_001.png", parser_version: "v2",
  chk_chinese: "前標", chk_english: "--", chk_math_a: null,
  mul_chinese: "3", mul_english: "--", mul_math_a: null,
  sieve_1: "社會11", sieve_2: "英文9", sieve_3: "--", sieve_4: null,
};

describe("sieveRowToStandard", () => {
  it("maps checks/multipliers/steps; '--' and null stay missing, never 0", () => {
    const s = sieveRowToStandard(baseRow);
    expect(s.quota).toBe(21);
    expect(s.checks.chinese).toBe("前標");
    expect(s.checks.english).toBeNull();
    expect(s.checks.math_a).toBeNull();
    expect(s.multipliers.chinese).toBe(3);
    expect(s.multipliers.english).toBeNull();
    expect(s.sieveSteps[0]).toMatchObject({ kind: "single", subject: "social", minLevel: 11 });
    expect(s.sieveSteps[2]).toEqual({ kind: "none" });
    expect(isUsableStandard(s)).toBe(true);
  });
  it("unknown review_status is unusable (flagged), unknown block -> unknown", () => {
    const s = sieveRowToStandard({ ...baseRow, review_status: "weird", block_category: "weird" });
    expect(s.reviewStatus).toBe("flagged");
    expect(s.blockCategory).toBe("unknown");
    expect(isUsableStandard(s)).toBe(false);
  });
  it("null dept_code stays null and unusable", () => {
    const s = sieveRowToStandard({ ...baseRow, dept_code: null });
    expect(s.deptCode).toBeNull();
    expect(isUsableStandard(s)).toBe(false);
  });
});

describe("departmentRowToProfile", () => {
  it("tags/description null (not collected), location verbatim", () => {
    const p = departmentRowToProfile({
      school_code: "001", school_name: "範例大學", department_code: "001012",
      dept_name: "資訊工程學系", location: "臺北市",
    });
    expect(p.tags).toBeNull();
    expect(p.description).toBeNull();
    expect(p.region).toBe("臺北市");
  });
});

describe("requirementRowsToRequirements", () => {
  it("review rows get weightText null; second-stage weight kept verbatim", () => {
    const reqs = requirementRowsToRequirements(
      [{ category_name: "課程學習成果", description: null, source_text: "原文" }],
      [{ name: "面試", requirement: "口試", weight: "40%" }],
    );
    expect(reqs[0]).toEqual({ name: "課程學習成果", requirementText: "原文", weightText: null, categoryCode: null, groupWeightText: null });
    expect(reqs[1].weightText).toBe("40%");
  });
});
