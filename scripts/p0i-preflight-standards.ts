/**
 * P0-I.1 READ-ONLY preflight for the verified five-standard import.
 * Stage 1 of a two-stage flow: this script NEVER writes. It plans the
 * import (expected inserts + cells, existing-key conflicts, content diffs,
 * source evidence state, blocking conditions, rollback impact) against the
 * live DB read-only (BEGIN READ ONLY … ROLLBACK).
 * Stage 2 (formal write) is intentionally absent here and requires a
 * separate authorized migration run.
 * Usage: npx tsx scripts/p0i-preflight-standards.ts [--json out.json]
 */
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";
import { allVerifiedCells, findCellConflicts, VERIFIED_TABLES } from "../src/domain/eligibility/verified-standards";

dotenv.config({ path: ".env.local" });
dotenv.config();

const ROOT = process.cwd();
const DRAFT = "verified_score_standards";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = new pg.Client({ connectionString: url, statement_timeout: 20000 });
  await client.connect();
  const report: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    mode: "read-only preflight (stage 1 of 2; no writes)",
    expectedInserts: 0,
    expectedCells: 0,
    existingKeys: 0,
    identicalExistingKeys: 0,
    conflicts: [] as unknown[],
    evidence: {} as Record<string, unknown>,
    blockingConditions: [] as string[],
    rollbackImpact: "",
  };
  try {
    await client.query("BEGIN READ ONLY");
    // Expected payload
    const incoming = allVerifiedCells();
    report.expectedInserts = incoming.size;
    report.expectedCells = [...incoming.values()].reduce((n, r) => n + r.length, 0);

    // Existing formal rows (table may not exist yet)
    let existing: Map<string, string[]> = new Map();
    const exists = await client.query(
      `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = $1) AS e`,
      [DRAFT],
    );
    report.tableExists = exists.rows[0].e;
    if (report.tableExists) {
      const r = await client.query(
        `SELECT year, subject, top_standard, high_standard, average_standard, low_standard, bottom_standard FROM ${DRAFT}`,
      );
      for (const row of r.rows) {
        existing.set(`${row.year}|${row.subject}`, [row.top_standard, row.high_standard, row.average_standard, row.low_standard, row.bottom_standard].map(String));
      }
      report.existingKeys = r.rowCount ?? existing.size;
    } else {
      report.existingKeys = 0;
    }

    // Conflict + content-diff analysis
    const existingRows: Map<string, [number, number, number, number, number]> = new Map();
    for (const [k, v] of existing) {
      const [year, subject] = k.split("|");
      const [a, b, c, d, e] = v;
      existingRows.set(k, [Number(a), Number(b), Number(c), Number(d), Number(e)]);
      void year; void subject;
    }
    const incomingRows = new Map<string, [number, number, number, number, number]>();
    for (const [k, v] of incoming) incomingRows.set(k, v);
    report.conflicts = findCellConflicts(existingRows, incomingRows).map((c) => ({
      key: `${c.year}|${c.subject}`, incoming: c.incoming, existing: c.existing,
    }));
    // Content-diff summary: identical same-key rows vs extra DB keys not in payload.
    report.identicalExistingKeys = [...incomingRows.keys()].filter(
      (k) => existingRows.has(k) && existingRows.get(k)?.join("/") === incomingRows.get(k)?.join("/"),
    ).length;
    report.extraExistingKeys = [...existingRows.keys()].filter((k) => !incomingRows.has(k));

    // Evidence state (honest, per year)
    report.evidence = Object.fromEntries(
      Object.entries(VERIFIED_TABLES).map(([y, t]) => [y, {
        sha256: t.verification.sha256,
        bytes: t.verification.pdfBytes,
        fileEvidence: t.verification.fileEvidence,
        valuesConfirmed: true,
        dbImported: false,
      }]),
    );

    // Blocking conditions (fail-closed; never relaxed by this script).
    const notCellVerified = Object.values(VERIFIED_TABLES)
      .filter((t) => t.verification.fileEvidence !== "frozen")
      .map((t) => t.year);
    report.blockingConditions = [
      ...(notCellVerified.length > 0
        ? [`years ${notCellVerified.join(",")} carry fileEvidence != "frozen" (${notCellVerified.map((y) => `${y}: ${VERIFIED_TABLES[y].verification.fileEvidence}`).join("; ")}): if the formal table trust policy requires all ${report.expectedCells} cells to be independently file-verified, formal write is BLOCKED`]
        : []),
      "stage 2 (formal write) requires a separate authorized migration run; this script never writes",
      `${(report.conflicts as unknown[]).length > 0 ? "same-key content differences present — ABORT" : "no same-key content differences"}`,
    ];

    // Rollback impact (read-only assessment)
    report.rollbackImpact = report.existingKeys === 0
      ? "DROP TABLE verified_score_standards removes only the 90 new rows; no legacy data affected."
      : `DROP TABLE would remove ${report.existingKeys} existing rows (verify before any rollback).`;

    // Legacy TEST isolation check
    const legacy = await client.query("SELECT COUNT(*)::int AS c FROM score_statistics");
    report.legacyTestRows = legacy.rows[0].c;
    report.legacyIsolation = report.legacyTestRows === 30
      ? "score_statistics still 30 TEST rows; new table never reads them."
      : "unexpected score_statistics count — investigate before import.";
    await client.query("ROLLBACK");
  } finally {
    await client.end();
  }
  const out = arg("--json");
  const text = JSON.stringify(report, null, 1);
  if (out) {
    fs.mkdirSync(path.dirname(path.join(ROOT, out)), { recursive: true });
    fs.writeFileSync(path.join(ROOT, out), text + "\n");
  }
  console.log(text);
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p0i-preflight-standards.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exit(1);
  });
}
