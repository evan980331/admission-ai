/**
 * P6.5 Standard dataset tests.
 */
import { describe, expect, it } from "vitest";
import {
  buildStandardDataset,
  type StandardRecord,
} from "../../src/data/historical/standard-dataset";
import type { AuditedRecord } from "../../src/data/historical/data-audit";

function mkAuditedRecord(
  overrides: Partial<AuditedRecord> = {},
): AuditedRecord {
  return {
    recordId: "test-1",
    sourceId: "test-source",
    sourceName: "Test Source",
    sourceTier: "university",
    academicYear: 114,
    schoolCode: "003",
    schoolName: "NCHU",
    departmentCode: "003012",
    departmentName: "中國文學系",
    admissionChannel: "application",
    dataType: "admission_outcome",
    statisticalUnit: "department",
    quota: 45,
    applicants: 100,
    screened: null,
    secondStage: null,
    admitted: 40,
    waitlisted: null,
    minimumScore: null,
    averageScore: null,
    quality: "high",
    qualityReasons: [],
    eligibility: {
      descriptive: true,
      trend: true,
      rule_reconstruction: false,
      model_feature: false,
      model_training: false,
    },
    fieldIssues: [],
    mappingSupported: true,
    mappingEvidence: ["same code"],
    shaVerified: true,
    shaNote: null,
    verificationStatus: "verified_result",
    ...overrides,
  };
}

describe("buildStandardDataset", () => {
  it("returns empty dataset for no records", () => {
    const dataset = buildStandardDataset([]);
    expect(dataset.datasetVersion).toBe("standard-dataset-v0.1.0");
    expect(dataset.summary.totalRecords).toBe(0);
    expect(dataset.summary.modelTrainingRecords).toBe(0);
    expect(dataset.records).toEqual([]);
  });

  it("builds standard record correctly", () => {
    const records: AuditedRecord[] = [
      mkAuditedRecord({
        sourceTier: "university",
        eligibility: {
          descriptive: true,
          trend: false,
          rule_reconstruction: false,
          model_feature: false,
          model_training: false,
        },
      }),
    ];

    const dataset = buildStandardDataset(records);
    expect(dataset.summary.totalRecords).toBe(1);
    expect(dataset.records[0].recordId).toBe("test-1");
    expect(dataset.records[0].qualification).toBe("descriptive");
    expect(dataset.records[0].sourceTier).toBe("university");
  });

  it("classifies model_training qualification", () => {
    const records: AuditedRecord[] = [
      mkAuditedRecord({
        sourceTier: "official",
        quality: "high",
        eligibility: {
          descriptive: true,
          trend: true,
          rule_reconstruction: false,
          model_feature: true,
          model_training: true,
        },
      }),
    ];

    const dataset = buildStandardDataset(records);
    expect(dataset.summary.modelTrainingRecords).toBe(1);
    expect(dataset.records[0].qualification).toBe("model_training");
  });

  it("classifies excluded qualification", () => {
    const records: AuditedRecord[] = [
      mkAuditedRecord({
        quality: "excluded",
        eligibility: {
          descriptive: false,
          trend: false,
          rule_reconstruction: false,
          model_feature: false,
          model_training: false,
        },
      }),
    ];

    const dataset = buildStandardDataset(records);
    expect(dataset.summary.excludedRecords).toBe(1);
    expect(dataset.records[0].qualification).toBe("excluded");
  });

  it("qualification counts sum correctly", () => {
    const records: AuditedRecord[] = [
      mkAuditedRecord({
        eligibility: { descriptive: true, trend: false, rule_reconstruction: false, model_feature: false, model_training: false },
      }),
      mkAuditedRecord({
        eligibility: { descriptive: false, trend: true, rule_reconstruction: false, model_feature: false, model_training: false },
      }),
      mkAuditedRecord({
        quality: "excluded",
        eligibility: { descriptive: false, trend: false, rule_reconstruction: false, model_feature: false, model_training: false },
      }),
    ];

    const dataset = buildStandardDataset(records);
    const sum =
      dataset.summary.recordsByQualification.descriptive +
      dataset.summary.recordsByQualification.trend +
      dataset.summary.recordsByQualification.rule_reconstruction +
      dataset.summary.recordsByQualification.model_feature +
      dataset.summary.recordsByQualification.model_training +
      dataset.summary.recordsByQualification.excluded;
    expect(sum).toBe(dataset.summary.totalRecords);
  });

  it("recommendations mention model training when 0", () => {
    const records: AuditedRecord[] = [
      mkAuditedRecord({
        eligibility: { descriptive: true, trend: false, rule_reconstruction: false, model_feature: false, model_training: false },
      }),
    ];

    const dataset = buildStandardDataset(records);
    expect(
      dataset.recommendations.some((r) => r.includes("model training")),
    ).toBe(true);
  });

  it("StandardRecord has all required fields", () => {
    const records: AuditedRecord[] = [
      mkAuditedRecord(),
    ];

    const dataset = buildStandardDataset(records);
    const r = dataset.records[0] as StandardRecord;
    expect(r.recordId).toBeDefined();
    expect(r.academicYear).toBeDefined();
    expect(r.schoolCode).toBeDefined();
    expect(r.statisticalUnit).toBeDefined();
    expect(r.dataType).toBeDefined();
    expect(r.sourceId).toBeDefined();
    expect(r.sourceTier).toBeDefined();
    expect(r.quality).toBeDefined();
    expect(r.qualification).toBeDefined();
  });
});
