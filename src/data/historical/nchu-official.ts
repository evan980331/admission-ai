/**
 * NCHU (國立中興大學) official 甄選入學統計 XLSX parser — P11.0.
 *
 * Source: oaa.nchu.edu.tw "S4-B{year}學年度大學甄選入學資料統計" (public official
 * statistics page). Structured parsing only: no OCR, no heuristics on pixel data.
 *
 * Every extracted value keeps the exact sheet name and A1 cell reference plus the
 * raw cell text, so the DB import can record field-level provenance.
 *
 * Sheet layouts differ per year. Sheets are therefore identified by title keyword
 * and columns are resolved from the header row, never by fixed index.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import * as XLSX from "xlsx";

export const NCHU_SCHOOL_CODE = "003";
export const NCHU_SCHOOL_NAME = "國立中興大學";
export const NCHU_PARSER_VERSION = "nchu-xlsx-v1.0.0";

export type CellEvidence = { sheet: string; cell: string; text: string };

export interface NchuDepartmentRecord {
  academicYear: number;
  schoolCode: string;
  /** 6-digit CAC 校系代碼, e.g. 003012. null when it cannot be resolved. */
  departmentCode: string | null;
  /** 4-digit legacy code shown in some sheets, e.g. 3012. */
  legacyCode: string | null;
  /** true when the 6-digit code was derived from the 4-digit legacy code. */
  codeDerived: boolean;
  departmentName: string;

  // 個人申請 stage-1 registration / screening counts
  quota: number | null;
  applicants: number | null;
  firstStagePassed: number | null;
  indigenousPassed: number | null;
  offshorePassed: number | null;
  firstStageSubtotal: number | null;
  passRateText: string | null;
  secondStageApplicants: number | null;

  // 篩選標準 (檢定 + 倍率門檻)
  checkStandards: Record<string, string>;
  multiplierMinimum: Record<string, string>;
  subjectCombinationScore: string | null;
  superscreen: string | null;

  // 篩選科目
  allSubjects: string | null;
  screeningSubjects: string | null;

  // 實際錄取結果 (個人申請)
  outcomeApplicants: number | null;
  outcomeQuota: number | null;
  regularAdmitted: number | null;
  regularMinScore: string | null;
  waitlistAdmitted: number | null;
  waitlistMinScore: string | null;

  // 繁星推薦 (separate channel, parsed for completeness, not imported as 個人申請)
  starsQuota: number | null;
  starsApplicants: number | null;
  starsAdmitted: number | null;

  evidence: Record<string, CellEvidence>;
  warnings: string[];
}

export interface NchuYearParse {
  academicYear: number;
  file: string;
  sha256: string;
  byteSize: number;
  documentTitle: string;
  sourceUrl: string;
  retrievedAt: string;
  sheets: string[];
  records: NchuDepartmentRecord[];
  warnings: string[];
  unjoined: { sheet: string; name: string }[];
}

type RawRow = (string | null)[];

function readRows(ws: XLSX.WorkSheet): RawRow[] {
  return XLSX.utils.sheet_to_json(ws, {
    header: 1,
    raw: false,
    defval: null,
    blankrows: true,
  }) as RawRow[];
}

const str = (v: unknown): string | null => {
  if (v == null) return null;
  const s = String(v).replace(/\u3000/g, " ").trim();
  return s === "" ? null : s;
};

/** Normalize a department name for cross-sheet joins. */
export function normalizeName(name: string | null): string {
  if (!name) return "";
  return name
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .trim();
}

/**
 * Official within-workbook department-name variants.
 *
 * The same NCHU workbook lists a department under two spellings (the 篩選標準
 * sheet uses the CAC-style old name, the statistics sheets use the current one).
 * These pairs are documented, not guessed: each alias has a 1:1 counterpart with
 * the same 6-digit code in the 篩選科目 sheet.
 */
export const NCHU_NAME_ALIASES: Record<string, string> = {
  "資訊科學與工程學系": "資訊工程學系",
  "資訊科學與工程學系(APCS組)": "資訊工程學系(APCS組)",
  "資訊科學與工程學系(資安組)": "資訊工程學系(資安組)",
  "應用數學系數據組資安組": "應用數學系數據科學與計算組(資安組)",
};

/** Join key: NFKC-normalized name with documented official aliases applied. */
export function canonicalName(name: string | null): string {
  const n = normalizeName(name);
  return NCHU_NAME_ALIASES[n] ?? n;
}

function toInt(v: unknown): number | null {
  const s = str(v);
  if (!s) return null;
  const cleaned = s.replace(/,/g, "");
  if (!/^\d+$/.test(cleaned)) return null;
  return Number(cleaned);
}

/** Keep raw text for 檢定/篩選 values: "--" means 不檢定 and is not null. */
function toRawText(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  if (s === "-") return "--";
  return s;
}

function cellRef(r: number, c: number): string {
  return XLSX.utils.encode_cell({ r, c });
}

export function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function findHeaderRow(rows: RawRow[], predicate: (row: RawRow) => boolean): number {
  return rows.findIndex((row) => Array.isArray(row) && predicate(row));
}

function headerIndex(row: RawRow, matcher: (v: string) => boolean): number {
  for (let c = 0; c < row.length; c++) {
    const v = str(row[c]);
    if (v && matcher(v)) return c;
  }
  return -1;
}

function isAppendixRow(name: string): boolean {
  return /^(合計|總計|備註|說明)/.test(name);
}

/** Resolve a 6-digit code from 4-digit legacy form ("3012" -> "003012"). */
export function deriveSixDigitCode(legacy: string | null): string | null {
  if (!legacy) return null;
  const digits = legacy.replace(/\D/g, "");
  if (digits.length === 4) return `00${digits}`;
  if (digits.length === 6) return digits;
  return null;
}

interface StandardsParse {
  check: Record<string, string>;
  mult: Record<string, string>;
  combo: string | null;
  superscreen: string | null;
  evidence: Record<string, CellEvidence>;
}

interface StandardsLayout {
  blockOf: (string | null)[];
  subjectOf: (string | null)[];
}

function buildStandardsLayout(meta: RawRow, subjectRow: RawRow): StandardsLayout {
  // Merged header cells leave nulls; carry the last seen block label to the right.
  const blockOf: (string | null)[] = [];
  let current: string | null = null;
  for (let c = 0; c < meta.length; c++) {
    const v = str(meta[c]);
    if (v && !/^(校系名稱|學系名稱|學系\(組\)名稱)$/.test(v)) current = v;
    blockOf[c] = current;
  }
  return { blockOf, subjectOf: subjectRow.map((c) => str(c)) };
}

function applyStandardsRow(
  rec: StandardsParse,
  row: RawRow,
  layout: StandardsLayout,
  r: number,
  sheetName: string,
  warnings: string[],
  allowOverwrite: boolean,
): void {
  for (let c = 1; c < row.length; c++) {
    const value = toRawText(row[c]);
    if (value == null) continue;
    const block = layout.blockOf[c] ?? "";
    const subject = layout.subjectOf[c];
    const ref = { sheet: sheetName, cell: cellRef(r, c), text: value };
    if (!subject) {
      // Column has no subject label (e.g. APCS sub-table continuation).
      // Keep the raw value as evidence but never invent a subject mapping.
      rec.evidence[`unlabelled_c${c}`] = ref;
      warnings.push(`${sheetName}!${ref.cell}: 欄位無科目標題，值「${value}」未對應科目`);
      continue;
    }
    if (/檢定標準/.test(block)) {
      if (!allowOverwrite && rec.check[subject] != null) continue;
      rec.check[subject] = value;
      rec.evidence[`check_${subject}`] = ref;
    } else if (/通過倍率/.test(block)) {
      if (/學測科目組合級分/.test(subject)) {
        if (allowOverwrite || rec.combo == null) {
          rec.combo = value;
          rec.evidence.subject_combination = ref;
        }
      } else if (subject === "超篩") {
        if (allowOverwrite || rec.superscreen == null) {
          rec.superscreen = value;
          rec.evidence.superscreen = ref;
        }
      } else {
        if (!allowOverwrite && rec.mult[subject] != null) continue;
        rec.mult[subject] = value;
        rec.evidence[`mult_${subject}`] = ref;
      }
    }
  }
}

function parseStandardsSheet(
  rows: RawRow[],
  sheetName: string,
  warnings: string[],
): Map<string, StandardsParse> {
  const out = new Map<string, StandardsParse>();
  const metaIdx = findHeaderRow(rows, (row) => row.some((c) => str(c) === "檢定標準最低級分"));
  if (metaIdx < 0) {
    warnings.push(`sheet ${sheetName}: 找不到「檢定標準最低級分」表頭`);
    return out;
  }

  let layout = buildStandardsLayout(rows[metaIdx], rows[metaIdx + 1] ?? []);
  let lastKey: string | null = null;

  for (let r = metaIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const name = str(row[0]);

    // A repeated header block (e.g. the APCS sub-table) restarts column layout.
    if (name && /^(校系名稱|學系名稱|學系\(組\)名稱)$/.test(name)) {
      layout = buildStandardsLayout(row, rows[r + 1] ?? []);
      r += 1;
      lastKey = null;
      continue;
    }

    if (!name) {
      // Continuation row for the previous record (extra APCS sub-columns).
      if (lastKey) {
        const rec = out.get(lastKey);
        if (rec) applyStandardsRow(rec, row, layout, r, sheetName, warnings, false);
      }
      continue;
    }
    if (isAppendixRow(name)) continue;

    const key = canonicalName(name);
    const rec = out.get(key) ?? { check: {}, mult: {}, combo: null, superscreen: null, evidence: {} };
    applyStandardsRow(rec, row, layout, r, sheetName, warnings, false);
    out.set(key, rec);
    lastKey = key;
  }
  return out;
}

interface OutcomeParse {
  applicants: number | null;
  quota: number | null;
  regularAdmitted: number | null;
  regularMinScore: string | null;
  waitlistAdmitted: number | null;
  waitlistMinScore: string | null;
  evidence: Record<string, CellEvidence>;
}

function parseOutcomeSheet(
  rows: RawRow[],
  sheetName: string,
  warnings: string[],
): Map<string, OutcomeParse> {
  const out = new Map<string, OutcomeParse>();
  const headerIdx = findHeaderRow(
    rows,
    (row) => row.some((c) => str(c) === "正取生錄取人數") && row.some((c) => /報名人數/.test(str(c) ?? "")),
  );
  if (headerIdx < 0) {
    warnings.push(`sheet ${sheetName}: 找不到錄取標準表頭`);
    return out;
  }
  const header = rows[headerIdx];
  const col = {
    applicants: headerIndex(header, (v) => /報名人數/.test(v)),
    quota: headerIndex(header, (v) => v === "招生名額"),
    regular: headerIndex(header, (v) => /正取生錄取人數/.test(v)),
    regularMin: headerIndex(header, (v) => /正取生最低錄取標準/.test(v)),
    waitlist: headerIndex(header, (v) => /備取生錄取人數/.test(v)),
    waitlistMin: headerIndex(header, (v) => /備取生最低錄取標準/.test(v)),
  };
  if (col.regular < 0 || col.quota < 0) {
    warnings.push(`sheet ${sheetName}: 錄取標準欄位不完整`);
    return out;
  }

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const name = str(row[0]);
    if (!name || isAppendixRow(name)) continue;
    const at = (c: number) => (c >= 0 ? cellRef(r, c) : null);
    const ev: Record<string, CellEvidence> = {};
    const push = (field: string, c: number, text: string | null) => {
      if (c >= 0 && text != null) ev[field] = { sheet: sheetName, cell: cellRef(r, c), text };
    };
    const applicants = col.applicants >= 0 ? toInt(row[col.applicants]) : null;
    const quota = toInt(row[col.quota]);
    const regularAdmitted = toInt(row[col.regular]);
    const regularMinScore = col.regularMin >= 0 ? toRawText(row[col.regularMin]) : null;
    const waitlistAdmitted = col.waitlist >= 0 ? toInt(row[col.waitlist]) : null;
    const waitlistMinScore = col.waitlistMin >= 0 ? toRawText(row[col.waitlistMin]) : null;
    push("outcome_applicants", col.applicants, str(row[col.applicants]));
    push("outcome_quota", col.quota, str(row[col.quota]));
    push("regular_admitted", col.regular, str(row[col.regular]));
    push("regular_min_score", col.regularMin, str(row[col.regularMin]));
    push("waitlist_admitted", col.waitlist, str(row[col.waitlist]));
    push("waitlist_min_score", col.waitlistMin, str(row[col.waitlistMin]));
    out.set(canonicalName(name), {
      applicants,
      quota,
      regularAdmitted,
      regularMinScore,
      waitlistAdmitted,
      waitlistMinScore,
      evidence: ev,
    });
  }
  return out;
}

interface StatsParse {
  legacyCode: string | null;
  inlineCode: string | null;
  name: string;
  quota: number | null;
  applicants: number | null;
  passed: number | null;
  indigenous: number | null;
  offshore: number | null;
  subtotal: number | null;
  passRate: string | null;
  secondStage: number | null;
  evidence: Record<string, CellEvidence>;
}

function parseStatsSheet(
  rows: RawRow[],
  sheetName: string,
  warnings: string[],
): Map<string, StatsParse> {
  const out = new Map<string, StatsParse>();
  const headerIdx = findHeaderRow(rows, (row) => row.some((c) => str(c) === "招生名額"));
  if (headerIdx < 0) {
    warnings.push(`sheet ${sheetName}: 找不到招生名額表頭`);
    return out;
  }
  const header = rows[headerIdx];
  const codeCols: number[] = [];
  for (let c = 0; c < header.length; c++) if (str(header[c]) === "校系代碼") codeCols.push(c);
  const nameCol = headerIndex(header, (v) => /學系\(組\)名稱|學系名稱|系所名稱/.test(v));
  const col = {
    quota: headerIndex(header, (v) => v === "招生名額"),
    applicants: headerIndex(header, (v) => /第一階段報名人數/.test(v) || v === "報名人數"),
    passed: headerIndex(header, (v) => /^通過第一階段\s*篩選人數/.test(v.replace(/\r?\n/g, ""))),
    indigenous: headerIndex(header, (v) => /原住民/.test(v)),
    offshore: headerIndex(header, (v) => /離島/.test(v)),
    subtotal: headerIndex(header, (v) => /小計/.test(v)),
    passRate: headerIndex(header, (v) => /通過率/.test(v)),
    secondStage: headerIndex(header, (v) => /第二階段報名人數/.test(v)),
  };
  if (nameCol < 0 || col.quota < 0) {
    warnings.push(`sheet ${sheetName}: 個人申請統計欄位不完整`);
    return out;
  }

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const name = str(row[nameCol]);
    if (!name || isAppendixRow(name)) continue;

    let inlineCode: string | null = null;
    let legacyCode: string | null = null;
    for (const c of codeCols) {
      const v = str(row[c]);
      if (!v) continue;
      const digits = v.replace(/\D/g, "");
      if (digits.length === 6 && !inlineCode) inlineCode = digits;
      else if (digits.length === 4 && !legacyCode) legacyCode = digits;
    }

    const ev: Record<string, CellEvidence> = {};
    const push = (field: string, c: number, text: string | null) => {
      if (c >= 0 && text != null) ev[field] = { sheet: sheetName, cell: cellRef(r, c), text };
    };
    const rec: StatsParse = {
      legacyCode,
      inlineCode,
      name,
      quota: toInt(row[col.quota]),
      applicants: col.applicants >= 0 ? toInt(row[col.applicants]) : null,
      passed: col.passed >= 0 ? toInt(row[col.passed]) : null,
      indigenous: col.indigenous >= 0 ? toInt(row[col.indigenous]) : null,
      offshore: col.offshore >= 0 ? toInt(row[col.offshore]) : null,
      subtotal: col.subtotal >= 0 ? toInt(row[col.subtotal]) : null,
      passRate: col.passRate >= 0 ? toRawText(row[col.passRate]) : null,
      secondStage: col.secondStage >= 0 ? toInt(row[col.secondStage]) : null,
      evidence: ev,
    };
    push("quota", col.quota, str(row[col.quota]));
    push("applicants", col.applicants, str(row[col.applicants]));
    push("first_stage_passed", col.passed, str(row[col.passed]));
    push("second_stage_applicants", col.secondStage, str(row[col.secondStage]));
    out.set(canonicalName(name), rec);
  }
  return out;
}

interface SubjectParse {
  code: string | null;
  allSubjects: string | null;
  screeningSubjects: string | null;
}

function parseSubjectSheet(rows: RawRow[], warnings: string[], sheetName: string): Map<string, SubjectParse> {
  const out = new Map<string, SubjectParse>();
  const headerIdx = findHeaderRow(
    rows,
    (row) => row.some((c) => /第一階段篩選/.test(str(c) ?? "")) && row.some((c) => /學系\(組\)名稱/.test(str(c) ?? "")),
  );
  if (headerIdx < 0) {
    warnings.push(`sheet ${sheetName}: 找不到篩選科目表頭`);
    return out;
  }
  const header = rows[headerIdx];
  const nameCol = headerIndex(header, (v) => /學系\(組\)名稱/.test(v));
  const codeCol = headerIndex(header, (v) => v === "校系代碼");
  const allCol = headerIndex(header, (v) => /全部參採科目/.test(v));
  const screenCol = headerIndex(header, (v) => /第一階段篩選/.test(v) && /使用科目/.test(v));
  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const name = str(row[nameCol]);
    if (!name || isAppendixRow(name)) continue;
    const rawCode = codeCol >= 0 ? str(row[codeCol]) : null;
    const digits = rawCode ? rawCode.replace(/\D/g, "") : "";
    out.set(canonicalName(name), {
      code: digits.length === 6 ? digits : null,
      allSubjects: allCol >= 0 ? str(row[allCol]) : null,
      screeningSubjects: screenCol >= 0 ? str(row[screenCol]) : null,
    });
  }
  return out;
}

function parseStarsSheet(rows: RawRow[], warnings: string[], sheetName: string): Map<string, { quota: number | null; applicants: number | null; admitted: number | null }> {
  const out = new Map<string, { quota: number | null; applicants: number | null; admitted: number | null }>();
  const headerIdx = findHeaderRow(
    rows,
    (row) => row.some((c) => str(c) === "招生名額") && row.some((c) => str(c) === "錄取人數"),
  );
  if (headerIdx < 0) {
    warnings.push(`sheet ${sheetName}: 找不到繁星表頭`);
    return out;
  }
  const header = rows[headerIdx];
  const nameCol = headerIndex(header, (v) => /學系\(組\)名稱|學系名稱/.test(v));
  const quotaCol = headerIndex(header, (v) => v === "招生名額");
  const applicantsCol = headerIndex(header, (v) => v === "報名人數");
  const admittedCol = headerIndex(header, (v) => v === "錄取人數");
  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const name = str(row[nameCol]);
    if (!name || isAppendixRow(name)) continue;
    out.set(canonicalName(name), {
      quota: quotaCol >= 0 ? toInt(row[quotaCol]) : null,
      applicants: applicantsCol >= 0 ? toInt(row[applicantsCol]) : null,
      admitted: admittedCol >= 0 ? toInt(row[admittedCol]) : null,
    });
  }
  return out;
}

export interface ParseNchuOptions {
  academicYear: number;
  filePath: string;
  documentTitle: string;
  sourceUrl: string;
  retrievedAt: string;
}

export function parseNchuWorkbook(opts: ParseNchuOptions): NchuYearParse {
  const warnings: string[] = [];
  const buffer = fs.readFileSync(opts.filePath);
  const wb = XLSX.read(buffer, { type: "buffer" });
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");

  let stats = new Map<string, StatsParse>();
  let standards = new Map<string, StandardsParse>();
  let outcomes = new Map<string, OutcomeParse>();
  let subjects = new Map<string, SubjectParse>();
  let stars = new Map<string, { quota: number | null; applicants: number | null; admitted: number | null }>();
  const statsSheet: string[] = [];
  const standardsSheet: string[] = [];
  const outcomeSheet: string[] = [];
  const subjectSheet: string[] = [];

  for (const sheetName of wb.SheetNames) {
    const rows = readRows(wb.Sheets[sheetName]);
    if (/繁星/.test(sheetName)) {
      stars = parseStarsSheet(rows, warnings, sheetName);
    } else if (/篩選標準/.test(sheetName)) {
      standards = parseStandardsSheet(rows, sheetName, warnings);
      standardsSheet.push(sheetName);
    } else if (/錄取標準/.test(sheetName)) {
      outcomes = parseOutcomeSheet(rows, sheetName, warnings);
      outcomeSheet.push(sheetName);
    } else if (/篩選科目/.test(sheetName)) {
      subjects = parseSubjectSheet(rows, warnings, sheetName);
      subjectSheet.push(sheetName);
    } else if (/篩選人數/.test(sheetName)) {
      stats = parseStatsSheet(rows, sheetName, warnings);
      statsSheet.push(sheetName);
    }
  }

  if (stats.size === 0) warnings.push("找不到個人申請報名/篩選人數工作表");
  if (standards.size === 0) warnings.push("找不到篩選標準工作表");
  if (outcomes.size === 0) warnings.push("找不到個人申請錄取標準工作表");

  const records: NchuDepartmentRecord[] = [];
  const unjoined: { sheet: string; name: string }[] = [];

  for (const [key, s] of stats) {
    const recWarnings: string[] = [];
    const std = standards.get(key);
    const out = outcomes.get(key);
    const sub = subjects.get(key);
    const star = stars.get(key);

    if (!std) unjoined.push({ sheet: standardsSheet[0] ?? "篩選標準", name: s.name });
    if (!out) unjoined.push({ sheet: outcomeSheet[0] ?? "錄取標準", name: s.name });

    let departmentCode = s.inlineCode;
    let codeDerived = false;
    if (!departmentCode && sub?.code) departmentCode = sub.code;
    if (!departmentCode) {
      const derived = deriveSixDigitCode(s.legacyCode);
      if (derived) {
        departmentCode = derived;
        codeDerived = true;
      }
    }
    if (!departmentCode) recWarnings.push("無法解析 6 碼校系代碼");

    // Guard against a code that contradicts the name-keyed subject sheet.
    if (s.inlineCode && sub?.code && s.inlineCode !== sub.code) {
      recWarnings.push(`代碼衝突：inline=${s.inlineCode} subject=${sub.code}`);
      departmentCode = sub.code;
    }

    const evidence: Record<string, CellEvidence> = { ...s.evidence };
    // Standard/outcome evidence keys are already namespaced (check_*, mult_*,
    // outcome_*, regular_*, waitlist_*), so they are copied as-is.
    for (const src of [std?.evidence, out?.evidence]) {
      if (!src) continue;
      for (const [k, v] of Object.entries(src)) evidence[k] = v;
    }

    records.push({
      academicYear: opts.academicYear,
      schoolCode: NCHU_SCHOOL_CODE,
      departmentCode,
      legacyCode: s.legacyCode,
      codeDerived,
      departmentName: s.name,
      quota: s.quota,
      applicants: s.applicants,
      firstStagePassed: s.passed,
      indigenousPassed: s.indigenous,
      offshorePassed: s.offshore,
      firstStageSubtotal: s.subtotal,
      passRateText: s.passRate,
      secondStageApplicants: s.secondStage,
      checkStandards: std?.check ?? {},
      multiplierMinimum: std?.mult ?? {},
      subjectCombinationScore: std?.combo ?? null,
      superscreen: std?.superscreen ?? null,
      allSubjects: sub?.allSubjects ?? null,
      screeningSubjects: sub?.screeningSubjects ?? null,
      outcomeApplicants: out?.applicants ?? null,
      outcomeQuota: out?.quota ?? null,
      regularAdmitted: out?.regularAdmitted ?? null,
      regularMinScore: out?.regularMinScore ?? null,
      waitlistAdmitted: out?.waitlistAdmitted ?? null,
      waitlistMinScore: out?.waitlistMinScore ?? null,
      starsQuota: star?.quota ?? null,
      starsApplicants: star?.applicants ?? null,
      starsAdmitted: star?.admitted ?? null,
      evidence,
      warnings: recWarnings,
    });
  }

  // Report rows that exist in the name-keyed sheets but not in the stats sheet.
  for (const name of standards.keys()) {
    if (!stats.has(name)) unjoined.push({ sheet: standardsSheet[0] ?? "篩選標準", name });
  }
  for (const name of outcomes.keys()) {
    if (!stats.has(name)) unjoined.push({ sheet: outcomeSheet[0] ?? "錄取標準", name });
  }

  return {
    academicYear: opts.academicYear,
    file: opts.filePath,
    sha256,
    byteSize: buffer.length,
    documentTitle: opts.documentTitle,
    sourceUrl: opts.sourceUrl,
    retrievedAt: opts.retrievedAt,
    sheets: wb.SheetNames,
    records,
    warnings,
    unjoined,
  };
}

/** Cross-sheet consistency checks that must pass before import. */
export interface NchuConsistencyIssue {
  departmentCode: string | null;
  departmentName: string;
  field: string;
  statsValue: number | null;
  outcomeValue: number | null;
  detail: string;
}

export function checkNchuConsistency(parse: NchuYearParse): NchuConsistencyIssue[] {
  const issues: NchuConsistencyIssue[] = [];
  for (const r of parse.records) {
    if (r.quota != null && r.outcomeQuota != null && r.quota !== r.outcomeQuota) {
      issues.push({
        departmentCode: r.departmentCode,
        departmentName: r.departmentName,
        field: "quota",
        statsValue: r.quota,
        outcomeValue: r.outcomeQuota,
        detail: "招生名額在「報名/篩選人數」與「錄取標準」兩表不一致",
      });
    }
    if (r.regularAdmitted != null && r.outcomeQuota != null && r.regularAdmitted > r.outcomeQuota) {
      issues.push({
        departmentCode: r.departmentCode,
        departmentName: r.departmentName,
        field: "regular_admitted",
        statsValue: r.regularAdmitted,
        outcomeValue: r.outcomeQuota,
        detail: "正取生錄取人數大於招生名額",
      });
    }
    if (r.applicants != null && r.firstStagePassed != null && r.firstStagePassed > r.applicants) {
      issues.push({
        departmentCode: r.departmentCode,
        departmentName: r.departmentName,
        field: "first_stage_passed",
        statsValue: r.firstStagePassed,
        outcomeValue: r.applicants,
        detail: "通過第一階段人數大於報名人數",
      });
    }
  }
  return issues;
}
