/**
 * Unified 111-115 history pipeline (P4.9, pure functions, no I/O).
 * One code path for every year: acquired candidates -> canonical records
 * (identity-keyed, raw preserved) -> variant arbitration -> offset detection
 * -> verification buckets -> review queue + quality counts.
 * Same inputs always yield same outputs (idempotent); frozen evidence is
 * never rewritten here (freeze lives in p5r-freeze scripts).
 */
import { buildIdentityKey, normalizeName } from "./identity";
import { verifyRow, type CacEvidence, type UtwRow } from "./utw-verify";
import type { TsvCandidate } from "./tsv-acquire";

export const HISTORY_PIPELINE_VERSION = "history-pipeline-v0.1.0";

export interface CanonicalRecord {
  identityKey: string;
  year: number;
  schoolKey: string;
  depKey: string;
  groupName: string | null;
  enrollment: string | null;
  checks: Record<string, string | null>;
  rates: Record<string, string | null>;
  filters: (string | null)[];
  excess: string | null;
  tier: "third_party";
  kind: "third_party_value" | "ocr_candidate";
  provenance: { sourceName: string; sha256: string };
}

export function toCanonical(
  year: number, c: TsvCandidate, provenance: { sourceName: string; sha256: string },
): CanonicalRecord {
  const groupName = c.depName;
  return {
    identityKey: buildIdentityKey({
      year, schoolCode: c.schoolKey, departmentCode: c.depKey,
      programType: "application", groupName,
    }),
    year,
    schoolKey: c.schoolKey,
    depKey: c.depKey,
    groupName,
    enrollment: c.enrollment,
    checks: { ...c.subjects },
    rates: { ...c.rates },
    filters: [...c.filters],
    excess: c.excess,
    tier: "third_party",
    kind: c.ocrRaw.length > 0 ? "ocr_candidate" : "third_party_value",
    provenance,
  };
}

/** Variant arbitration: identical rows dedupe (keep lowest variant_index);
 * differing rows stay queued with their diff. Never auto-merges differences. */
export type VariantVerdict =
  | { type: "keep"; record: CanonicalRecord }
  | { type: "duplicate"; record: CanonicalRecord; of: number }
  | { type: "needs_review"; record: CanonicalRecord; diffVs: number; diffFields: string[] };

const comparable = (r: CanonicalRecord): string =>
  JSON.stringify([r.enrollment, r.checks, r.rates, r.filters, r.groupName]);

export function arbitrateVariants(records: CanonicalRecord[]): VariantVerdict[] {
  const byDep = new Map<string, CanonicalRecord[]>();
  for (const r of records) {
    const k = `${r.year}|${r.schoolKey}|${r.depKey}`;
    const arr = byDep.get(k) ?? [];
    arr.push(r);
    byDep.set(k, arr);
  }
  const out: VariantVerdict[] = [];
  for (const arr of byDep.values()) {
    if (arr.length === 1) {
      out.push({ type: "keep", record: arr[0]! });
      continue;
    }
    const first = arr[0]!;
    const firstSig = comparable(first);
    arr.forEach((r, i) => {
      if (i === 0) {
        out.push({ type: "keep", record: r });
        return;
      }
      if (comparable(r) === firstSig) {
        out.push({ type: "duplicate", record: r, of: 1 });
        return;
      }
      const a = JSON.parse(firstSig) as unknown[];
      const b = JSON.parse(comparable(r)) as unknown[];
      const fields = ["enrollment", "checks", "rates", "filters", "groupName"].filter((_, fi) => JSON.stringify(a[fi]) !== JSON.stringify(b[fi]));
      out.push({ type: "needs_review", record: r, diffVs: 1, diffFields: fields });
    });
  }
  return out;
}

/**
 * Offset detection: a dropped/inserted row shifts subsequent code->data
 * alignment (UTW-114 001: missing 資安組 shifted 562->582). Given ordered
 * code lists from two sources plus a name equality predicate, report maximal
 * shifted runs instead of N individual mismatches. Never re-pairs rows.
 */
export interface OffsetEvent {
  kind: "shift";
  codes: string[];
  direction: "source-missing-row" | "reference-missing-row" | "unknown";
  basis: string;
}

export function detectOffset(
  orderedCodes: string[],
  nameOf: (code: string) => string | null,
  refNameOf: (code: string) => string | null,
): OffsetEvent[] {
  const events: OffsetEvent[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length >= 2) {
      events.push({
        kind: "shift",
        codes: [...run],
        direction: "unknown",
        basis: `consecutive code/name mismatches at ${run.join(",")}; suspected dropped/inserted row OR systematic group divergence (e.g. 晨光 vs regular sharing codes); inspect per-row evidence, never auto-repair`,
      });
    }
    run = [];
  };
  for (const code of orderedCodes) {
    const a = normalizeName(nameOf(code));
    const b = normalizeName(refNameOf(code));
    if (a !== null && b !== null && a !== b) run.push(code);
    else flush();
  }
  flush();
  return events;
}

export type ClosureBucket = "cac_verified" | "utw_only_unverified" | "inconsistent" | "semantics_unknown" | "unmappable" | "insufficient_evidence";

export function verifyCanonical(
  r: CanonicalRecord,
  cac: CacEvidence,
): { bucket: ClosureBucket; basis: string[] } {
  const utw: UtwRow = {
    code: r.depKey,
    enroll: r.enrollment,
    filter1: r.filters[0] ?? null,
    filter2: r.filters[1] ?? null,
    filter3: r.filters[2] ?? null,
    excess: r.excess,
    name: r.groupName,
  };
  const v = verifyRow(utw, cac);
  return { bucket: v.bucket, basis: v.basis };
}
