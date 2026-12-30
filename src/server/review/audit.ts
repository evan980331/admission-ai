/**
 * Audit-flag + quality layer for the review UI (P5-N2 prep, research-only).
 *
 * - R01/R02 definitions are NOT redefined here; they are quoted verbatim
 *   from data/research/p5-n1.9/r01r02-matrix.md + scripts/p5o-audit.py.
 * - This module only READS data/research/p5o/audit-results.csv (read-only).
 * - Unknown flags stay "unknown"; consistency is never correctness;
 *   corrected never becomes source_verified; gate-fail never import-eligible.
 * - No database client imports (formal DB untouched).
 */
import fs from "node:fs";
import path from "node:path";

/** Verbatim rule citations (do not reinterpret). */
export const RULE_CITATIONS: Record<string, string> = {
  tail_null_review_required:
    "R01＝列尾連續 null＋前值→tail_null_review_required（只覆核不補值）— data/research/p5-n1.9/r01r02-matrix.md",
  suspicious_dash_glyph:
    "R02＝`-–`→suspicious_dash_glyph（永不改寫）— data/research/p5-n1.9/r01r02-matrix.md",
  coverage_unverified:
    "R04＝未覆蓋／證據不足→coverage_unverified（永不判為漏值）— data/research/p5o/report.md",
};

export interface AuditFlag {
  state: string;
  rules: string[];
  coverage: string;
  basis: string;
}

const AUDIT_CSV = () =>
  path.join(process.cwd(), "data", "research", "p5o", "audit-results.csv");

function splitCsv(line: string): string[] {
  // audit-results.csv fields contain no quoted commas (verified); simple split.
  return line.split(",");
}

export function loadAuditMap(): Map<string, AuditFlag> {
  const out = new Map<string, AuditFlag>();
  let text: string;
  try {
    text = fs.readFileSync(AUDIT_CSV(), "utf8");
  } catch {
    return out;
  }
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length < 2) return out;
  const head = splitCsv(lines[0]!);
  const ix = (n: string) => head.indexOf(n);
  const iYear = ix("year"), iSchool = ix("school"), iCode = ix("code"),
    iField = ix("field"), iState = ix("state"), iRules = ix("rules"),
    iCoverage = ix("coverage");
  for (const line of lines.slice(1)) {
    const c = splitCsv(line);
    const rules = (c[iRules] ?? "").split("|").filter((r) => r && r !== "none");
    const key = `${c[iYear]}-${c[iSchool]}:${c[iCode]}:${c[iField]}`;
    out.set(key, {
      state: c[iState] ?? "unknown",
      rules,
      coverage: c[iCoverage] ?? "unknown",
      basis: "data/research/p5o/audit-results.csv",
    });
  }
  return out;
}

let cache: Map<string, AuditFlag> | null = null;
export function auditFor(report: string, code: string, field: string): AuditFlag | null {
  if (!cache) cache = loadAuditMap();
  return cache.get(`${report}:${code}:${field}`) ?? null;
}
/** Test hook: drop the module-level CSV cache. */
export function resetAuditCache(): void {
  cache = null;
}

export type AxisValue =
  | { label: string; detail: string };

export interface FieldAxes {
  ocrCandidate: AxisValue;
  engineConsistency: AxisValue;
  humanReview: AxisValue;
  sourceVerification: AxisValue;
  auditGate: AxisValue;
  importEligibility: AxisValue;
}

/**
 * Derive the six display axes. Every axis carries its basis; anything not
 * reliably determinable is "未知".
 */
export function deriveAxes(opts: {
  report: string;
  code: string;
  field: string;
  ocrRaw: string | null;
  recordStatus: string | null;
  hasHistory: boolean;
}): FieldAxes {
  const flag = auditFor(opts.report, opts.code, opts.field);
  const rawLabel =
    opts.ocrRaw === null ? "缺漏 null（語義：無內容，非 0）"
    : opts.ocrRaw === "" ? "空字串（與 null／--／*／無區分）"
    : `候選值 ${JSON.stringify(opts.ocrRaw)}（未驗證）`;
  const gate: AxisValue = !flag
    ? { label: "未知", detail: "審計 CSV 無此格對應（未知≠通過）" }
    : flag.rules.length > 0
      ? {
          label: "需覆核",
          detail: `${flag.rules.join("＋")}；依據 ${flag.basis}（${flag.rules.map((r) => RULE_CITATIONS[r] ?? r).join("；")})`,
        }
      : { label: "無旗（≠通過）", detail: `審計列有此格且 rules=none；依據 ${flag.basis}。無旗不等於正確` };
  return {
    ocrCandidate: { label: rawLabel, detail: "來源：p5g A-output 表格（唯讀）；非空≠正確" },
    engineConsistency: { label: "未知", detail: "單一引擎（img2table＋PaddleOCR），無引擎間互比證據；一致≠正確" },
    humanReview: opts.recordStatus
      ? { label: opts.recordStatus, detail: `審查 store 有紀錄${opts.hasHistory ? "（含歷史）" : ""}；依據 data/research/review/v1/records.json` }
      : { label: "未審", detail: "審查 store 無此格紀錄" },
    sourceVerification: { label: "未驗證", detail: "本系統無 source_verified 狀態（型別層排除，見 p5-n1.7/review-store.md）；corrected 不得自動轉為來源驗證" },
    auditGate: gate,
    importEligibility: { label: "無資格", detail: "正式匯入另需授權（從未執行）；未通過審計閘者不得匯入；本介面一律顯示無資格" },
  };
}
