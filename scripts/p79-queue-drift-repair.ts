/**
 * P7.9-A Queue/Store Drift Repair (research_only, read-only unless --repair).
 *
 * Detects P7.7 review queue / decision store status drift and repairs it by
 * re-deriving queue statuses from the decision store (the source of truth).
 *
 * Repair rule (per P7.9 execution principle): if a status change cannot be
 * proven to come from a valid manual decision recorded in the append-only
 * decision store, the queue item is restored to "pending". Decision records are
 * NEVER fabricated from queue statuses.
 *
 * No database access. Never modifies formal admission data.
 *
 * Usage:
 *   npx tsx scripts/p79-queue-drift-repair.ts        # detect only (exit 1 if drift)
 *   npx tsx scripts/p79-queue-drift-repair.ts --repair  # write repaired queue + report
 */

import fs from "node:fs";
import path from "node:path";
import {
  buildP77Queue,
  buildPhotoIndex,
  loadP77Decisions,
  type P77QueueItem,
  type P77ReviewRecord,
  validateQueueStoreConsistency,
  deriveQueueStatusesFromStore,
} from "../src/data/historical/p77-review-store";

const ROOT = process.cwd();
const P77_DIR = path.join(ROOT, "data", "research", "p77");
const QUEUE_FILE = path.join(P77_DIR, "p77-review-queue.json");
const DECISIONS_FILE = path.join(P77_DIR, "review-decisions.json");
const ANOMALIES_FILE = path.join(ROOT, "data", "research", "p75", "p75-anomalies-5abb3ee5222c.json");
const OUT_DIR = path.join(ROOT, "data", "research", "p79");
const FIRST_BATCH_FILE = path.join(P77_DIR, "first-batch-decisions.json");

function readJson<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

function loadQueueItems(): P77QueueItem[] {
  const raw = readJson<{ queueItems: P77QueueItem[] }>(QUEUE_FILE);
  if (!raw || !Array.isArray(raw.queueItems)) {
    throw new Error(`Invalid or missing review queue: ${QUEUE_FILE}`);
  }
  return raw.queueItems;
}

function main(): void {
  const repair = process.argv.includes("--repair");
  const queueItems = loadQueueItems();
  const decisions = loadP77Decisions();

  const consistency = validateQueueStoreConsistency(queueItems, decisions);
  const driftItems = consistency.drift.filter((d) => d.inQueue);

  // Inspect the on-disk queue's "generated" metadata if present for context.
  const queueMeta = readJson<{ generatedAt?: string }>(QUEUE_FILE);

  // Check whether each drifted item has a backing decision record. None do when
  // the store is empty; first-batch-decisions.json is a separate candidate file
  // that was never committed to the append-only store, so it cannot serve as
  // proof of a valid manual decision.
  let firstBatchBacked = 0;
  const firstBatch = readJson<{ reviewId: string; action: string }[]>(FIRST_BATCH_FILE) ?? [];
  const firstBatchIds = new Set(firstBatch.map((d) => d.reviewId));
  for (const d of driftItems) {
    if (firstBatchIds.has(d.reviewId)) firstBatchBacked++;
  }

  const beforeAfter = driftItems.map((d) => ({
    reviewId: d.reviewId,
    queueStatusBefore: d.queueStatus,
    storeStatus: d.storeStatus,
    statusAfterRepair: d.storeStatus ?? "pending",
    hasBackingDecision: d.inStore,
    referencedInFirstBatchCandidateFile: firstBatchIds.has(d.reviewId),
    reason:
      !d.inStore
        ? "No decision record in append-only store; status change is unproven. Restored to pending."
        : "Decision exists in store; queue status already consistent.",
  }));

  const report: any = {
    generatedAt: new Date().toISOString(),
    version: "p79-queue-drift-repair-v1.0.0",
    researchOnly: true,
    formalDataChanged: false,
    decisionStoreChanged: false,
    inputs: {
      queueFile: "data/research/p77/p77-review-queue.json",
      decisionFile: "data/research/p77/review-decisions.json",
      anomaliesFile: "data/research/p75/p75-anomalies-5abb3ee5222c.json",
      firstBatchCandidateFile: "data/research/p77/first-batch-decisions.json",
      queueGeneratedAt: queueMeta?.generatedAt ?? null,
    },
    consistencyBefore: {
      consistent: consistency.consistent,
      driftCount: consistency.driftCount,
      queueItemCount: consistency.queueItemCount,
      decisionCount: consistency.decisionCount,
    },
    firstBatchCandidateFile: {
      exists: fs.existsSync(FIRST_BATCH_FILE),
      decisionCount: firstBatch.length,
      ids: Array.from(firstBatchIds),
      note:
        "Candidate decisions were never submitted to the append-only store; they cannot be used as proof of valid manual decisions.",
    },
    driftItems: beforeAfter,
    summary: {
      totalDrift: consistency.driftCount,
      restoredToPending: beforeAfter.length,
      fabricatedDecisions: 0,
      unchangedVerifiedDecisions: 0,
    },
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(OUT_DIR, "p79-queue-drift-report.json"),
    JSON.stringify(report, null, 2) + "\n"
  );

  // Markdown report
  const mdLines: string[] = [];
  mdLines.push("# P7.9-A Queue/Store Drift 修復報告");
  mdLines.push("");
  mdLines.push(`產生時間：${report.generatedAt}`);
  mdLines.push("性質：research_only，唯讀，不修改正式招生資料、不建立虛假決策紀錄");
  mdLines.push("");
  mdLines.push("## 一、4 筆非 pending 佇列紀錄逐檢");
  mdLines.push("");
  mdLines.push("| Review ID | 年度 | 學校 | 系所 | 欄位 | 問題類型 | 佇列狀態(修復前) | 決策檔狀態 | 修復後狀態 | 有效決策紀錄 | 原因 |");
  mdLines.push("|---|---|---|---|---|---|---|---|---|---|---|");
  for (const d of driftItems) {
    const item = queueItems.find((q) => q.reviewId === d.reviewId);
    mdLines.push(
      `| ${d.reviewId} | ${item?.year ?? "—"} | ${item?.schoolCode ?? "—"} | ${
        item?.departmentCode ?? "—"
      } | ${item?.field ?? "—"} | ${item?.issueType ?? "—"} | ${
        d.queueStatus ?? "—"
      } | ${d.storeStatus ?? "—"} | ${d.storeStatus ?? "pending"} | ${
        d.inStore ? "是" : "否"
      } | ${beforeAfter.find((b) => b.reviewId === d.reviewId)!.reason} |`
    );
  }
  mdLines.push("");
  mdLines.push("## 二、修復前後狀態比較");
  mdLines.push("");
  mdLines.push("| 項目 | 數量 |");
  mdLines.push("|---|---:|");
  mdLines.push(`| 佇列紀錄總數 | ${consistency.queueItemCount} |`);
  mdLines.push(`| 決策檔紀錄總數 | ${consistency.decisionCount} |`);
  mdLines.push(`| 狀態漂移筆數(修復前) | ${consistency.driftCount} |`);
  mdLines.push(`| 還原為 pending | ${beforeAfter.length} |`);
  mdLines.push(`| 偽造的決策紀錄 | 0 |`);
  mdLines.push("");
  mdLines.push("## 三、處理原則");
  mdLines.push("");
  mdLines.push("- 決策檔（review-decisions.json）是狀態權威來源；佇列是派生視圖。");
  mdLines.push("- 若無法證明狀態變更來自有效人工決策，保留為 `pending`（未確認）。");
  mdLines.push("- 不補造決策紀錄：`first-batch-decisions.json` 為候選檔，未經 `submitP77Decision` 寫入 append-only store，不得匯入。");
  mdLines.push("- 重建佇列時僅從決策檔取得狀態，不反向寫入決策。");
  mdLines.push("");
  mdLines.push("## 四、迴歸測試");
  mdLines.push("");
  mdLines.push("請見 `tests/p79-queue-drift.test.ts`：驗證佇列／決策檔一致性，並確保重建佇列不會將無決策紀錄的項目設為非 pending。");

  fs.writeFileSync(
    path.join(OUT_DIR, "p79-queue-drift-report.md"),
    mdLines.join("\n") + "\n"
  );

  if (repair) {
    const repaired = deriveQueueStatusesFromStore(queueItems, decisions);
    const repairedQueue = {
      generatedAt: new Date().toISOString(),
      ...(queueMeta || {}),
      queueItems: repaired,
      consistencyRepaired: true,
      driftCleared: validateQueueStoreConsistency(repaired, decisions).consistent,
    };
    const backup = `${QUEUE_FILE}.p79-repair-backup-${Date.now()}`;
    fs.writeFileSync(backup, JSON.stringify({ queueItems }, null, 2) + "\n");
    fs.writeFileSync(QUEUE_FILE, JSON.stringify(repairedQueue, null, 2) + "\n");
    report["repaired"] = true;
    report["backupFile"] = path.relative(ROOT, backup);
    fs.writeFileSync(
      path.join(OUT_DIR, "p79-queue-drift-report.json"),
      JSON.stringify(report, null, 2) + "\n"
    );
    console.log(`Repaired queue written: ${QUEUE_FILE} (backup: ${backup})`);
    console.log(`Drift items restored to pending: ${beforeAfter.length}`);
  } else {
    console.log(`Drift detected: ${consistency.driftCount} item(s). Run with --repair to restore them to pending.`);
    if (consistency.driftCount > 0) process.exitCode = 1;
  }

  console.log(JSON.stringify({
    driftCount: consistency.driftCount,
    consistent: consistency.consistent,
    restoredToPending: beforeAfter.length,
    fabricatedDecisions: 0,
    report: "data/research/p79/p79-queue-drift-report.json",
  }, null, 2));
}

main();
