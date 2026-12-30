import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export type OcrReviewStatus = "pending" | "verified" | "rejected" | "unreadable" | "unresolved";
export type RiskLevel = "high" | "medium" | "low";

export interface OcrReviewDecision {
  candidateId: string;
  status: OcrReviewStatus;
  confirmedBy: string | null;
  confirmedAt: string | null;
  confirmedValues: Record<string, string | null> | null;
  notes: string | null;
  secondReviewBy: string | null;
  secondReviewAt: string | null;
  secondReviewStatus: OcrReviewStatus | null;
  secondReviewAgreed: boolean | null;
  sourceFile: string | null;
  sourceSha256: string | null;
  runId: string;
}

export interface OcrCandidate {
  candidateId: string;
  status: OcrReviewStatus;
  riskLevel: RiskLevel;
  riskScore: number;
  riskReasons: string[];
  academicYear: number;
  schoolCode: string;
  departmentCode: string | null;
  departmentName: string | null;
  programType: string | null;
  quota: string | null;
  eqFlag: string | null;
  needsReview: boolean;
  reviewReasons: string[];
  imagePath: string | null;
  sha256: string | null;
  sourceUrl: string | null;
  sourcePageUrl: string | null;
  parserVersion: string | null;
  researchOnly: boolean;
  decision: OcrReviewDecision | null;
  provenanceComplete: boolean;
  provenanceMissing: string[];
  // P12.1 OCR detail (research_only). Populated for batch-1 historical-image candidates.
  fieldName?: string | null;
  originalValue?: string | null;
  candidateValue?: string | null | (string | null)[];
  candidateValues?: Array<{ value: string | null; confidence: number | null; source: string | null; occurrences: number }>;
  anomalyStatus?: string | null;
  anomalyReasons?: string[];
  anomalyDescription?: string | null;
  confidence?: number | null;
  image?: string | null;
  rawImagePath?: string | null;
  rawImageSha256?: string | null;
  hasRealConflict?: boolean;
  _dupInfo?: { mergedFrom: number; duplicateRemoved: number } | null;
}

export interface ReviewQueueSummary {
  total: number;
  high: number;
  medium: number;
  low: number;
  byReason: Record<string, number>;
  byYear: Record<number, number>;
  byStatus: Record<OcrReviewStatus, number>;
}

const CANDIDATE_FILE = path.join(
  process.cwd(),
  "data",
  "research",
  "p610",
  "candidate-dataset-2026-10-26T14-43-40-213Z.jsonl",
);
const REVIEW_DIR = path.join(process.cwd(), "data", "research", "ocr-review");
const DECISIONS_FILE = path.join(REVIEW_DIR, "decisions.jsonl");
const INVENTORY_DIR = path.join(process.cwd(), "data", "research", "ocr-inventory");

export function sourceSha256Of(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

export function loadDecisions(): Map<string, OcrReviewDecision> {
  const map = new Map<string, OcrReviewDecision>();
  if (!fs.existsSync(DECISIONS_FILE)) return map;
  for (const line of fs.readFileSync(DECISIONS_FILE, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const d = JSON.parse(line) as OcrReviewDecision;
      map.set(d.candidateId, d);
    } catch {
      /* ignore malformed lines */
    }
  }
  return map;
}

export function saveDecision(decision: OcrReviewDecision): void {
  fs.mkdirSync(REVIEW_DIR, { recursive: true });
  fs.appendFileSync(DECISIONS_FILE, JSON.stringify(decision) + "\n");
}

export function candidateIdOf(rec: any): string {
  if (rec.identityKey) return rec.identityKey;
  return `${rec.academicYear ?? "?"}|${rec.schoolCode ?? "?"}|${rec.departmentCode ?? "?"}|${rec.programType ?? "?"}`;
}

/**
 * Check provenance completeness for a candidate record.
 * Returns whether all required provenance fields are present,
 * plus a list of missing fields.
 */
export function checkProvenance(rec: any): { complete: boolean; missing: string[] } {
  const missing: string[] = [];
  const prov = rec.provenance ?? {};
  if (!prov.sourceUrl) missing.push("provenance.sourceUrl");
  if (!prov.sourcePageUrl) missing.push("provenance.sourcePageUrl");
  if (!prov.sha256) missing.push("provenance.sha256");
  if (!prov.academicYear) missing.push("provenance.academicYear");
  if (!prov.schoolCode) missing.push("provenance.schoolCode");
  if (!prov.capturedAt) missing.push("provenance.capturedAt");
  if (!prov.parserVersion) missing.push("provenance.parserVersion");
  if (!rec.rowLocation?.imagePath) missing.push("rowLocation.imagePath");
  return { complete: missing.length === 0, missing };
}

/**
 * Compute risk level and risk reasons for a candidate.
 * Higher risk = should be reviewed by humans first.
 */
export function computeRisk(rec: any): { level: RiskLevel; score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  // Missing required fields
  const missingFields = rec.reviewReasons?.filter((r: string) =>
    r.includes("missing") || r.includes("missing-fields") || r.includes("gender-missing")
  ) ?? [];
  if (missingFields.length > 0) {
    score += 3 * missingFields.length;
    reasons.push(`missing-fields:${missingFields.length}`);
  }

  // Rule conflicts (eq unknown, etc.)
  const ruleConflicts = rec.reviewReasons?.filter((r: string) =>
    r.includes("eq-unknown") || r.includes("no-subject-rules") || r.includes("rule-conflict")
  ) ?? [];
  if (ruleConflicts.length > 0) {
    score += 4 * ruleConflicts.length;
    reasons.push(`rule-conflicts:${ruleConflicts.length}`);
  }

  // OCR structure mismatch - code unreliability
  const codeUnreliable = rec.reviewReasons?.some((r: string) =>
    r.includes("code-unreliable") || r.includes("code-missing") || r.includes("identity")
  ) ?? false;
  if (codeUnreliable) {
    score += 5;
    reasons.push("code-unreliable");
  }

  // Engine disagreement / structure mismatch
  const ocrMismatch = rec.reviewReasons?.some((r: string) =>
    r.includes("ocr-structure") || r.includes("structure-mismatch")
  ) ?? false;
  if (ocrMismatch) {
    score += 4;
    reasons.push("ocr-structure-mismatch");
  }

  // Implausible numeric values (eqFlag = "W" etc.)
  const eqFlag = rec.eqFlag;
  if (eqFlag && eqFlag !== "*" && eqFlag !== "--" && !/^\d+$/.test(eqFlag)) {
    score += 4;
    reasons.push(`implausible-eq:${eqFlag}`);
  }

  // Missing image path / photo
  if (!rec.rowLocation?.imagePath) {
    score += 3;
    reasons.push("missing-image-path");
  }

  // Low provenance completeness
  const prov = checkProvenance(rec);
  if (!prov.complete) {
    score += 2;
    reasons.push(`provenance-incomplete:${prov.missing.length}`);
  }

  // Determine level
  let level: RiskLevel = "low";
  if (score >= 8) level = "high";
  else if (score >= 4) level = "medium";

  return { level, score, reasons };
}

export function loadCandidates(filters: {
  year?: number;
  schoolCode?: string;
  status?: OcrReviewStatus;
  riskLevel?: RiskLevel;
  needsReview?: boolean;
  page: number;
  limit: number;
}): { candidates: OcrCandidate[]; total: number; page: number; limit: number } {
  const decisions = loadDecisions();
  let recs: any[] = [];
  if (fs.existsSync(CANDIDATE_FILE)) {
    recs = fs
      .readFileSync(CANDIDATE_FILE, "utf8")
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map((l) => {
        try { return JSON.parse(l); } catch { return null; } 
      })
      .filter((r) => r !== null);
  }

  const sourceSha256 = fs.existsSync(CANDIDATE_FILE) ? sourceSha256Of(CANDIDATE_FILE) : null;

  let filtered = recs.filter((rec) => {
    if (filters.year !== undefined && rec.academicYear !== filters.year) return false;
    if (filters.schoolCode && rec.schoolCode !== filters.schoolCode) return false;
    if (filters.needsReview !== undefined && rec.needsReview !== filters.needsReview) return false;
    return true;
  });

  // Apply risk level filter
  if (filters.riskLevel) {
    filtered = filtered.filter((rec) => {
      const { level } = computeRisk(rec);
      return level === filters.riskLevel;
    });
  }

  const total = filtered.length;
  const start = (filters.page - 1) * filters.limit;
  const pageRecs = filtered.slice(start, start + filters.limit);

  const candidates: OcrCandidate[] = pageRecs.map((rec) => {
    const cid = candidateIdOf(rec);
    const decision = decisions.get(cid) ?? null;
    // Effective status: decision overrides needsReview
    let status: OcrReviewStatus = "pending";
    if (decision) status = decision.status;
    else if (rec.needsReview === false) status = "verified";

    const risk = computeRisk(rec);
    const prov = checkProvenance(rec);

    return {
      candidateId: cid,
      academicYear: rec.academicYear,
      schoolCode: rec.schoolCode,
      departmentCode: rec.departmentCode,
      departmentName: rec.departmentName,
      programType: rec.programType,
      quota: rec.quota,
      eqFlag: rec.eqFlag,
      needsReview: rec.needsReview,
      reviewReasons: rec.reviewReasons ?? [],
      imagePath: rec.rowLocation?.imagePath ?? null,
      sha256: rec.provenance?.sha256 ?? null,
      sourceUrl: rec.provenance?.sourceUrl ?? null,
      sourcePageUrl: rec.provenance?.sourcePageUrl ?? null,
      parserVersion: rec.parserVersion ?? null,
      researchOnly: rec.research_only ?? true,
      decision,
      status,
      riskLevel: risk.level,
      riskScore: risk.score,
      riskReasons: risk.reasons,
      provenanceComplete: prov.complete,
      provenanceMissing: prov.missing,
      // P12.1 OCR detail (research_only). Populated for batch-1 historical-image candidates.
      fieldName: rec.fieldName ?? null,
      originalValue: rec.originalValue ?? null,
      candidateValue: rec.candidateValue ?? null,
      candidateValues: rec.candidateValues ?? null,
      anomalyStatus: rec.anomalyStatus ?? null,
      anomalyReasons: rec.anomalyReasons ?? [],
      anomalyDescription: rec.anomalyDescription ?? null,
      confidence: rec.confidence ?? null,
      image: rec.image ?? null,
      rawImagePath: rec.rawImagePath ?? rec.rowLocation?.imagePath ?? null,
      rawImageSha256: rec.rawImageSha256 ?? rec.provenance?.sha256 ?? null,
      hasRealConflict: rec.hasRealConflict ?? null,
      _dupInfo: rec._dupInfo ?? null,
    };
  });

  return { candidates, total, page: filters.page, limit: filters.limit };
}

export function countByStatus(): Record<OcrReviewStatus, number> {
  const out: Record<OcrReviewStatus, number> = {
    pending: 0, verified: 0, rejected: 0, unreadable: 0, unresolved: 0,
  };
  const decisions = loadDecisions();
  for (const d of decisions.values()) out[d.status] = (out[d.status] ?? 0) + 1;
  return out;
}

export function countByRiskLevel(): Record<RiskLevel, number> {
  const out: Record<RiskLevel, number> = { high: 0, medium: 0, low: 0 };
  if (!fs.existsSync(CANDIDATE_FILE)) return out;
  const recs = fs
    .readFileSync(CANDIDATE_FILE, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter((r) => r !== null);
  for (const rec of recs) {
    const { level } = computeRisk(rec);
    out[level] = (out[level] ?? 0) + 1;
  }
  return out;
}

export function getReviewQueueSummary(): ReviewQueueSummary {
  const decisions = loadDecisions();
  const recs: any[] = [];
  if (fs.existsSync(CANDIDATE_FILE)) {
    const all = fs
      .readFileSync(CANDIDATE_FILE, "utf8")
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } })
      .filter((r) => r !== null);
    recs.push(...all);
  }

  let high = 0, medium = 0, low = 0;
  const byReason: Record<string, number> = {};
  const byYear: Record<number, number> = {};
  const byStatus: Record<OcrReviewStatus, number> = {
    pending: 0, verified: 0, rejected: 0, unreadable: 0, unresolved: 0,
  };

  for (const rec of recs) {
    const cid = candidateIdOf(rec);
    const decision = decisions.get(cid);
    const status = decision?.status ?? "pending";
    byStatus[status] = (byStatus[status] ?? 0) + 1;

    const year = rec.academicYear;
    byYear[year] = (byYear[year] ?? 0) + 1;

    const risk = computeRisk(rec);
    if (risk.level === "high") high++;
    else if (risk.level === "medium") medium++;
    else low++;

    for (const r of risk.reasons) {
      const key = r.split(":")[0];
      byReason[key] = (byReason[key] ?? 0) + 1;
    }
  }

  return {
    total: recs.length,
    high, medium, low,
    byReason,
    byYear,
    byStatus,
  };
}

export const RUN_ID = `ocr-review-${new Date().toISOString().replace(/[:.]/g, "-")}`;

export function ensureInventoryDir(): string {
  fs.mkdirSync(INVENTORY_DIR, { recursive: true });
  return INVENTORY_DIR;
}
