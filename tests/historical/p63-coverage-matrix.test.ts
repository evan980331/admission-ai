/**
 * P6.3 Coverage matrix tests.
 */
import { describe, expect, it } from "vitest";
import {
  buildCoverageMatrix,
  type CoverageCell,
} from "../../src/data/historical/coverage-matrix";
import { type DiscoveredSource } from "../../src/data/historical/source-discovery";
import { type Utw114Row } from "../../src/data/historical/utw114-comparator";
import { type ComparisonRecord } from "../../src/data/historical/utw114-comparator";

function mkSource(overrides: Partial<DiscoveredSource> = {}): DiscoveredSource {
  return {
    sourceId: "test-source",
    sourceName: "Test Source",
    tier: "official",
    sourceUrl: null,
    academicYear: 114,
    contentHash: null,
    bytes: 100,
    acquiredAt: "2026-10-24T00:00:00Z",
    parserVersion: "v0.1.0",
    status: "source_acquired",
    verificationLevel: "structural",
    importApproved: false,
    importBlockedReason: null,
    researchOnly: true,
    notes: "test notes",
    localFileFound: true,
    localFilePath: "/tmp/test.tsv",
    rawFilePath: null,
    acquirable: true,
    acquirableBlockedReason: null,
    ...overrides,
  };
}

describe("buildCoverageMatrix", () => {
  it("creates cells from acquired sources", () => {
    const sources = [mkSource({ academicYear: 114, tier: "official" })];
    const matrix = buildCoverageMatrix(sources);
    expect(matrix.matrixVersion).toBe("coverage-matrix-v0.1.0");
    expect(matrix.cells.length).toBeGreaterThan(0);
    expect(matrix.years).toContain(114);
  });

  it("includes source_exists cells for unacquired sources", () => {
    const sources = [mkSource({ status: "source_exists", localFileFound: false })];
    const matrix = buildCoverageMatrix(sources);
    const existsCell = matrix.cells.find((c) => c.acquisitionStage === "source_exists");
    expect(existsCell).toBeDefined();
  });

  it("gaps are reported for years with no verified cells", () => {
    const sources = [mkSource({ academicYear: 113 })];
    const matrix = buildCoverageMatrix(sources);
    expect(matrix.gaps.length).toBeGreaterThan(0);
    expect(matrix.gaps.some((g) => g.includes("113"))).toBe(true);
  });

  it("summary cellsByStage sums to totalCells", () => {
    const sources = [
      mkSource({ academicYear: 114, status: "source_acquired" }),
      mkSource({ sourceId: "s2", academicYear: 114, status: "content_parsed" }),
    ];
    const matrix = buildCoverageMatrix(sources);
    const stageSum = Object.values(matrix.summary.cellsByStage).reduce((a, b) => a + b, 0);
    expect(stageSum).toBe(matrix.summary.totalCells);
  });

  it("summary cellsByYear sums to totalCells", () => {
    const sources = [
      mkSource({ academicYear: 114 }),
      mkSource({ sourceId: "s2", academicYear: 113 }),
    ];
    const matrix = buildCoverageMatrix(sources);
    const yearSum = Object.values(matrix.summary.cellsByYear).reduce((a, b) => a + b, 0);
    expect(yearSum).toBe(matrix.summary.totalCells);
  });

  it("counts official and third_party cells correctly", () => {
    const sources = [
      mkSource({ academicYear: 114, tier: "official" }),
      mkSource({ sourceId: "s2", academicYear: 114, tier: "third_party" }),
    ];
    const matrix = buildCoverageMatrix(sources);
    expect(matrix.summary.officialCells).toBe(1);
    expect(matrix.summary.thirdPartyCells).toBe(1);
  });

  it("UTW rows add third_party cells", () => {
    const sources = [mkSource()];
    const utwRows: Utw114Row[] = [
      {
        code: "001012",
        name: "中國文學系",
        schoolCode: "001",
        departmentCode: "001012",
        enrollment114: "45",
        filter1: null,
        filter2: null,
        filter3: null,
        excess: null,
        rawRow: [],
      },
    ];
    const matrix = buildCoverageMatrix(sources, utwRows);
    const thirdPartyCells = matrix.cells.filter((c) => c.sourceTier === "third_party");
    expect(thirdPartyCells.length).toBeGreaterThan(0);
  });

  it("comparison records are attached to UTW cells", () => {
    const sources = [mkSource()];
    const utwRows: Utw114Row[] = [
      {
        code: "001012",
        name: "中國文學系",
        schoolCode: "001",
        departmentCode: "001012",
        enrollment114: "45",
        filter1: null,
        filter2: null,
        filter3: null,
        excess: null,
        rawRow: [],
      },
    ];
    const compRecords: ComparisonRecord[] = [
      {
        code: "001012",
        utwName: "中國文學系",
        officialMatches: [],
        bucket: "consistent",
        basis: ["enrollment agrees"],
        officialCount: 1,
        consistentCount: 1,
        inconsistentCount: 0,
      },
    ];
    const matrix = buildCoverageMatrix(sources, utwRows, compRecords);
    const utwCell = matrix.cells.find((c) => c.sourceTier === "third_party");
    expect(utwCell).toBeDefined();
    expect(utwCell!.notes).toContain("consistent");
  });
});
