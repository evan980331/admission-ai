// Integrated by longterm lane A from longterm/modules/04-algorithm-ready/contracts.ts.
// Logic unchanged except import paths aligned to repo layout (@/* -> src/*).
/**
 * Stage 4 — algorithm-ready data contracts.
 *
 * Purpose: one typed, validated boundary between DB rows (department_admissions
 * + screening_subject_rules for 115/116; sieve_standard_ocr for 111-114) and
 * every downstream module (eligibility, placement, suitability...). Modules
 * consume these contracts, never raw rows, so null semantics and provenance
 * are enforced once, here.
 *
 * Semantics that must survive the boundary:
 * - "--" in source = explicitly not applicable; null = missing/unrecognised.
 *   The two are different and are kept different (see parseSieveStep).
 * - multiplier （篩選倍率） is a candidate-ratio, NOT a score weight.
 * - review_status flagged/rejected OCR rows are not usable evidence.
 * - dept_name_ocr is cross-check only; formal names come from same-year
 *   official inventory (115 backfill into historical years is known-wrong).
 *
 * OCR GRADED LIFT 2026-12-31 (repairC + residual lane3, supersedes the
 * repairA ban): chk/mul/tiebreak re-verified full-table (5,198 + 207
 * cells fixed; acceptance residual <5%) and unmasked in
 * v_sieve_ocr_guarded. Remaining rules:
 *   - "--" = explicitly none; null = missing/unverified, never read
 *     null as "no requirement";
 *   - sieve_1..6 carry residual risk (5,612 cells unverified, est.
 *     60-100 bad reads): disclose, never sole hard-screening basis;
 *   - dept_name_ocr / instrument text must NOT be used as formal names
 *     (dept_name_ref is the 115 name, not historical);
 *   - reviewStatus accepted/pending does NOT certify per-cell values.
 * Placement compares sieve steps descriptively with the warning
 * surfaced (services.ts), never as probability.
 */
import {
  SUBJECT_KEYS, SUBJECT_LABEL_TO_KEY, validateCodes,
  type GsatScores, type SubjectKey, type ValidationIssue,
} from "@/domain/shared/subjects";

export type { GsatScores, SubjectKey, ValidationIssue };

export const FIVE_STANDARDS = ["頂標", "前標", "均標", "底標", "後標"] as const;

/**
 * OCR graded lift 2026-12-31 (repairC + residual lane3): chk/mul/tiebreak
 * re-verified (5,198 + 207 cells fixed; acceptance residual <5%:
 * repairC 0/138 rows, lane3 sieve 2/114 cells) and usable via
 * v_sieve_ocr_guarded. sieve cells remain usable-with-risk: 5,612 cells
 * unverified (est. 60-100 bad reads) -- disclose, never sole basis for
 * hard screening. dept_name_ocr stays banned as formal name.
 * review_status accepted/pending is queue state, not certification.
 * Consumers must surface this, not silently proceed.
 */
export const OCR_GRADED_USE_20261231 = {
  status: "graded_lift_chk_mul_tiebreak_reverified_sieve_residual_risk",
  scope: "sieve_standard_ocr chk/mul/tiebreak_star usable; sieve residual risk; dept_name_ocr banned as formal name",
  rule: "chk/mul/tiebreak 可用（-- = 明確無、null = 缺漏不得解讀為無要求）；sieve 揭露殘餘風險；dept_name_ocr 不得作正式系名。",
} as const;
/** @deprecated superseded by OCR_GRADED_USE_20261231; kept for import compat. */
export const OCR_USE_BAN_20261231 = OCR_GRADED_USE_20261231;
export type FiveStandard = (typeof FIVE_STANDARDS)[number];

/** One screening_subject_rules row, normalised. requirement null = missing. */
export interface ScreeningRule {
  subject: SubjectKey | "listening" | "tech";
  requirement: FiveStandard | string | null; // listening grade text kept verbatim
  multiplier: number | null; // candidate ratio, never a weight; null = missing
  position: number | null;
  applicability: "active" | "not_applicable" | "unknown";
}

/** A parsed 篩選標準 step (sieve_1..sieve_6 in sieve_standard_ocr). */
export type SieveStep =
  | { kind: "none" } // "--" / empty: no step published at this position
  | { kind: "single"; subject: SubjectKey; minLevel: number; raw: string }
  | { kind: "combo"; subjects: SubjectKey[]; minTotal: number; raw: string }
  | { kind: "unparsed"; raw: string }; // kept verbatim, never guessed

const COMBO_SEP = /[+＋、]/;

/**
 * Parse one sieve cell. Observed formats: "國文15", "數學A12", "--",
 * combos like "國文+英文28" and the parenthesised "(國文+英文)28" (the
 * dominant combo shape in sieve_standard_ocr: 2,088 of 15,584 non-"--"
 * cells, verified read-only against Neon 2026-12-31) / "國英數A" style is
 * NOT assumed — a combo must carry full subject labels joined by +/＋/、
 * and a trailing total, otherwise it is returned unparsed for human review
 * rather than interpreted.
 */
export function parseSieveStep(text: string | null): SieveStep {
  if (text === null) return { kind: "none" };
  const raw = text.trim();
  if (raw === "" || raw === "--" || raw === "—") return { kind: "none" };

  const single = matchSubjectPrefix(raw);
  if (single) {
    const rest = raw.slice(single.label.length).trim();
    if (/^\d{1,2}$/.test(rest)) {
      return { kind: "single", subject: single.key, minLevel: Number(rest), raw };
    }
  }
  // Combo: labels joined by separators, trailing integer total; the label
  // group may be wrapped in parentheses, "(國文+英文)28".
  const m = raw.match(/^(?:\((.+?)\)|(.+?))(\d{1,3})$/);
  if (m) m[1] = m[1] ?? m[2];
  if (m && COMBO_SEP.test(m[1])) {
    const parts = m[1].split(COMBO_SEP).map((p) => p.trim()).filter(Boolean);
    const subjects: SubjectKey[] = [];
    for (const part of parts) {
      const hit = SUBJECT_LABEL_TO_KEY.find(([label]) => label === part);
      if (!hit) return { kind: "unparsed", raw };
      subjects.push(hit[1]);
    }
    if (subjects.length >= 2) return { kind: "combo", subjects, minTotal: Number(m[3]), raw };
  }
  return { kind: "unparsed", raw };
}

function matchSubjectPrefix(text: string): { label: string; key: SubjectKey } | null {
  for (const [label, key] of SUBJECT_LABEL_TO_KEY) {
    if (text.startsWith(label)) return { label, key };
  }
  return null;
}

export type ReviewStatus = "accepted" | "pending" | "flagged" | "rejected";
export type BlockCategory = "general" | "hope" | "youth_savings" | "apcs" | "other" | "unknown";

/** One historical department-year screening standard (111-114 OCR shape). */
export interface HistoricalSieveStandard {
  academicYear: number;
  schoolCode: string;
  deptCode: string | null; // null = unrecognised in OCR, never inferred here
  gender: string; // 無/男/女/unknown verbatim
  blockCategory: BlockCategory;
  quota: number | null;
  checks: Partial<Record<SubjectKey, FiveStandard | null>>;
  multipliers: Partial<Record<SubjectKey, number | null>>;
  sieveSteps: SieveStep[]; // position order, "none" steps removed by caller or kept
  reviewStatus: ReviewStatus;
  /** repairA subgroup key: same dept/year/block/gender multi-rows are
   *  instrument subgroups sharing one code, not duplicate years. */
  subgroupKey?: string;
  subgroupCountSameYear?: number;
  provenance: { sourceFile: string; parserVersion: string };
}

/** Rows downstream modules may use as evidence. flagged/rejected never qualify. */
export function isUsableStandard(row: HistoricalSieveStandard): boolean {
  return (row.reviewStatus === "accepted" || row.reviewStatus === "pending")
    && row.deptCode !== null
    && validateHistoricalStandard(row).every((i) => i.level !== "error");
}

export function validateHistoricalStandard(row: HistoricalSieveStandard): ValidationIssue[] {
  const issues: ValidationIssue[] = [...validateCodes(row.schoolCode, row.deptCode)];
  if (!Number.isInteger(row.academicYear) || row.academicYear < 100 || row.academicYear > 200) {
    issues.push({ field: "academicYear", level: "error", message: `學年度不合理：${row.academicYear}` });
  }
  if (row.quota !== null && (!Number.isInteger(row.quota) || row.quota <= 0 || row.quota > 10000)) {
    issues.push({ field: "quota", level: "warning", message: `招生名額疑似 OCR 誤讀：${row.quota}（保留原值、標記待審，不修正）` });
  }
  for (const key of SUBJECT_KEYS) {
    const mul = row.multipliers[key];
    if (mul !== null && mul !== undefined && (!(mul > 0) || mul > 30)) {
      issues.push({ field: `multipliers.${key}`, level: "warning", message: `篩選倍率疑似誤讀：${mul}` });
    }
    const chk = row.checks[key];
    if (chk !== null && chk !== undefined && !(FIVE_STANDARDS as readonly string[]).includes(chk)) {
      issues.push({ field: `checks.${key}`, level: "error", message: `檢定標準非五標：${chk}` });
    }
  }
  row.sieveSteps.forEach((step, i) => {
    if (step.kind === "single" && (step.minLevel < 0 || step.minLevel > 15)) {
      issues.push({ field: `sieveSteps[${i}]`, level: "error", message: `篩選級分超出 0-15：${step.raw}` });
    }
    if (step.kind === "combo" && step.minTotal > 15 * step.subjects.length) {
      issues.push({ field: `sieveSteps[${i}]`, level: "error", message: `組合篩選總級分超出上限：${step.raw}` });
    }
    if (step.kind === "unparsed") {
      issues.push({ field: `sieveSteps[${i}]`, level: "warning", message: `篩選標準無法解析，保留原文待人工判讀：${step.raw}` });
    }
  });
  if (row.reviewStatus === "flagged" || row.reviewStatus === "rejected") {
    issues.push({ field: "reviewStatus", level: "warning", message: `review_status=${row.reviewStatus}，不得作為演算法證據` });
  }
  return issues;
}

/**
 * Eligibility input contract — deliberately the same shape the repo engine
 * (src/domain/eligibility/engine.ts AdmissionRulesInput) consumes, validated
 * at this boundary so the engine never sees malformed rules. This module
 * does not re-implement eligibility judgment.
 */
export interface EligibilityContractInput {
  academicYear: number;
  schoolCode: string;
  departmentCode: string;
  qualityStatus: "READY" | "PARTIAL" | "QUARANTINE" | null;
  rules: ScreeningRule[];
  hasApcsRequirement: boolean;
  hasTechScreening: boolean;
}

export function validateEligibilityInput(input: EligibilityContractInput): ValidationIssue[] {
  const issues: ValidationIssue[] = [...validateCodes(input.schoolCode, input.departmentCode)];
  if (input.qualityStatus === "QUARANTINE") {
    issues.push({ field: "qualityStatus", level: "error", message: "QUARANTINE 列不得進入 eligibility 判定" });
  }
  if (input.qualityStatus === null) {
    issues.push({ field: "qualityStatus", level: "warning", message: "quality_status 為 null（未評級），判定結果須標示資料未評級" });
  }
  const seen = new Set<string>();
  for (const rule of input.rules) {
    if (seen.has(rule.subject)) {
      issues.push({ field: `rules.${rule.subject}`, level: "error", message: `科目規則重複：${rule.subject}` });
    }
    seen.add(rule.subject);
    if (rule.multiplier !== null && !(rule.multiplier > 0)) {
      issues.push({ field: `rules.${rule.subject}.multiplier`, level: "error", message: "篩選倍率須為正數或 null" });
    }
    if (rule.applicability === "active" && rule.requirement === null && rule.multiplier === null) {
      issues.push({ field: `rules.${rule.subject}`, level: "warning", message: "active 規則同時缺檢定與倍率，疑似明細未採集（PARTIAL）" });
    }
  }
  return issues;
}
