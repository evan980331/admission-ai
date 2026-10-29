/**
 * P7.7 Human Review CLI (research_only, read-only unless submitting).
 *
 * Commands:
 *   list       List the review queue (sorted by priority/issue/year/school/dept).
 *   get        Show a review task with its source anomaly and photo path.
 *   submit     Submit a single review decision (append-only, file-backed).
 *   batch      Submit multiple review decisions from a JSON file.
 *   list filters by --school, --year, --issue and --status for consecutive work.
 *   stats      Show queue and decision statistics.
 *   photo-info Show photo availability for the queue.
 *
 * Store: data/research/p77/review-decisions.json
 * Queue:  data/research/p77/p77-review-queue.json  (built by p76-build-review-queue.ts)
 *
 * No database access, no formal data writes.
 *
 * Usage:
 *   npx tsx scripts/p77-review.ts list [--status pending]
 *   npx tsx scripts/p77-review.ts list --school 001 --year 111 --issue ocr_suspected_error
 *   npx tsx scripts/p77-review.ts get --reviewId p75:xxxx
 *   npx tsx scripts/p77-review.ts submit --reviewId p75:xxxx --action start_review --reason "..." --reviewer "reviewer1"
 *   npx tsx scripts/p77-review.ts submit --reviewId p75:xxxx --action confirm_issue --reason "..." --reviewer "reviewer1" --photo-compared true
 *   npx tsx scripts/p77-review.ts submit --reviewId p75:old --action mark_superseded --superseded-by p75:new --reason "replaced"
 *   npx tsx scripts/p77-review.ts batch --decisions decisions.json
 *   npx tsx scripts/p77-review.ts stats
 *   npx tsx scripts/p77-review.ts photo-info
 */

import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import {
  buildPhotoIndex,
  countByIssueType,
  countByStatus,
  getP77Task,
  hasDecision,
  loadP77Decisions,
  pendingReview,
  p77AnomalyFingerprint,
  submitP77Decision,
  type P77Action,
} from "../src/data/historical/p77-review-store";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const P77_DIR = path.join(process.cwd(), "data", "research", "p77");
const QUEUE_FILE = path.join(P77_DIR, "p77-review-queue.json");
const PHOTO_ROOT = path.join(process.cwd(), "data", "raw", "official");
const ANOMALIES_FILE = path.join(process.cwd(), "data", "research", "p75", "p75-anomalies-5abb3ee5222c.json");

function loadQueue(): any {
  if (!fs.existsSync(QUEUE_FILE)) return null;
  let queue: any;
  try {
    queue = JSON.parse(fs.readFileSync(QUEUE_FILE, "utf8"));
  } catch (e: unknown) {
    throw new Error(`Failed to parse review queue ${QUEUE_FILE}: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!Array.isArray(queue.queueItems)) throw new Error(`Invalid review queue format: missing queueItems in ${QUEUE_FILE}`);

  const decisions = loadP77Decisions();
  let statusDriftCount = 0;
  const queueItems = queue.queueItems.map((item: any) => {
    const record = decisions[item.reviewId];
    const currentStatus = record?.status ?? "pending";
    if (item.status !== currentStatus) statusDriftCount++;
    return {
      ...item,
      status: currentStatus,
      sourceChangedSinceReview: record?.sourceFingerprint && item.sourceFingerprint
        ? record.sourceFingerprint !== item.sourceFingerprint
        : null,
    };
  });
  const byStatus: Record<string, number> = {};
  for (const item of queueItems) byStatus[item.status] = (byStatus[item.status] ?? 0) + 1;
  const needsReviewCount = queueItems.filter((item: any) =>
    item.needsHumanReview && (item.status === "pending" || item.status === "in_review")
  ).length;
  return { ...queue, queueItems, byStatus, needsReviewCount, statusDriftCount };
}

function anomalyKey(anomalyId: string, fingerprint: string): string {
  return `${anomalyId}\u0000${fingerprint}`;
}

function loadAnomalyMap(): Map<string, any> {
  let parsed: any;
  try {
    parsed = JSON.parse(fs.readFileSync(ANOMALIES_FILE, "utf8"));
  } catch (e: unknown) {
    throw new Error(`Failed to read P7.5 anomaly source ${ANOMALIES_FILE}: ${e instanceof Error ? e.message : String(e)}`);
  }
  const anomalies = Array.isArray(parsed) ? parsed : parsed?.anomalies ?? parsed?.records;
  if (!Array.isArray(anomalies)) throw new Error(`Unexpected P7.5 anomaly source format: ${ANOMALIES_FILE}`);
  return new Map(anomalies.map((item: any) => [
    anomalyKey(item.anomalyId, p77AnomalyFingerprint(item)),
    item,
  ]));
}

function getQueueAnomaly(anomalyMap: Map<string, any>, queueItem: any): any | null {
  if (!queueItem?.sourceAnomalyId || !queueItem.sourceFingerprint) return null;
  return anomalyMap.get(anomalyKey(queueItem.sourceAnomalyId, queueItem.sourceFingerprint)) ?? null;
}

function buildOcrPhotoEvidence(queueItem: any, anomaly: any, action: string, fieldsCompared: boolean): {
  photoPath: string;
  actualSha256: string;
  metadataSha256: string;
  fieldsCompared: boolean;
} | undefined {
  if (
    anomaly.category !== "ocr_suspected_error" ||
    (action !== "confirm_issue" && action !== "confirm_valid")
  ) return undefined;
  if (!fieldsCompared) {
    throw new Error("OCR confirmation requires --photo-compared true after comparing the marked field");
  }
  if (!queueItem.photoAvailable || !queueItem.photoPath) {
    throw new Error("OCR confirmation is blocked because the original photo is unavailable");
  }
  const photoPath = path.resolve(queueItem.photoPath);
  const bytes = fs.readFileSync(photoPath);
  const actualSha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  const metadataPath = `${photoPath}.meta.json`;
  const metadata = JSON.parse(fs.readFileSync(metadataPath, "utf8"));
  if (metadata.sha256 !== actualSha256) {
    throw new Error(`OCR photo SHA mismatch: ${photoPath}`);
  }
  return {
    photoPath,
    actualSha256,
    metadataSha256: metadata.sha256,
    fieldsCompared,
  };
}

function cmdList(args: string[]): void {
  const queue = loadQueue();
  if (!queue) {
    console.error("Queue not found. Run scripts/p76-build-review-queue.ts first.");
    process.exit(2);
  }
  const statusFilter = arg("--status");
  const items = queue.queueItems as any[];
  let filtered = items;
  if (statusFilter) filtered = filtered.filter((i) => i.status === statusFilter);
  const schoolFilter = arg("--school");
  if (schoolFilter) filtered = filtered.filter((i) => i.schoolCode === schoolFilter);
  const yearFilter = arg("--year");
  if (yearFilter) filtered = filtered.filter((i) => i.year === Number(yearFilter));
  const issueFilter = arg("--issue");
  if (issueFilter) filtered = filtered.filter((i) => i.issueType === issueFilter);
  const offset = Number(arg("--offset") ?? 0);
  const limit = Number(arg("--limit") ?? 100);
  if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1) {
    console.error("--offset must be >= 0 and --limit must be >= 1");
    process.exit(2);
  }
  console.log(`P7.7 Review Queue (${filtered.length} of ${queue.uniqueAnomalies} unique anomalies)`);
  console.log(`Source anomalies: ${queue.totalAnomalies}, needs review: ${queue.needsReviewCount}`);
  if (queue.statusDriftCount) {
    console.warn(`Warning: ${queue.statusDriftCount} saved queue statuses differ from the decision store; showing decision-store status.`);
  }
  console.log("");
  console.log("| Review ID | Issue | Pri | Year | School | Dept | Field | Status | Photo | SHA-Type |");
  console.log("|-----------|-------|-----|------|--------|------|-------|--------|-------|----------|");
  for (const q of filtered.slice(offset, offset + limit)) {
    const photo = q.photoAvailable ? "yes" : "no";
    const shaType = q.sourceShaIsRulesFile ? "rules-file" : "photo";
    console.log(`| ${q.reviewId} | ${q.issueType} | ${q.priority} | ${q.year} | ${q.schoolCode} | ${q.departmentCode ?? "—"} | ${q.field} | ${q.status} | ${photo} | ${shaType} |`);
  }
  if (filtered.length > offset + limit) console.log(`（... 共 ${filtered.length} 筆，顯示 ${offset + 1}-${Math.min(offset + limit, filtered.length)}）`);
  console.log("");
  console.log("By category:", JSON.stringify(queue.byCategory));
  console.log("By priority:", JSON.stringify(queue.byPriority));
  console.log("By status:", JSON.stringify(queue.byStatus));
  console.log("");
  console.log("Note: sourceSha256 in P7.5 anomalies is the SHA of the rules JSON file,");
  console.log("not the photo. Use --photo-info to check actual photo availability.");
}

function cmdGet(args: string[]): void {
  const reviewId = arg("--reviewId");
  if (!reviewId) {
    console.error("--reviewId required");
    process.exit(2);
  }
  const queue = loadQueue();
  const queueItem = queue?.queueItems.find((item: any) => item.reviewId === reviewId) ?? null;
  const anomaly = queueItem ? getQueueAnomaly(loadAnomalyMap(), queueItem) : null;
  const { record, decision } = getP77Task(reviewId);
  if (!record && !queueItem) {
    console.error(`No review task for ${reviewId}. Build the queue first.`);
    process.exit(2);
  }
  if (queueItem && !anomaly) {
    console.error(`Queue item ${reviewId} does not match the current anomaly source. Rebuild the queue.`);
    process.exit(2);
  }
  console.log(JSON.stringify({ queueItem, anomaly, record, decision, hasDecision: hasDecision(reviewId) }, null, 2));
}

function cmdSubmit(args: string[]): void {
  const reviewId = arg("--reviewId");
  const action = arg("--action");
  const reason = arg("--reason");
  const reviewer = arg("--reviewer");
  const conclusion = arg("--conclusion");
  const disposition = arg("--disposition");
  const secondReview = arg("--second-review");
  const supersededByReviewId = arg("--superseded-by");
  const photoCompared = arg("--photo-compared") === "true";

  if (!reviewId) {
    console.error("--reviewId required");
    process.exit(2);
  }
  if (!action) {
    console.error("--action required (start_review|confirm_issue|confirm_valid|needs_evidence|mark_superseded)");
    process.exit(2);
  }

  const queue = loadQueue();
  const queueItem = queue?.queueItems.find((item: any) => item.reviewId === reviewId);
  const reviewContext = queueItem ? getQueueAnomaly(loadAnomalyMap(), queueItem) : null;
  if (!queueItem || !reviewContext) {
    console.error(`Review item ${reviewId} has no matching source anomaly for its fingerprint. Rebuild the queue from the current anomaly file.`);
    process.exit(2);
  }
  if (!queueItem.sourceFingerprint) {
    console.error("Queue has no source fingerprint. Rebuild it with scripts/p76-build-review-queue.ts before submitting.");
    process.exit(2);
  }

  try {
    const input = {
      reviewId,
      sourceAnomalyId: queueItem.sourceAnomalyId,
      action: action as P77Action,
      reviewContext,
      sourceFingerprint: queueItem.sourceFingerprint,
      photoEvidence: buildOcrPhotoEvidence(queueItem, reviewContext, action, photoCompared),
      supersededByReviewId,
      reason: reason ?? undefined,
      reviewer: reviewer ?? null,
      reviewerConclusion: conclusion ?? undefined,
      dispositionSuggestion: disposition ?? undefined,
      needsSecondReview: secondReview === "true",
    };
    const rec = submitP77Decision(input);
    console.log(JSON.stringify({ submitted: true, reviewId: rec.reviewId, status: rec.status, updatedAt: rec.updatedAt, historyLength: rec.history.length }, null, 2));
  } catch (e: unknown) {
    console.error("Submit failed:", e instanceof Error ? e.message : String(e));
    process.exit(1);
  }
}

function cmdBatch(args: string[]): void {
  const decisionsPath = arg("--decisions");
  if (!decisionsPath) {
    console.error("--decisions <json-file> required");
    process.exit(2);
  }
  let decisions: any[];
  try {
    decisions = JSON.parse(fs.readFileSync(decisionsPath, "utf8"));
  } catch (e: unknown) {
    console.error(`Failed to read decisions file: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
  if (!Array.isArray(decisions)) {
    console.error("Decisions file must contain a JSON array of decision objects");
    process.exit(1);
  }
  let success = 0, failed = 0;
  const queue = loadQueue();
  const anomalyMap = loadAnomalyMap();
  for (const d of decisions) {
    try {
      const queueItem = queue?.queueItems.find((item: any) => item.reviewId === d.reviewId);
      const reviewContext = queueItem ? getQueueAnomaly(anomalyMap, queueItem) : null;
      if (!queueItem || !reviewContext || !queueItem.sourceFingerprint) {
        throw new Error("reviewId is missing from the current queue, anomaly source, or queue source fingerprint");
      }
      const rec = submitP77Decision({
        ...d,
        sourceAnomalyId: queueItem.sourceAnomalyId,
        reviewContext,
        sourceFingerprint: d.sourceFingerprint ?? queueItem.sourceFingerprint,
        photoEvidence: buildOcrPhotoEvidence(queueItem, reviewContext, d.action, d.photoCompared === true),
      });
      success++;
    } catch (e: unknown) {
      failed++;
      console.error(`  Failed ${d.reviewId}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  console.log(`Batch submit: ${success} succeeded, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
}

function cmdStats(): void {
  const records = loadP77Decisions();
  const total = Object.keys(records).length;
  console.log(`P7.7 Review Decisions (${total} records)`);
  console.log("");
  console.log("By status:", JSON.stringify(countByStatus(records), null, 2));
  console.log("");
  console.log("By issue type:", JSON.stringify(countByIssueType(records), null, 2));
  console.log("");
  const pending = pendingReview(records);
  console.log(`Pending/in_review: ${pending.length}`);
  for (const r of pending.slice(0, 20)) {
    console.log(`  ${r.reviewId} | ${r.issueType} | ${r.status} | ${r.year}|${r.schoolCode}|${r.departmentCode ?? "—"} | ${r.field}`);
  }
  if (pending.length > 20) console.log(`（... 共 ${pending.length} 筆）`);
}

function cmdPhotoInfo(): void {
  const queue = loadQueue();
  if (!queue) {
    console.error("Queue not found. Run scripts/p76-build-review-queue.ts first.");
    process.exit(2);
  }
  const photoIndex = buildPhotoIndex(PHOTO_ROOT);
  const items = queue.queueItems as any[];
  let withPhoto = 0, withoutPhoto = 0;
  const byIssue: Record<string, { with: number; without: number }> = {};
  for (const q of items) {
    const key = `${q.year}|${q.schoolCode}`;
    const photos = photoIndex.get(key);
    const hasPhoto = photos ? photos.length > 0 : false;
    if (hasPhoto) withPhoto++; else withoutPhoto++;
    const b = byIssue[q.issueType] ?? { with: 0, without: 0 };
    if (hasPhoto) b.with++; else b.without++;
    byIssue[q.issueType] = b;
  }
  console.log(`Photo availability for ${items.length} queue items:`);
  console.log(`  With photo: ${withPhoto}, without photo: ${withoutPhoto}`);
  console.log("");
  console.log("| Issue Type | With Photo | Without Photo |");
  console.log("|------------|------------|---------------|");
  for (const [issue, b] of Object.entries(byIssue).sort((a, b) => b[1].without - a[1].without)) {
    console.log(`| ${issue} | ${b.with} | ${b.without} |`);
  }
  console.log("");
  console.log("Source SHA-256 note: P7.5 anomaly sourceSha256 is the SHA of the rules JSON");
  console.log("file, not the photo. Photo availability is determined by matching");
  console.log("(year, schoolCode) to photo files under data/raw/official/.");
}

const cmd = process.argv[2];
switch (cmd) {
  case "list": {
    cmdList(process.argv.slice(3));
    break;
  }
  case "get": {
    cmdGet(process.argv.slice(3));
    break;
  }
  case "submit": {
    cmdSubmit(process.argv.slice(3));
    break;
  }
  case "batch": {
    cmdBatch(process.argv.slice(3));
    break;
  }
  case "stats": {
    cmdStats();
    break;
  }
  case "photo-info": {
    cmdPhotoInfo();
    break;
  }
  default: {
    console.error("Usage: npx tsx scripts/p77-review.ts <list|get|submit|batch|stats|photo-info> [options]");
    console.error("  list [--status pending]");
    console.error("  get --reviewId <id>");
    console.error("  submit --reviewId <id> --action <action> [--reason <r>] [--reviewer <r>] [--conclusion <c>] [--disposition <d>] [--second-review <true>]");
    console.error("  batch --decisions <json-file>");
    console.error("  stats");
    console.error("  photo-info");
    process.exit(2);
  }
}
