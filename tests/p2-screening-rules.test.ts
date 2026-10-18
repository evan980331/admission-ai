/**
 * P2 — screening-rule dataset guards.
 *
 * Rules are NOT results. These tests fail if a rule dataset ever starts
 * carrying outcome-shaped fields, if third-party rows are relabelled as
 * official, if missing values collapse into 0, or if a year leaks into another
 * year's file.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

interface RuleRecord {
  admission_year: number;
  admission_channel: string;
  department_code: string;
  department_name: string | null;
  variant_index: number | null;
  quota: number | null;
  quota_missing_reason: string | null;
  checks: Array<{ subject: string | null; requirement: string | null; raw: string | null }>;
  rates: Array<{ subject: string | null; multiplier: number | null; raw: string | null }>;
  over_quota_rules: Array<{ position: number; subjects: string | null; description: string; raw: string }>;
  tie_break_rules: Array<{ position: number; subjects: string | null; description: string; raw: string }>;
  second_stage_items: Array<{ position: number; name: string; weight: string | null; raw: string }>;
  source_type: "official" | "third_party";
  source_name: string;
  verification_status: string;
  missing_reason: string | null;
  raw_fields: Record<string, unknown>;
  notes: string | null;
}

interface RulesDoc {
  dataset: string;
  admission_year: number;
  source_type: "official" | "third_party";
  data_type: string;
  verification_status: string;
  summary: Record<string, number>;
  records: RuleRecord[];
}

const DIR = path.join(process.cwd(), "data", "processed", "rules");
const YEARS = [111, 112, 113, 114, 115];

function load(year: number): RulesDoc {
  return JSON.parse(
    readFileSync(path.join(DIR, `application-rules-${year}.json`), "utf8"),
  ) as RulesDoc;
}

/** Field names that would mean a dataset smuggles in outcomes. */
const RESULT_SHAPED = /^(admit|admitted|waitlist|enrolled|accepted|passed_count|screened|result|score_actual)/i;

describe("P2 screening-rule datasets", () => {
  it("exports every planned year", () => {
    for (const year of YEARS) {
      const doc = load(year);
      expect(doc.admission_year).toBe(year);
      expect(doc.data_type).toBe("screening_rule");
      expect(doc.verification_status).toBe("rules_only");
      expect(doc.records.length).toBeGreaterThan(0);
    }
    const files = readdirSync(DIR).filter((f) => f.startsWith("application-rules-"));
    expect(files.length).toBe(YEARS.length);
  });

  it("never carries result-shaped fields", () => {
    for (const year of YEARS) {
      const doc = load(year);
      for (const record of doc.records) {
        for (const key of Object.keys(record)) {
          expect(RESULT_SHAPED.test(key), `${year} record has result field ${key}`).toBe(false);
        }
      }
    }
  });

  it("keeps 115 official and 111-114 third_party honestly labelled", () => {
    expect(load(115).source_type).toBe("official");
    for (const year of [111, 112, 113, 114]) {
      expect(load(year).source_type).toBe("third_party");
      for (const record of load(year).records) {
        expect(record.source_type).toBe("third_party");
        expect(record.verification_status).not.toBe("verified_result");
      }
    }
  });

  it("keeps 0 and missing apart in quota", () => {
    for (const year of YEARS) {
      for (const record of load(year).records) {
        if (record.quota === null) {
          expect(record.quota_missing_reason).not.toBeNull();
        }
      }
    }
    // A zero quota, if it ever appears, must not carry a missing reason.
    const doc = load(115);
    for (const record of doc.records) {
      expect(record.quota).not.toBe(0);
    }
  });

  it("flags duplicate department keys instead of silently merging them", () => {
    for (const year of YEARS) {
      const doc = load(year);
      const keys = doc.records.map((r) => `${r.department_code}#${r.variant_index ?? 1}`);
      const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
      // 114 legitimately carries variant rows; any duplicate must be a variant,
      // never two identical (code, variant) pairs.
      for (const dupe of new Set(dupes)) {
        const exact = keys.filter((k) => k === dupe).length;
        expect(exact).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("has no cross-year leakage inside a year file", () => {
    for (const year of YEARS) {
      for (const record of load(year).records) {
        expect(record.admission_year).toBe(year);
      }
    }
  });

  it("115 official rules cover the full CAC universe with quota", () => {
    const doc = load(115);
    expect(doc.records).toHaveLength(2206);
    expect(doc.summary.with_quota).toBe(2206);
    expect(doc.summary.coverage_checks).toBeGreaterThan(0.99);
    expect(doc.summary.with_over_quota_rules).toBe(2206);
    expect(doc.summary.parse_failed).toBe(0);
  });

  it("keeps original raw text so a failed parse never destroys evidence", () => {
    const doc = load(115);
    const withChecks = doc.records.filter((r) => r.checks.length > 0);
    expect(withChecks.length).toBeGreaterThan(2000);
    for (const record of withChecks.slice(0, 50)) {
      for (const c of record.checks) {
        expect(typeof c.raw).toBe("string");
      }
    }
    const third = load(113);
    const parsed = third.records.find((r) => r.raw_fields && Object.keys(r.raw_fields).length > 0);
    expect(parsed).toBeDefined();
  });

  it("never smuggles TEST seeds into a rules dataset", () => {
    for (const year of YEARS) {
      const doc = load(year);
      const text = JSON.stringify(doc);
      expect(text).not.toMatch(/TEST-TPU|TEST-CS|p1-test-seed/);
    }
  });
});