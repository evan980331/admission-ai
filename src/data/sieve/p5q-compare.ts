/**
 * P5-Q 008 auto-compare core (research_only, pure functions, no I/O).
 *
 * Compares 114 sieve OCR candidate rows (P5-G A-output tables) against
 * 115 parsed detail records. 115 is a REFERENCE, never the answer for 114:
 * quota/subject differences are classified as suspected annual change, not
 * as OCR errors, unless the OCR cell itself is malformed.
 *
 * Known input limits (see run manifest for hashes):
 * - "?" inside a cell forces suspected_ocr_error / field_semantics_uncertain
 *   (defense-in-depth; codepoint audit 2026-10-16 found zero literal-? in
 *   A-output/GT/UTW-TSV — earlier sightings were console-rendering artifacts).
 *   Names stay out of auto-pass pending dedicated normalization, not damage.
 * - "--", "*", "", null, "無" keep distinct semantics (AGENTS null rule).
 * - Image bytes are canvas-readback re-encodes (origin_verified=false), so
 *   every record carries sourceUnverified=true; nothing here is importable.
 */

export const P5Q_CODE_VERSION = "p5q-008-v1";

export type DiffCategory =
  | "high_confidence_match"
  | "format_diff_same_meaning"
  | "suspected_ocr_error"
  | "suspected_annual_change"
  | "dept_group_uncertain"
  | "field_semantics_uncertain"
  | "no_reference"
  | "source_unverified";

export interface Ocr114Row {
  code: string;
  occ: number;
  table: number;
  /** Raw cells; null = img2table silence (no content), never merged. */
  row: (string | null)[];
}

export interface Ref115 {
  code: string;
  quota: number | null;
  genderRequirement: string | null;
  subjectCount: number;
  multipliers: (number | null)[];
}

export interface CompareRecord {
  code: string;
  occ: number;
  table114: number | null;
  category: DiffCategory;
  confidence: number | null;
  basis: string[];
  diffTypes: string[];
  quota114: string | null;
  quota115: number | null;
  eq114: string | null;
  sourceUnverified: true;
  imageRef: string;
  coords: { x0: number; y0: number; x1: number; y1: number; source: string } | null;
  needsHumanReview: boolean;
}

const FULLWIDTH_OFFSET = 0xfee0;

export function normalizeCell(v: string | null): string | null {
  if (v === null) return null;
  let t = v.replace(/[\u00a0\u3000]/g, " ").trim();
  t = [...t].map((ch) => {
    const c = ch.codePointAt(0)!;
    if (c >= 0xff01 && c <= 0xff5e) return String.fromCodePoint(c - FULLWIDTH_OFFSET);
    return ch;
  }).join("");
  if (t === "") return "";
  return t;
}

export function hasDecodeDamage(v: string | null): boolean {
  return typeof v === "string" && v.includes("?");
}

export function eqFlagOf(row: (string | null)[]): string | null {
  for (let i = row.length - 1; i >= 0; i--) {
    const c = normalizeCell(row[i]);
    if (c === null || c === "") continue;
    return c;
  }
  return null;
}

function quotaOf(row: (string | null)[], quotaIdx: number): string | null {
  const raw = row[quotaIdx] ?? null;
  const n = normalizeCell(raw);
  if (n === null || n === "") return n;
  return /^\d+$/.test(n) ? n : raw;
}

export interface CompareInputs {
  rows114: Ocr114Row[];
  refs115: Map<string, Ref115>;
  quotaIdx: number;
  imageRef: string;
  coordsOf: (code: string) => CompareRecord["coords"];
}

/**
 * Row-level compare. Column semantics of A-output are provisional (008-only):
 * col0=code, col3=quota, last non-blank=eq flag; middle cells are an opaque
 * signature (per-cell semantics unverified). CJK name cells are excluded from
 * auto-pass by construction.
 */
export function compareRows(inp: CompareInputs): CompareRecord[] {
  const { rows114, refs115, quotaIdx, imageRef, coordsOf } = inp;
  const seen114 = new Set<string>();
  const out: CompareRecord[] = [];

  for (const r of rows114) {
    seen114.add(r.code);
    const basis: string[] = [];
    const diffTypes: string[] = [];
    const q114raw = r.row[quotaIdx] ?? null;
    const q114n = normalizeCell(q114raw);
    const q114 = q114n !== null && q114n !== "" && /^\d+$/.test(q114n) ? q114n : null;
    const eq = eqFlagOf(r.row);
    const ref = refs115.get(r.code);
    const damaged = r.row.some(hasDecodeDamage);

    if (!ref) {
      diffTypes.push("code-absent-in-115");
      basis.push("114 has code, 115 reference set has no such code; cannot verify either side");
      out.push({
        code: r.code, occ: r.occ, table114: r.table, category: "no_reference", confidence: null,
        basis, diffTypes, quota114: q114raw, quota115: null, eq114: eq,
        sourceUnverified: true, imageRef, coords: coordsOf(r.code), needsHumanReview: true,
      });
      continue;
    }

    if (q114 === null) {
      diffTypes.push("quota-unreadable-114");
      basis.push(`114 quota cell unreadable (${JSON.stringify(q114raw)}); 115 quota=${ref.quota}`);
      out.push({
        code: r.code, occ: r.occ, table114: r.table,
        category: damaged ? "suspected_ocr_error" : "field_semantics_uncertain",
        confidence: damaged ? 0.4 : 0.3, basis, diffTypes,
        quota114: q114raw, quota115: ref.quota, eq114: eq,
        sourceUnverified: true, imageRef, coords: coordsOf(r.code), needsHumanReview: true,
      });
      continue;
    }

    if (ref.quota === null) {
      diffTypes.push("quota-missing-115");
      basis.push(`114 quota=${q114}; 115 quota missing (null=missing, never 0)`);
      out.push({
        code: r.code, occ: r.occ, table114: r.table, category: "no_reference", confidence: null,
        basis, diffTypes, quota114: q114, quota115: null, eq114: eq,
        sourceUnverified: true, imageRef, coords: coordsOf(r.code), needsHumanReview: true,
      });
      continue;
    }

    const quotaAgree = Number(q114) === ref.quota;
    if (!quotaAgree) diffTypes.push(`quota-diff(114=${q114},115=${ref.quota})`);
    if (damaged) diffTypes.push("decode-damage(?)");
    if (eq !== null && eq !== "*" && eq !== "--") diffTypes.push(`eq-unexpected(${eq})`);

    let category: DiffCategory;
    let confidence: number;
    if (quotaAgree && !damaged && (eq === "*" || eq === null)) {
      category = "high_confidence_match";
      confidence = 0.9;
      basis.push(`code+quota(${q114})+eq(${eq}) agree; no decode damage; 115 used as consistency reference only`);
    } else if (quotaAgree && !damaged && eq === "--") {
      category = "format_diff_same_meaning";
      confidence = 0.75;
      basis.push(`quota agrees; eq flag "--" vs 115-side absence of star is a format-level difference pending semantic confirmation`);
    } else if (!quotaAgree && !damaged) {
      category = "suspected_annual_change";
      confidence = 0.6;
      basis.push(`quota differs across years (114=${q114}, 115=${ref.quota}); treated as annual-change candidate, NOT an OCR error`);
    } else {
      category = "suspected_ocr_error";
      confidence = 0.4;
      basis.push(`row carries decode damage or unexpected flag; quota114=${q114} vs quota115=${ref.quota}; requires strip-level human check`);
    }
    basis.push("CJK name cells excluded from auto decisions (pending dedicated normalization, not damage); source canvas-readback unverified");

    out.push({
      code: r.code, occ: r.occ, table114: r.table, category, confidence,
      basis, diffTypes, quota114: q114, quota115: ref.quota, eq114: eq,
      sourceUnverified: true, imageRef, coords: coordsOf(r.code), needsHumanReview: category !== "high_confidence_match",
    });
  }

  // 115-only codes (e.g. new/deleted departments across years).
  for (const [code, ref] of refs115) {
    if (seen114.has(code)) continue;
    out.push({
      code, occ: 0, table114: null, category: "no_reference", confidence: null,
      basis: [`115 has ${code} (quota=${ref.quota}) with no 114 OCR row; may be new/renamed department, not an error on either side`],
      diffTypes: ["code-absent-in-114"], quota114: null, quota115: ref.quota, eq114: null,
      sourceUnverified: true, imageRef, coords: coordsOf(code), needsHumanReview: true,
    });
  }

  out.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : a.occ - b.occ));
  return out;
}

export function summarize(records: CompareRecord[]): Record<string, number> {
  const s: Record<string, number> = { total: records.length, high_confidence_match: 0, human_review: 0 };
  for (const r of records) {
    s[r.category] = (s[r.category] ?? 0) + 1;
    if (r.needsHumanReview) s.human_review++;
  }
  return s;
}
