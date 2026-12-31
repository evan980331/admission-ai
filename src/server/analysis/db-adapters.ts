/**
 * SELECT-only DB adapters for the analysis services (longterm lane A).
 * Row mappers are pure and exported for tests; queries never write, never
 * COALESCE null to 0, and keep research_only rows out of user-facing data
 * (same isolation as /api/fit-check: official/university sources only).
 */
import { runQuery } from "@/lib/db";
import {
  parseSieveStep, FIVE_STANDARDS,
  type BlockCategory, type FiveStandard, type HistoricalSieveStandard, type ReviewStatus,
} from "@/domain/algorithm-ready/contracts";
import { SUBJECT_KEYS, type SubjectKey } from "@/domain/shared/subjects";
import type { DepartmentProfile } from "@/domain/suitability/assess";
import { deptNameJoinForYearParam, deptNameSelect } from "@/lib/department-name";
import type { ReviewRequirement } from "@/domain/portfolio-evidence/organise";
import { isReviewDataSecondStageItem } from "@/domain/admission/reviewItems";

// ---------------------------------------------------------------- placement
export interface SieveRow {
  academic_year: number;
  school_code: string;
  dept_code: string | null;
  gender: string | null;
  block_category: string | null;
  quota: number | string | null;
  review_status: string;
  subgroup_key?: string | null;
  subgroup_count_same_year?: number | string | null;
  source_file: string | null;
  parser_version: string | null;
  [column: string]: unknown;
}

const BLOCK_CATEGORIES: BlockCategory[] = ["general", "hope", "youth_savings", "apcs", "other", "unknown"];
const REVIEW_STATUSES: ReviewStatus[] = ["accepted", "pending", "flagged", "rejected"];

function asIntOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : null;
}

function asNumberOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "--") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function sieveRowToStandard(row: SieveRow): HistoricalSieveStandard {
  const checks: Partial<Record<SubjectKey, FiveStandard | null>> = {};
  const multipliers: Partial<Record<SubjectKey, number | null>> = {};
  for (const key of SUBJECT_KEYS) {
    const chk = row[`chk_${key}`];
    checks[key] = typeof chk === "string" && (FIVE_STANDARDS as readonly string[]).includes(chk)
      ? (chk as FiveStandard)
      : null; // "--" / null / unrecognised stays missing, never invented
    multipliers[key] = asNumberOrNull(row[`mul_${key}`]);
  }
  return {
    academicYear: row.academic_year,
    schoolCode: row.school_code,
    deptCode: row.dept_code,
    gender: row.gender ?? "unknown",
    blockCategory: BLOCK_CATEGORIES.includes(row.block_category as BlockCategory)
      ? (row.block_category as BlockCategory)
      : "unknown",
    quota: asIntOrNull(row.quota),
    checks,
    multipliers,
    sieveSteps: [1, 2, 3, 4, 5, 6].map((i) => {
      const v = row[`sieve_${i}`];
      return parseSieveStep(typeof v === "string" ? v : null);
    }),
    // Unknown status is treated as flagged (unusable) rather than usable.
    reviewStatus: REVIEW_STATUSES.includes(row.review_status as ReviewStatus)
      ? (row.review_status as ReviewStatus)
      : "flagged",
    subgroupKey: typeof row.subgroup_key === "string" ? row.subgroup_key : undefined,
    subgroupCountSameYear: asIntOrNull(row.subgroup_count_same_year) ?? undefined,
    provenance: {
      sourceFile: row.source_file ?? "",
      parserVersion: row.parser_version ?? "",
    },
  };
}

export async function loadPlacementHistory(departmentCode: string): Promise<HistoricalSieveStandard[]> {
  // All review statuses are loaded so the placement module can report
  // excluded years; flagged/rejected rows never enter the comparison
  // (isUsableStandard). Draft query Q1 in trend-queries.sql.
  const { rows } = await runQuery<SieveRow>(
    // repairA: subgroup_key/count expose same-year instrument subgroups
    // (67 groups/1,016 rows) so placement never counts one year many times.
    // chk/mul columns are carried for contract shape only under the OCR ban
    // (contracts.ts OCR_USE_BAN_20261231); placement consumes sieve steps.
    `SELECT academic_year, school_code, dept_code, gender, block_category, quota,
            chk_chinese, chk_english, chk_math_a, chk_math_b, chk_social, chk_science,
            mul_chinese, mul_english, mul_math_a, mul_math_b, mul_social, mul_science,
            sieve_1, sieve_2, sieve_3, sieve_4, sieve_5, sieve_6,
            review_status, source_file, parser_version,
            dept_code || '|' || academic_year || '|' || block_category || '|'
              || coalesce(gender,'') || '|'
              || row_number() OVER (PARTITION BY dept_code, academic_year,
                                      block_category, gender ORDER BY id)
              AS subgroup_key,
            count(*) OVER (PARTITION BY dept_code, academic_year,
                             block_category, gender) AS subgroup_count_same_year
       FROM sieve_standard_ocr
      WHERE dept_code = $1
      ORDER BY academic_year, block_category, gender, id`,
    [departmentCode],
  );
  return rows.map(sieveRowToStandard);
}

// -------------------------------------------------------------- suitability
export interface DepartmentRow {
  school_code: string;
  school_name: string | null;
  department_code: string;
  dept_name: string | null;
  dept_name_source?: string | null;
  location: string | null;
}

export function departmentRowToProfile(row: DepartmentRow): DepartmentProfile {
  return {
    schoolCode: row.school_code,
    schoolName: row.school_name,
    deptCode: row.department_code,
    deptName: row.dept_name,
    // schools.location is free text (not normalised to 北部/中部/...);
    // kept verbatim, so region exclusion only matches exact values.
    // Neon read-only check 2026-12-31: location is null for all 64 schools,
    // so region is currently always null (evidenceGap when excludedRegions
    // is given; regionExcluded never true) until locations are collected.
    region: row.location,
    // No tags/description columns exist yet: null = not collected,
    // surfaced as evidenceGaps, never treated as mismatch.
    tags: null,
    description: null,
  };
}

const DEPARTMENT_CAP = 5000;

export async function loadDepartmentProfiles(filter: {
  departmentCodes: string[];
  schoolCode: string | null;
  /** Academic year for per-year 系名; null = 115 master name (labelled). */
  year?: number | null;
}): Promise<{ profiles: DepartmentProfile[]; truncated: boolean }> {
  const params: unknown[] = [];
  const clauses: string[] = [];
  if (filter.departmentCodes.length > 0) {
    params.push(filter.departmentCodes);
    clauses.push(`d.department_code = ANY($${params.length})`);
  }
  if (filter.schoolCode) {
    params.push(filter.schoolCode);
    clauses.push(`s.school_code = $${params.length}`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  // Per-year name when a year is given; otherwise the 115 master name,
  // labelled via dept_name_source so callers never present it as current.
  let nameJoin = "";
  let nameSelect = "d.name AS dept_name, 'departments_master_fallback' AS dept_name_source";
  if (filter.year !== null && filter.year !== undefined) {
    params.push(filter.year);
    nameJoin = deptNameJoinForYearParam(`$${params.length}`);
    nameSelect = deptNameSelect("dept_name");
  }
  params.push(DEPARTMENT_CAP + 1);
  const { rows } = await runQuery<DepartmentRow>(
    `SELECT s.school_code, s.name AS school_name, s.location,
            d.department_code, ${nameSelect}
       FROM departments d
       JOIN schools s ON s.id = d.school_id
       ${nameJoin}
       ${where}
      ORDER BY s.school_code, d.department_code
      LIMIT $${params.length}`,
    params,
  );
  return {
    profiles: rows.slice(0, DEPARTMENT_CAP).map(departmentRowToProfile),
    truncated: rows.length > DEPARTMENT_CAP,
  };
}

// ----------------------------------------------------------------- evidence
export interface ReviewRequirementRow {
  category_code?: string | null;
  category_name: string | null;
  description: string | null;
  source_text: string | null;
}

export interface SecondStageRow {
  name: string;
  requirement: string | null;
  weight: string | null;
}

export function requirementRowsToRequirements(
  reviewRows: ReviewRequirementRow[],
  secondStageRows: SecondStageRow[],
): ReviewRequirement[] {
  // DB since 2026-12-31 backfill: 44,301 review rows = 44,228 coded
  // (1 row / A-T item, category_name populated) + 73 uncoded blobs.
  // Dedup: second_stage_items「審查資料」(4,371 rows, ~1/DA) is the same
  // requirement set as the coded review rows and only carries the group
  // weight. When coded rows exist, drop that second-stage entry (else
  // evidence coverage double-counts one requirement set) and carry its
  // weight as groupWeightText on each coded item (display only; per-item
  // weightText stays null, never 0). Uncoded blob rows do NOT suppress
  // it: their text is 面試評分 etc., not the review item list.
  const reviewDataItem = secondStageRows.find((r) => isReviewDataSecondStageItem(r.name));
  const hasCoded = reviewRows.some((r) => r.category_code != null);
  const fromReview: ReviewRequirement[] = reviewRows.map((r) => ({
    name: r.category_name ?? "審查資料項目（未編碼原文）",
    // Coded rows: source_text is the full 分則原文 repeated per row;
    // using it as per-item text would make every item match every
    // keyword. Per-item text is the category name (+description if set).
    requirementText: r.category_code != null ? r.description : (r.description ?? r.source_text),
    weightText: null,
    categoryCode: r.category_code ?? null,
    groupWeightText: hasCoded && r.category_code != null ? (reviewDataItem?.weight ?? null) : null,
  }));
  const fromSecondStage: ReviewRequirement[] = secondStageRows
    .filter((r) => !(hasCoded && isReviewDataSecondStageItem(r.name)))
    .map((r) => ({
      name: r.name,
      requirementText: r.requirement,
      weightText: r.weight,
    }));
  return [...fromReview, ...fromSecondStage];
}

export async function loadEvidenceRequirements(q: {
  year: number;
  departmentCode: string;
  programType: string;
}): Promise<ReviewRequirement[]> {
  const admission = await runQuery<{ id: string }>(
    `SELECT a.id
       FROM department_admissions a
       JOIN departments d ON d.id = a.department_id
       JOIN admission_programs ap ON ap.id = a.program_id
       JOIN data_sources dsf ON dsf.id = a.source_id
            AND dsf.source_type IN ('official', 'university')
      WHERE a.year = $1 AND d.department_code = $2 AND ap.program_type = $3
      LIMIT 1`,
    [q.year, q.departmentCode, q.programType],
  );
  const admissionId = admission.rows[0]?.id;
  if (!admissionId) return [];
  const review = await runQuery<ReviewRequirementRow>(
    `SELECT category_code, category_name, description, source_text
       FROM review_requirements WHERE admission_id = $1 ORDER BY position`,
    [admissionId],
  );
  const secondStage = await runQuery<SecondStageRow>(
    `SELECT name, requirement, weight
       FROM second_stage_items WHERE admission_id = $1 ORDER BY position`,
    [admissionId],
  );
  return requirementRowsToRequirements(review.rows, secondStage.rows);
}
