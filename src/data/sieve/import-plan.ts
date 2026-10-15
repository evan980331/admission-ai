/**
 * Historical import planner (P4.8-E, pure functions, DRY-RUN ONLY).
 * Builds preview INSERT statements for verified rows; NOTHING here executes
 * against any database. Only buckets listed in TRAINABLE_BUCKETS pass;
 * third_party/research_only tiers and estimated/missing kinds are refused.
 * Identifiers come from caller-supplied maps (resolved via read-only SELECTs
 * by the runner). Unknown codes are reported, never invented.
 */

export const IMPORT_PLANNER_VERSION = "import-plan-v0.1.0";

/** Buckets allowed into an import preview. Everything else is refused. */
export const PREVIEW_BUCKETS = ["cac_verified"] as const;

export interface PreviewRow {
  year: number;
  depKey: string;
  subject: string;
  requirement: string | null;
  multiplier: number | null;
  threshold: string | null;
  sequenceNo: number | null;
  rawText: string;
  bucket: string;
  tier: string;
  kind: string;
  sourceId: string;
  fileSha256: string;
}

export interface PreviewIssue {
  depKey: string;
  subject: string;
  reason: string;
}

function esc(v: string): string {
  return `'${v.replace(/'/g, "''")}'`;
}

function lit(v: string | number | null): string {
  if (v === null) return "NULL";
  return typeof v === "number" ? String(v) : esc(v);
}

export function planPreview(
  rows: PreviewRow[],
  deptIds: Map<string, string>,
  programIds: Map<string, string>,
): { statements: string[]; issues: PreviewIssue[]; skipped: number } {
  const statements: string[] = [];
  const issues: PreviewIssue[] = [];
  let skipped = 0;
  const seen = new Set<string>();
  for (const r of rows) {
    if (!(PREVIEW_BUCKETS as readonly string[]).includes(r.bucket)) {
      skipped++;
      continue;
    }
    if (r.tier !== "official" && r.tier !== "university") {
      issues.push({ depKey: r.depKey, subject: r.subject, reason: `tier ${r.tier} not importable` });
      continue;
    }
    const deptId = deptIds.get(r.depKey);
    const progId = programIds.get(String(r.year));
    if (!deptId || !progId) {
      issues.push({ depKey: r.depKey, subject: r.subject, reason: "unmapped department or program (never invented)" });
      continue;
    }
    const key = [r.year, r.depKey, r.subject, r.sequenceNo ?? "∅"].join("|");
    if (seen.has(key)) {
      issues.push({ depKey: r.depKey, subject: r.subject, reason: `duplicate preview key ${key}` });
      continue;
    }
    seen.add(key);
    statements.push(
      `INSERT INTO historical_screening_rules (year, department_id, program_id, subject, requirement, multiplier, threshold, sequence_no, raw_text, tier, kind, source_id, file_sha256, parser_version, verified_status, reviewed_status) VALUES (${r.year}, ${esc(deptId)}::uuid, ${esc(progId)}::uuid, ${esc(r.subject)}, ${lit(r.requirement)}, ${lit(r.multiplier)}, ${lit(r.threshold)}, ${lit(r.sequenceNo)}, ${esc(r.rawText)}, ${esc(r.tier)}, ${esc(r.kind)}, ${esc(r.sourceId)}::uuid, ${esc(r.fileSha256)}, ${esc(IMPORT_PLANNER_VERSION)}, 'unverified', 'pending') ON CONFLICT DO NOTHING;`,
    );
  }
  return { statements, issues, skipped };
}

/** Read-only guard for the runner: only SELECT (incl. WITH..SELECT) passes. */
export function assertReadOnly(sql: string): void {
  if (!/^\s*(select\b|with\b)/i.test(sql)) {
    throw new Error("refusing non-SELECT statement in dry-run audit");
  }
}

export type ImportClass = "importable" | "needs_review" | "rejected";

export interface ClassifiedRow {
  identityKey: string;
  class: ImportClass;
  reasons: string[];
}

/**
 * Three-class triage for authorization preview. importable still requires
 * the separate authorization plan; this function only classifies.
 */
export function classifyForImport(rows: {
  identityKey: string;
  bucket: string;
  tier: string;
  kind: string;
  sourceVerified: boolean;
}[]): ClassifiedRow[] {
  return rows.map((r) => {
    const reasons: string[] = [];
    if (r.bucket === "inconsistent" || r.bucket === "unmappable") {
      reasons.push(`bucket ${r.bucket}: never importable`);
      return { identityKey: r.identityKey, class: "rejected", reasons };
    }
    if (r.kind === "estimated" || r.kind === "missing_unknown") {
      reasons.push(`kind ${r.kind}: never importable`);
      return { identityKey: r.identityKey, class: "rejected", reasons };
    }
    if (r.tier !== "official" && r.tier !== "university") {
      reasons.push(`tier ${r.tier}: third-party capped at review`);
      return r.bucket === "cac_verified" && r.sourceVerified
        ? { identityKey: r.identityKey, class: "needs_review", reasons: [...reasons, "verified but non-authoritative source"] }
        : { identityKey: r.identityKey, class: "rejected", reasons };
    }
    if (r.bucket === "cac_verified" && (r.kind === "human_confirmed" || r.kind === "official_value") && r.sourceVerified) {
      reasons.push("authorized-tier verified record; import pending separate approval");
      return { identityKey: r.identityKey, class: "importable", reasons };
    }
    reasons.push(`bucket ${r.bucket}: human review required`);
    return { identityKey: r.identityKey, class: "needs_review", reasons };
  });
}
