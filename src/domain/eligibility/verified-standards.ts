/**
 * P0-E operator-verified five-standard tables (pure data, no DB, no network).
 *
 * Values below were hand-checked by the operator against the three official
 * CEEC PDFs (115 + 114 各科成績標準一覽表, 111 工作報告 p85): all 90 cells
 * confirmed correct. DO NOT edit these numbers without a new operator check.
 *
 * Evidence levels, stated honestly:
 * - "使用者人工確認數值": DONE (operator confirmed every cell).
 * - "程式已完成來源證據驗證": PENDING — the PDFs are not in the workdir,
 *   so no SHA-256 / frozen-file evidence exists yet. Trust detail strings
 *   below always carry this caveat. 112/113 have no verified tables.
 * Scale: GSAT 15 級分 (0-15). NEVER backfill one year into another.
 */
import type { LevelStandards, StandardsTrustInfo } from "./thresholds";

export type FiveRow = [top: number, high: number, average: number, low: number, bottom: number];

export interface VerifiedYearTable {
  year: number;
  examType: "gsat";
  subjects: Record<"chinese" | "english" | "math_a" | "math_b" | "social" | "science", FiveRow>;
  source: {
    document: string;
    url: string;
    publishedAt: string;
    definitions: string;
    scale: "gsat-15";
  };
  verification: {
    by: string;
    method: string;
    cells: number;
  /** Null until the PDF file itself is frozen in-repo (no fabricated hash). */
    sha256: string | null;
    /** frozen = file in-repo; frozen-not-cell-verified = file frozen but the
     *  year's cells were not independently re-decoded from it in-repo. */
    fileEvidence: "pending" | "frozen" | "frozen-not-cell-verified";
    pdfBytes: number | null;
  };
}

const DOC_115 = "各科成績標準一覽表.pdf";
const URL_115 = "https://www.ceec.edu.tw/files/file_pool/1/0Q056292151056444721/各科成績標準一覽表.pdf";
const DOC_114 = "各科成績標準一覽表.pdf";
const URL_114 = "https://www.ceec.edu.tw/files/file_pool/1/0P055617814916169811/各科成績標準一覽表.pdf";
const DOC_111 = "111學年度學科能力測驗工作報告(公告)_11107.pdf（一覽表 p85)";
const URL_111 = "https://www.ceec.edu.tw/files/file_pool/1/0m214373166642054972/111%E5%AD%B8%E5%B9%B4%E5%BA%A6%E5%AD%B8%E7%A7%91%E8%83%BD%E5%8A%9B%E6%B8%AC%E9%A9%97%E5%B7%A5%E4%BD%9C%E5%A0%B1%E5%91%8A(%E5%85%AC%E5%91%8A)_11107.pdf";
const DEFS = "頂88／前75／均50／後25／底12百分位，不含缺考生";

function table(
  year: number, publishedAt: string, document: string, url: string,
  subjects: VerifiedYearTable["subjects"],
  fileEvidence: VerifiedYearTable["verification"]["fileEvidence"],
  pdfSha256: string | null,
  pdfBytes: number | null,
): VerifiedYearTable {
  return {
    year, examType: "gsat", subjects,
    source: { document, url, publishedAt, definitions: DEFS, scale: "gsat-15" },
    verification: {
      by: "operator-manual-pdf-check",
      method: "operator compared all 30 cells against the official PDF table",
      cells: 30,
      sha256: pdfSha256,
      fileEvidence,
      pdfBytes,
    },
  };
}

export const VERIFIED_TABLES: Record<number, VerifiedYearTable> = {
  115: table(115, "2026-02-24", DOC_115, URL_115, {
    chinese: [13, 12, 10, 9, 7], english: [13, 11, 8, 5, 3],
    math_a: [12, 10, 8, 5, 4], math_b: [11, 9, 5, 3, 2],
    social: [13, 12, 10, 8, 7], science: [13, 12, 9, 7, 5],
  }, "frozen", "cb2740cbd8d96d350dd628e43f24e3466e04221cda096e8c4528b33b5b05d886", 47581),
  114: table(114, "2025-02-23", DOC_114, URL_114, {
    chinese: [13, 12, 10, 9, 7], english: [13, 11, 8, 4, 3],
    math_a: [11, 9, 6, 4, 3], math_b: [12, 10, 6, 4, 3],
    social: [13, 12, 10, 8, 7], science: [13, 12, 9, 7, 5],
  }, "frozen", "83d8453f4d143d746a2dc604973a29fa628ec0328b7d5abee413a94a9e8571bc", 184244),
  111: table(111, "2022-07-15", DOC_111, URL_111, {
    chinese: [13, 12, 10, 9, 7], english: [13, 12, 8, 5, 4],
    math_a: [10, 8, 6, 4, 3], math_b: [13, 11, 8, 4, 3],
    social: [13, 12, 11, 9, 7], science: [14, 12, 10, 7, 5],
  }, "frozen-not-cell-verified", "784898a1b58c46042bf45ed899bf3e408d53e0028b648426def8f9386381dbf1", 16443385),
};

export const VERIFIED_YEARS = Object.keys(VERIFIED_TABLES).map(Number).sort();

export interface CellConflict {
  year: number;
  subject: string;
  incoming: FiveRow;
  existing: FiveRow;
}

/**
 * P0-G pre-import conflict check (pure). Same (year, subject) with different
 * values must abort the import — ON CONFLICT DO NOTHING would silently keep
 * stale data. Identical cells are idempotent-ok; unknown keys are inserts.
 */
export function findCellConflicts(
  existing: Map<string, FiveRow>,
  incoming: Map<string, FiveRow>,
): CellConflict[] {
  const out: CellConflict[] = [];
  for (const [k, v] of incoming) {
    const e = existing.get(k);
    if (e && e.join("/") !== v.join("/")) {
      const [year, subject] = k.split("|");
      out.push({ year: Number(year), subject, incoming: v, existing: e });
    }
  }
  return out;
}

/** All 90 verified cells keyed `${year}|${subject}` (import source of truth). */
export function allVerifiedCells(): Map<string, FiveRow> {
  const m = new Map<string, FiveRow>();
  for (const [y, t] of Object.entries(VERIFIED_TABLES)) {
    for (const [s, r] of Object.entries(t.subjects)) m.set(`${y}|${s}`, r);
  }
  return m;
}

const inScale = (n: number): boolean => Number.isInteger(n) && n >= 0 && n <= 15;

function toLevels(t: VerifiedYearTable): Record<string, LevelStandards> | null {
  const out: Record<string, LevelStandards> = {};
  for (const [k, r] of Object.entries(t.subjects)) {
    if (r.length !== 5 || !r.every(inScale)) return null;
    out[k] = { top: r[0], high: r[1], average: r[2], low: r[3], bottom: r[4] };
  }
  return out;
}

/**
 * Trusted standards for a year, or null when absent/unverifiable.
 * 112/113 (and any other year) return null: no interpolation, no fallback
 * to another year's table, never TEST/synthetic values.
 */
export function verifiedStandards(year: number): { levels: Record<string, LevelStandards>; trust: StandardsTrustInfo } | null {
  const t = VERIFIED_TABLES[year];
  if (!t) return null;
  const levels = toLevels(t);
  if (!levels) return null;
  return {
    levels,
    trust: {
      status: "official-verified",
      detail: `operator-verified ${t.year} CEEC table (${t.source.document}); PDF frozen (sha256 ${t.verification.sha256?.slice(0, 12) ?? "none"}…); DB import pending`,
      evidence: { values: true, file: t.verification.fileEvidence !== "pending", imported: false },
    },
  };
}
