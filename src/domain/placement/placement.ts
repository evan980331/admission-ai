// Integrated by longterm lane A from longterm/modules/05-placement/placement.ts.
// Logic unchanged except import paths aligned to repo layout (@/* -> src/*).
/**
 * Stage 5 — 落點分析 (placement), explicitly NOT a probability.
 *
 * What it does: compares a student's GSAT levels against each historical
 * year's published 篩選標準 (sieve steps) for one department, year by year,
 * and summarises the margins descriptively.
 * What it never does: emit a probability, a percentage chance, or a
 * recommendation. `probability` is structurally null. Whether the student
 * would pass this year's screening depends on this year's applicant pool,
 * quota and rules — none of which historical margins determine.
 *
 * Insufficient data returns { placement: null, reason } — never a band
 * invented from zero usable years, and missing scores stay null (not 0).
 */
import { isUsableStandard, type HistoricalSieveStandard, type SieveStep } from "@/domain/algorithm-ready/contracts";
import { validateScores, type GsatScores, type SubjectKey } from "@/domain/shared/subjects";

export interface StepComparison {
  step: SieveStep;
  /** student value minus historical minimum; null = cannot compare. */
  margin: number | null;
  verdict: "above" | "at" | "below" | "unknown";
  reason: string | null;
}

export interface YearComparison {
  academicYear: number;
  /** >1 = same-year instrument subgroups; excluded from median (repairA). */
  subgroupCountSameYear: number;
  steps: StepComparison[];
  /** Minimum margin across comparable steps (the binding step); null if none comparable. */
  bindingMargin: number | null;
  verdict: "above-all-steps" | "below-some-step" | "unknown";
}

export type PlacementBand = "歷年標準之上" | "歷年標準附近" | "歷年標準之下";

export interface PlacementSummary {
  kind: "placement-non-probability";
  probability: null;
  disclaimer: string;
  band: PlacementBand;
  years: YearComparison[];
  yearsCompared: number;
  yearsAbove: number;
  yearsBelow: number;
  yearsUnknown: number;
  /** Median of per-year binding margins; descriptive statistic, not a chance. */
  medianBindingMargin: number;
  excludedYears: Array<{ academicYear: number; reason: string }>;
}

export type PlacementResult =
  | { placement: PlacementSummary; reason: null }
  | { placement: null; reason: string };

const DISCLAIMER =
  "落點分析僅將個人級分與歷年公布篩選標準逐年比對，屬描述性參考；" +
  "非錄取機率、非通過保證、非志願推薦。當年度是否通過篩選取決於當年度考生群、名額與規則。";

function compareStep(step: SieveStep, scores: GsatScores): StepComparison {
  if (step.kind === "none") return { step, margin: null, verdict: "unknown", reason: "該位置未公布篩選標準" };
  if (step.kind === "unparsed") return { step, margin: null, verdict: "unknown", reason: `篩選標準無法解析（${step.raw}），不猜測判讀` };
  if (step.kind === "single") {
    const level = scores[step.subject];
    if (level === null) return { step, margin: null, verdict: "unknown", reason: "學生該科級分缺漏（null，非 0）" };
    const margin = level - step.minLevel;
    return { step, margin, verdict: margin > 0 ? "above" : margin === 0 ? "at" : "below", reason: null };
  }
  // combo
  const missing = step.subjects.filter((s: SubjectKey) => scores[s] === null);
  if (missing.length > 0) return { step, margin: null, verdict: "unknown", reason: "組合科目中有級分缺漏（null，非 0）" };
  const total = step.subjects.reduce((n, s) => n + (scores[s] as number), 0);
  const margin = total - step.minTotal;
  return { step, margin, verdict: margin > 0 ? "above" : margin === 0 ? "at" : "below", reason: null };
}

function median(xs: number[]): number {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Band rule (transparent, descriptive): based on the median binding margin
 * across comparable years. >= +1 歷年標準之上; <= -1 歷年標準之下; else 附近.
 * This is a label for the historical comparison only.
 */
export function analysePlacement(
  scores: GsatScores,
  history: HistoricalSieveStandard[],
): PlacementResult {
  const scoreErrors = validateScores(scores).filter((i) => i.level === "error");
  if (scoreErrors.length > 0) {
    return { placement: null, reason: `學生級分不合法：${scoreErrors.map((e) => e.message).join("；")}` };
  }
  const excludedYears: PlacementSummary["excludedYears"] = [];
  const years: YearComparison[] = [];

  for (const row of [...history].sort((a, b) => a.academicYear - b.academicYear)) {
    if (!isUsableStandard(row)) {
      excludedYears.push({ academicYear: row.academicYear, reason: `資料不可用（review_status=${row.reviewStatus} 或欄位不合法），不納入比對` });
      continue;
    }
    const steps = row.sieveSteps.filter((s) => s.kind !== "none").map((s) => compareStep(s, scores));
    if (steps.length === 0) {
      excludedYears.push({ academicYear: row.academicYear, reason: "該年度未公布篩選標準步驟" });
      continue;
    }
    const margins = steps.map((s) => s.margin).filter((m): m is number => m !== null);
    const bindingMargin = margins.length > 0 ? Math.min(...margins) : null;
    const verdict: YearComparison["verdict"] =
      steps.some((s) => s.verdict === "below") ? "below-some-step"
      : steps.every((s) => s.verdict === "above" || s.verdict === "at") ? "above-all-steps"
      : "unknown";
    years.push({
      academicYear: row.academicYear,
      subgroupCountSameYear: row.subgroupCountSameYear ?? 1,
      steps, bindingMargin, verdict,
    });
  }

  const comparable = years.filter((y) => y.bindingMargin !== null && y.verdict !== "unknown");
  // repairA subgroup fix: same-year multi-rows are instrument subgroups
  // sharing one dept_code (67 groups/1,016 rows in DB), not separate years.
  // A year with >1 comparable subgroup row (or subgroupCountSameYear > 1)
  // is ambiguous — which subgroup applies is unknown — so it is excluded
  // from the median and yearsCompared counts distinct years only. Rows are
  // never deleted and still appear in `years` for audit.
  const comparableByYear = new Map<number, YearComparison[]>();
  for (const y of comparable) {
    const arr = comparableByYear.get(y.academicYear) ?? [];
    arr.push(y);
    comparableByYear.set(y.academicYear, arr);
  }
  const medianYears: YearComparison[] = [];
  for (const [year, rows] of [...comparableByYear.entries()].sort((a, b) => a[0] - b[0])) {
    if (rows.length > 1 || rows[0].subgroupCountSameYear > 1) {
      excludedYears.push({
        academicYear: year,
        reason: `同年多子組（${Math.max(rows.length, rows[0].subgroupCountSameYear)} 組共用校系代碼，術科樂器子組），無法判定適用子組，不納入 median/yearsCompared`,
      });
    } else {
      medianYears.push(rows[0]);
    }
  }
  if (medianYears.length === 0) {
    const why = history.length === 0
      ? "無歷史篩選標準資料"
      : comparable.length > 0
        ? "可比對年度皆為同年多子組，無法判定適用子組"
        : "所有年度皆無法比對（資料不可用、標準無法解析或學生級分缺漏）";
    return { placement: null, reason: `資料不足：${why}；不產出落點結論` };
  }
  const medianBindingMargin = median(medianYears.map((y) => y.bindingMargin as number));
  const band: PlacementBand =
    medianBindingMargin >= 1 ? "歷年標準之上" : medianBindingMargin <= -1 ? "歷年標準之下" : "歷年標準附近";

  return {
    reason: null,
    placement: {
      kind: "placement-non-probability",
      probability: null,
      disclaimer: DISCLAIMER,
      band,
      years,
      yearsCompared: medianYears.length,
      yearsAbove: medianYears.filter((y) => y.verdict === "above-all-steps").length,
      yearsBelow: medianYears.filter((y) => y.verdict === "below-some-step").length,
      yearsUnknown: new Set(years.map((y) => y.academicYear)).size - medianYears.length,
      medianBindingMargin,
      excludedYears,
    },
  };
}
