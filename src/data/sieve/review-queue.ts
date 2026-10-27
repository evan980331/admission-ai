/**
 * P6.11 複核佇列風險排序 (research_only, pure functions, no I/O).
 *
 * 風險分數僅用於排序，不得誤稱為資料正確機率。
 */

export const REVIEW_QUEUE_VERSION = "p611-review-queue-v0.1.0";

export interface ReviewSignal {
  missingRequiredFields: number;
  ruleConflicts: number;
  ocrStructureMismatch: boolean;
  codeUnreliable: boolean;
  engineDisagreement: boolean;
  implausibleNumeric: boolean;
  lowImageQuality: boolean;
  historyContradiction: boolean;
  candidateValue: string | null;
}

export interface ReviewQueueEntry {
  id: string;
  year: number;
  schoolCode: string;
  departmentCode: string | null;
  imagePath: string;
  ocrText: string | null;
  candidateValue: string | null;
  fieldsToVerify: string[];
  evidenceSource: string;
  reason: string;
  riskScore: number;
  riskReasons: string[];
}

export function scoreReviewEntry(entry: Omit<ReviewQueueEntry, "riskScore" | "riskReasons"> & { signals: ReviewSignal }): {
  riskScore: number;
  riskReasons: string[];
} {
  const reasons: string[] = [];
  let score = 0;
  const s = entry.signals;
  if (s.missingRequiredFields > 0) { score += 3 * s.missingRequiredFields; reasons.push(`missing-fields:${s.missingRequiredFields}`); }
  if (s.ruleConflicts > 0) { score += 4 * s.ruleConflicts; reasons.push(`rule-conflicts:${s.ruleConflicts}`); }
  if (s.ocrStructureMismatch) { score += 4; reasons.push("ocr-structure-mismatch"); }
  if (s.codeUnreliable) { score += 5; reasons.push("code-unreliable"); }
  if (s.engineDisagreement) { score += 3; reasons.push("engine-disagreement"); }
  if (s.implausibleNumeric) { score += 3; reasons.push("implausible-numeric"); }
  if (s.lowImageQuality) { score += 2; reasons.push("low-image-quality"); }
  if (s.historyContradiction) { score += 4; reasons.push("history-contradiction"); }
  return { riskScore: score, riskReasons: reasons };
}

export function buildReviewEntry(
  base: Omit<ReviewQueueEntry, "riskScore" | "riskReasons">,
  signals: ReviewSignal,
): ReviewQueueEntry {
  const { riskScore, riskReasons } = scoreReviewEntry({ ...base, signals });
  return { ...base, riskScore, riskReasons };
}

export function sortReviewQueue(entries: ReviewQueueEntry[]): ReviewQueueEntry[] {
  return [...entries].sort((a, b) => {
    if (b.riskScore !== a.riskScore) return b.riskScore - a.riskScore;
    if (a.year !== b.year) return a.year - b.year;
    return (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
}

export function summarizeReviewQueue(entries: ReviewQueueEntry[]): {
  total: number;
  high: number;
  medium: number;
  low: number;
  byReason: Record<string, number>;
} {
  const byReason: Record<string, number> = {};
  let high = 0, medium = 0, low = 0;
  for (const e of entries) {
    if (e.riskScore >= 8) high++;
    else if (e.riskScore >= 4) medium++;
    else low++;
    for (const r of e.riskReasons) byReason[r.split(":")[0]!] = (byReason[r.split(":")[0]!] ?? 0) + 1;
  }
  return { total: entries.length, high, medium, low, byReason };
}
