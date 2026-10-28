/**
 * P7.5 Cross-year rule difference analyzer — unit tests.
 *
 * Covers:
 *   - Six-value NULL semantics (null / "" / "--" / 0 / "*" / unknown)
 *   - Subject code normalization (EN code <-> Chinese name)
 *   - Same-school same-channel year pairing (matched)
 *   - Code rename / code change / channel change (identity_mapping_issue)
 *   - Reasonable multiplier/quota adjustment => cross_year_rule_change (not an error)
 *   - OCR misread (filter vs ocr_filter) => ocr_suspected_error
 *   - Subject / screening order / score-method differences
 *   - No match / duplicate / multiple candidates
 *   - Original source vs OCR content inconsistency
 *   - SHA-256 match success but OCR content wrong
 *   - Deterministic re-run
 *   - Report consistency
 *   - 115 internal quality check
 *   - No fake acceptance-rate labels
 */

import {
  runAnalysis,
  analyzeCrossYearRuleDiff,
  normSubject,
  normNullType,
  isNullLike,
  type YearRules,
  type ParsedRuleRecord,
  type RuleDiffReport,
  type Anomaly,
  type MatchStatus,
} from "../src/data/historical/cross-year-rule-diff";
import { describe, expect, it } from "vitest";

function makeRecord(overrides: Partial<ParsedRuleRecord> = {}): ParsedRuleRecord {
  return {
    admission_year: overrides.admission_year ?? 114,
    admission_channel: overrides.admission_channel ?? "application",
    school_code: overrides.school_code ?? "001",
    school_name: overrides.school_name ?? "國立臺灣大學",
    department_code: overrides.department_code ?? "001012",
    department_name: overrides.department_name ?? "中國文學系",
    variant_index: overrides.variant_index ?? null,
    quota: overrides.quota ?? null,
    quota_missing_reason: overrides.quota_missing_reason ?? null,
    checks: overrides.checks ?? [],
    rates: overrides.rates ?? [],
    over_quota_rules: overrides.over_quota_rules ?? [],
    tie_break_rules: overrides.tie_break_rules ?? [],
    second_stage_items: overrides.second_stage_items ?? [],
    source_type: overrides.source_type ?? "third_party",
    source_name: overrides.source_name ?? "university-tw-114-results",
    source_url: overrides.source_url ?? null,
    data_type: overrides.data_type ?? "screening_rule",
    verification_status: overrides.verification_status ?? null,
    raw_fields: overrides.raw_fields ?? {},
    missing_reason: overrides.missing_reason ?? null,
    notes: overrides.notes ?? null,
    filePath: "data/processed/rules/application-rules-114.json",
    fileSha256: "sha256-mock",
    ...overrides,
  };
}

function makeYearRules(
  year: number,
  records: ParsedRuleRecord[],
): YearRules {
  return {
    year,
    channel: "application",
    source_type: year === 115 ? "official" : "third_party",
    source_name: year === 115 ? "cac-115-application-detail" : "university-tw",
    source_url: null,
    summary: {
      rows: records.length,
      with_quota: records.filter((r) => r.quota !== null).length,
      with_checks: records.filter((r) => r.checks.length > 0).length,
      with_rates: records.filter((r) => r.rates.length > 0).length,
      with_over_quota_rules: records.filter((r) => r.over_quota_rules.length > 0).length,
      with_tie_break_rules: records.filter((r) => r.tie_break_rules.length > 0).length,
      with_second_stage_items: records.filter((r) => r.second_stage_items.length > 0).length,
      parse_failed: 0,
    },
    records,
    filePath: `data/processed/rules/application-rules-${year}.json`,
    fileSha256: `sha256-${year}`,
    parse_failed: 0,
  };
}

function rate(subject: string, multiplier: number | null, raw: string | null = null) {
  return { subject, requirement: null, multiplier, raw };
}

function check(subject: string, requirement: string | null, raw: string | null = null) {
  return { subject, requirement, multiplier: null, raw };
}

/** ------------------------------------------------------------------ */
/* Six-value NULL semantics                                           */
/** ------------------------------------------------------------------ */

describe("P7.5 NULL-semantics helpers", () => {
  it("distinguishes null / empty / '--' / 0 / '*' / unknown", () => {
    expect(normNullType(null)).toBe("null");
    expect(normNullType(undefined)).toBe("null");
    expect(normNullType("")).toBe("dash");
    expect(normNullType("--")).toBe("dash");
    expect(normNullType("0")).toBe("zero");
    expect(normNullType(0)).toBe("zero");
    expect(normNullType("*")).toBe("star");
    expect(normNullType("?")).toBe("unknown");
    expect(normNullType("未知")).toBe("unknown");
    expect(normNullType("42")).toBe("value");
    expect(normNullType("abc")).toBe("value");
  });

  it("isNullLike treats null/dash/unknown as missing but not zero/star", () => {
    expect(isNullLike(null)).toBe(true);
    expect(isNullLike("")).toBe(true);
    expect(isNullLike("--")).toBe(true);
    expect(isNullLike("?")).toBe(true);
    expect(isNullLike("0")).toBe(false);
    expect(isNullLike(0)).toBe(false);
    expect(isNullLike("*")).toBe(false);
    expect(isNullLike("5")).toBe(false);
  });
});

describe("P7.5 subject normalization", () => {
  it("maps EN codes to Chinese names and keeps Chinese names", () => {
    expect(normSubject("chinese")).toBe("國文");
    expect(normSubject("english")).toBe("英文");
    expect(normSubject("math_a")).toBe("數學A");
    expect(normSubject("math_b")).toBe("數學B");
    expect(normSubject("social")).toBe("社會");
    expect(normSubject("國文")).toBe("國文");
    expect(normSubject("數學A")).toBe("數學A");
  });

  it("returns null for unknown subjects", () => {
    expect(normSubject("")).toBeNull();
    expect(normSubject(null)).toBeNull();
    expect(normSubject("不存在科目")).toBeNull();
  });
});

/** ------------------------------------------------------------------ */
/* runAnalysis integration with synthetic data                        */
/** ------------------------------------------------------------------ */

describe("P7.5 runAnalysis — normal pairing", () => {
  it("matches same school/department/channel across years with no rule diff", () => {
    const rec = makeRecord({
      admission_year: 115,
      quota: 23,
      checks: [check("國文", "前標")],
      rates: [rate("國文", 3)],
    });
    const h = makeRecord({
      admission_year: 114,
      quota: 23,
      checks: [check("chinese", "前標")],
      rates: [rate("chinese", 3)],
    });
    const report = runAnalysis(
      new Map([
        [114, makeYearRules(114, [h])],
        [115, makeYearRules(115, [rec])],
      ]),
      115,
    );

    expect(report.matching.matchedKeys).toBe(1);
    // Identical rules -> no cross_year_rule_change on quota/rates/subjects
    const changes = report.anomalies.filter((a) => a.category === "cross_year_rule_change");
    expect(changes.length).toBe(0);
  });

  it("flags legitimate quota change as cross_year_rule_change (medium, not error)", () => {
    const rec115 = makeRecord({ admission_year: 115, quota: 70 });
    const h114 = makeRecord({ admission_year: 114, quota: 68 });
    const report = runAnalysis(
      new Map([
        [114, makeYearRules(114, [h114])],
        [115, makeYearRules(115, [rec115])],
      ]),
      115,
    );
    const changes = report.anomalies.filter((a) => a.category === "cross_year_rule_change" && a.field === "quota");
    expect(changes.length).toBe(1);
    expect(changes[0]!.priority).toBe("medium");
    expect(changes[0]!.diff).toContain("delta=2");
    // Verification status is needs_human_review, not a hard error label
    expect(changes[0]!.verificationStatus).toBe("needs_human_review");
  });

  it("flags reasonable multiplier adjustment as cross_year_rule_change", () => {
    const rec115 = makeRecord({
      admission_year: 115,
      rates: [rate("math_a", 6)],
    });
    const h114 = makeRecord({
      admission_year: 114,
      rates: [rate("math_a", 3)],
    });
    const report = runAnalysis(
      new Map([
        [114, makeYearRules(114, [h114])],
        [115, makeYearRules(115, [rec115])],
      ]),
      115,
    );
    const changes = report.anomalies.filter(
      (a) => a.category === "cross_year_rule_change" && a.field.includes("rates"),
    );
    expect(changes.length).toBe(1);
    expect(changes[0]!.diff).toContain("delta=3");
  });
});

describe("P7.5 runAnalysis — identity mapping issues", () => {
  it("code reuse: same code, different name across years => identifier_conflict high", () => {
    const rec115 = makeRecord({
      admission_year: 115,
      department_code: "002452",
      department_name: "音樂學系",
    });
    const h114 = makeRecord({
      admission_year: 114,
      department_code: "002452",
      department_name: "企業管理學系",
    });
    const report = runAnalysis(
      new Map([
        [114, makeYearRules(114, [h114])],
        [115, makeYearRules(115, [rec115])],
      ]),
      115,
    );
    const issues = report.anomalies.filter((a) => a.category === "identity_mapping_issue");
    expect(issues.some((a) => a.priority === "high" && a.matchStatus === "identifier_conflict")).toBe(true);
  });

  it("no 115 counterpart => insufficient_evidence, no_match", () => {
    const h114 = makeRecord({ admission_year: 114 });
    const report = runAnalysis(
      new Map([[114, makeYearRules(114, [h114])], [115, makeYearRules(115, [])]]),
      115,
    );
    const noMatch = report.anomalies.filter((a) => a.category === "insufficient_evidence" && a.matchStatus === "no_match");
    expect(noMatch.length).toBeGreaterThan(0);
    expect(report.matching.noMatchKeys).toBeGreaterThan(0);
  });
});

describe("P7.5 runAnalysis — OCR and field issues", () => {
  it("OCR raw vs normalized filter mismatch => ocr_suspected_error (genuine subject difference)", () => {
    // Different subjects (社 vs 數學A) is NOT a normalization difference; keep as OCR suspect.
    const h114 = makeRecord({
      admission_year: 114,
      raw_fields: { filter_1: "社=11", ocr_filter_1: "數學A=11" },
    });
    const report = runAnalysis(
      new Map([
        [114, makeYearRules(114, [h114])],
        [115, makeYearRules(115, [makeRecord({ admission_year: 115 })])],
      ]),
      115,
    );
    const ocr = report.anomalies.filter((a) => a.category === "ocr_suspected_error");
    expect(ocr.length).toBeGreaterThan(0);
    expect(ocr[0]!.diff).toContain("ocr_filter_1");
  });

  it("abbreviation vs full-name filter difference => insufficient_evidence (normalization, not OCR error)", () => {
    // 社=11 vs 社會11 = same subject, different format => normalization difference.
    const h114 = makeRecord({
      admission_year: 114,
      raw_fields: { filter_1: "社=11", ocr_filter_1: "社會11" },
    });
    const report = runAnalysis(
      new Map([
        [114, makeYearRules(114, [h114])],
        [115, makeYearRules(115, [makeRecord({ admission_year: 115 })])],
      ]),
      115,
    );
    const norm = report.anomalies.filter(
      (a) => a.category === "insufficient_evidence" && a.field.includes("ocr_filter_1"),
    );
    expect(norm.length).toBeGreaterThan(0);
    expect(norm[0]!.ruleTriggered).toContain("normalization");
  });

  it("unmappable subject code => field_mapping_error", () => {
    const h114 = makeRecord({
      admission_year: 114,
      checks: [check("不存在科目", "前標")],
    });
    const report = runAnalysis(
      new Map([
        [114, makeYearRules(114, [h114])],
        [115, makeYearRules(115, [makeRecord({ admission_year: 115, checks: [check("國文", "前標")] })])],
      ]),
      115,
    );
    const fme = report.anomalies.filter((a) => a.category === "field_mapping_error");
    expect(fme.length).toBeGreaterThan(0);
  });

  it("115 multiplier out of plausible range => internal_consistency_issue high", () => {
    const rec115 = makeRecord({
      admission_year: 115,
      rates: [rate("國文", 99)],
    });
    const report = runAnalysis(
      new Map([
        [114, makeYearRules(114, [])],
        [115, makeYearRules(115, [rec115])],
      ]),
      115,
    );
    const issues = report.anomalies.filter(
      (a) => a.category === "internal_consistency_issue" && a.priority === "high",
    );
    expect(issues.some((a) => a.field.includes("multiplier"))).toBe(true);
  });
});

describe("P7.5 runAnalysis — source consistency", () => {
  it("raw_fields with check/rate columns but empty structured checks/rates => source_mismatch", () => {
    const rec115 = makeRecord({
      admission_year: 115,
      raw_fields: { check_chinese: "前標|3|*1.50" },
      checks: [],
      rates: [],
    });
    const report = runAnalysis(
      new Map([[114, makeYearRules(114, [])], [115, makeYearRules(115, [rec115])]]),
      115,
    );
    const sm = report.anomalies.filter((a) => a.category === "source_mismatch");
    expect(sm.length).toBeGreaterThan(0);
  });
});

describe("P7.5 runAnalysis — determinism and report consistency", () => {
  it("deterministic re-run produces identical anomaly IDs and counts", () => {
    const rec115 = makeRecord({ admission_year: 115, quota: 70, rates: [rate("國文", 6)] });
    const h114 = makeRecord({ admission_year: 114, quota: 68, rates: [rate("國文", 3)] });
    const input = new Map([
      [114, makeYearRules(114, [h114])],
      [115, makeYearRules(115, [rec115])],
    ]);
    const a = runAnalysis(new Map(input), 115);
    const b = runAnalysis(new Map(input), 115);
    expect(a.anomalies.length).toBe(b.anomalies.length);
    expect(a.anomalies.map((x) => x.anomalyId)).toEqual(b.anomalies.map((x) => x.anomalyId));
    expect(a.summaryByCategory).toEqual(b.summaryByCategory);
  });

  it("summary counts equal the sum of per-category anomalies", () => {
    const rec115 = makeRecord({ admission_year: 115 });
    const h114 = makeRecord({ admission_year: 114 });
    const report = runAnalysis(
      new Map([[114, makeYearRules(114, [h114])], [115, makeYearRules(115, [rec115])]]),
      115,
    );
    const sumCategories = Object.values(report.summaryByCategory).reduce((s, n) => s + n, 0);
    expect(sumCategories).toBe(report.anomalies.length);
    const sumPriority = Object.values(report.summaryByPriority).reduce((s, n) => s + n, 0);
    expect(sumPriority).toBe(report.anomalies.length);
  });
});

describe("P7.5 runAnalysis — model-label guard", () => {
  it("does not produce admission-result labels; recommendation states rules are not labels", () => {
    const rec115 = makeRecord({ admission_year: 115 });
    const h114 = makeRecord({ admission_year: 114 });
    const report = runAnalysis(
      new Map([[114, makeYearRules(114, [h114])], [115, makeYearRules(115, [rec115])]]),
      115,
    );
    const joined = report.recommendations.join(" ");
    expect(joined).toContain("acceptance-rate modeling");
    expect(joined).toContain("admission results / labels are derived");
    // No anomaly field refers to admitted/waitlisted/score labels
    const labelFields = report.anomalies.filter((a) =>
      ["admitted", "waitlisted", "minimum_score", "average_score"].some((f) => a.field.includes(f)),
    );
    expect(labelFields.length).toBe(0);
  });
});

/** ------------------------------------------------------------------ */
/* CLI analyzer with real (small) year range                          */
/** ------------------------------------------------------------------ */

describe("P7.5 analyzeCrossYearRuleDiff — real data smoke test", () => {
  it("runs against the shipped 114 and 115 rule exports", () => {
    const report = analyzeCrossYearRuleDiff({ years: [114, 115], referenceYear: 115 });
    expect(report.version).toBeDefined();
    expect(report.referenceYear).toBe(115);
    expect(report.recordsByYear[114]).toBeGreaterThan(0);
    expect(report.recordsByYear[115]).toBe(2206);
    expect(report.anomalies.length).toBeGreaterThan(0);
    // Coverage reflects the documented 114 third_party limits
    expect(report.coverage.byYear[114].withQuota).toBe(0);
    expect(report.coverage.byYear[115].withQuota).toBe(2206);
  });
});

/** ------------------------------------------------------------------ */
/* P7.6 regression: anomalyId uniqueness + matching unit separation   */
/** ------------------------------------------------------------------ */

describe("P7.6 anomalyId uniqueness", () => {
  it("distinct diffs for the same (year, school, dept, channel, field, category) yield distinct anomalyIds", () => {
    const rec115 = makeRecord({ admission_year: 115, rates: [rate("國文", 6), rate("數學A", 3)] });
    const h114 = makeRecord({
      admission_year: 114,
      rates: [rate("國文", 3), rate("數學A", 8)],
    });
    const report = runAnalysis(
      new Map([
        [114, makeYearRules(114, [h114])],
        [115, makeYearRules(115, [rec115])],
      ]),
      115,
    );
    const rateChanges = report.anomalies.filter(
      (a) => a.category === "cross_year_rule_change" && a.field.includes("rates"),
    );
    expect(rateChanges.length).toBeGreaterThan(1);
    const ids = rateChanges.map((a) => a.anomalyId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("no duplicate anomalyIds across the whole report", () => {
    const rec115 = makeRecord({ admission_year: 115, quota: 70, rates: [rate("國文", 6)] });
    const h114 = makeRecord({ admission_year: 114, quota: 68, rates: [rate("國文", 3)] });
    const report = runAnalysis(
      new Map([
        [114, makeYearRules(114, [h114])],
        [115, makeYearRules(115, [rec115])],
      ]),
      115,
    );
    const ids = report.anomalies.map((a) => a.anomalyId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(report.uniqueAnomalyIds).toBe(ids.length);
    expect(report.anomalyRecords).toBe(ids.length);
  });
});

describe("P7.6 matching unit separation", () => {
  it("records and keys are different units; keys sum matches totalHistoryKeys", () => {
    const rec115 = makeRecord({ admission_year: 115, quota: 70 });
    const h114a = makeRecord({ admission_year: 114, quota: 68 });
    const h114b = makeRecord({ admission_year: 114, quota: 99, department_code: "001999" });
    const report = runAnalysis(
      new Map([
        [114, makeYearRules(114, [h114a, h114b])],
        [115, makeYearRules(115, [rec115])],
      ]),
      115,
    );
    const m = report.matching;
    expect(m.totalHistoryRecords).toBe(2);
    expect(m.totalHistoryKeys).toBe(2);
    expect(m.matchedKeys + m.noMatchKeys + m.identifierConflictKeys + m.ambiguousKeys + m.notComparableKeys).toBe(m.totalHistoryKeys);
    // records must be >= keys (one key may span multiple yearly rows)
    expect(m.totalHistoryRecords).toBeGreaterThanOrEqual(m.totalHistoryKeys);
  });
});
