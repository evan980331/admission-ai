import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export type OcrReviewStatus = "pending" | "verified" | "rejected" | "unreadable" | "unresolved";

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

export function loadCandidates(filters: {
  year?: number;
  schoolCode?: string;
  status?: OcrReviewStatus;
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

export const RUN_ID = `ocr-review-${new Date().toISOString().replace(/[:.]/g, "-")}`;
