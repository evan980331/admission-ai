/**
 * P7.7 Human Review Store for cross-year rule audit anomalies.
 *
 * File-backed, append-only history store for human review of P7.5/P7.6
 * anomaly findings. Reads P7.5 anomaly output; writes ONLY under the
 * review store dir. Never touches formal DB (no database client imports).
 * Never modifies formal admission tables, school mapping, or historical
 * rules. All review decisions are advisory (modification suggestions)
 * and require separate approval before any formal data change.
 *
 * Store file: data/research/p77/review-decisions.json
 *
 * Status lifecycle:
 *   pending           → in_review           (start_review)
 *   in_review         → confirmed_issue     (confirm_issue, evidence supports problem)
 *   in_review         → confirmed_valid     (confirm_valid, evidence shows data is sound)
 *   in_review         → needs_more_evidence (needs_evidence, source insufficient)
 *   in_review         → unresolvable        (needs_evidence, cannot be reliably determined)
 *   any               → superseded          (mark_superseded, replaced by newer review)
 *
 * Review IDs normally use the P7.5 anomalyId. If that ID is reused for
 * different source evidence or a different diff, content-fingerprinted
 * variants remain separate review items instead of being silently merged.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const researchRoot = () => process.env.REVIEW_RESEARCH_ROOT ?? path.join(process.cwd(), "data", "research");
const p77Dir = () => path.join(researchRoot(), "p77");
const storeFile = () => path.join(p77Dir(), "review-decisions.json");
const queueFile = () => path.join(p77Dir(), "review-queue.json");

/** Stable review statuses. */
export type P77ReviewStatus =
  | "pending"
  | "in_review"
  | "confirmed_issue"
  | "confirmed_valid"
  | "needs_more_evidence"
  | "unresolvable"
  | "superseded";

/** Review actions. */
export type P77Action =
  | "start_review"
  | "confirm_issue"
  | "confirm_valid"
  | "needs_evidence"
  | "mark_superseded";

export const P77_ACTION_LABELS: Record<P77Action, string> = {
  start_review: "開始複核",
  confirm_issue: "確認存在問題",
  confirm_valid: "確認資料合理",
  needs_evidence: "需要更多證據",
  mark_superseded: "標記為取代",
};

/** Issue types carried over from P7.5/P7.6 anomaly categories. */
export type P77IssueType =
  | "identity_conflict"
  | "internal_consistency"
  | "ocr_suspected_error"
  | "cross_year_rule_change"
  | "other";

export const P77_ISSUE_TYPE_LABELS: Record<P77IssueType, string> = {
  identity_conflict: "校系身分衝突（識別碼／名稱）",
  internal_consistency: "年度內部一致性問題",
  ocr_suspected_error: "疑似 OCR 誤辨",
  cross_year_rule_change: "跨年度規則差異",
  other: "其他",
};

/** One historical review entry (immutable, append-only via history array). */
export interface P77HistoryEntry {
  ts: string;
  action: P77Action;
  from: P77ReviewStatus | null;
  to: P77ReviewStatus | null;
  reason: string;
  reviewer: string | null;
  sourceFingerprint: string | null;
  supersededByReviewId: string | null;
  photoEvidence: P77PhotoEvidence | null;
}

export interface P77PhotoEvidence {
  photoPath: string;
  actualSha256: string;
  metadataSha256: string;
  fieldsCompared: boolean;
}

/** Full review record. */
export interface P77ReviewRecord {
  /** Stable review item ID; content variants may have a fingerprint suffix. */
  reviewId: string;
  /** Original P7.5 ID retained to trace derived variant review IDs. */
  sourceAnomalyId: string;
  issueType: P77IssueType;
  year: number;
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  admissionChannel: string;
  /** Original 6-digit school/dept code from the historical record, if any. */
  originalCode: string | null;
  /** Candidate target code from 115 reference, if any. */
  candidateCode: string | null;
  field: string;
  originalValue: unknown;
  candidateValue: unknown;
  sourceFile: string;
  sourceUrl: string | null;
  sourceSha256: string | null;
  sourceFingerprint: string | null;
  supersededByReviewId: string | null;
  photoEvidence: P77PhotoEvidence | null;
  ruleTriggered: string;
  reasoning: string;
  supportingEvidence: string[];
  contradictingEvidence: string[];
  status: P77ReviewStatus;
  reviewerConclusion: string | null;
  reviewerReason: string | null;
  reviewer: string | null;
  createdAt: string;
  updatedAt: string;
  dispositionSuggestion: string | null;
  needsSecondReview: boolean;
  history: P77HistoryEntry[];
}

/** Queue listing item (lightweight). */
export interface P77QueueItem {
  reviewId: string;
  sourceAnomalyId: string;
  issueType: P77IssueType;
  priority: "high" | "medium" | "low";
  year: number;
  schoolCode: string;
  departmentCode: string | null;
  field: string;
  status: P77ReviewStatus;
  needsHumanReview: boolean;
  sourceSha256: string | null;
  sourceFingerprint: string;
  sourceChangedSinceReview: boolean | null;
  ruleTriggered: string;
  diff: string | null;
  /** Whether an original photo file exists for this (year, schoolCode). */
  photoAvailable: boolean;
  /** Path to the photo file, if available. */
  photoPath: string | null;
  /** Whether the sourceSha256 corresponds to the rules file (not the photo). */
  sourceShaIsRulesFile: boolean;
}

/** Raw anomaly as produced by P7.5 analyzer (subset of fields we consume). */
export interface P75Anomaly {
  anomalyId: string;
  year: number;
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  admissionChannel: string;
  variantIndex: number | null;
  field: string;
  category: string;
  priority: "high" | "medium" | "low";
  matchConfidence: string;
  matchStatus: string;
  historicValue: unknown;
  ref115Value: unknown;
  diff: string | null;
  mappingBasis: string[];
  sourceFile: string;
  sourceUrl: string | null;
  sourceSha256: string | null;
  ocrRaw: unknown;
  structuredValue: unknown;
  ruleTriggered: string;
  supportingEvidence: string[];
  contradictingEvidence: string[];
  verificationStatus: string;
  needsHumanReview: boolean;
  reviewerNotes: string | null;
}

/** Build queue from raw anomaly records, deduplicated by anomalyId. */
export interface P77BuildResult {
  totalAnomalies: number;
  uniqueAnomalies: number;
  sourceAnomalyIds: number;
  queueItems: P77QueueItem[];
  byCategory: Record<string, number>;
  byStatus: Record<string, number>;
  byPriority: Record<string, number>;
  needsReviewCount: number;
}

/** Submit decision input. */
export interface P77SubmitInput {
  reviewId: string;
  action: P77Action;
  sourceAnomalyId?: string;
  reviewContext?: P75Anomaly;
  reason?: string;
  reviewer?: string | null;
  reviewerConclusion?: string | null;
  dispositionSuggestion?: string | null;
  needsSecondReview?: boolean;
  sourceFingerprint?: string;
  supersededByReviewId?: string;
  photoEvidence?: P77PhotoEvidence;
}

/** Validate a submission. Returns error string or null. Pure. */
export function validateP77Decision(input: P77SubmitInput): string | null {
  if (typeof input.reviewId !== "string" || input.reviewId.trim() === "") {
    return "reviewId is required";
  }
  if (input.reviewContext && input.reviewContext.anomalyId !== (input.sourceAnomalyId ?? input.reviewId)) {
    return "reviewContext.anomalyId must match sourceAnomalyId or reviewId";
  }
  if (!Object.keys(P77_ACTION_LABELS).includes(input.action as string)) {
    return `unknown action: ${String(input.action)}`;
  }
  if ((input.action === "confirm_issue" || input.action === "confirm_valid") && !(input.reason ?? "").trim()) {
    return `${input.action} requires a non-empty reason`;
  }
  if ((input.action === "needs_evidence" || input.action === "mark_superseded") && !(input.reason ?? "").trim()) {
    return `${input.action} requires a non-empty reason`;
  }
  if (input.reason !== undefined && typeof input.reason !== "string") {
    return "reason must be a string";
  }
  if (input.reviewer !== undefined && input.reviewer !== null && typeof input.reviewer !== "string") {
    return "reviewer must be a string or null";
  }
  if (input.sourceFingerprint !== undefined && !/^[a-f0-9]{64}$/i.test(input.sourceFingerprint)) {
    return "sourceFingerprint must be a 64-character SHA-256 hex string";
  }
  if (input.action === "mark_superseded") {
    if (!(input.supersededByReviewId ?? "").trim()) {
      return "mark_superseded requires a supersededByReviewId";
    }
    if (input.supersededByReviewId === input.reviewId) {
      return "supersededByReviewId must differ from reviewId";
    }
  }
  if (input.photoEvidence !== undefined) {
    if (
      typeof input.photoEvidence.photoPath !== "string" ||
      typeof input.photoEvidence.actualSha256 !== "string" ||
      typeof input.photoEvidence.metadataSha256 !== "string" ||
      typeof input.photoEvidence.fieldsCompared !== "boolean"
    ) {
      return "photoEvidence must include path, actual SHA-256, metadata SHA-256, and fieldsCompared";
    }
  }
  return null;
}

function stableSerialize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableSerialize(item)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function p77AnomalyFingerprint(anomaly: P75Anomaly): string {
  const content = {
    year: anomaly.year,
    schoolCode: anomaly.schoolCode,
    schoolName: anomaly.schoolName,
    departmentCode: anomaly.departmentCode,
    departmentName: anomaly.departmentName,
    admissionChannel: anomaly.admissionChannel,
    field: anomaly.field,
    category: anomaly.category,
    priority: anomaly.priority,
    matchConfidence: anomaly.matchConfidence,
    matchStatus: anomaly.matchStatus,
    historicValue: anomaly.historicValue,
    ref115Value: anomaly.ref115Value,
    sourceFile: anomaly.sourceFile,
    sourceUrl: anomaly.sourceUrl,
    sourceSha256: anomaly.sourceSha256,
    ocrRaw: anomaly.ocrRaw,
    structuredValue: anomaly.structuredValue,
    diff: anomaly.diff,
    ruleTriggered: anomaly.ruleTriggered,
    mappingBasis: anomaly.mappingBasis,
    supportingEvidence: anomaly.supportingEvidence,
    contradictingEvidence: anomaly.contradictingEvidence,
    verificationStatus: anomaly.verificationStatus,
    needsHumanReview: anomaly.needsHumanReview,
    reviewerNotes: anomaly.reviewerNotes,
  };
  return crypto.createHash("sha256").update(stableSerialize(content)).digest("hex");
}

export function findP77SourceAnomaly(
  anomalies: P75Anomaly[],
  queueItem: Pick<P77QueueItem, "sourceAnomalyId" | "sourceFingerprint">,
): P75Anomaly | null {
  return anomalies.find((anomaly) =>
    anomaly.anomalyId === queueItem.sourceAnomalyId &&
    p77AnomalyFingerprint(anomaly) === queueItem.sourceFingerprint
  ) ?? null;
}

function loadP77DecisionsInternal(): Record<string, P77ReviewRecord> {
  const filePath = storeFile();
  if (!fs.existsSync(filePath)) return {};

  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error: unknown) {
    throw new Error(`Failed to parse review decisions at ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (
    !raw ||
    typeof raw !== "object" ||
    (raw as { version?: unknown }).version !== 1 ||
    !(raw as { records?: unknown }).records ||
    typeof (raw as { records?: unknown }).records !== "object" ||
    Array.isArray((raw as { records?: unknown }).records)
  ) {
    throw new Error(`Invalid review decision store format at ${filePath}; expected { version: 1, records: object }`);
  }
  const records = (raw as { records: Record<string, P77ReviewRecord> }).records;
  for (const [reviewId, record] of Object.entries(records)) {
    if (
      !record ||
      typeof record !== "object" ||
      record.reviewId !== reviewId ||
      !["pending", "in_review", "confirmed_issue", "confirmed_valid", "needs_more_evidence", "unresolvable", "superseded"].includes(record.status) ||
      !Array.isArray(record.history)
    ) {
      throw new Error(`Invalid review record "${reviewId}" in ${filePath}`);
    }
  }
  return records;
}

function saveP77DecisionsInternal(records: Record<string, P77ReviewRecord>): void {
  fs.mkdirSync(p77Dir(), { recursive: true });
  const target = storeFile();
  const tmp = `${target}.${process.pid}.${crypto.randomUUID()}.tmp`;
  let fd: number | null = null;
  try {
    fd = fs.openSync(tmp, "wx", 0o600);
    fs.writeFileSync(fd, JSON.stringify({ version: 1, records }, null, 2) + "\n", "utf8");
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmp, target);
  } catch (error: unknown) {
    if (fd !== null) fs.closeSync(fd);
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    throw new Error(`Failed to save review decisions at ${target}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Map a P7.5 anomaly category to a P7.7 issue type. */
function categoryToIssueType(category: string): P77IssueType {
  switch (category) {
    case "identity_mapping_issue": return "identity_conflict";
    case "internal_consistency_issue": return "internal_consistency";
    case "ocr_suspected_error": return "ocr_suspected_error";
    case "cross_year_rule_change": return "cross_year_rule_change";
    default: return "other";
  }
}

/** Determine whether an anomaly needs human review based on P7.6 policy. */
function anomalyNeedsReview(a: P75Anomaly): boolean {
  // High-priority items always need review.
  if (a.priority === "high") return true;
  // Identity conflicts (genuine non-null name differences) need review.
  if (a.category === "identity_mapping_issue" && a.matchStatus === "identifier_conflict") return true;
  // OCR suspected errors need photo review.
  if (a.category === "ocr_suspected_error") return true;
  // Cross-year rule changes need human confirmation (not auto-error).
  if (a.category === "cross_year_rule_change") return true;
  // Internal consistency with high priority is already caught by the
  // high-priority check above; medium/low internal consistency items are
  // flagged via needsHumanReview below.
  return a.needsHumanReview === true;
}

/** Initial status for a new review item. */
function initialStatus(a: P75Anomaly): P77ReviewStatus {
  return "pending";
}

/** Photo index entry. */
export interface PhotoIndexEntry {
  year: number;
  schoolCode: string;
  path: string;
  sha256: string;
  metaShaMatches: boolean;
}

/** Build a photo index from the raw photo directory, keyed by "year|schoolCode". */
export function buildPhotoIndex(photoRoot: string): Map<string, PhotoIndexEntry[]> {
  const index = new Map<string, PhotoIndexEntry[]>();
  for (const year of [111, 112, 113, 114, 115]) {
    const dir = path.join(photoRoot, String(year), "apply-sieve", "report");
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".png")) continue;
      const fullPath = path.join(dir, f);
      const m = f.match(/^(\d{3})_(\d{3})\.png$/);
      if (!m) continue;
      const y = Number(m[1]);
      const s = m[2];
      const key = `${y}|${s}`;
      const sha = crypto.createHash("sha256").update(fs.readFileSync(fullPath)).digest("hex");
      const metaPath = fullPath.replace(".png", ".png.meta.json");
      let metaShaMatches = false;
      if (fs.existsSync(metaPath)) {
        try {
          const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
          metaShaMatches = meta.sha256 === sha;
        } catch {
          metaShaMatches = false;
        }
      }
      if (!index.has(key)) index.set(key, []);
      index.get(key)!.push({ year: y, schoolCode: s, path: fullPath, sha256: sha, metaShaMatches });
    }
  }
  return index;
}

/** Look up photo entries for a (year, schoolCode) pair. */
function findPhotos(photoIndex: Map<string, PhotoIndexEntry[]>, year: number, schoolCode: string): PhotoIndexEntry[] | null {
  return photoIndex.get(`${year}|${schoolCode}`) ?? null;
}

/** Build a review queue from raw P7.5 anomaly records, deduplicated by evidence fingerprint.
 *
 * Existing decisions are merged in so that re-building the queue never resets
 * a previously decided item back to "pending". The decision record is the
 * source of truth for status; the queue is a derived view.
 */
export function buildP77Queue(
  anomalies: P75Anomaly[],
  existingDecisions: Record<string, P77ReviewRecord> = {},
  photoIndex: Map<string, PhotoIndexEntry[]> = new Map()
): P77BuildResult {
  const byId = new Map<string, P75Anomaly>();
  const fingerprintsById = new Map<string, Map<string, P75Anomaly>>();
  for (const a of anomalies) {
    const fingerprint = p77AnomalyFingerprint(a);
    const variants = fingerprintsById.get(a.anomalyId) ?? new Map<string, P75Anomaly>();
    if (!variants.has(fingerprint)) variants.set(fingerprint, a);
    fingerprintsById.set(a.anomalyId, variants);
    if (!byId.has(a.anomalyId)) byId.set(a.anomalyId, a);
  }

  const unique: Array<{ sourceAnomalyId: string; reviewId: string; anomaly: P75Anomaly; sourceFingerprint: string }> = [];
  for (const [sourceAnomalyId, variants] of fingerprintsById) {
    const fingerprints = Array.from(variants.keys()).sort();
    const existingDecision = existingDecisions[sourceAnomalyId];
    const preservedFingerprint = existingDecision?.sourceFingerprint &&
      variants.has(existingDecision.sourceFingerprint)
      ? existingDecision.sourceFingerprint
      : fingerprints[0];
    for (const fingerprint of fingerprints) {
      const variant = variants.get(fingerprint)!;
      unique.push({
        sourceAnomalyId,
        reviewId: fingerprints.length === 1 || fingerprint === preservedFingerprint
          ? sourceAnomalyId
          : `${sourceAnomalyId}:variant:${fingerprint}`,
        anomaly: variant,
        sourceFingerprint: fingerprint,
      });
    }
  }
  const reviewIds = new Set<string>();
  for (const item of unique) {
    if (reviewIds.has(item.reviewId)) throw new Error(`Review ID collision while disambiguating ${item.sourceAnomalyId}`);
    reviewIds.add(item.reviewId);
  }
  const queueItems: P77QueueItem[] = [];
  const byCategory: Record<string, number> = {};
  const byPriority: Record<string, number> = { high: 0, medium: 0, low: 0 };
  let needsReviewCount = 0;

  for (const item of unique) {
    const a = item.anomaly;
    const issueType = categoryToIssueType(a.category);
    const needsReview = anomalyNeedsReview(a);
    // Decision is the source of truth for status; fall back to "pending" only
    // when no decision exists yet.
    const existing = existingDecisions[item.reviewId];
    const status = existing ? existing.status : initialStatus(a);
    const sourceFingerprint = item.sourceFingerprint;
    const sourceChangedSinceReview = existing?.sourceFingerprint
      ? existing.sourceFingerprint !== sourceFingerprint
      : null;
    if (needsReview && !existing) needsReviewCount++;
    byCategory[a.category] = (byCategory[a.category] ?? 0) + 1;
    byPriority[a.priority] = (byPriority[a.priority] ?? 0) + 1;

    const photos = findPhotos(photoIndex, a.year, a.schoolCode);
    const photoAvailable = photos ? photos.length > 0 : false;
    const photoPath = photos && photos.length > 0 ? photos[0].path : null;
    // sourceSha256 in P7.5 anomalies is the SHA of the rules JSON file, not
    // the photo. Flag this so reviewers don't mistake it for photo verification.
    const sourceShaIsRulesFile = true;

    queueItems.push({
      reviewId: item.reviewId,
      sourceAnomalyId: item.sourceAnomalyId,
      issueType,
      priority: a.priority,
      year: a.year,
      schoolCode: a.schoolCode,
      departmentCode: a.departmentCode,
      field: a.field,
      status,
      needsHumanReview: needsReview,
      sourceSha256: a.sourceSha256 ?? null,
      sourceFingerprint,
      sourceChangedSinceReview,
      ruleTriggered: a.ruleTriggered,
      diff: a.diff ?? null,
      photoAvailable,
      photoPath,
      sourceShaIsRulesFile,
    });
  }

  // Sort: high priority first, then identifier_conflict/ocr/cross_year before others,
  // then by year, school, department.
  const issueOrder: Record<P77IssueType, number> = {
    identity_conflict: 0,
    internal_consistency: 1,
    ocr_suspected_error: 2,
    cross_year_rule_change: 3,
    other: 4,
  };
  const priorityOrder: Record<string, number> = { high: 0, medium: 1, low: 2 };
  queueItems.sort((a, b) => {
    const pa = priorityOrder[a.priority] ?? 9;
    const pb = priorityOrder[b.priority] ?? 9;
    if (pa !== pb) return pa - pb;
    const ia = issueOrder[a.issueType] ?? 99;
    const ib = issueOrder[b.issueType] ?? 99;
    if (ia !== ib) return ia - ib;
    if (a.year !== b.year) return a.year - b.year;
    if (a.schoolCode !== b.schoolCode) return a.schoolCode < b.schoolCode ? -1 : 1;
    return (a.departmentCode ?? "") < (b.departmentCode ?? "") ? -1 : 1;
  });

  const byStatus: Record<string, number> = {};
  for (const q of queueItems) byStatus[q.status] = (byStatus[q.status] ?? 0) + 1;

  return {
    totalAnomalies: anomalies.length,
    uniqueAnomalies: unique.length,
    sourceAnomalyIds: byId.size,
    queueItems,
    byCategory,
    byStatus,
    byPriority,
    needsReviewCount,
  };
}

/** Load all review records. */
export function loadP77Decisions(): Record<string, P77ReviewRecord> {
  return loadP77DecisionsInternal();
}

/** Get a single review task by reviewId, merging any existing decision. */
export function getP77Task(reviewId: string): { record: P77ReviewRecord | null; decision: P77ReviewRecord | null } {
  const records = loadP77DecisionsInternal();
  const existing = records[reviewId];
  // We do not re-derive records from anomalies here; the task is the decision
  // record if one exists, otherwise null (caller must have built the queue first).
  return { record: existing ?? null, decision: existing ?? null };
}

/** Submit a review decision. Appends to history, updates status and timestamps. */
export function submitP77Decision(input: P77SubmitInput, existingRecord?: P77ReviewRecord): P77ReviewRecord {
  const err = validateP77Decision(input);
  if (err) throw new Error(err);

  const now = new Date().toISOString();
  const records = loadP77DecisionsInternal();
  const prev = existingRecord ?? records[input.reviewId];
  if (input.reviewContext && input.sourceFingerprint) {
    if (p77AnomalyFingerprint(input.reviewContext) !== input.sourceFingerprint) {
      throw new Error("reviewContext does not match sourceFingerprint");
    }
  }
  const isOcrConclusion =
    input.reviewContext?.category === "ocr_suspected_error" &&
    (input.action === "confirm_issue" || input.action === "confirm_valid");
  if (isOcrConclusion) {
    const evidence = input.photoEvidence;
    if (!evidence || !evidence.fieldsCompared) {
      throw new Error("OCR conclusions require a readable source photo and explicit field comparison");
    }
    const expectedFileName = `${input.reviewContext!.year}_${input.reviewContext!.schoolCode}.png`;
    const resolvedPhoto = path.resolve(evidence.photoPath);
    const expectedPath = path.resolve(
      process.cwd(),
      "data",
      "raw",
      "official",
      String(input.reviewContext!.year),
      "apply-sieve",
      "report",
      expectedFileName,
    );
    if (path.basename(resolvedPhoto) !== expectedFileName) {
      throw new Error(`OCR photo path does not match year/school: expected ${expectedFileName}`);
    }
    if (resolvedPhoto.toLowerCase() !== expectedPath.toLowerCase()) {
      throw new Error(`OCR photo is not under the expected official-source path: ${expectedPath}`);
    }
    const actualSha256 = crypto.createHash("sha256").update(fs.readFileSync(resolvedPhoto)).digest("hex");
    const metadata = JSON.parse(fs.readFileSync(`${resolvedPhoto}.meta.json`, "utf8")) as { sha256?: unknown };
    if (
      evidence.actualSha256 !== actualSha256 ||
      evidence.metadataSha256 !== actualSha256 ||
      metadata.sha256 !== actualSha256
    ) {
      throw new Error(`OCR photo SHA-256 verification failed for ${resolvedPhoto}`);
    }
    if (
      !input.reviewContext!.field ||
      input.reviewContext!.ocrRaw === null ||
      input.reviewContext!.ocrRaw === undefined ||
      input.reviewContext!.structuredValue === null ||
      input.reviewContext!.structuredValue === undefined
    ) {
      throw new Error("OCR conclusion requires a field, OCR raw value, and structured value");
    }
  }
  const currentStatus = prev?.status ?? "pending";
  let newStatus: P77ReviewStatus;
  const sourceVersionChanged = Boolean(input.sourceFingerprint && input.sourceFingerprint !== prev?.sourceFingerprint);
  if (input.action === "start_review" && (currentStatus !== "in_review" || sourceVersionChanged)) {
    newStatus = "in_review";
  } else if (input.action === "confirm_issue" && currentStatus === "in_review") {
    newStatus = "confirmed_issue";
  } else if (input.action === "confirm_valid" && currentStatus === "in_review") {
    newStatus = "confirmed_valid";
  } else if (input.action === "needs_evidence" && currentStatus === "in_review") {
    newStatus = "needs_more_evidence";
  } else if (input.action === "mark_superseded" && currentStatus !== "superseded") {
    newStatus = "superseded";
  } else {
    throw new Error(`Invalid P7.7 status transition: ${currentStatus} -> ${input.action}`);
  }

  const historyEntry: P77HistoryEntry = {
    ts: now,
    action: input.action,
    from: prev?.status ?? null,
    to: newStatus,
    reason: (input.reason ?? "").slice(0, 500),
    reviewer: input.reviewer ?? null,
    sourceFingerprint: input.sourceFingerprint ?? prev?.sourceFingerprint ?? null,
    supersededByReviewId: input.action === "mark_superseded" ? input.supersededByReviewId! : null,
    photoEvidence: input.photoEvidence ?? prev?.photoEvidence ?? null,
  };

  const record: P77ReviewRecord = prev
    ? {
        ...prev,
        status: newStatus,
        updatedAt: now,
        reviewerConclusion:
          input.action === "confirm_issue" || input.action === "confirm_valid"
            ? (input.reviewerConclusion ?? prev.reviewerConclusion)
            : prev.reviewerConclusion,
        reviewerReason:
          input.reason && (input.action === "confirm_issue" || input.action === "confirm_valid" || input.action === "needs_evidence" || input.action === "mark_superseded")
            ? input.reason.slice(0, 500)
            : prev.reviewerReason,
        reviewer: input.reviewer ?? prev.reviewer,
        dispositionSuggestion:
          input.dispositionSuggestion !== undefined ? input.dispositionSuggestion : prev.dispositionSuggestion,
        needsSecondReview:
          input.needsSecondReview !== undefined ? input.needsSecondReview : prev.needsSecondReview,
        sourceFingerprint: input.sourceFingerprint ?? prev.sourceFingerprint ?? null,
        supersededByReviewId:
          input.action === "mark_superseded"
            ? input.supersededByReviewId!
            : input.action === "start_review"
              ? null
              : prev.supersededByReviewId ?? null,
        photoEvidence: input.photoEvidence ?? prev.photoEvidence ?? null,
        history: [...prev.history, historyEntry],
      }
    : {
        reviewId: input.reviewId,
      sourceAnomalyId: input.sourceAnomalyId ?? input.reviewContext?.anomalyId ?? input.reviewId,
        issueType: input.reviewContext ? categoryToIssueType(input.reviewContext.category) : "other",
        year: input.reviewContext?.year ?? 0,
        schoolCode: input.reviewContext?.schoolCode ?? "",
        schoolName: input.reviewContext?.schoolName ?? null,
        departmentCode: input.reviewContext?.departmentCode ?? null,
        departmentName: input.reviewContext?.departmentName ?? null,
        admissionChannel: input.reviewContext?.admissionChannel ?? "",
        originalCode: input.reviewContext?.departmentCode ?? null,
        candidateCode: input.reviewContext?.ref115Value == null ? null : String(input.reviewContext.ref115Value),
        field: input.reviewContext?.field ?? "",
        originalValue: input.reviewContext?.historicValue ?? null,
        candidateValue: input.reviewContext?.ref115Value ?? null,
        sourceFile: input.reviewContext?.sourceFile ?? "",
        sourceUrl: input.reviewContext?.sourceUrl ?? null,
        sourceSha256: input.reviewContext?.sourceSha256 ?? null,
        sourceFingerprint: input.sourceFingerprint ?? null,
        supersededByReviewId: input.action === "mark_superseded" ? input.supersededByReviewId! : null,
        photoEvidence: input.photoEvidence ?? null,
        ruleTriggered: input.reviewContext?.ruleTriggered ?? "manual review",
        reasoning: input.reviewContext?.diff ?? "",
        supportingEvidence: input.reviewContext?.supportingEvidence ?? [],
        contradictingEvidence: input.reviewContext?.contradictingEvidence ?? [],
        status: newStatus,
        reviewerConclusion: input.reviewerConclusion ?? null,
        reviewerReason:
          input.action === "confirm_issue" || input.action === "confirm_valid" || input.action === "needs_evidence" || input.action === "mark_superseded"
            ? (input.reason ?? "").slice(0, 500)
            : null,
        reviewer: input.reviewer ?? null,
        createdAt: now,
        updatedAt: now,
        dispositionSuggestion: input.dispositionSuggestion ?? null,
        needsSecondReview: input.needsSecondReview ?? false,
        history: [historyEntry],
      };

  records[input.reviewId] = record;
  saveP77DecisionsInternal(records);
  return record;
}

/** Count records by status. */
export function countByStatus(records: Record<string, P77ReviewRecord>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of Object.values(records)) out[r.status] = (out[r.status] ?? 0) + 1;
  return out;
}

/** Count records by issue type. */
export function countByIssueType(records: Record<string, P77ReviewRecord>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of Object.values(records)) out[r.issueType] = (out[r.issueType] ?? 0) + 1;
  return out;
}

/** Records awaiting human review (pending or in_review). */
export function pendingReview(records: Record<string, P77ReviewRecord>): P77ReviewRecord[] {
  return Object.values(records).filter((r) => r.status === "pending" || r.status === "in_review");
}

/** Confirmed issues needing follow-up. */
export function confirmedIssues(records: Record<string, P77ReviewRecord>): P77ReviewRecord[] {
  return Object.values(records).filter((r) => r.status === "confirmed_issue");
}

/** Check whether a reviewId already has a decision (idempotent re-import guard). */
export function hasDecision(reviewId: string): boolean {
  const records = loadP77DecisionsInternal();
  return reviewId in records;
}

/** One item in a queue/store consistency comparison. */
export interface QueueStoreDriftItem {
  reviewId: string;
  queueStatus: P77ReviewStatus | null;
  storeStatus: P77ReviewStatus | null;
  inQueue: boolean;
  inStore: boolean;
}

/** Result of comparing the on-disk review queue against the decision store.
 *
 * The decision store is the source of truth for review status. The queue is a
 * derived view. Any queue item whose status differs from the store, or any item
 * present in only one of the two, is a drift that must be resolved by rebuilding
 * the queue from the store (never by fabricating decision records).
 */
export interface QueueStoreConsistencyResult {
  consistent: boolean;
  driftCount: number;
  drift: QueueStoreDriftItem[];
  queueItemCount: number;
  decisionCount: number;
}

/** Compare a set of queue items against the decision store and report every
 * status drift. Read-only: never writes the queue or decision store.
 *
 * The decision store is the source of truth for review status. A queue item
 * with no decision record is treated as "pending" (the initial status), so an
 * unreviewed queue item is NOT drift. Drift occurs only when the queue status
 * differs from the effective store status (store status, or "pending" when no
 * decision record exists).
 */
export function validateQueueStoreConsistency(
  queueItems: P77QueueItem[],
  decisions: Record<string, P77ReviewRecord>
): QueueStoreConsistencyResult {
  const storeIds = new Set(Object.keys(decisions));
  const queueIds = new Set(queueItems.map((q) => q.reviewId));
  const drift: QueueStoreDriftItem[] = [];

  for (const q of queueItems) {
    const inStore = storeIds.has(q.reviewId);
    const effectiveStoreStatus = inStore ? decisions[q.reviewId].status : "pending";
    if (q.status !== effectiveStoreStatus) {
      drift.push({
        reviewId: q.reviewId,
        queueStatus: q.status,
        storeStatus: inStore ? decisions[q.reviewId].status : null,
        inQueue: true,
        inStore,
      });
    }
  }

  for (const id of storeIds) {
    if (!queueIds.has(id)) {
      drift.push({
        reviewId: id,
        queueStatus: null,
        storeStatus: decisions[id].status,
        inQueue: false,
        inStore: true,
      });
    }
  }

  return {
    consistent: drift.length === 0,
    driftCount: drift.length,
    drift,
    queueItemCount: queueItems.length,
    decisionCount: storeIds.size,
  };
}

/** Rebuild queue statuses from the decision store.
 *
 * Returns queue items whose `status` is taken from the decision store when a
 * decision exists, otherwise "pending". This is the same derivation used by
 * `buildP77Queue` and is the only supported way to clear queue/store drift:
 * decision records are never fabricated from queue statuses.
 */
export function deriveQueueStatusesFromStore(
  queueItems: P77QueueItem[],
  decisions: Record<string, P77ReviewRecord>
): P77QueueItem[] {
  return queueItems.map((q) => {
    const existing = decisions[q.reviewId];
    return {
      ...q,
      status: existing ? existing.status : "pending",
    };
  });
}
