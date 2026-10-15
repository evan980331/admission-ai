/**
 * Third-party TSV acquisition (research_only, pure functions, no I/O).
 * Handles two observed schemas:
 *  - sieve schema (33 cols): school_key..filter_status incl. variant_index,
 *    filter_1..6 + ocr_filter_1..6 (raw/parsed pairs), dep_name/enrollment
 *    often empty (111-113 mirrors).
 *  - utw115 schema (18 cols): dep_key..rate_combined, names+enrollment filled.
 * Raw strings are preserved verbatim; nothing is zero-filled; unknowns stay
 * null. Multi-variant rows (same dep_key, variant_index>1) are kept separate
 * with occurrence tracking — never auto-merged.
 */

export const TSV_PARSER_VERSION = "tsv-acquire-v0.1.0";

export interface TsvCandidate {
  year: number;
  schoolKey: string;
  depKey: string;
  variantIndex: number;
  depName: string | null;
  enrollment: string | null;
  subjects: Record<string, string | null>;
  rates: Record<string, string | null>;
  /** Parsed filter cells filter_1..6 (sieve schema) or [] (utw115 schema). */
  filters: (string | null)[];
  /** Raw OCR cells ocr_filter_1..6 (sieve schema) or [] (utw115 schema). */
  ocrRaw: (string | null)[];
  /** Raw excess cell (UTW-114 filter_excess 有/--); null when schema lacks it. */
  excess: string | null;
  status: string | null;
  raw: Record<string, string>;
}

export interface TsvManifest {
  sourceName: string;
  sourceUrl: string | null;
  academicYear: number;
  retrievedAt: string;
  sha256: string;
  bytes: number;
  parserVersion: string;
  rowCount: number;
  uniqueDeps: number;
  multiVariantDeps: number;
}

const nullish = (v: string | undefined): string | null => {
  if (v === undefined) return null;
  const t = v.trim();
  return t === "" ? null : t;
};

export function parseTsv(text: string): { header: string[]; rows: Record<string, string>[] } {
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length === 0) throw new Error("empty TSV");
  const header = lines[0]!.split("\t");
  const rows = lines.slice(1).map((l) => {
    const cells = l.split("\t");
    const o: Record<string, string> = {};
    header.forEach((h, i) => { o[h] = cells[i] ?? ""; });
    return o;
  });
  return { header, rows };
}

const SUBJECT_ORDER = ["chinese", "english", "math_a", "math_b", "social", "science", "eng_listen"] as const;
const HEADER_SUBJECTS = ["check_chinese", "check_english", "check_math_a", "check_math_b", "check_social", "check_science", "check_eng_listen"] as const;
const HEADER_RATES = ["rate_chinese", "rate_english", "rate_math_a", "rate_math_b", "rate_social", "rate_science", "rate_combined"] as const;

function pickInt(v: string | undefined, fallback: number): number {
  const n = Number((v ?? "").trim());
  return Number.isInteger(n) && n >= 1 ? n : fallback;
}

export function toCandidate(year: number, r: Record<string, string>): TsvCandidate {
  const subjects: Record<string, string | null> = {};
  HEADER_SUBJECTS.forEach((h, i) => { subjects[SUBJECT_ORDER[i]!] = h in r ? nullish(r[h]) : null; });
  const rates: Record<string, string | null> = {};
  HEADER_RATES.forEach((h, i) => {
    rates[i < 6 ? SUBJECT_ORDER[i]! : "combined"] = h in r ? nullish(r[h]) : null;
  });
  const filters: (string | null)[] = [];
  const ocrRaw: (string | null)[] = [];
  for (let i = 1; i <= 6; i++) {
    if (`filter_${i}` in r) filters.push(nullish(r[`filter_${i}`]));
    if (`ocr_filter_${i}` in r) ocrRaw.push(nullish(r[`ocr_filter_${i}`]));
  }
  const excess = "filter_excess" in r ? nullish(r["filter_excess"]) : null;
  return {
    year,
    schoolKey: (r["school_key"] ?? "").trim(),
    depKey: (r["dep_key"] ?? "").trim(),
    variantIndex: pickInt(r["variant_index"], 1),
    depName: nullish(r["dep_name"]),
    enrollment: nullish(r["enrollment"] ?? r["enrollment_114"]),
    subjects,
    rates,
    filters,
    ocrRaw,
    excess,
    status: nullish(r["filter_status"]),
    raw: { ...r },
  };
}

export interface AcquireResult {
  candidates: TsvCandidate[];
  manifest: Omit<TsvManifest, "retrievedAt" | "sha256" | "bytes" | "rowCount" | "uniqueDeps" | "multiVariantDeps"> & {
    rowCount: number; uniqueDeps: number; multiVariantDeps: number;
  };
  coverage: {
    rows: number;
    uniqueDeps: number;
    multiVariantDeps: number;
    emptyName: number;
    emptyEnrollment: number;
    statusCounts: Record<string, number>;
  };
}

export function acquireTsv(year: number, text: string, source: { sourceName: string; sourceUrl: string | null }): AcquireResult {
  const { rows } = parseTsv(text);
  const candidates = rows.map((r) => toCandidate(year, r));
  const deps = new Map<string, number>();
  for (const c of candidates) deps.set(c.depKey, (deps.get(c.depKey) ?? 0) + 1);
  const statusCounts: Record<string, number> = {};
  for (const c of candidates) {
    const k = c.status ?? "(null)";
    statusCounts[k] = (statusCounts[k] ?? 0) + 1;
  }
  const multi = [...deps.values()].filter((n) => n > 1).length;
  return {
    candidates,
    manifest: {
      sourceName: source.sourceName,
      sourceUrl: source.sourceUrl,
      academicYear: year,
      parserVersion: TSV_PARSER_VERSION,
      rowCount: candidates.length,
      uniqueDeps: deps.size,
      multiVariantDeps: multi,
    },
    coverage: {
      rows: candidates.length,
      uniqueDeps: deps.size,
      multiVariantDeps: multi,
      emptyName: candidates.filter((c) => c.depName === null).length,
      emptyEnrollment: candidates.filter((c) => c.enrollment === null).length,
      statusCounts,
    },
  };
}
