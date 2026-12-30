/**
 * Sieve single-report acquisition planner (research-only).
 * Default dry-run: plans what WOULD be fetched from the manifest, touches nothing.
 * Live mode is fail-closed: cac.edu.tw robots.txt is Disallow:/ (see
 * src/data/acquisition/browser/policy); without site authorization the run is
 * recorded as blocked and nothing is fetched. No bulk HTTP, no bypasses.
 */
import fs from "node:fs";
import path from "node:path";
import { accessPolicyLines } from "../src/data/acquisition/browser/policy";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "data", "research", "acquisition");

export interface PlanItem {
  report: string;
  action: "fetch-missing" | "skip-present" | "blocked-policy";
  detail: string;
}

export function planSingleReport(report: string, manifest: { reports: Record<string, { imageSha?: string }> }): PlanItem[] {
  const r = manifest.reports[report];
  if (!r) return [{ report, action: "blocked-policy", detail: "unknown report (not in manifest); refusing invented URLs" }];
  if (r.imageSha) {
    return [{ report, action: "skip-present", detail: "image present with sha; same-hash refetch creates no copy (idempotent)" }];
  }
  return [{ report, action: "fetch-missing", detail: "image absent; single-report CDP capture would be scheduled after authorization" }];
}

/** Idempotency: same sha -> reuse path, no duplicate. New bytes -> versioned path. */
export function resolveImagePath(report: string, sha: string, existing: { sha: string; path: string }[]): { path: string; fresh: boolean } {
  const hit = existing.find((e) => e.sha === sha);
  if (hit) return { path: hit.path, fresh: false };
  const dated = new Date().toISOString().slice(0, 10);
  return { path: `data/raw/official/114/apply-sieve/report/114_${report}.${dated}.png`, fresh: true };
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  for (const l of accessPolicyLines()) console.error(l);
  const report = arg("--report") ?? "";
  const live = process.argv.includes("--live");
  if (!/^\d{3}$/.test(report)) {
    console.error("usage: acquire-sieve-report --report NNN [--dry-run] [--live]");
    process.exit(2);
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(OUT, "reports.json"), "utf8"));
  const plan = planSingleReport(report, manifest);
  fs.mkdirSync(OUT, { recursive: true });
  const log = path.join(OUT, "runs.jsonl");
  const entry: Record<string, unknown> = {
    ts: new Date().toISOString(), report, dryRun: !live,
    plan, research_only: true,
  };
  if (live) {
    entry["outcome"] = "blocked: site authorization unconfirmed (robots Disallow:/); no navigation performed";
    fs.appendFileSync(log, JSON.stringify(entry) + "\n");
    console.error("refused: live acquisition blocked on site authorization; recorded to runs.jsonl");
    process.exit(3);
  }
  console.log(JSON.stringify(entry, null, 2));
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/acquire-sieve-report.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
