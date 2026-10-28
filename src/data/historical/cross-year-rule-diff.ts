/**
 * P7.5 Cross-year rule difference analyzer (research_only, read-only).
 *
 * Compares historical admission screening rules (111-114) against the
 * 115 reference year to surface data-quality problems while explicitly
 * distinguishing them from legitimate rule changes.
 *
 * Scope (screening rule layer only - never admission results / labels):
 *   - quota / final quota
 *   - screening subjects + requirements (檢定科目)
 *   - screening multipliers / rates (篩選倍率)
 *   - over-quota screening order (篩選順序)
 *   - tie-breaking order (同分參酌順序)
 *   - second-stage items & weights (計分方式)
 *
 * Design principles (mirrors AGENTS.md):
 *   - null = missing, never 0; "" / "--" / "0" / "*" / unknown are distinct.
 *   - 115 is a reference, never the "correct answer" to overwrite history.
 *   - A value differing from 115 is NOT automatically an error.
 *   - Read-only: reads local processed JSON, writes only research reports.
 *   - Pure functions where possible; deterministic output for re-runs.
 *
 * Input: data/processed/rules/application-rules-<year>.json (P2 export).
 *
 * Usage (CLI):
 *   npx tsx scripts/p75-cross-year-rule-diff.ts [--years 111,112,113,114,115] \
 *       [--reference 115] [--out data/research/p75]
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** ------------------------------------------------------------------ */
/* Types                                                              */
/** ------------------------------------------------------------------ */

export const CROSS_YEAR_RULE_DIFF_VERSION = "cross-year-rule-diff-v0.1.0";

export type AcademicYear = 111 | 112 | 113 | 114 | 115;

export type AnomalyCategory =
  | "source_mismatch"
  | "ocr_suspected_error"
  | "field_mapping_error"
  | "missing_or_invalid_value"
  | "cross_year_rule_change"
  | "identity_mapping_issue"
  | "internal_consistency_issue"
  | "insufficient_evidence";

export type AnomalyPriority = "high" | "medium" | "low";

export type MatchConfidence = "none" | "low" | "medium" | "high";

export type MatchStatus =
  | "matched"
  | "high_confidence_candidate"
  | "ambiguous_multiple"
  | "no_match"
  | "identifier_conflict"
  | "not_comparable";

export type VerificationStatus =
  | "unconfirmed"
  | "needs_human_review"
  | "source_confirmed_rule_change"
  | "evidence_insufficient";

export interface SubjectRule {
  subject: string;
  requirement: string | null;
  multiplier: number | null;
  raw: string | null;
}

export interface SequenceRule {
  position: number;
  subjects: string | null;
  description: string;
  raw: string;
}

export interface ParsedRuleRecord {
  admission_year: number;
  admission_channel: string;
  school_code: string;
  school_name: string | null;
  department_code: string;
  department_name: string | null;
  variant_index: number | null;
  quota: number | null;
  quota_missing_reason: string | null;
  checks: SubjectRule[];
  rates: SubjectRule[];
  over_quota_rules: SequenceRule[];
  tie_break_rules: SequenceRule[];
  second_stage_items: SequenceRule[];
  source_type: string;
  source_name: string | null;
  source_url: string | null;
  data_type: string;
  verification_status: string | null;
  raw_fields: Record<string, any>;
  missing_reason: string | null;
  notes: string | null;
  filePath: string;
  fileSha256: string | null;
}

export interface YearRules {
  year: number;
  channel: string;
  source_type: string;
  source_name: string | null;
  source_url: string | null;
  summary: any;
  records: ParsedRuleRecord[];
  filePath: string;
  fileSha256: string | null;
  parse_failed: number;
}

export interface DepartmentMatch {
  schoolCode: string;
  departmentCode: string;
  channel: string;
  year115: ParsedRuleRecord | null;
  year115MatchConfidence: MatchConfidence;
  history: Map<number, ParsedRuleRecord[]>;
  matchStatus: MatchStatus;
  matchBasis: string[];
  identityIssues: string[];
}

export interface Anomaly {
  anomalyId: string;
  year: number;
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string;
  departmentName: string | null;
  admissionChannel: string;
  variantIndex: number | null;
  field: string;
  category: AnomalyCategory;
  priority: AnomalyPriority;
  matchConfidence: MatchConfidence;
  matchStatus: MatchStatus;
  historicValue: any;
  ref115Value: any;
  diff: string | null;
  mappingBasis: string[];
  sourceFile: string;
  sourceUrl: string | null;
  sourceSha256: string | null;
  ocrRaw: any;
  structuredValue: any;
  ruleTriggered: string;
  supportingEvidence: string[];
  contradictingEvidence: string[];
  verificationStatus: VerificationStatus;
  needsHumanReview: boolean;
  reviewerNotes: string | null;
}

export interface RuleDiffReport {
  generatedAt: string;
  version: string;
  referenceYear: number;
  yearsAnalyzed: number[];
  recordsByYear: Record<number, number>;
  coverage: {
    byYear: Record<number, { total: number; withQuota: number; withChecks: number; withRates: number; withOverQuota: number; withTieBreak: number; withSecondStage: number; parseFailed: number }>;
  };
  matching: {
    // totalHistoryRecords: RAW history rows (111-114). totalHistoryKeys and the matched*/noMatch*/...
    // fields below count UNIQUE identity keys (school|department|channel). One key may span several
    // yearly rows, so records and keys are different statistical units and must not be compared.
    totalHistoryRecords: number;
    totalHistoryKeys: number;
    matchedKeys: number;
    highConfidenceKeys: number;
    ambiguousKeys: number;
    noMatchKeys: number;
    identifierConflictKeys: number;
    notComparableKeys: number;
  };
  anomalies: Anomaly[];
  summaryByCategory: Record<AnomalyCategory, number>;
  summaryByPriority: Record<AnomalyPriority, number>;
  summaryByYear: Record<number, number>;
  highPriorityAnomalies: Anomaly[];
  ruleChanges: Anomaly[];
  ocrSuspected: Anomaly[];
  insufficientEvidence: Anomaly[];
  recommendations: string[];
  anomalyRecords: number;
  uniqueAnomalyIds: number;
}

/** ------------------------------------------------------------------ */
/* Helpers                                                            */
/** ------------------------------------------------------------------ */

function sha256File(filePath: string): string | null {
  try {
    const buf = fs.readFileSync(filePath);
    return crypto.createHash("sha256").update(buf).digest("hex");
  } catch {
    return null;
  }
}

export function normNullType(v: any): "null" | "dash" | "zero" | "unknown" | "not_applicable" | "value" | "star" {
  if (v === null || v === undefined) return "null";
  if (typeof v === "string") {
    const t = v.trim();
    if (t === "" || t === "--" || t === "無") return "dash";
    if (t === "0" || t === "0.0") return "zero";
    if (t === "*") return "star";
    if (t === "?" || t === "未知" || t === "N/A" || t === "NA" || t === "不適用") return "unknown";
  }
  if (typeof v === "number" && v === 0) return "zero";
  return "value";
}

export function isNullLike(v: any): boolean {
  const t = normNullType(v);
  return t === "null" || t === "dash" || t === "unknown" || t === "not_applicable";
}

function normName(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const t = v.replace(/[\s　]+/g, "").toLowerCase();
  return t === "" ? null : t;
}

export function normSubject(subject: string | null | undefined): string | null {
  if (subject === null || subject === undefined) return null;
  const s = String(subject).replace(/[\s　]+/g, "").toLowerCase();
  const map: Record<string, string> = {
    chinese: "國文",
    english: "英文",
    math_a: "數學A",
    math_b: "數學B",
    social: "社會",
    science: "科學",
    eng_listen: "英語聽力",
    國文: "國文",
    英文: "英文",
    數學a: "數學A",
    數學b: "數學B",
    社會: "社會",
    科學: "科學",
    英語聽力: "英語聽力",
  };
  return map[s] ?? null;
}

function fmt(v: any): string {
  if (v === null || v === undefined) return "null";
  if (Array.isArray(v)) return `[${v.map((x) => fmt(x)).join(",")}]`;
  return String(v);
}

/** ------------------------------------------------------------------ */
/* Loading                                                            */
/** ------------------------------------------------------------------ */

const RULES_DIR = path.join(process.cwd(), "data", "processed", "rules");

function loadRulesForYear(year: number): YearRules {
  const filePath = path.join(RULES_DIR, `application-rules-${year}.json`);
  let raw: any;
  try {
    raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (e) {
    throw new Error(`Cannot read rules file for year ${year}: ${filePath}`);
  }
  const records: ParsedRuleRecord[] = (raw.records ?? []).map((r: any) => ({
    admission_year: r.admission_year ?? year,
    admission_channel: r.admission_channel ?? "application",
    school_code: r.school_code ?? "",
    school_name: r.school_name ?? null,
    department_code: r.department_code ?? "",
    department_name: r.department_name ?? null,
    variant_index: typeof r.variant_index === "number" ? r.variant_index : null,
    quota: typeof r.quota === "number" ? r.quota : null,
    quota_missing_reason: r.quota_missing_reason ?? null,
    checks: Array.isArray(r.checks) ? r.checks.map((c: any) => ({ subject: c.subject, requirement: c.requirement ?? null, multiplier: typeof c.multiplier === "number" ? c.multiplier : null, raw: c.raw ?? null })) : [],
    rates: Array.isArray(r.rates) ? r.rates.map((c: any) => ({ subject: c.subject, requirement: c.requirement ?? null, multiplier: typeof c.multiplier === "number" ? c.multiplier : null, raw: c.raw ?? null })) : [],
    over_quota_rules: Array.isArray(r.over_quota_rules) ? r.over_quota_rules.map((s: any) => ({ position: typeof s.position === "number" ? s.position : 0, subjects: s.subjects ?? null, description: s.description ?? "", raw: s.raw ?? "" })) : [],
    tie_break_rules: Array.isArray(r.tie_break_rules) ? r.tie_break_rules.map((s: any) => ({ position: typeof s.position === "number" ? s.position : 0, subjects: s.subjects ?? null, description: s.description ?? "", raw: s.raw ?? "" })) : [],
    second_stage_items: Array.isArray(r.second_stage_items) ? r.second_stage_items.map((s: any) => ({ position: typeof s.position === "number" ? s.position : 0, subjects: s.subjects ?? null, description: s.name ?? s.description ?? "", raw: s.raw ?? "" })) : [],
    source_type: r.source_type ?? null,
    source_name: r.source_name ?? null,
    source_url: r.source_url ?? null,
    data_type: r.data_type ?? null,
    verification_status: r.verification_status ?? null,
    raw_fields: r.raw_fields ?? {},
    missing_reason: r.missing_reason ?? null,
    notes: r.notes ?? null,
    filePath,
    fileSha256: sha256File(filePath),
  }));
  return {
    year,
    channel: raw.admission_channel ?? "application",
    source_type: raw.source_type ?? null,
    source_name: raw.source_name ?? null,
    source_url: raw.source_url ?? null,
    summary: raw.summary ?? {},
    records,
    filePath,
    fileSha256: sha256File(filePath),
    parse_failed: typeof raw.summary?.parse_failed === "number" ? raw.summary.parse_failed : 0,
  };
}

/** ------------------------------------------------------------------ */
/* Matching (identity)                                                */
/** ------------------------------------------------------------------ */

function matchKey(r: ParsedRuleRecord): string {
  return `${r.school_code}|${r.department_code}|${r.admission_channel}`;
}

function buildYearIndex(records: ParsedRuleRecord[]): Map<string, ParsedRuleRecord[]> {
  const index = new Map<string, ParsedRuleRecord[]>();
  for (const r of records) {
    const k = matchKey(r);
    const arr = index.get(k) ?? [];
    arr.push(r);
    index.set(k, arr);
  }
  return index;
}

export function buildDepartmentMatches(
  year115: YearRules,
  history: Map<number, YearRules>,
): DepartmentMatch[] {
  const matches: DepartmentMatch[] = [];
  const idx115 = buildYearIndex(year115.records);

  const allKeys = new Set<string>();
  for (const yr of history.values()) {
    for (const k of buildYearIndex(yr.records).keys()) allKeys.add(k);
  }
  for (const k of idx115.keys()) allKeys.add(k);

  for (const key of allKeys) {
    const [schoolCode, departmentCode, channel] = key.split("|") as [string, string, string];
    const r115 = idx115.get(key) ?? [];
    const historyByYear = new Map<number, ParsedRuleRecord[]>();
    for (const [yr, yrules] of history) {
      const recs = buildYearIndex(yrules.records).get(key) ?? [];
      if (recs.length > 0) historyByYear.set(yr, recs);
    }

    let matchStatus: MatchStatus = "matched";
    let confidence: MatchConfidence = "high";
    const basis: string[] = [];
    const identityIssues: string[] = [];

    if (r115.length === 0) {
      matchStatus = "no_match";
      confidence = "none";
      basis.push("no 115 reference record for this school/department/channel");
      // no_match is insufficient_evidence (handled by the history-only block below);
      // do NOT categorize it as identity_mapping_issue nor attribute it to year 115.
    } else if (r115.length > 1) {
      matchStatus = "ambiguous_multiple";
      confidence = "low";
      basis.push(`${r115.length} 115 records share this identity (variant ambiguity)`);
      identityIssues.push(`multiple 115 records for ${key}`);
    } else {
      basis.push(`same code ${departmentCode} in 115 and history`);
      // code reuse detection across history years
      const namesByYear = new Map<number, string|null>();
      for (const [yr, recs] of historyByYear) {
        for (const r of recs) namesByYear.set(yr, r.department_name);
      }
      const allNames = [...namesByYear.values(), r115[0]!.department_name];
      const normed = allNames.map(normName);
      const nonNullNames = new Set(normed.filter(Boolean));
      const hasNull = normed.some((n) => n === null);
      if (nonNullNames.size > 1) {
        // Genuine non-null name difference for the same code: possible code reuse /
        // rename, but cannot be confirmed as an error without complete history data.
        matchStatus = "identifier_conflict";
        confidence = "medium";
        identityIssues.push(
          `code reuse suspected: department code ${departmentCode} maps to different non-null names across years (some history names missing); human confirmation required before use as a cross-year key`,
        );
      } else if (hasNull) {
        // Only "difference" is a missing (null) history name. That is missing data,
        // not code reuse: do NOT flag as identifier_conflict / data error.
        identityIssues.push(
          `history department name missing (null) for code ${departmentCode}; identity continuity cannot be confirmed from name alone, treat as insufficient_evidence not code reuse`,
        );
      }
    }

    matches.push({
      schoolCode,
      departmentCode,
      channel,
      year115: r115.length === 1 ? r115[0]! : null,
      year115MatchConfidence: confidence,
      history: historyByYear,
      matchStatus,
      matchBasis: basis,
      identityIssues,
    });
  }

  return matches;
}

/** ------------------------------------------------------------------ */
/* Diff: field comparison                                             */
/** ------------------------------------------------------------------ */

function compareQuota(h: ParsedRuleRecord, r115: ParsedRuleRecord): { diff: string | null; category: AnomalyCategory; priority: AnomalyPriority; note: string }[] {
  const out: { diff: string | null; category: AnomalyCategory; priority: AnomalyPriority; note: string }[] = [];
  const hNull = isNullLike(h.quota);
  const rNull = isNullLike(r115.quota);
  if (hNull && rNull) return out;
  if (hNull !== rNull) {
    out.push({
      diff: `115 quota=${fmt(r115.quota)} vs ${h.admission_year} quota=${fmt(h.quota)} (missing_reason=${h.quota_missing_reason ?? "null"})`,
      category: "insufficient_evidence",
      priority: "low",
      note: `quota present in only one year; ${h.admission_year} source lacks this field (not a parsing error)`,
    });
    return out;
  }
  if (h.quota !== r115.quota) {
    out.push({
      diff: `quota ${h.admission_year}=${h.quota} vs 115=${r115.quota} (delta=${(r115.quota ?? 0) - (h.quota ?? 0)})`,
      category: "cross_year_rule_change",
      priority: "medium",
      note: "legitimate annual quota variation; verify against source",
    });
  }
  return out;
}

function normCheckMap(checks: SubjectRule[]): Map<string, { requirement: string | null; multiplier: number | null; raw: string | null }> {
  const m = new Map<string, { requirement: string | null; multiplier: number | null; raw: string | null }>();
  for (const c of checks) {
    const subj = normSubject(c.subject);
    if (!subj) continue;
    m.set(subj, { requirement: c.requirement, multiplier: c.multiplier, raw: c.raw });
  }
  return m;
}

function compareSubjects(h: ParsedRuleRecord, r115: ParsedRuleRecord): { diff: string | null; category: AnomalyCategory; priority: AnomalyPriority; note: string }[] {
  const out: { diff: string | null; category: AnomalyCategory; priority: AnomalyPriority; note: string }[] = [];
  const hMap = normCheckMap(h.checks);
  const rMap = normCheckMap(r115.checks);
  const hEmpty = hMap.size === 0;
  const rEmpty = rMap.size === 0;
  if (hEmpty && rEmpty) return out;
  if (hEmpty !== rEmpty) {
    out.push({
      diff: `115 has ${rMap.size} screening subject(s) vs ${h.admission_year} has ${hMap.size}`,
      category: hEmpty ? "insufficient_evidence" : "cross_year_rule_change",
      priority: hEmpty ? "low" : "medium",
      note: `subjects present in only one year; ${h.admission_year} third_party source may lack this field`,
    });
    return out;
  }
  const allSubjects = new Set([...hMap.keys(), ...rMap.keys()]);
  for (const subj of allSubjects) {
    const hv = hMap.get(subj);
    const rv = rMap.get(subj);
    if (!hv || !rv) {
      out.push({
        diff: `subject ${subj}: present in ${hv ? "115 only" : h.admission_year} only`,
        category: "insufficient_evidence",
        priority: "low",
        note: `screening subject ${subj} not present in both years`,
      });
      continue;
    }
    if (hv.requirement !== rv.requirement) {
      out.push({
        diff: `subject ${subj}: requirement ${h.admission_year}=${fmt(hv.requirement)} vs 115=${fmt(rv.requirement)}`,
        category: "cross_year_rule_change",
        priority: "medium",
        note: "requirement (top/high/average/bottom) may vary by year",
      });
    }
  }
  return out;
}

function compareRates(h: ParsedRuleRecord, r115: ParsedRuleRecord): { diff: string | null; category: AnomalyCategory; priority: AnomalyPriority; note: string }[] {
  const out: { diff: string | null; category: AnomalyCategory; priority: AnomalyPriority; note: string }[] = [];
  const hMap = normCheckMap(h.rates);
  const rMap = normCheckMap(r115.rates);
  const hEmpty = hMap.size === 0;
  const rEmpty = rMap.size === 0;
  if (hEmpty && rEmpty) return out;
  if (hEmpty !== rEmpty) {
    out.push({
      diff: `115 has ${rMap.size} rate(s) vs ${h.admission_year} has ${hMap.size}`,
      category: hEmpty ? "insufficient_evidence" : "missing_or_invalid_value",
      priority: hEmpty ? "low" : "medium",
      note: `rates present in only one year`,
    });
    return out;
  }
  const allSubjects = new Set([...hMap.keys(), ...rMap.keys()]);
  for (const subj of allSubjects) {
    const hv = hMap.get(subj);
    const rv = rMap.get(subj);
    if (!hv || !rv) {
      out.push({
        diff: `rate ${subj}: present in ${hv ? "115 only" : h.admission_year} only`,
        category: "insufficient_evidence",
        priority: "low",
        note: `screening rate ${subj} not present in both years`,
      });
      continue;
    }
    // Both present
    if (hv.multiplier !== null && rv.multiplier !== null && hv.multiplier !== rv.multiplier) {
      out.push({
        diff: `multiplier ${subj}: ${h.admission_year}=${hv.multiplier} vs 115=${rv.multiplier} (delta=${rv.multiplier - hv.multiplier})`,
        category: "cross_year_rule_change",
        priority: "medium",
        note: "legitimate annual multiplier adjustment",
      });
    }
    // One side null while raw text suggests a number existed
    if (hv.multiplier === null && rv.multiplier !== null) {
      const hRaw = hv.raw ?? "";
      if (/\d/.test(hRaw)) {
        out.push({
          diff: `multiplier ${subj}: ${h.admission_year}=null but raw="${hRaw}" vs 115=${rv.multiplier}`,
          category: "missing_or_invalid_value",
          priority: "medium",
          note: "raw text contains a number but structured multiplier is null - possible parsing loss",
        });
      }
    }
  }
  return out;
}

function compareSequences(h: ParsedRuleRecord, r115: ParsedRuleRecord, kind: "over_quota" | "tie_break" | "second_stage"): { diff: string | null; category: AnomalyCategory; priority: AnomalyPriority; note: string }[] {
  const out: { diff: string | null; category: AnomalyCategory; priority: AnomalyPriority; note: string }[] = [];
  const hSeq = kind === "over_quota" ? h.over_quota_rules : kind === "tie_break" ? h.tie_break_rules : h.second_stage_items;
  const rSeq = kind === "over_quota" ? r115.over_quota_rules : kind === "tie_break" ? r115.tie_break_rules : r115.second_stage_items;
  const hEmpty = hSeq.length === 0;
  const rEmpty = rSeq.length === 0;
  if (hEmpty && rEmpty) return out;
  if (hEmpty !== rEmpty) {
    out.push({
      diff: `115 ${kind} has ${rSeq.length} step(s) vs ${h.admission_year} has ${hSeq.length}`,
      category: "insufficient_evidence",
      priority: "low",
      note: `${kind} sequence present in only one year; source structure differs`,
    });
    return out;
  }
  const n = Math.max(hSeq.length, rSeq.length);
  for (let i = 0; i < n; i++) {
    const hs = hSeq[i];
    const rs = rSeq[i];
    if (!hs || !rs) {
      out.push({
        diff: `${kind}[${i + 1}]: ${h.admission_year} missing step while 115 has "${fmt(rs?.description)}"`,
        category: "insufficient_evidence",
        priority: "low",
        note: "sequence length differs between years",
      });
      continue;
    }
    if (hs.description !== rs.description) {
      out.push({
        diff: `${kind}[${i + 1}]: ${h.admission_year}="${hs.description}" vs 115="${rs.description}"`,
        category: "cross_year_rule_change",
        priority: "medium",
        note: "screening/tie-break sequence wording may vary by year",
      });
    }
  }
  return out;
}

/** ------------------------------------------------------------------ */
/* 115 internal quality                                               */
/** ------------------------------------------------------------------ */

function audit115Internal(r: ParsedRuleRecord, anomalies: Anomaly[], matchConfidence: MatchConfidence, matchStatus: MatchStatus, mappingBasis: string[]): void {
  const base = {
    year: r.admission_year,
    schoolCode: r.school_code,
    schoolName: r.school_name,
    departmentCode: r.department_code,
    departmentName: r.department_name,
    admissionChannel: r.admission_channel,
    variantIndex: r.variant_index,
    sourceFile: r.filePath ?? path.join(RULES_DIR, `application-rules-${r.admission_year}.json`),
    sourceUrl: r.source_url,
    sourceSha256: r.fileSha256,
    mappingBasis,
    matchConfidence,
    matchStatus,
  };

  // Multiplier anomaly
  for (const rate of r.rates) {
    if (rate.multiplier !== null && (rate.multiplier < 0 || rate.multiplier > 20)) {
      anomalies.push(buildAnomaly({
        ...base,
        field: `rates.${normSubject(rate.subject) ?? rate.subject}.multiplier`,
        category: "internal_consistency_issue",
        priority: "high",
        historicValue: rate.multiplier,
        ref115Value: null,
        diff: `implausible multiplier ${rate.multiplier} for ${rate.subject}`,
        ruleTriggered: "multiplier out of plausible range [0,20]",
        supportingEvidence: [`raw=${fmt(rate.raw)}`],
        contradictingEvidence: [],
        ocrRaw: rate.raw,
        structuredValue: rate.multiplier,
      }));
    }
    if (rate.multiplier === 0 && rate.raw && rate.raw.trim() !== "" && rate.raw.trim() !== "0" && rate.raw.trim() !== "--") {
      anomalies.push(buildAnomaly({
        ...base,
        field: `rates.${normSubject(rate.subject) ?? rate.subject}.multiplier`,
        category: "missing_or_invalid_value",
        priority: "medium",
        historicValue: rate.raw,
        ref115Value: 0,
        diff: `multiplier normalized to 0 from raw="${rate.raw}"`,
        ruleTriggered: "zero substituted for non-zero raw text",
        supportingEvidence: [`raw=${rate.raw}`],
        contradictingEvidence: [],
        ocrRaw: rate.raw,
        structuredValue: rate.multiplier,
      }));
    }
  }

  // Over-quota position duplication / gaps
  const positions = r.over_quota_rules.map((s) => s.position);
  const dups = positions.filter((p, i) => positions.indexOf(p) !== i);
  if (dups.length > 0) {
    anomalies.push(buildAnomaly({
      ...base,
      field: "over_quota_rules.position",
      category: "internal_consistency_issue",
      priority: "medium",
      historicValue: dups,
      ref115Value: null,
      diff: `duplicate over-quota rule positions: ${dups.join(",")}`,
      ruleTriggered: "over-quota position not unique",
      supportingEvidence: [`positions=${fmt(positions)}`],
      contradictingEvidence: [],
      ocrRaw: null,
      structuredValue: positions,
    }));
  }

  // Over-quota subjects referenced but not in checks
  const checkSubjects = new Set(r.checks.map((c) => normSubject(c.subject)).filter(Boolean));
  for (const seq of r.over_quota_rules) {
    const m = /國文|英文|數學A|數學B|社會|科學|英語聽力/.exec(seq.description);
    if (m && !checkSubjects.has(m[0]!)) {
      anomalies.push(buildAnomaly({
        ...base,
        field: "over_quota_rules.subjects",
        category: "internal_consistency_issue",
        priority: "medium",
        historicValue: seq.description,
        ref115Value: null,
        diff: `over-quota step references subject "${m[0]}" not present in screening checks`,
        ruleTriggered: "referenced subject missing from checks",
        supportingEvidence: [`checks=${fmt(r.checks.map((c) => c.subject))}`],
        contradictingEvidence: [],
        ocrRaw: null,
        structuredValue: seq.description,
      }));
    }
  }

  // raw_fields vs structured checks/rates mismatch (source_mismatch)
  const rawCheckKeys = Object.keys(r.raw_fields).filter((k) => k.startsWith("check_") || k.startsWith("rate_"));
  if (rawCheckKeys.length > 0 && r.checks.length === 0 && r.rates.length === 0) {
    anomalies.push(buildAnomaly({
      ...base,
      field: "raw_fields vs structured checks/rates",
      category: "source_mismatch",
      priority: "high",
      historicValue: rawCheckKeys,
      ref115Value: null,
      diff: `raw_fields contain ${rawCheckKeys.length} check/rate columns but structured checks/rates are empty`,
      ruleTriggered: "raw structured fields not reflected in normalized output",
      supportingEvidence: [`raw keys=${fmt(rawCheckKeys)}`],
      contradictingEvidence: [],
      ocrRaw: null,
      structuredValue: { checks: r.checks.length, rates: r.rates.length },
    }));
  }

  // Duplicate identity within 115 (same school+dept+channel with different rules)
  // handled at match level; here note quota null with raw present
  if (isNullLike(r.quota) && r.raw_fields && typeof r.raw_fields.enrollment === "string" && /\d/.test(r.raw_fields.enrollment)) {
    anomalies.push(buildAnomaly({
      ...base,
      field: "quota",
      category: "missing_or_invalid_value",
      priority: "medium",
      historicValue: r.raw_fields.enrollment,
      ref115Value: null,
      diff: `quota is null but raw enrollment="${r.raw_fields.enrollment}"`,
      ruleTriggered: "quota null despite raw enrollment present",
      supportingEvidence: [`raw.enrollment=${r.raw_fields.enrollment}`],
      contradictingEvidence: [],
      ocrRaw: null,
      structuredValue: r.quota,
    }));
  }
}

/** ------------------------------------------------------------------ */
/* History internal consistency (111-114)                             */
/** ------------------------------------------------------------------ */

function auditHistoryInternal(h: ParsedRuleRecord, anomalies: Anomaly[], mappingBasis: string[]): void {
  const base = {
    year: h.admission_year,
    schoolCode: h.school_code,
    schoolName: h.school_name,
    departmentCode: h.department_code,
    departmentName: h.department_name,
    admissionChannel: h.admission_channel,
    variantIndex: h.variant_index,
    sourceFile: h.filePath ?? path.join(RULES_DIR, `application-rules-${h.admission_year}.json`),
    sourceUrl: h.source_url,
    sourceSha256: h.fileSha256,
    mappingBasis,
    matchConfidence: "none" as MatchConfidence,
    matchStatus: "no_match" as MatchStatus,
  };

  // OCR suspected: filter vs ocr_filter mismatch.
  // The normalized filter (parser output) uses subject abbreviations (社/英/國/數A)
  // and half-width symbols, while OCR raw text uses full names (社會/英文/國文) and
  // full-width symbols. Those are normalization / representation differences, NOT
  // confirmed OCR errors; only genuine discrepancies are kept as ocr_suspected_error.
  function isFilterNormalizationDifference(f: string, of: string): boolean {
    const nf = String(f), no = String(of);
    const sf = filterSubjects(nf);
    const so = filterSubjects(no);
    // Same subject(s) expressed in a different format (abbreviation vs full name,
    // half-width vs full-width symbol, spacing) => normalization difference,
    // not a confirmed OCR error.
    if (sf.size > 0 && so.size > 0) {
      const same = sf.size === so.size && [...sf].every((s) => so.has(s));
      if (same) return true;
    }
    return false;
  }

  /**
   * Extract canonical subject names from a filter string. The normalized parser
   * output uses abbreviations (社/英/國/數A/數B); OCR raw text uses full names
   * (社會/英文/國文/數學A/數學B).
   */
  function filterSubjects(s: string): Set<string> {
    const subj = new Set<string>();
    const t = String(s);
    const fullMap: [string, string][] = [
      ["社會", "社會"], ["英文", "英文"], ["國文", "國文"], ["數學A", "數學A"],
      ["數學B", "數學B"], ["科學", "科學"],
    ];
    for (const [full, canon] of fullMap) if (t.includes(full)) subj.add(canon);
    const abbrMap: [string, string][] = [
      ["社", "社會"], ["英", "英文"], ["國", "國文"], ["數A", "數學A"],
      ["數B", "數學B"], ["數", "數學"],
    ];
    for (const [abbr, canon] of abbrMap) {
      const re = new RegExp(`(?:^|[\\+\\s])${abbr}(?:[=+\\s]|$)`, "g");
      if (re.test(t)) subj.add(canon);
    }
    return subj;
  }

  for (let i = 1; i <= 6; i++) {
    const f = h.raw_fields[`filter_${i}`];
    const of = h.raw_fields[`ocr_filter_${i}`];
    if (f !== undefined && of !== undefined && String(f) !== String(of) && String(f).trim() !== "" && String(of).trim() !== "") {
      if (isFilterNormalizationDifference(String(f), String(of))) {
        anomalies.push(buildAnomaly({
          ...base,
          field: `raw_fields.filter_${i} vs ocr_filter_${i}`,
          category: "insufficient_evidence",
          priority: "low",
          historicValue: f,
          ref115Value: of,
          diff: `filter_${i}="${f}" vs ocr_filter_${i}="${of}"`,
          ruleTriggered: "parser normalized form vs OCR raw text: abbreviation / full-width-symbol normalization difference, not a confirmed OCR error",
          supportingEvidence: [`filter_${i}=${fmt(f)}`, `ocr_filter_${i}=${fmt(of)}`],
          contradictingEvidence: [],
          ocrRaw: of,
          structuredValue: f,
        }));
      } else {
        anomalies.push(buildAnomaly({
          ...base,
          field: `raw_fields.filter_${i} vs ocr_filter_${i}`,
          category: "ocr_suspected_error",
          priority: "medium",
          historicValue: f,
          ref115Value: of,
          diff: `filter_${i}="${f}" vs ocr_filter_${i}="${of}"`,
          ruleTriggered: "OCR raw text differs from normalized filter beyond normalization",
          supportingEvidence: [`filter_${i}=${fmt(f)}`, `ocr_filter_${i}=${fmt(of)}`],
          contradictingEvidence: [],
          ocrRaw: of,
          structuredValue: f,
        }));
      }
    }
  }

  // parse_failed indicator (coverage-level, emitted once per record if parse_failed context)
  // (coverage reported at report level; per-record field issues only)

  // Subject code present but unmappable
  for (const c of h.checks) {
    if (!isNullLike(c.subject) && normSubject(c.subject) === null) {
      anomalies.push(buildAnomaly({
        ...base,
        field: "checks.subject",
        category: "field_mapping_error",
        priority: "medium",
        historicValue: c.subject,
        ref115Value: null,
        diff: `unmappable subject code "${c.subject}"`,
        ruleTriggered: "subject code not in known mapping table",
        supportingEvidence: [`raw=${fmt(c.raw)}`],
        contradictingEvidence: [],
        ocrRaw: c.raw,
        structuredValue: c.subject,
      }));
    }
  }
}

/** ------------------------------------------------------------------ */
/* Anomaly builder                                                    */
/** ------------------------------------------------------------------ */

function anomalyId(params: {
  year: number; schoolCode: string; departmentCode: string; channel: string;
  field: string; category: AnomalyCategory; diff?: string | null; ruleTriggered?: string;
}): string {
  const payload = `${params.year}|${params.schoolCode}|${params.departmentCode}|${params.channel}|${params.field}|${params.category}|${params.diff ?? ""}|${params.ruleTriggered ?? ""}`;
  return `p75:${crypto.createHash("sha256").update(payload).digest("hex").slice(0,16)}`;
}

function buildAnomaly(params: {
  year: number; schoolCode: string; schoolName: string | null; departmentCode: string;
  departmentName: string | null; admissionChannel: string; variantIndex: number | null;
  field: string; category: AnomalyCategory; priority: AnomalyPriority;
  historicValue: any; ref115Value: any; diff: string | null; ruleTriggered: string;
  supportingEvidence: string[]; contradictingEvidence: string[];
  mappingBasis: string[]; matchConfidence: MatchConfidence; matchStatus: MatchStatus;
  ocrRaw: any; structuredValue: any; sourceFile: string; sourceUrl: string | null; sourceSha256: string | null;
}): Anomaly {
  const verificationStatus: VerificationStatus = params.category === "cross_year_rule_change"
    ? "needs_human_review"
    : params.category === "insufficient_evidence"
      ? "evidence_insufficient"
      : "unconfirmed";
  return {
    anomalyId: anomalyId({
      year: params.year,
      schoolCode: params.schoolCode,
      departmentCode: params.departmentCode,
      channel: params.admissionChannel,
      field: params.field,
      category: params.category,
      diff: params.diff,
      ruleTriggered: params.ruleTriggered,
    }),
    year: params.year,
    schoolCode: params.schoolCode,
    schoolName: params.schoolName,
    departmentCode: params.departmentCode,
    departmentName: params.departmentName,
    admissionChannel: params.admissionChannel,
    variantIndex: params.variantIndex,
    field: params.field,
    category: params.category,
    priority: params.priority,
    matchConfidence: params.matchConfidence,
    matchStatus: params.matchStatus,
    historicValue: params.historicValue,
    ref115Value: params.ref115Value,
    diff: params.diff,
    mappingBasis: params.mappingBasis,
    sourceFile: params.sourceFile,
    sourceUrl: params.sourceUrl,
    sourceSha256: params.sourceSha256,
    ocrRaw: params.ocrRaw,
    structuredValue: params.structuredValue,
    ruleTriggered: params.ruleTriggered,
    supportingEvidence: params.supportingEvidence,
    contradictingEvidence: params.contradictingEvidence,
    verificationStatus,
    needsHumanReview: params.category === "cross_year_rule_change" || params.category === "identity_mapping_issue" || params.priority === "high",
    reviewerNotes: null,
  };
}

function pushDiffAnomalies(
  params: {
    year: number; schoolCode: string; schoolName: string | null; departmentCode: string;
    departmentName: string | null; admissionChannel: string; variantIndex: number | null;
    mappingBasis: string[]; matchConfidence: MatchConfidence; matchStatus: MatchStatus;
    sourceFile: string; sourceUrl: string | null; sourceSha256: string | null;
  },
  diffs: { diff: string | null; category: AnomalyCategory; priority: AnomalyPriority; note: string }[],
  anomalies: Anomaly[],
  fieldPrefix: string,
): void {
  for (const d of diffs) {
    if (!d.diff) continue;
    anomalies.push(buildAnomaly({
      ...params,
      field: fieldPrefix,
      category: d.category,
      priority: d.priority,
      historicValue: params.year,
      ref115Value: 115,
      diff: d.diff,
      ruleTriggered: d.note,
      supportingEvidence: [d.diff],
      contradictingEvidence: [],
      ocrRaw: null,
      structuredValue: null,
    }));
  }
}

/** ------------------------------------------------------------------ */
/* Main analysis                                                      */
/** ------------------------------------------------------------------ */

export interface AnalyzeOptions {
  years?: number[];
  referenceYear?: number;
  outDir?: string;
}

export function runAnalysis(
  yearRules: Map<number, YearRules>,
  referenceYear: number,
): RuleDiffReport {
  const now = new Date().toISOString();

  if (!yearRules.has(referenceYear)) {
    throw new Error(`referenceYear ${referenceYear} is not present in yearRules`);
  }

  const ref = yearRules.get(referenceYear)!;

  const history = new Map<number, YearRules>();
  for (const y of yearRules.keys()) {
    if (y === referenceYear) continue;
    history.set(y, yearRules.get(y)!);
  }

  const matches = buildDepartmentMatches(ref, history);

  const anomalies: Anomaly[] = [];

  // Per matched pair: history vs reference field comparison
  for (const m of matches) {
    const basis = [...m.matchBasis];
    const conf = m.year115MatchConfidence;

    // Identity issues
    for (const issue of m.identityIssues) {
      anomalies.push(buildAnomaly({
        year: referenceYear,
        schoolCode: m.schoolCode,
        schoolName: m.year115?.school_name ?? null,
        departmentCode: m.departmentCode,
        departmentName: m.year115?.department_name ?? null,
        admissionChannel: m.channel,
        variantIndex: m.year115?.variant_index ?? null,
        field: "department_code",
        category: "identity_mapping_issue",
        priority: m.matchStatus === "identifier_conflict" ? "high" : "medium",
        historicValue: null,
        ref115Value: m.year115?.department_code ?? null,
        diff: issue,
        ruleTriggered: "cross-year identity reconciliation",
        supportingEvidence: basis,
        contradictingEvidence: [],
        mappingBasis: basis,
        matchConfidence: conf,
        matchStatus: m.matchStatus,
        ocrRaw: null,
        structuredValue: null,
        sourceFile: ref.filePath,
        sourceUrl: ref.source_url,
        sourceSha256: ref.fileSha256,
      }));
    }

    if (!m.year115) continue; // cannot compare without a reference

    // For each history year matched to this identity
    for (const [hyear, hrecs] of m.history) {
      for (const h of hrecs) {
        const hBasis = [...basis, `matched ${h.admission_year} record to 115 reference (${h.school_code}|${h.department_code}|${h.admission_channel})`];

        pushDiffAnomalies({
          year: hyear, schoolCode: h.school_code, schoolName: h.school_name, departmentCode: h.department_code,
          departmentName: h.department_name, admissionChannel: h.admission_channel, variantIndex: h.variant_index,
          mappingBasis: hBasis, matchConfidence: conf, matchStatus: m.matchStatus,
          sourceFile: h.filePath, sourceUrl: h.source_url, sourceSha256: h.fileSha256,
        }, compareQuota(h, m.year115!), anomalies, "quota");

        pushDiffAnomalies({
          year: hyear, schoolCode: h.school_code, schoolName: h.school_name, departmentCode: h.department_code,
          departmentName: h.department_name, admissionChannel: h.admission_channel, variantIndex: h.variant_index,
          mappingBasis: hBasis, matchConfidence: conf, matchStatus: m.matchStatus,
          sourceFile: h.filePath, sourceUrl: h.source_url, sourceSha256: h.fileSha256,
        }, compareSubjects(h, m.year115!), anomalies, "screening_subjects");

        pushDiffAnomalies({
          year: hyear, schoolCode: h.school_code, schoolName: h.school_name, departmentCode: h.department_code,
          departmentName: h.department_name, admissionChannel: h.admission_channel, variantIndex: h.variant_index,
          mappingBasis: hBasis, matchConfidence: conf, matchStatus: m.matchStatus,
          sourceFile: h.filePath, sourceUrl: h.source_url, sourceSha256: h.fileSha256,
        }, compareRates(h, m.year115!), anomalies, "screening_rates");

        pushDiffAnomalies({
          year: hyear, schoolCode: h.school_code, schoolName: h.school_name, departmentCode: h.department_code,
          departmentName: h.department_name, admissionChannel: h.admission_channel, variantIndex: h.variant_index,
          mappingBasis: hBasis, matchConfidence: conf, matchStatus: m.matchStatus,
          sourceFile: h.filePath, sourceUrl: h.source_url, sourceSha256: h.fileSha256,
        }, compareSequences(h, m.year115!, "over_quota"), anomalies, "over_quota_rules");

        pushDiffAnomalies({
          year: hyear, schoolCode: h.school_code, schoolName: h.school_name, departmentCode: h.department_code,
          departmentName: h.department_name, admissionChannel: h.admission_channel, variantIndex: h.variant_index,
          mappingBasis: hBasis, matchConfidence: conf, matchStatus: m.matchStatus,
          sourceFile: h.filePath, sourceUrl: h.source_url, sourceSha256: h.fileSha256,
        }, compareSequences(h, m.year115!, "tie_break"), anomalies, "tie_break_rules");

        pushDiffAnomalies({
          year: hyear, schoolCode: h.school_code, schoolName: h.school_name, departmentCode: h.department_code,
          departmentName: h.department_name, admissionChannel: h.admission_channel, variantIndex: h.variant_index,
          mappingBasis: hBasis, matchConfidence: conf, matchStatus: m.matchStatus,
          sourceFile: h.filePath, sourceUrl: h.source_url, sourceSha256: h.fileSha256,
        }, compareSequences(h, m.year115!, "second_stage"), anomalies, "second_stage_items");

        // History internal audit
        auditHistoryInternal(h, anomalies, hBasis);
      }
    }
  }

  // 115 internal quality audit (reference year itself is verified)
  for (const r of ref.records) {
    audit115Internal(r, anomalies, "high", "matched", [`115 reference record (${r.school_code}|${r.department_code}|${r.admission_channel})`]);
  }

  // History-only records with no 115 match -> insufficient evidence / identity
  const matchedKeySet = new Set(matches.filter((m) => m.matchStatus === "matched").map((m) => `${m.schoolCode}|${m.departmentCode}|${m.channel}`));
  for (const [yr, yrules] of history) {
    const idx = buildYearIndex(yrules.records);
    for (const [key, recs] of idx) {
      if (matchedKeySet.has(key)) continue;
      const [schoolCode, departmentCode, channel] = key.split("|") as [string, string, string];
      for (const r of recs) {
        anomalies.push(buildAnomaly({
          year: yr, schoolCode, schoolName: r.school_name, departmentCode, departmentName: r.department_name,
          admissionChannel: channel, variantIndex: r.variant_index,
          field: "department_code",
          category: "insufficient_evidence",
          priority: "low",
          historicValue: null,
          ref115Value: null,
          diff: `no 115 reference record for ${key}; cannot compare`,
          ruleTriggered: "no cross-year counterpart",
          supportingEvidence: [`history ${yr} record present; 115 reference absent`],
          contradictingEvidence: [],
          mappingBasis: [`${key} present in ${yr} only`],
          matchConfidence: "none",
          matchStatus: "no_match",
          ocrRaw: null,
          structuredValue: null,
          sourceFile: r.filePath,
          sourceUrl: r.source_url,
          sourceSha256: r.fileSha256,
        }));
      }
    }
  }

  // Summaries
  const summaryByCategory: Record<AnomalyCategory, number> = {
    source_mismatch: 0, ocr_suspected_error: 0, field_mapping_error: 0,
    missing_or_invalid_value: 0, cross_year_rule_change: 0,
    identity_mapping_issue: 0, internal_consistency_issue: 0, insufficient_evidence: 0,
  };
  const summaryByPriority: Record<AnomalyPriority, number> = { high: 0, medium: 0, low: 0 };
  const summaryByYear: Record<number, number> = {};
  for (const a of anomalies) {
    summaryByCategory[a.category] = (summaryByCategory[a.category] ?? 0) + 1;
    summaryByPriority[a.priority] = (summaryByPriority[a.priority] ?? 0) + 1;
    summaryByYear[a.year] = (summaryByYear[a.year] ?? 0) + 1;
  }

  const highPriority = anomalies.filter((a) => a.priority === "high");
  const ruleChanges = anomalies.filter((a) => a.category === "cross_year_rule_change");
  const ocrSuspected = anomalies.filter((a) => a.category === "ocr_suspected_error");
  const insufficient = anomalies.filter((a) => a.category === "insufficient_evidence");

  const recordsByYear: Record<number, number> = {};
  const coverage: Record<number, { total: number; withQuota: number; withChecks: number; withRates: number; withOverQuota: number; withTieBreak: number; withSecondStage: number; parseFailed: number }> = {};
  for (const y of yearRules.keys()) {
    const yrules = yearRules.get(y)!;
    recordsByYear[y] = yrules.records.length;
    const s = yrules.summary ?? {};
    coverage[y] = {
      total: yrules.records.length,
      withQuota: typeof s.with_quota === "number" ? s.with_quota : 0,
      withChecks: typeof s.with_checks === "number" ? s.with_checks : 0,
      withRates: typeof s.with_rates === "number" ? s.with_rates : 0,
      withOverQuota: typeof s.with_over_quota_rules === "number" ? s.with_over_quota_rules : 0,
      withTieBreak: typeof s.with_tie_break_rules === "number" ? s.with_tie_break_rules : 0,
      withSecondStage: typeof s.with_second_stage_items === "number" ? s.with_second_stage_items : 0,
      parseFailed: typeof s.parse_failed === "number" ? s.parse_failed : yrules.parse_failed,
    };
  }

  const matchedKeys = matches.filter((m) => m.matchStatus === "matched").length;
  const highConfidenceKeys = matches.filter((m) => m.year115MatchConfidence === "high").length;
  const ambiguousKeys = matches.filter((m) => m.matchStatus === "ambiguous_multiple").length;
  const noMatchKeys = matches.filter((m) => m.matchStatus === "no_match").length;
  const identifierConflictKeys = matches.filter((m) => m.matchStatus === "identifier_conflict").length;
  const notComparableKeys = matches.filter((m) => m.matchStatus === "not_comparable").length;
  const totalHistoryKeys = matchedKeys + noMatchKeys + identifierConflictKeys + ambiguousKeys + notComparableKeys;

  // totalHistoryRecords counts RAW history rows (111-114); the matched/noMatch/etc. counts above
  // count UNIQUE identity keys (school|department|channel). One key may span multiple yearly rows,
  // so these are different statistical units and must not be compared directly.
  const matching = {
    totalHistoryRecords: [...yearRules.keys()]
      .filter((y) => y !== referenceYear)
      .reduce((acc, y) => acc + (recordsByYear[y] ?? 0), 0),
    totalHistoryKeys,
    matchedKeys,
    highConfidenceKeys,
    ambiguousKeys,
    noMatchKeys,
    identifierConflictKeys,
    notComparableKeys,
  };

  const recommendations: string[] = [];
  if (summaryByCategory.insufficient_evidence > 0) {
    recommendations.push(`${summaryByCategory.insufficient_evidence} records are insufficient_evidence: 111-113 third_party sources mostly lack structured screening rules; this is a source-structure limitation, not a data error.`);
  }
  if (summaryByCategory.cross_year_rule_change > 0) {
    recommendations.push(`${summaryByCategory.cross_year_rule_change} cross_year_rule_change records reflect legitimate annual variation; confirm against official 115 source before treating as errors.`);
  }
  if (summaryByCategory.identity_mapping_issue > 0) {
    recommendations.push(`${summaryByCategory.identity_mapping_issue} identity_mapping_issue records require human confirmation (code reuse / ambiguous matching) before use as cross-year keys.`);
  }
  if (summaryByPriority.high > 0) {
    recommendations.push(`${summaryByPriority.high} high-priority anomalies warrant prioritized manual review.`);
  }
  recommendations.push("115 reference values must never be overwritten onto historical years.");
  recommendations.push("No admission results / labels are derived from this analysis; do not use for acceptance-rate modeling.");

  const anomalyRecords = anomalies.length;
  const uniqueAnomalyIds = new Set(anomalies.map((a) => a.anomalyId)).size;

  return {
    generatedAt: now,
    version: CROSS_YEAR_RULE_DIFF_VERSION,
    referenceYear,
    yearsAnalyzed: [...yearRules.keys()].sort(),
    recordsByYear,
    coverage: { byYear: coverage },
    matching,
    anomalies,
    summaryByCategory,
    summaryByPriority,
    summaryByYear,
    anomalyRecords,
    uniqueAnomalyIds,
    highPriorityAnomalies: highPriority,
    ruleChanges,
    ocrSuspected,
    insufficientEvidence: insufficient,
    recommendations,
  };
}

export function analyzeCrossYearRuleDiff(options: AnalyzeOptions = {}): RuleDiffReport {
  const years: number[] = options.years ?? [111, 112, 113, 114, 115];
  const referenceYear: number = options.referenceYear ?? 115;

  if (!years.includes(referenceYear)) {
    throw new Error(`referenceYear ${referenceYear} must be included in years`);
  }

  const yearRules = new Map<number, YearRules>();
  for (const y of years) {
    yearRules.set(y, loadRulesForYear(y));
  }

  return runAnalysis(yearRules, referenceYear);
}

/** ------------------------------------------------------------------ */
/* Reporting                                                          */
/** ------------------------------------------------------------------ */

export interface WriteJsonResult {
  jsonPath: string;
  anomaliesJsonPath: string;
  runId: string;
}

export function writeJsonReport(report: RuleDiffReport, outDir: string): WriteJsonResult {
  fs.mkdirSync(outDir, { recursive: true });
  const runId = crypto.createHash("sha256").update(JSON.stringify(report) + report.generatedAt).digest("hex").slice(0, 12);

  // Main report: lean (summary + high-priority + samples). Full traceable
  // anomaly list is written to a separate file to keep the main report small.
  const { anomalies: fullAnomalies, ...mainReport } = report;
  const light = (arr: Anomaly[]): Partial<Anomaly>[] =>
    arr.slice(0, 40).map((a) => ({
      anomalyId: a.anomalyId,
      year: a.year,
      schoolCode: a.schoolCode,
      departmentCode: a.departmentCode,
      field: a.field,
      category: a.category,
      priority: a.priority,
      diff: a.diff,
      verificationStatus: a.verificationStatus,
    }));
  const mainJson = {
    ...mainReport,
    anomalyCount: fullAnomalies.length,
    anomaliesFile: `p75-anomalies-${runId}.json`,
    highPriorityAnomalies: light(report.highPriorityAnomalies),
    ruleChanges: light(report.ruleChanges),
    ocrSuspected: light(report.ocrSuspected),
    insufficientEvidence: light(report.insufficientEvidence),
    note: "Full traceable anomaly list is in anomaliesFile; main report keeps summary + high-priority + samples (capped at 40 each).",
  };
  const jsonPath = path.join(outDir, `p75-cross-year-rule-diff-${runId}.json`);
  fs.writeFileSync(jsonPath, JSON.stringify(mainJson, null, 2) + "\n");

  const anomaliesJsonPath = path.join(outDir, `p75-anomalies-${runId}.json`);
  fs.writeFileSync(anomaliesJsonPath, JSON.stringify(fullAnomalies, null, 2) + "\n");

  return { jsonPath, anomaliesJsonPath, runId };
}

export function writeMarkdownReport(report: RuleDiffReport, outDir: string, anomaliesFile: string): string {
  fs.mkdirSync(outDir, { recursive: true });
  const runId = crypto.createHash("sha256").update(JSON.stringify(report) + report.generatedAt).digest("hex").slice(0, 12);
  const filePath = path.join(outDir, `p75-cross-year-rule-diff-${runId}.md`);

  const md: string[] = [];
  md.push("# P7.5 跨年度參照與歷史招生資料交叉稽核報告");
  md.push("");
  md.push(`產生時間：${report.generatedAt}`);
  md.push(`分析器版本：${report.version}`);
  md.push(`參照年度：${report.referenceYear}`);
  md.push(`研究性質：research_only，唯讀，不寫入正式資料表`);
  md.push("");
  md.push("## 1. 年度及來源資料覆蓋率");
  md.push("");
  md.push("| 年度 | 筆數 | 具名額 | 具檢定 | 具倍率 | 具超額篩選 | 具同分參酌 | 具二階項目 | 解析失敗 | 來源類型 |");
  md.push("|------|------|--------|--------|--------|------------|------------|------------|----------|----------|");
  for (const y of report.yearsAnalyzed) {
    const c = report.coverage.byYear[y];
    md.push(`| ${y} | ${c.total} | ${c.withQuota} | ${c.withChecks} | ${c.withRates} | ${c.withOverQuota} | ${c.withTieBreak} | ${c.withSecondStage} | ${c.parseFailed} | — |`);
  }
  md.push("");
  md.push("## 2. 校系配對狀況");
  md.push("");
  md.push("| 項目 | 數量 |");
  md.push("|------|------|");
  md.push(`| 歷史總列數 (111-114) | ${report.matching.totalHistoryRecords} |`);
  md.push(`| 歷史唯一識別鍵數 | ${report.matching.totalHistoryKeys} |`);
  md.push(`| 確定配對鍵 (matched keys) | ${report.matching.matchedKeys} |`);
  md.push(`| 高可信候選鍵 | ${report.matching.highConfidenceKeys} |`);
  md.push(`| 多重候選/歧義鍵 | ${report.matching.ambiguousKeys} |`);
  md.push(`| 找不到對應鍵 (no_match keys) | ${report.matching.noMatchKeys} |`);
  md.push(`| 識別碼衝突鍵 (identifier_conflict keys) | ${report.matching.identifierConflictKeys} |`);
  md.push(`| 無法直接比較鍵 | ${report.matching.notComparableKeys} |`);
  md.push("");
  md.push("> 說明：總列數為原始歷史資料列數；配對／無法配對／衝突等為「唯一識別鍵」（學校｜系所｜管道）數，一個鍵可能跨多個年度列，因此兩者為不同統計單位，不宜直接相減。");
  md.push("");
  md.push("## 3. 異常彙總（依類別）");
  md.push("");
  md.push("| 類別 | 數量 | 優先級高 |");
  md.push("|------|------|----------|");
  const cats: AnomalyCategory[] = [
    "source_mismatch","ocr_suspected_error","field_mapping_error","missing_or_invalid_value",
    "cross_year_rule_change","identity_mapping_issue","internal_consistency_issue","insufficient_evidence",
  ];
  for (const cat of cats) {
    const n = report.summaryByCategory[cat] ?? 0;
    const hi = report.anomalies.filter((a) => a.category === cat && a.priority === "high").length;
    md.push(`| ${cat} | ${n} | ${hi} |`);
  }
  md.push("");
  md.push("### 依優先級");
  md.push("");
  md.push("| 優先級 | 數量 |");
  md.push("|--------|------|");
  md.push(`| high | ${report.summaryByPriority.high} |`);
  md.push(`| medium | ${report.summaryByPriority.medium} |`);
  md.push(`| low | ${report.summaryByPriority.low} |`);
  md.push("");
  md.push("### 依年度");
  md.push("");
  md.push("| 年度 | 異常數 |");
  md.push("|------|--------|");
  for (const y of report.yearsAnalyzed) {
    md.push(`| ${y} | ${report.summaryByYear[y] ?? 0} |`);
  }
  md.push("");
  md.push("## 4. 高優先級異常明細");
  md.push("");
  if (report.highPriorityAnomalies.length === 0) {
    md.push("（無高優先級異常）");
  } else {
    md.push("| 異常 ID | 年度 | 學校 | 系所 | 欄位 | 類別 | 差異內容 | 驗證狀態 |");
    md.push("|---------|------|------|------|------|------|----------|----------|");
    for (const a of report.highPriorityAnomalies.slice(0, 60)) {
      md.push(`| ${a.anomalyId} | ${a.year} | ${a.schoolCode} | ${a.departmentCode} | ${a.field} | ${a.category} | ${a.diff ?? "—"} | ${a.verificationStatus} |`);
    }
    if (report.highPriorityAnomalies.length > 60) {
      md.push(`（... 共 ${report.highPriorityAnomalies.length} 筆，僅顯示前 60 筆）`);
    }
  }
  md.push("");
  md.push("## 5. 合理規則變更 vs 疑似 OCR 錯誤");
  md.push("");
  md.push(`| 類別 | 數量 | 說明 |`);
  md.push("|------|------|------|");
  md.push(`| cross_year_rule_change | ${report.ruleChanges.length} | 歷年招生規則變更（合理年度變動，非錯誤，待來源確認） |`);
  md.push(`| ocr_suspected_error | ${report.ocrSuspected.length} | 疑似 OCR 誤辨（需回查原始照片） |`);
  md.push("");
  md.push("## 6. 115 年參照資料自身品質問題");
  md.push("");
  const refCov = report.coverage.byYear[report.referenceYear];
  md.push(`| 項目 | 數量 |`);
  md.push("|------|------|");
  md.push(`| 115 參照總筆數 | ${refCov.total} |`);
  md.push(`| 115 internal_consistency_issue | ${report.summaryByCategory.internal_consistency_issue} |`);
  md.push(`| 115 source_mismatch | ${report.summaryByCategory.source_mismatch} |`);
  md.push(`| 115 missing_or_invalid_value | ${report.summaryByCategory.missing_or_invalid_value} |`);
  md.push("");
  md.push("## 7. 需要人工回查的原始照片清單");
  md.push("");
  const photoCandidates = report.ocrSuspected
    .filter((a) => a.ocrRaw !== null)
    .concat(report.anomalies.filter((a) => a.category === "source_mismatch" && a.ocrRaw !== null));
  if (photoCandidates.length === 0) {
    md.push("（無明確 OCR 原文可回查）");
  } else {
    md.push(`共 ${photoCandidates.length} 筆疑似 OCR/來源不一致，建議回查原始照片（詳見全異常清單 ${anomaliesFile}）：`);
    md.push("");
    md.push("| 異常 ID | 年度 | 學校 | 系所 | 欄位 | OCR 原文 | 結構化值 | 差異 |");
    md.push("|---------|------|------|------|------|----------|----------|------|");
    for (const a of photoCandidates.slice(0, 40)) {
      md.push(`| ${a.anomalyId} | ${a.year} | ${a.schoolCode} | ${a.departmentCode} | ${a.field} | ${fmt(a.ocrRaw)} | ${fmt(a.structuredValue)} | ${a.diff ?? "—"} |`);
    }
    if (photoCandidates.length > 40) {
      md.push(`（... 共 ${photoCandidates.length} 筆，僅顯示前 40 筆；完整清單見 ${anomaliesFile}）`);
    }
  }
  md.push("");
  md.push(`完整可追溯異常清單（含歷史年度原值、115 對照值、配對可信度、證據與驗證狀態）：${anomaliesFile}`);
  md.push("");
  md.push("## 8. 無法自動判定的原因");
  md.push("");
  md.push("- 111–113 第三方來源多為 parse_failed，結構化檢定/倍率欄位幾乎全空，屬來源結構限制而非錯誤。");
  md.push("- 114 年具備檢定/倍率，但無名額、超額篩選、同分參酌、二階項目，無法與 115 逐項比較。");
  md.push("- 代碼重編（同 6 碼代碼不同年度對應不同系名）需人工確認後才可作為跨年鍵。");
  md.push("");
  md.push("## 9. 後續資料修正與模型使用的限制");
  md.push("");
  md.push("- 115 年參照值不得覆寫到歷史年度。");
  md.push("- 與 115 不同的歷史紀錄不得一律判為錯誤。");
  md.push("- 篩選標準、倍率、名額與篩選結果非個別學生實際錄取標籤。");
  md.push("- 不得以招生規則差異直接訓練錄取機率模型；實際錄取結果需獨立驗證。");
  md.push("");
  md.push("## 10. 建議");
  md.push("");
  for (const rec of report.recommendations) {
    md.push(`- ${rec}`);
  }
  md.push("");
  md.push("## 政策聲明");
  md.push("");
  md.push("- NULL / 空字串 / \"--\" / 0 / \"*\" / 未知 / 解析失敗 為六種不同語義，不合併。");
  md.push("- 所有異常僅為稽核發現，需人工複核後方可採用。");
  md.push("- 正式資料未變更（read-only）。");

  fs.writeFileSync(filePath, md.join("\n") + "\n");
  return filePath;
}
