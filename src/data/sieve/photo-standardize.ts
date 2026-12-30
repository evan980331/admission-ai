/**
 * P6.7-E 照片到結構化招生資料標準化 (research_only, pure functions, no I/O).
 *
 * 欄位提取以「代碼錨點」為基礎：偵測所有 6 碼代碼 token，以各代碼的 y
 * 座標為中心，在 ±rowTolerance 視窗內收集所有 token，按 x 排序後切分欄位。
 * 此法不依賴 buildRowBands（CAC 報表欄位在 y 軸上錯落，單一 y 頻帶無法
 * 涵蓋同一列的所有欄位）。
 *
 * 六態語義（AGENTS §5）：
 *   null = 缺漏，永不補 0；"--" = 無 / 不適用；"0" = 有效數值零；
 *   "*" = 超額篩選發生；驗證失敗 = 需人工複核。
 */

import type { SieveToken } from "./tokens";
import {
  standardizeOcrWords, type OcrWord,
} from "./tokens";
import { classifyRawValue, type RawKind } from "./values";

export const PHOTO_STANDARDIZE_VERSION = "photo-standardize-v0.1.0";

export const SUBJECTS = [
  "國文", "英文", "數學A", "數學B", "社會", "自然", "英聽",
] as const;

export type SubjectKey = (typeof SUBJECTS)[number];

export interface ColumnZone {
  semantic: string | null;
  x0: number;
  x1: number;
}

export interface StandardizedRecord {
  research_only: true;
  academicYear: number;
  schoolCode: string;
  departmentCode: string | null;
  departmentName: string | null;
  groupName: string | null;
  programType: string;
  identityKey: string;
  quota: string | null;
  genderRequirement: string | null;
  checkStandards: Record<SubjectKey, string | null>;
  multipliers: Record<SubjectKey, string | null>;
  screeningOrder: string | null;
  eqFlag: string | null;
  needsReview: boolean;
  reviewReasons: string[];
  parserVersion: string;
  provenance: {
    sourceUrl: string;
    sourcePageUrl: string;
    capturedAt: string | null;
    sha256: string;
    parserVersion: string;
    originVerified: boolean;
  };
  rowLocation: {
    imagePath: string;
    y0: number;
    y1: number;
    columnZones: ColumnZone[];
  };
  raw: {
    code: string | null;
    rowId: string;
    y0: number;
    y1: number;
    fields: Array<{
      semantic: string | null;
      columnId: string | null;
      text: string;
      kind: RawKind;
      tokenOrders: number[];
      confidence: number;
      evidence: string[];
      needsReview: boolean;
      reviewNote: string;
    }>;
    rawRowText: string;
  };
}

export interface StandardizeOptions {
  academicYear: number;
  schoolCode: string;
  sourceUrl: string;
  sourcePageUrl: string;
  capturedAt: string | null;
  sha256: string;
  originVerified: boolean;
  imageWidth: number;
  imageHeight: number;
  imagePath: string;
  /** 同一列 token 的 y 容差（預設 22 px，與 OCR 行高一致） */
  rowTolerance?: number;
}

const CODE_RE = /^\d{6}$/;
const NUMERIC_RE = /^\d+(\.\d+)?$/;
/** 檢定標準受控詞彙：單字與雙字（前標、頂標等） */
const CHECK_VOCAB_1 = new Set(["頂", "前", "均", "後", "底"]);
const CHECK_VOCAB_2 = new Set(["頂標", "前標", "均標", "後標", "底標"]);
const CHECK_VOCAB = new Set([...CHECK_VOCAB_1, ...CHECK_VOCAB_2, "--", "一", "—"]);
const GENDER_VOCAB = new Set(["無", "男", "女"]);
const EQ_VOCAB = new Set(["*", "--"]);

function fieldValue(f: { text: string | null } | null | undefined): string | null {
  if (!f) return null;
  const t = f.text;
  if (t === null || t === "") return null;
  return t;
}

function isValidCode(v: string | null): boolean {
  return typeof v === "string" && CODE_RE.test(v);
}

/**
 * 將檢定標準 / 篩選倍率的連接字串拆分為 7 科。
 * 優先嘗試合配 2 字元雙字詞（前標、頂標、--），否則退為單字。
 */
function splitSevenSubjects(raw: string | null): Record<SubjectKey, string | null> {
  const out: Record<SubjectKey, string | null> = {
    國文: null, 英文: null, 數學A: null, 數學B: null, 社會: null, 自然: null, 英聽: null,
  };
  if (!raw) return out;
  // 先將連接字串切成 token：優先 "--"，其次單字
  const tokens: string[] = [];
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === " " || ch === "\u3000") { i++; continue; }
    if (i + 1 < raw.length && raw[i] === "-" && raw[i + 1] === "-") {
      tokens.push("--"); i += 2; continue;
    }
    if (i + 1 < raw.length && CHECK_VOCAB_2.has(raw[i] + raw[i + 1])) {
      tokens.push(raw[i] + raw[i + 1]); i += 2; continue;
    }
    tokens.push(ch); i++;
  }
  for (let j = 0; j < 7 && j < tokens.length; j++) {
    out[SUBJECTS[j]!] = tokens[j];
  }
  return out;
}

/** 以代碼為錨點，在 ±tolerance 視窗內收集同一列的所有 token。 */
function collectRowTokens(
  toks: SieveToken[],
  codeTok: SieveToken,
  tolerance: number,
): SieveToken[] {
  const cy = codeTok.bounding_box.y + codeTok.bounding_box.h / 2;
  const y0 = cy - tolerance / 2;
  const y1 = cy + tolerance / 2;
  return toks.filter((t) => {
    const tcy = t.bounding_box.y + t.bounding_box.h / 2;
    return tcy >= y0 && tcy <= y1;
  });
}

/** 從同一列的 token stream 切分欄位。 */
function extractFieldsFromTokenStream(
  rowToks: SieveToken[],
  codeTok: SieveToken,
): Record<string, { text: string; tokenOrders: number[]; x0: number; x1: number; needsReview: boolean; reviewNote: string }> {
  const toks = [...rowToks].sort(
    (a, b) => a.bounding_box.x - b.bounding_box.x || a.source_order - b.source_order,
  );

  // 從 code 之後的 token 開始切分
  let idx = toks.findIndex((t) => t.source_order === codeTok.source_order);
  if (idx < 0) idx = 0;
  idx++; // 跳過 code 本身

  // --- 性別 (可選：無/男/女) ---
  let genderText: string | null = null;
  let genderOrders: number[] = [];
  let genderX0 = 0, genderX1 = 0;
  if (idx < toks.length && GENDER_VOCAB.has(toks[idx]!.normalized_text)) {
    genderText = toks[idx]!.normalized_text;
    genderOrders = [toks[idx]!.source_order];
    genderX0 = toks[idx]!.bounding_box.x;
    genderX1 = toks[idx]!.bounding_box.x + toks[idx]!.bounding_box.w;
    idx++;
  }

  // --- 系名 (直到純數字、檢定標準詞彙、EQ 旗標) ---
  let nameParts: string[] = [];
  let nameOrders: number[] = [];
  let nameX0 = 0, nameX1 = 0;
  while (idx < toks.length) {
    const t = toks[idx]!;
    const nt = t.normalized_text;
    if (/^\d+$/.test(nt)) break; // 名額
    if (CHECK_VOCAB.has(nt)) break; // 檢定標準
    if (EQ_VOCAB.has(nt)) break; // 同級分
    nameParts.push(nt);
    nameOrders.push(t.source_order);
    if (nameParts.length === 1) nameX0 = t.bounding_box.x;
    nameX1 = t.bounding_box.x + t.bounding_box.w;
    idx++;
  }
  const nameText = nameParts.length > 0 ? nameParts.join("") : null;

  // --- 名額 (純數字) ---
  let quotaText: string | null = null;
  let quotaOrders: number[] = [];
  let quotaX0 = 0, quotaX1 = 0;
  if (idx < toks.length && /^\d+$/.test(toks[idx]!.normalized_text)) {
    quotaText = toks[idx]!.normalized_text;
    quotaOrders = [toks[idx]!.source_order];
    quotaX0 = toks[idx]!.bounding_box.x;
    quotaX1 = toks[idx]!.bounding_box.x + toks[idx]!.bounding_box.w;
    idx++;
  }

  // --- 檢定標準 (7 個，優先雙字：前標/頂標/均標/後標/底標/--，退為單字) ---
  let checkParts: string[] = [];
  let checkOrders: number[] = [];
  let checkX0 = 0, checkX1 = 0;
  let checkCount = 0;
  while (idx < toks.length && checkCount < 7) {
    const nt = toks[idx]!.normalized_text;
    // 嘗試雙字匹配（當前 token + 下一 token）
    let matched = false;
    if (idx + 1 < toks.length) {
      const twoChar = nt + toks[idx + 1]!.normalized_text;
      if (CHECK_VOCAB_2.has(twoChar) || twoChar === "--") {
        checkParts.push(twoChar);
        checkOrders.push(toks[idx]!.source_order, toks[idx + 1]!.source_order);
        if (checkCount === 0) checkX0 = toks[idx]!.bounding_box.x;
        checkX1 = toks[idx + 1]!.bounding_box.x + toks[idx + 1]!.bounding_box.w;
        checkCount++;
        idx += 2;
        matched = true;
      }
    }
    if (!matched && CHECK_VOCAB_1.has(nt)) {
      checkParts.push(nt);
      checkOrders.push(toks[idx]!.source_order);
      if (checkCount === 0) checkX0 = toks[idx]!.bounding_box.x;
      checkX1 = toks[idx]!.bounding_box.x + toks[idx]!.bounding_box.w;
      checkCount++;
      idx++;
      matched = true;
    }
    if (!matched && (nt === "--" || nt === "一" || nt === "—")) {
      checkParts.push("--");
      checkOrders.push(toks[idx]!.source_order);
      if (checkCount === 0) checkX0 = toks[idx]!.bounding_box.x;
      checkX1 = toks[idx]!.bounding_box.x + toks[idx]!.bounding_box.w;
      checkCount++;
      idx++;
      matched = true;
    }
    if (!matched) break;
  }
  const checkText = checkParts.length > 0 ? checkParts.join("") : null;

  // --- 篩選倍率 (數字或 --，最多 7 個) ---
  let multParts: string[] = [];
  let multOrders: number[] = [];
  let multX0 = 0, multX1 = 0;
  let multCount = 0;
  while (idx < toks.length && multCount < 7) {
    const nt = toks[idx]!.normalized_text;
    if (NUMERIC_RE.test(nt) || nt === "--") {
      multParts.push(nt);
      multOrders.push(toks[idx]!.source_order);
      if (multCount === 0) multX0 = toks[idx]!.bounding_box.x;
      multX1 = toks[idx]!.bounding_box.x + toks[idx]!.bounding_box.w;
      multCount++;
      idx++;
    } else {
      break;
    }
  }
  const multText = multParts.length > 0 ? multParts.join("") : null;

  // --- 篩選順序 (數字，可選) ---
  let s1Text: string | null = null;
  let s1Orders: number[] = [];
  let s1X0 = 0, s1X1 = 0;
  if (idx < toks.length && /^\d+$/.test(toks[idx]!.normalized_text)) {
    s1Text = toks[idx]!.normalized_text;
    s1Orders = [toks[idx]!.source_order];
    s1X0 = toks[idx]!.bounding_box.x;
    s1X1 = toks[idx]!.bounding_box.x + toks[idx]!.bounding_box.w;
    idx++;
  }

  // --- 同級分 (* / --，取剩餘 tokens 中最後一個非數字) ---
  let eqText: string | null = null;
  let eqOrders: number[] = [];
  let eqX0 = 0, eqX1 = 0;
  const remaining = toks.slice(idx);
  const lastNonNumeric = [...remaining].reverse().find((t) => !NUMERIC_RE.test(t.normalized_text));
  if (lastNonNumeric) {
    eqText = lastNonNumeric.normalized_text;
    eqOrders = [lastNonNumeric.source_order];
    eqX0 = lastNonNumeric.bounding_box.x;
    eqX1 = lastNonNumeric.bounding_box.x + lastNonNumeric.bounding_box.w;
  }

  const fields: Record<string, { text: string; tokenOrders: number[]; x0: number; x1: number; needsReview: boolean; reviewNote: string }> = {};

  const setField = (sem: string, text: string | null, orders: number[], x0: number, x1: number, needsReview: boolean, note: string) => {
    fields[sem] = {
      text: text ?? "",
      tokenOrders: orders,
      x0, x1,
      needsReview,
      reviewNote: note,
    };
  };

  const nameNeedsReview = nameText === null || nameText === "";
  const quotaNeedsReview = quotaText === null || !/^\d+$/.test(quotaText ?? "");
  const checkNeedsReview = checkText === null || checkParts.length < 7;
  const multNeedsReview = multText === null || multParts.length === 0;
  const eqNeedsReview = eqText === null || (!EQ_VOCAB.has(eqText) && !NUMERIC_RE.test(eqText ?? ""));

  setField("code", codeTok.normalized_text, [codeTok.source_order],
    codeTok.bounding_box.x, codeTok.bounding_box.x + codeTok.bounding_box.w, false, "");
  setField("gender", genderText, genderOrders, genderX0, genderX1,
    genderText === null, genderText === null ? "gender-missing" : "");
  setField("name", nameText ?? "", nameOrders, nameX0, nameX1,
    nameNeedsReview, nameNeedsReview ? "name-missing" : "");
  setField("quota", quotaText ?? "", quotaOrders, quotaX0, quotaX1,
    quotaNeedsReview, quotaNeedsReview ? "quota-missing-or-non-numeric" : "");
  setField("check", checkText ?? "", checkOrders, checkX0, checkX1,
    checkNeedsReview, checkNeedsReview ? `check-incomplete(${checkCount}/7)` : "");
  setField("mult", multText ?? "", multOrders, multX0, multX1,
    multNeedsReview, multNeedsReview ? "mult-missing" : "");
  setField("s1", s1Text ?? "", s1Orders, s1X0, s1X1,
    s1Text === null, s1Text === null ? "s1-missing" : "");
  setField("eq", eqText ?? "", eqOrders, eqX0, eqX1,
    eqNeedsReview, eqNeedsReview ? "eq-unknown" : "");

  return fields;
}

/** 標準化單一代碼錨點列。 */
export function standardizeCodeAnchor(
  codeTok: SieveToken,
  allToks: SieveToken[],
  opts: StandardizeOptions,
): StandardizedRecord | null {
  const tolerance = opts.rowTolerance ?? 22;
  const rowToks = collectRowTokens(allToks, codeTok, tolerance);
  const fields = extractFieldsFromTokenStream(rowToks, codeTok);
  if (!fields.code) return null;

  const code = fields.code.text;
  const nameText = fields.name?.text || null;
  const quotaText = fields.quota?.text || null;
  const genderText = fields.gender?.text || null;
  const checkText = fields.check?.text || null;
  const multText = fields.mult?.text || null;
  const s1Text = fields.s1?.text || null;
  const eqText = fields.eq?.text || null;

  // 組名
  let groupName: string | null = null;
  if (nameText) {
    const m = nameText.match(/\(([^)]+)\)/);
    if (m) groupName = m[1];
  }

  const checkStandards = checkText ? splitSevenSubjects(checkText) :
    { 國文: null, 英文: null, 數學A: null, 數學B: null, 社會: null, 自然: null, 英聽: null };
  const multipliers = multText ? splitSevenSubjects(multText) :
    { 國文: null, 英文: null, 數學A: null, 數學B: null, 社會: null, 自然: null, 英聽: null };

  const identityKey = `${opts.academicYear}|${opts.schoolCode}|${code}|application|${groupName ?? "NULL"}`;

  const y0 = Math.min(...rowToks.map((t) => t.bounding_box.y));
  const y1 = Math.max(...rowToks.map((t) => t.bounding_box.y + t.bounding_box.h));

  // 複核原因
  const reviewReasons: string[] = [];
  let needsReview = false;

  if (!isValidCode(code)) {
    needsReview = true;
    reviewReasons.push(`invalid-code:${code}`);
  }
  if (quotaText === null) {
    needsReview = true;
    reviewReasons.push("quota-missing");
  } else if (!/^\d+$/.test(quotaText)) {
    needsReview = true;
    reviewReasons.push(`quota-non-numeric:${quotaText}`);
  }
  if (genderText !== null && !GENDER_VOCAB.has(genderText)) {
    needsReview = true;
    reviewReasons.push(`gender-unknown:${genderText}`);
  }
  if (eqText !== null && !EQ_VOCAB.has(eqText)) {
    needsReview = true;
    reviewReasons.push(`eq-unknown:${eqText}`);
  }
  const allCheckNull = Object.values(checkStandards).every((v) => v === null);
  const allMultNull = Object.values(multipliers).every((v) => v === null);
  if (allCheckNull && allMultNull && quotaText !== null) {
    needsReview = true;
    reviewReasons.push("no-subject-rules");
  }

  for (const [sem, f] of Object.entries(fields)) {
    if (sem !== "code" && f.needsReview) {
      needsReview = true;
      reviewReasons.push(`raw-field-needs-review:${sem}:${f.reviewNote || "unknown"}`);
      break;
    }
  }

  const columnZones: ColumnZone[] = Object.entries(fields).map(([sem, f]) => ({
    semantic: sem,
    x0: f.x0,
    x1: f.x1,
  }));

  return {
    research_only: true,
    academicYear: opts.academicYear,
    schoolCode: opts.schoolCode,
    departmentCode: code,
    departmentName: nameText,
    groupName,
    programType: "application",
    identityKey,
    quota: quotaText,
    genderRequirement: genderText,
    checkStandards,
    multipliers,
    screeningOrder: s1Text,
    eqFlag: eqText,
    needsReview,
    reviewReasons,
    parserVersion: PHOTO_STANDARDIZE_VERSION,
    provenance: {
      sourceUrl: opts.sourceUrl,
      sourcePageUrl: opts.sourcePageUrl,
      capturedAt: opts.capturedAt,
      sha256: opts.sha256,
      parserVersion: PHOTO_STANDARDIZE_VERSION,
      originVerified: opts.originVerified,
    },
    rowLocation: {
      imagePath: opts.imagePath,
      y0,
      y1,
      columnZones,
    },
    raw: {
      code,
      rowId: `anchor-${code}`,
      y0,
      y1,
      fields: Object.entries(fields).map(([sem, f]) => ({
        semantic: sem,
        columnId: null,
        text: f.text,
        kind: classifyRawValue(f.text || null),
        tokenOrders: f.tokenOrders,
        confidence: 0.6,
        evidence: [`anchor:${code}`, `stream:${sem}`, `tokens:${f.tokenOrders.join(",")}`],
        needsReview: f.needsReview,
        reviewNote: f.reviewNote,
      })),
      rawRowText: rowToks
        .map((t) => t.normalized_text)
        .join(""),
    },
  };
}

/** 標準化 OCR 字級資料（代碼錨點方式）。 */
export function standardizeOcrWordsInput(
  ocrWords: OcrWord[],
  opts: StandardizeOptions,
): StandardizedRecord[] {
  const toks = standardizeOcrWords(ocrWords, opts.sha256);

  // 找出所有代碼 token
  const codeToks = toks.filter((t) => CODE_RE.test(t.normalized_text));

  // 去重：同一代碼可能出現多次（鄰列殘留），以 y 排序後保留每個 code 的第一次出現
  const seen = new Set<string>();
  const uniqueCodeToks: SieveToken[] = [];
  for (const t of codeToks.sort((a, b) => {
    const ca = a.bounding_box.y + a.bounding_box.h / 2;
    const cb = b.bounding_box.y + b.bounding_box.h / 2;
    return ca - cb || a.source_order - b.source_order;
  })) {
    if (!seen.has(t.normalized_text)) {
      seen.add(t.normalized_text);
      uniqueCodeToks.push(t);
    }
  }

  const records: StandardizedRecord[] = [];
  for (const codeTok of uniqueCodeToks) {
    const rec = standardizeCodeAnchor(codeTok, toks, opts);
    if (rec) records.push(rec);
  }
  return records;
}

/** 彙總標準化結果的統計。 */
export interface StandardizeSummary {
  totalRows: number;
  validCodeRows: number;
  missingQuota: number;
  needsReview: number;
  autoPass: number;
  subjectRulesPresent: number;
  subjectRulesAbsent: number;
}

export function summarizeStandardize(records: StandardizedRecord[]): StandardizeSummary {
  let validCode = 0, missingQuota = 0, needsReview = 0, autoPass = 0;
  let subjectRulesPresent = 0, subjectRulesAbsent = 0;
  for (const r of records) {
    if (isValidCode(r.departmentCode)) validCode++;
    if (r.quota === null) missingQuota++;
    if (r.needsReview) needsReview++;
    else autoPass++;
    const hasRules = Object.values(r.checkStandards).some((v) => v !== null) ||
      Object.values(r.multipliers).some((v) => v !== null);
    if (hasRules) subjectRulesPresent++; else subjectRulesAbsent++;
  }
  return {
    totalRows: records.length,
    validCodeRows: validCode,
    missingQuota,
    needsReview,
    autoPass,
    subjectRulesPresent,
    subjectRulesAbsent,
  };
}
