/**
 * Semi-auto sieve image batch capture (research_only).
 * Default --dry-run: plans from queue + manifest, touches nothing (no browser).
 * --live: reads ONLY already-open tabs on loopback CDP whose URL matches a
 * queued CAC report page; never navigates, never fetches. Saves PNG + meta
 * (SHA-256 recorded); same SHA never duplicates; failures recorded for
 * resume (re-run skips captured). Writes stay under data/research/p5r/captures/.
 * Usage:
 *   npx tsx scripts/p5r-capture-sieve-batch.ts --dry-run
 *   npx tsx scripts/p5r-capture-sieve-batch.ts --live [--port 9222] [--tries 3]
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { listTargets, defaultWsEvaluate } from "../src/data/acquisition/browser/cdp";
import {
  CAPTURE_QUEUE_VERSION, SIEVE_IMAGE_READBACK_EXPR, planQueue, runQueue, summarizeAttempts,
  type ManifestState, type QueueItem,
} from "../src/data/sieve/capture-queue";

const ROOT = process.cwd();
const QUEUE_FILE = path.join(ROOT, "data", "research", "p5r", "capture-queue.json");
const OUT_DIR = path.join(ROOT, "data", "research", "p5r", "captures");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function readState(): ManifestState {
  const st: ManifestState = {};
  if (!fs.existsSync(OUT_DIR)) return st;
  for (const f of fs.readdirSync(OUT_DIR)) {
    if (!f.endsWith(".meta.json")) continue;
    try {
      const m = JSON.parse(fs.readFileSync(path.join(OUT_DIR, f), "utf8")) as { path?: string; sha256?: string };
      if (m.path && m.sha256) st[m.path] = { sha256: m.sha256 };
    } catch { /* corrupt meta = treat as absent; never crash the queue */ }
  }
  return st;
}

async function main(): Promise<void> {
  const live = process.argv.includes("--live");
  const port = Number(arg("--port") ?? 9222);
  const tries = Number(arg("--tries") ?? 3);
  if (!fs.existsSync(QUEUE_FILE)) {
    console.error(`queue file missing: ${path.relative(ROOT, QUEUE_FILE)} (create it first; see p5r docs)`);
    process.exit(2);
  }
  const items = JSON.parse(fs.readFileSync(QUEUE_FILE, "utf8")) as QueueItem[];
  const plans = planQueue(items, readState());
  if (!live) {
    console.log(JSON.stringify({ mode: "dry-run", version: CAPTURE_QUEUE_VERSION, plans }, null, 1));
    return;
  }
  const tabs = await listTargets(port);
  const byUrl = new Map(tabs.map((t) => [t.url, t.webSocketDebuggerUrl]));
  const savedBytes = new Map<string, { pngBase64: string; src: string }>();
  const results = await runQueue(
    plans,
    (pageUrl) => byUrl.get(pageUrl) ?? null,
    async (wsUrl, pageUrl) => {
      const raw = await defaultWsEvaluate(wsUrl, SIEVE_IMAGE_READBACK_EXPR);
      const snap = JSON.parse(raw) as { ok?: boolean; reason?: string; src?: string; png?: string };
      if (!snap.ok || typeof snap.png !== "string") throw new Error(`readback failed: ${snap.reason ?? "unknown"}`);
      const b64 = snap.png.split(",")[1] ?? "";
      if (!b64) throw new Error("readback returned empty pixels");
      savedBytes.set(pageUrl, { pngBase64: b64, src: snap.src ?? "" });
      return { pngBase64: b64, src: snap.src ?? "" };
    },
    (b64) => crypto.createHash("sha256").update(Buffer.from(b64, "base64")).digest("hex"),
    tries,
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const r of results) {
    if (r.outcome !== "captured" || !r.sha256) continue;
    const got = savedBytes.get(r.item.pageUrl);
    if (!got) continue;
    const buf = Buffer.from(got.pngBase64, "base64");
    const dup = Object.entries(readState()).find(([, v]) => v.sha256 === r.sha256);
    if (dup) continue; // same bytes under another path: record only, never duplicate
    fs.writeFileSync(path.join(OUT_DIR, path.basename(r.item.imageRelPath)), buf);
    fs.writeFileSync(path.join(OUT_DIR, path.basename(r.item.imageRelPath) + ".meta.json"), JSON.stringify({
      path: r.item.imageRelPath, sha256: r.sha256, bytes: buf.length,
      pageUrl: r.item.pageUrl, capturedAt: new Date().toISOString(),
      method: "operator-opened-tab + loopback-CDP canvas readback (zero new requests)",
      originVerified: false, attempts: r.attempts, captureQueueVersion: CAPTURE_QUEUE_VERSION,
    }, null, 1) + "\n");
  }
  const log = { ts: new Date().toISOString(), version: CAPTURE_QUEUE_VERSION, summary: summarizeAttempts(results), results };
  fs.writeFileSync(path.join(OUT_DIR, `run-${Date.now()}.json`), JSON.stringify(log, null, 1));
  console.log(JSON.stringify({ mode: "live", summary: log.summary }, null, 1));
  if (log.summary["failed"]! > 0) process.exit(1);
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p5r-capture-sieve-batch.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
