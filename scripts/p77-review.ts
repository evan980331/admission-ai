/**
 * P7.7 Human Review CLI (research_only, read-only unless submitting).
 *
 * Commands:
 *   list       List the review queue (sorted by priority/issue/year/school/dept).
 *   get        Show a single review task by reviewId.
 *   submit     Submit a review decision (append-only, file-backed).
 *   stats      Show queue statistics.
 *
 * Store: data/research/p77/review-decisions.json
 * Queue:  data/research/p77/p77-review-queue.json  (built by p76-build-review-queue.ts)
 *
 * No database access, no formal data writes.
 *
 * Usage:
 *   npx tsx scripts/p77-review.ts list [--report p77] [--status pending]
 *   npx tsx scripts/p77-review.ts get --reviewId p75:xxxx
 *   npx tsx scripts/p77-review.ts submit --reviewId p75:xxxx --action confirm_issue --reason "..." --reviewer "reviewer1"
 *   npx tsx scripts/p77-review.ts stats
 */

import fs from "node:fs";
import path from "node:path";
import {
  buildP77Queue,
  countByIssueType,
  countByStatus,
  getP77Task,
  hasDecision,
  loadP77Decisions,
  pendingReview,
  submitP77Decision,
  type P77Action,
  type P77ReviewRecord,
} from "../src/data/historical/p77-review-store";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const P77_DIR = path.join(process.cwd(), "data", "research", "p77");
const QUEUE_FILE = path.join(P77_DIR, "p77-review-queue.json");

function loadQueue(): any {
  try {
    return JSON.parse(fs.readFileSync(QUEUE_FILE, "utf8"));
  } catch {
    return null;
  }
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
  // stable sort: already sorted in build; just filter
  console.log(`P7.7 Review Queue (${filtered.length} of ${queue.uniqueAnomalies} unique anomalies)`);
  console.log(`Source anomalies: ${queue.totalAnomalies}, needs review: ${queue.needsReviewCount}`);
  console.log("");
  console.log("| Review ID | Issue | Pri | Year | School | Dept | Field | Status | SHA |");
  console.log("|-----------|-------|-----|------|--------|------|-------|--------|-----|");
  for (const q of filtered.slice(0, 100)) {
    console.log(`| ${q.reviewId} | ${q.issueType} | ${q.priority} | ${q.year} | ${q.schoolCode} | ${q.departmentCode ?? "—"} | ${q.field} | ${q.status} | ${q.sourceSha256 ?? "—"} |`);
  }
  if (filtered.length > 100) console.log(`（... 共 ${filtered.length} 筆，僅顯示前 100 筆）`);
  console.log("");
  console.log("By category:", JSON.stringify(queue.byCategory));
  console.log("By priority:", JSON.stringify(queue.byPriority));
  console.log("By status:", JSON.stringify(queue.byStatus));
}

function cmdGet(args: string[]): void {
  const reviewId = arg("--reviewId");
  if (!reviewId) {
    console.error("--reviewId required");
    process.exit(2);
  }
  const { record, decision } = getP77Task(reviewId);
  if (!record) {
    console.error(`No review record for ${reviewId}. Build queue first or submit a decision.`);
    process.exit(2);
  }
  console.log(JSON.stringify({ record, decision, hasDecision: hasDecision(reviewId) }, null, 2));
}

function cmdSubmit(args: string[]): void {
  const reviewId = arg("--reviewId");
  const action = arg("--action");
  const reason = arg("--reason");
  const reviewer = arg("--reviewer");
  const conclusion = arg("--conclusion");
  const disposition = arg("--disposition");
  const secondReview = arg("--second-review");

  if (!reviewId) {
    console.error("--reviewId required");
    process.exit(2);
  }
  if (!action) {
    console.error("--action required (start_review|confirm_issue|confirm_valid|needs_evidence|mark_superseded)");
    process.exit(2);
  }

  const input = {
    reviewId,
    action: action as P77Action,
    reason: reason ?? undefined,
    reviewer: reviewer ?? null,
    reviewerConclusion: conclusion ?? undefined,
    dispositionSuggestion: disposition ?? undefined,
    needsSecondReview: secondReview === "true",
  };

  try {
    const rec = submitP77Decision(input);
    console.log(JSON.stringify({ submitted: true, reviewId: rec.reviewId, status: rec.status, updatedAt: rec.updatedAt, historyLength: rec.history.length }, null, 2));
  } catch (e: unknown) {
    console.error("Submit failed:", e instanceof Error ? e.message : String(e));
    process.exit(1);
  }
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
  case "stats": {
    cmdStats();
    break;
  }
  default: {
    console.error("Usage: npx tsx scripts/p77-review.ts <list|get|submit|stats> [options]");
    console.error("  list [--status pending]");
    console.error("  get --reviewId <id>");
    console.error("  submit --reviewId <id> --action <action> [--reason <r>] [--reviewer <r>] [--conclusion <c>] [--disposition <d>] [--second-review <true>]");
    console.error("  stats");
    process.exit(2);
  }
}
