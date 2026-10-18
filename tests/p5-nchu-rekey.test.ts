/**
 * P5 — NCHU cross-year identity crosswalk.
 *
 * The crosswalk exists because NCHU re-uses the same 6-digit code for different
 * departments in different years. These tests lock that finding so a future
 * "simplification" cannot silently merge unrelated departments.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

interface CodeRow {
  canonical_id: string;
  department_code: string;
  department_name: string;
  years_present: number[];
  contiguous: boolean;
  other_names_under_same_code: string[];
  mapping_basis: string;
  review_status: string;
  confidence: number;
}

interface NameRow {
  canonical_id: string;
  department_name: string;
  distinct_codes: string[];
  years_present: number[];
  mapping_basis: string;
  review_status: string;
  confidence: number;
}

interface Rekey {
  build_version: string;
  key_finding: string;
  rules: string[];
  summary: Record<string, number>;
  crosswalk_by_code: CodeRow[];
  crosswalk_by_name: NameRow[];
  unmapped_name_rows: Array<{ admission_year: number; department_name: string }>;
}

const doc = JSON.parse(
  readFileSync(
    path.join(process.cwd(), "data", "processed", "mapping", "nchu-dept-rekey-106-115.json"),
    "utf8",
  ),
) as Rekey;

describe("P5 NCHU rekey crosswalk", () => {
  it("documents the code-reuse finding explicitly", () => {
    expect(doc.key_finding).toMatch(/003032/);
    expect(doc.summary.code_centric_code_reuse_conflicts).toBeGreaterThan(100);
  });

  it("never auto-accepts a reused code", () => {
    for (const row of doc.crosswalk_by_code) {
      if (row.other_names_under_same_code.length > 0) {
        expect(row.review_status).toBe("review_required");
        expect(row.confidence).toBe(0);
        expect(row.mapping_basis).toBe("code_reused_for_different_department");
      }
    }
  });

  it("auto-accepts only identical code AND name", () => {
    for (const row of doc.crosswalk_by_code) {
      if (row.review_status === "auto_accepted") {
        expect(row.mapping_basis).toBe("identical_code_and_name");
        expect(row.confidence).toBe(1);
        expect(row.other_names_under_same_code).toHaveLength(0);
      }
    }
  });

  it("flags every renumbering for human sign-off instead of merging", () => {
    for (const row of doc.crosswalk_by_name) {
      if (row.distinct_codes.length > 1) {
        // the basis may be a renumbering or a year gap; what must hold is that a
        // department carrying more than one code is NEVER auto-accepted
        expect(["identical_name_code_renumbered", "identical_name_with_year_gap"])
          .toContain(row.mapping_basis);
        expect(row.review_status).toBe("review_required");
        expect(row.confidence).toBeLessThan(1);
      }
    }
  });

  it("keeps raw code and raw name on every row", () => {
    for (const row of doc.crosswalk_by_code) {
      expect(row.department_code).toMatch(/^\d{6}$/);
      expect(row.department_name).toBeTruthy();
    }
    for (const row of doc.crosswalk_by_name) {
      expect(row.department_name).toBeTruthy();
      expect(row.distinct_codes.length).toBeGreaterThan(0);
    }
  });

  it("keeps unmapped name-only rows instead of dropping them", () => {
    expect(doc.unmapped_name_rows.length).toBeGreaterThan(0);
    for (const row of doc.unmapped_name_rows) {
      expect(row.department_name).toBeTruthy();
      expect(row.admission_year).toBeGreaterThanOrEqual(106);
    }
  });

  it("carries a build version and explicit rules", () => {
    expect(doc.build_version).toMatch(/^p5-nchu-rekey-/);
    expect(doc.rules.length).toBeGreaterThanOrEqual(4);
  });
});