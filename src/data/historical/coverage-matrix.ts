/**
 * P6.3 Coverage matrix for historical years 111-114.
 *
 * Builds an annual × school × department × channel × data_type coverage
 * matrix from available sources. Pure functions, no I/O side effects.
 *
 * All sources remain research_only; no formal import eligibility is implied.
 */

import type { DiscoveredSource } from "./source-discovery";
import type { Utw114Row } from "./utw114-comparator";
import type { ComparisonRecord } from "./utw114-comparator";

export const COVERAGE_MATRIX_VERSION = "coverage-matrix-v0.1.0";

export type DataType =
  | "screening_rule"
  | "stage1_screening"
  | "admission_outcome"
  | "stars_result"
  | "enrollment"
  | "filter_criteria"
  | "unknown";

export type AcquisitionStage =
  | "source_exists"
  | "source_acquired"
  | "content_parsed"
  | "rows_mapped"
  | "evidence_verified";

export interface CoverageCell {
  year: number;
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  admissionChannel: string | null;
  dataTypes: DataType[];
  acquisitionStage: AcquisitionStage;
  sourceId: string | null;
  sourceName: string | null;
  sourceTier: string | null;
  rowCount: number;
  hasOneStage: boolean;
  hasTwoStage: boolean;
  notes: string[] | null;
}

export interface CoverageMatrix {
  generatedAt: string;
  matrixVersion: string;
  years: number[];
  cells: CoverageCell[];
  summary: {
    totalCells: number;
    cellsByStage: Record<AcquisitionStage, number>;
    cellsByYear: Record<number, number>;
    cellsWithOneStage: number;
    cellsWithTwoStage: number;
    officialCells: number;
    thirdPartyCells: number;
    universityCells: number;
    totalRows: number;
  };
  gaps: string[];
}

/**
 * Normalize a source tier to a short label.
 */
function tierLabel(tier: string | null): string {
  if (!tier) return "unknown";
  switch (tier) {
    case "official": return "official";
    case "official_mirror": return "official_mirror";
    case "third_party": return "third_party";
    case "university": return "university";
    case "unverified": return "unverified";
    default: return tier;
  }
}

/**
 * Map a discovered source status to an acquisition stage.
 */
function statusToStage(status: string | null): AcquisitionStage {
  switch (status) {
    case "source_exists": return "source_exists";
    case "source_acquired": return "source_acquired";
    case "content_parsed": return "content_parsed";
    case "rows_mapped": return "rows_mapped";
    case "evidence_verified": return "evidence_verified";
    default: return "source_exists";
  }
}

/**
 * Infer data types present in a source based on its notes and ID.
 */
function inferDataTypes(
  source: DiscoveredSource,
  utwRows?: Utw114Row[],
): DataType[] {
  const types: DataType[] = [];
  const id = source.sourceId.toLowerCase();
  const notes = (source.notes ?? "").toLowerCase();

  if (id.includes("selection-stats") || notes.includes("screening")) {
    types.push("screening_rule");
  }
  if (notes.includes("stage1") || notes.includes("screening result")) {
    types.push("stage1_screening");
  }
  if (notes.includes("admission outcome") || notes.includes("admitted")) {
    types.push("admission_outcome");
  }
  if (notes.includes("stars")) {
    types.push("stars_result");
  }
  if (id.includes("utw") || notes.includes("enrollment")) {
    types.push("enrollment");
  }
  if (notes.includes("filter") || notes.includes("excess")) {
    types.push("filter_criteria");
  }
  if (types.length === 0) types.push("unknown");
  return types;
}

/**
 * Infer whether a source has one-stage data.
 */
function hasOneStage(source: DiscoveredSource): boolean {
  const notes = (source.notes ?? "").toLowerCase();
  return (
    notes.includes("screening") ||
    notes.includes("filter") ||
    notes.includes("enrollment") ||
    notes.includes("stage1")
  );
}

/**
 * Infer whether a source has two-stage data.
 */
function hasTwoStage(source: DiscoveredSource): boolean {
  const notes = (source.notes ?? "").toLowerCase();
  return (
    notes.includes("admission outcome") ||
    notes.includes("admitted") ||
    notes.includes("stars_result")
  );
}

/**
 * Build the coverage matrix from discovered sources and optional UTW rows.
 */
export function buildCoverageMatrix(
  sources: DiscoveredSource[],
  utwRows?: Utw114Row[],
  comparisonRecords?: ComparisonRecord[],
): CoverageMatrix {
  const now = new Date().toISOString();
  const cells: CoverageCell[] = [];

  // Build a lookup of comparison results by code for UTW rows
  const comparisonByCode = new Map<string, ComparisonRecord>();
  if (comparisonRecords) {
    for (const r of comparisonRecords) {
      comparisonByCode.set(r.code, r);
    }
  }

  // Build a lookup of UTW rows by code
  const utwByCode = new Map<string, Utw114Row>();
  if (utwRows) {
    for (const r of utwRows) {
      utwByCode.set(r.code, r);
    }
  }

  for (const source of sources) {
    if (!source.localFileFound && source.status === "source_exists") {
      // Source not acquired; still record as a cell with source_exists stage
      cells.push({
        year: source.academicYear,
        schoolCode: "unknown",
        schoolName: null,
        departmentCode: null,
        departmentName: null,
        admissionChannel: null,
        dataTypes: ["unknown"],
        acquisitionStage: "source_exists",
        sourceId: source.sourceId,
        sourceName: source.sourceName,
        sourceTier: source.tier,
        rowCount: 0,
        hasOneStage: false,
        hasTwoStage: false,
        notes: [(source.importBlockedReason ?? null) ?? "source not acquired"],
      });
      continue;
    }

    // For acquired sources, create one cell per source
    cells.push({
      year: source.academicYear,
      schoolCode: "unknown",
      schoolName: null,
      departmentCode: null,
      departmentName: null,
      admissionChannel: null,
      dataTypes: inferDataTypes(source, utwRows),
      acquisitionStage: statusToStage(source.status),
      sourceId: source.sourceId,
      sourceName: source.sourceName,
      sourceTier: source.tier,
      rowCount: source.bytes ?? 0,
      hasOneStage: hasOneStage(source),
      hasTwoStage: hasTwoStage(source),
      notes: source.notes ? [source.notes] : null,
    });
  }

  // For UTW-114 rows, add individual row-level cells (third_party)
  if (utwRows) {
    for (const utw of utwRows) {
      const comp = comparisonByCode.get(utw.code);
      cells.push({
        year: 114,
        schoolCode: utw.schoolCode ?? "unknown",
        schoolName: null,
        departmentCode: utw.departmentCode ?? null,
        departmentName: utw.name,
        admissionChannel: null,
        dataTypes: ["enrollment", "filter_criteria"],
        acquisitionStage: "content_parsed",
        sourceId: "university-tw-114-results",
        sourceName: "university-tw-114-results.tsv",
        sourceTier: "third_party",
        rowCount: 1,
        hasOneStage: true,
        hasTwoStage: false,
        notes: comp ? [comp.bucket, ...comp.basis] : ["no_comparison"],
      });
    }
  }

  const years = [...new Set(cells.map((c) => c.year))].sort();

  const cellsByStage: Record<AcquisitionStage, number> = {
    source_exists: 0,
    source_acquired: 0,
    content_parsed: 0,
    rows_mapped: 0,
    evidence_verified: 0,
  };
  const cellsByYear: Record<number, number> = {};
  let cellsWithOneStage = 0;
  let cellsWithTwoStage = 0;
  let officialCells = 0;
  let thirdPartyCells = 0;
  let universityCells = 0;
  let totalRows = 0;

  for (const c of cells) {
    cellsByStage[c.acquisitionStage] = (cellsByStage[c.acquisitionStage] ?? 0) + 1;
    cellsByYear[c.year] = (cellsByYear[c.year] ?? 0) + 1;
    if (c.hasOneStage) cellsWithOneStage++;
    if (c.hasTwoStage) cellsWithTwoStage++;
    totalRows += c.rowCount;
    if (c.sourceTier === "official") officialCells++;
    else if (c.sourceTier === "third_party") thirdPartyCells++;
    else if (c.sourceTier === "university") universityCells++;
  }

  const gaps: string[] = [];
  for (const year of [111, 112, 113, 114]) {
    const yearCells = cells.filter((c) => c.year === year);
    if (yearCells.length === 0) {
      gaps.push(`Year ${year}: no coverage cells at all`);
    } else {
      const verified = yearCells.filter((c) => c.acquisitionStage === "evidence_verified").length;
      if (verified === 0) {
        gaps.push(`Year ${year}: 0 cells at evidence_verified stage`);
      }
      const official = yearCells.filter((c) => c.sourceTier === "official").length;
      if (official === 0) {
        gaps.push(`Year ${year}: 0 official-tier cells`);
      }
    }
  }

  return {
    generatedAt: now,
    matrixVersion: COVERAGE_MATRIX_VERSION,
    years,
    cells,
    summary: {
      totalCells: cells.length,
      cellsByStage,
      cellsByYear,
      cellsWithOneStage,
      cellsWithTwoStage,
      officialCells,
      thirdPartyCells,
      universityCells,
      totalRows,
    },
    gaps,
  };
}

