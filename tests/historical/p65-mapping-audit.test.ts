/**
 * P6.5 Mapping audit tests.
 */
import { describe, expect, it } from "vitest";
import {
  auditDepartmentMappings,
} from "../../src/data/historical/mapping-audit";
import type { DepartmentMappingProposal, DepartmentIdentity } from "../../src/data/historical/department-mapping";

function mkDeptIdentity(
  overrides: Partial<DepartmentIdentity> = {},
): DepartmentIdentity {
  return {
    schoolCode: "003",
    departmentCode: "003012",
    departmentName: "中國文學系",
    year: 114,
    quota: 45,
    sourceId: "test-source",
    sourceName: "Test Source",
    ...overrides,
  };
}

function mkProposal(
  overrides: Partial<DepartmentMappingProposal> = {},
): DepartmentMappingProposal {
  return {
    schoolCode: "003",
    sourceDept: mkDeptIdentity({ year: 113 }),
    targetDept: mkDeptIdentity({ year: 114 }),
    classification: "confirmed",
    confidence: "high",
    evidence: [],
    conflicts: [],
    basis: ["same code 003012 in 113 and 114", "name+quota agree"],
    needsHumanReview: false,
    ...overrides,
  };
}

describe("auditDepartmentMappings", () => {
  it("returns empty report for no proposals", () => {
    const report = auditDepartmentMappings([]);
    expect(report.auditVersion).toBe("mapping-audit-v0.1.0");
    expect(report.totalProposals).toBe(0);
    expect(report.auditedMappings).toEqual([]);
    expect(report.summary.researchUsable).toBe(0);
  });

  it("classifies confirmed strong mapping correctly", () => {
    const proposals: DepartmentMappingProposal[] = [
      mkProposal({
        sourceDept: mkDeptIdentity({
          year: 113,
          departmentCode: "003012",
          departmentName: "中國文學系",
          quota: 45,
          sourceId: "source-a",
        }),
        targetDept: mkDeptIdentity({
          year: 114,
          departmentCode: "003012",
          departmentName: "中國文學系",
          quota: 45,
          sourceId: "source-b",
        }),
      }),
    ];

    const report = auditDepartmentMappings(proposals);
    expect(report.auditedMappings.length).toBe(1);
    expect(report.auditedMappings[0].auditClassification).toBe("confirmed_strong");
    expect(report.auditedMappings[0].researchUsable).toBe(true);
    expect(report.summary.confirmed_strong).toBe(1);
  });

  it("classifies code reuse suspected correctly", () => {
    const proposals: DepartmentMappingProposal[] = [
      mkProposal({
        sourceDept: mkDeptIdentity({
          year: 113,
          departmentCode: "003082",
          departmentName: "會計學系",
          quota: 30,
        }),
        targetDept: mkDeptIdentity({
          year: 114,
          departmentCode: "003082",
          departmentName: "資訊管理學系",
          quota: 30,
        }),
        classification: "code_reuse_suspected",
      }),
    ];

    const report = auditDepartmentMappings(proposals);
    expect(report.auditedMappings[0].auditClassification).toBe("code_reuse_candidate");
    expect(report.auditedMappings[0].needsHumanReview).toBe(true);
    expect(report.summary.code_reuse_candidate).toBe(1);
  });

  it("classifies unresolved correctly", () => {
    const proposals: DepartmentMappingProposal[] = [
      mkProposal({
        sourceDept: mkDeptIdentity({
          year: 113,
          departmentCode: "003012",
          departmentName: "中國文學系",
          quota: 45,
        }),
        targetDept: null,
        classification: "unresolved",
      }),
    ];

    const report = auditDepartmentMappings(proposals);
    expect(report.auditedMappings[0].auditClassification).toBe("unresolved");
    expect(report.auditedMappings[0].needsHumanReview).toBe(true);
    expect(report.summary.unresolved).toBe(1);
  });

  it("detects name change concern", () => {
    const proposals: DepartmentMappingProposal[] = [
      mkProposal({
        sourceDept: mkDeptIdentity({
          year: 113,
          departmentCode: "003012",
          departmentName: "中國文學系",
          quota: 45,
        }),
        targetDept: mkDeptIdentity({
          year: 114,
          departmentCode: "003012",
          departmentName: "外國語文學系",
          quota: 45,
        }),
      }),
    ];

    const report = auditDepartmentMappings(proposals);
    expect(report.auditedMappings[0].nameChanged).toBe(true);
    expect(report.auditedMappings[0].concerns.length).toBeGreaterThan(0);
  });

  it("detects quota change concern", () => {
    const proposals: DepartmentMappingProposal[] = [
      mkProposal({
        sourceDept: mkDeptIdentity({
          year: 113,
          departmentCode: "003012",
          departmentName: "中國文學系",
          quota: 45,
        }),
        targetDept: mkDeptIdentity({
          year: 114,
          departmentCode: "003012",
          departmentName: "中國文學系",
          quota: 80,
        }),
      }),
    ];

    const report = auditDepartmentMappings(proposals);
    expect(report.auditedMappings[0].quotaChange).toBe(35);
    expect(report.auditedMappings[0].concerns.some((c) => c.includes("Large quota"))).toBe(true);
  });

  it("summary counts sum correctly", () => {
    const proposals: DepartmentMappingProposal[] = [
      mkProposal({
        sourceDept: mkDeptIdentity({
          year: 113,
          departmentCode: "003012",
          quota: 45,
          sourceId: "a",
        }),
        targetDept: mkDeptIdentity({
          year: 114,
          departmentCode: "003012",
          quota: 45,
          sourceId: "b",
        }),
      }),
      mkProposal({
        sourceDept: mkDeptIdentity({
          year: 113,
          departmentCode: "003012",
          quota: 45,
        }),
        targetDept: null,
        classification: "unresolved",
      }),
    ];

    const report = auditDepartmentMappings(proposals);
    const sum =
      report.summary.confirmed_strong +
      report.summary.confirmed_moderate +
      report.summary.candidate_strong +
      report.summary.candidate_moderate +
      report.summary.candidate_weak +
      report.summary.code_reuse_confirmed +
      report.summary.code_reuse_candidate +
      report.summary.unresolved;
    expect(sum).toBe(report.totalProposals);
  });
});
