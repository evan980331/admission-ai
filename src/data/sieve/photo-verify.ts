/**
 * P6.1 一階照片解析品質驗證 - 雙路徑比對與分級 (research_only)
 *
 * 比對 Path A 與 Path B 解析結果，並（若有 ground truth）與真值比對。
 * 每個欄位分級：
 *   - independently_verified: A 與 B 一致，且與 GT 一致 (或 GT 不存在但兩路徑高信心一致)
 *   - parser_agreement_only:  A 與 B 一致，但無 GT 能獨立驗證
 *   - parser_conflict:        A 與 B 不一致
 *   - insufficient_source:    兩路徑均無 token 或原始圖片品質不足
 *   - mapping_uncertain:      校系代碼/學年度/招生管道無法確認
 *
 * 不宣稱真實準確率；缺乏獨立對照資料時明確報告無法計算。
 */

import type { ParsedRow, ParsedField, ParseResult, FieldSemantic } from "./photo-parse";
import type { CompareRecord } from "./p5q-compare";

export type FieldVerificationStatus =
  | "independently_verified"
  | "parser_agreement_only"
  | "parser_conflict"
  | "insufficient_source"
  | "mapping_uncertain";

export interface VerifiedField {
  semantic: FieldSemantic;
  columnId: string | null;
  textA: string | null;
  textB: string | null;
  textGt: string | null;
  status: FieldVerificationStatus;
  confidence: number;
  evidence: string[];
  needsReview: boolean;
  reviewReason: string;
}

export interface VerifiedRow {
  code: string | null;
  rowIdA: string | null;
  rowIdB: string | null;
  codeStatus: FieldVerificationStatus;
  fields: VerifiedField[];
  rowStatus: FieldVerificationStatus;
  rowNeedsReview: boolean;
  rowReviewReason: string;
}

export interface VerifyResult {
  imagePath: string;
  imageSha256: string;
  academicYear: number | null;
  schoolCode: string | null;
  totalRows: number;
  rows: VerifiedRow[];
  summary: {
    independentlyVerified: number;
    parserAgreementOnly: number;
    parserConflict: number;
    insufficientSource: number;
    mappingUncertain: number;
    humanReview: number;
  };
  unmatchedGtCodes: string[]; // GT 有但解析沒對上的 code
  unmatchedParsedCodes: string[]; // 解析有但 GT 沒有的 code
}

/** 文字正規化後比對 (去除空白與 ?，不改變原始) */
function normText(t: string | null): string {
  if (t === null || t === "") return "";
  return [...t].filter((ch) => ch !== " " && ch !== "\u3000" && ch !== "?" && ch !== "\uFFFD").join("");
}

function fieldsEqual(a: ParsedField | null, b: ParsedField | null): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return normText(a.text) === normText(b.text);
}

function fieldText(f: ParsedField | { semantic: string; text: string } | null | undefined): string | null {
  return f ? f.text : null;
}

/**
 * 將 Path A 的 row 與 Path B 的 row 以 code 對齊。
 * 若兩者 code 均為 null，則以 y0 接近度嘗試對齊（標記 mapping_uncertain）。
 */
function alignRows(
  rowsA: ParsedRow[],
  rowsB: ParsedRow[],
): Array<{ a: ParsedRow | null; b: ParsedRow | null; mappingUncertain: boolean }> {
  const pairs: Array<{ a: ParsedRow | null; b: ParsedRow | null; mappingUncertain: boolean }> = [];
  const usedB = new Set<number>();

  // 先以 code 對齊
  for (const a of rowsA) {
    if (!a.code) continue;
    const bIdx = rowsB.findIndex((b, i) => !usedB.has(i) && b.code === a.code);
    if (bIdx >= 0) {
      usedB.add(bIdx);
      pairs.push({ a, b: rowsB[bIdx], mappingUncertain: false });
    } else {
      pairs.push({ a, b: null, mappingUncertain: false });
    }
  }

  // 剩餘未配對的 A (無 code) 與 B (無 code) 按 y0 接近度嘗試對齊
  const aUnmatched = rowsA.filter((a) => !a.code && !pairs.some((p) => p.a === a));
  const bUnmatched = rowsB.filter((b, i) => !b.code && !usedB.has(i));
  for (const a of aUnmatched) {
    const bIdx = bUnmatched.findIndex((b) => Math.abs(a.y0 - b.y0) <= 15);
    if (bIdx >= 0) {
      const b = bUnmatched[bIdx];
      bUnmatched.splice(bIdx, 1);
      pairs.push({ a, b, mappingUncertain: true });
    } else {
      pairs.push({ a, b: null, mappingUncertain: true });
    }
  }

  // 剩餘未匹配的 B 列（有 code 但沒對到任何 A，或無 code 但沒配對上）
  for (let i = 0; i < rowsB.length; i++) {
    if (!usedB.has(i)) {
      pairs.push({ a: null, b: rowsB[i], mappingUncertain: true });
    }
  }

  return pairs;
}

function verifyField(
  sem: FieldSemantic,
  fa: ParsedField | { semantic: string; text: string } | null | undefined,
  fb: ParsedField | { semantic: string; text: string } | null | undefined,
  fg: ParsedField | { semantic: string; text: string } | null | undefined,
): VerifiedField {
  const textA = fieldText(fa);
  const textB = fieldText(fb);
  const textGt = fieldText(fg);
  const aEmpty = textA === null || textA === "";
  const bEmpty = textB === null || textB === "";
  const gEmpty = textGt === null || textGt === "";

  const evidence: string[] = [];
  if (fa && 'tokenOrders' in fa) evidence.push(`A:tokens=${fa.tokenOrders.join(",")}`);
  if (fb && 'tokenOrders' in fb) evidence.push(`B:tokens=${fb.tokenOrders.join(",")}`);
  if (fg) evidence.push(`GT:present`);

  // 判斷
  let status: FieldVerificationStatus;
  let confidence: number;
  let needsReview: boolean;
  let reviewReason: string[] = [];

  if (aEmpty && bEmpty) {
    status = "insufficient_source";
    confidence = 0.1;
    needsReview = true;
    reviewReason.push("no-tokens-in-both-parsers");
  } else if (aEmpty || bEmpty) {
    status = "parser_conflict";
    confidence = 0.3;
    needsReview = true;
    reviewReason.push("one-parser-missing");
  } else if (normText(textA!) !== normText(textB!)) {
    status = "parser_conflict";
    confidence = 0.35;
    needsReview = true;
    reviewReason.push(`A=${textA}!=B=${textB}`);
  } else if (!gEmpty && normText(textA!) !== normText(textGt!)) {
    // A 與 B 一致，但與 GT 不符 → 兩路徑同錯，或 GT 誤錄
    status = "parser_agreement_only";
    confidence = 0.5;
    needsReview = true;
    reviewReason.push(`A=B!=GT; parser-agreement-but-gt-mismatch`);
  } else {
    // A 與 B 一致
    if (!gEmpty) {
      status = "independently_verified";
      confidence = 0.9;
      needsReview = false;
    } else {
      // 無 GT，兩路徑一致
      status = "parser_agreement_only";
      confidence = 0.7;
      needsReview = false;
    }
  }

  return {
    semantic: sem,
    columnId: (fa as { columnId?: string } | null | undefined)?.columnId ?? (fb as { columnId?: string } | null | undefined)?.columnId ?? null,
    textA,
    textB,
    textGt,
    status,
    confidence,
    evidence,
    needsReview,
    reviewReason: reviewReason.join("; "),
  };
}

/**
 * 對單張圖片的兩路徑結果進行交叉驗證並分級。
 */
export function verifyImage(
  pathA: ParseResult,
  pathB: ParseResult,
  groundTruth: Map<string, { semantic: string; text: string }[]> | null,
  academicYear: number | null,
  schoolCode: string | null,
): VerifyResult {
  const pairs = alignRows(pathA.rows, pathB.rows);

  const verifiedRows: VerifiedRow[] = [];
  let indep = 0, agree = 0, conflict = 0, insuff = 0, mapUnc = 0, humanRev = 0;
  const unmatchedGtCodes: string[] = [];
  const unmatchedParsedCodes: string[] = [];

  const gtCodes = new Set(groundTruth?.keys() ?? []);
  const parsedCodes = new Set<string>();

  for (const p of pairs) {
    const a = p.a;
    const b = p.b;

    // code 欄位驗證
    const codeA = a?.fields.find((f) => f.semantic === "code");
    const codeB = b?.fields.find((f) => f.semantic === "code");
    const codeV = verifyField("code", codeA, codeB, null);
    const codeText = codeV.textA ?? codeV.textB ?? null;
    if (codeText) parsedCodes.add(codeText);

    // 其他欄位驗證
    const allSems: FieldSemantic[] = ["gender", "name", "quota", "check", "mult", "s1", "eq"];
    const verifiedFields: VerifiedField[] = [codeV];

    for (const sem of allSems) {
      const fa = a?.fields.find((f) => f.semantic === sem);
      const fb = b?.fields.find((f) => f.semantic === sem);
      const gtFieldList = groundTruth?.get(codeText ?? "");
      const fg = gtFieldList?.find((f) => f.semantic === sem);
      verifiedFields.push(verifyField(sem, fa, fb, fg));
    }

    // 計算 row 狀態
    const fieldStatuses = verifiedFields.map((f) => f.status);
    let rowStatus: FieldVerificationStatus;
    if (fieldStatuses.some((s) => s === "parser_conflict")) rowStatus = "parser_conflict";
    else if (fieldStatuses.every((s) => s === "insufficient_source")) rowStatus = "insufficient_source";
    else if (fieldStatuses.some((s) => s === "mapping_uncertain")) rowStatus = "mapping_uncertain";
    else if (fieldStatuses.every((s) => s === "independently_verified")) rowStatus = "independently_verified";
    else rowStatus = "parser_agreement_only";

    const rowNeedsReview = verifiedFields.some((f) => f.needsReview) || p.mappingUncertain;
    const rowReviewReason = [...verifiedFields.map((f) => f.reviewReason).filter(Boolean), p.mappingUncertain ? "code-y-align" : []].join("; ");

    // 統計
    for (const f of verifiedFields) {
      switch (f.status) {
        case "independently_verified": indep++; break;
        case "parser_agreement_only": agree++; break;
        case "parser_conflict": conflict++; break;
        case "insufficient_source": insuff++; break;
        case "mapping_uncertain": mapUnc++; break;
      }
      if (f.needsReview) humanRev++;
    }

    verifiedRows.push({
      code: codeText,
      rowIdA: a?.rowId ?? null,
      rowIdB: b?.rowId ?? null,
      codeStatus: codeV.status,
      fields: verifiedFields,
      rowStatus,
      rowNeedsReview,
      rowReviewReason,
    });
  }

  // 未配對的 GT code
  for (const code of gtCodes) {
    if (!parsedCodes.has(code)) unmatchedGtCodes.push(code);
  }
  // 未配對的 parsed code
  for (const code of parsedCodes) {
    if (!gtCodes.has(code)) unmatchedParsedCodes.push(code);
  }

  // 排序
  verifiedRows.sort((a, b) => {
    const ac = a.code ?? "";
    const bc = b.code ?? "";
    return ac < bc ? -1 : ac > bc ? 1 : 0;
  });

  return {
    imagePath: pathA.imagePath,
    imageSha256: pathA.imageSha256,
    academicYear,
    schoolCode,
    totalRows: verifiedRows.length,
    rows: verifiedRows,
    summary: {
      independentlyVerified: indep,
      parserAgreementOnly: agree,
      parserConflict: conflict,
      insufficientSource: insuff,
      mappingUncertain: mapUnc,
      humanReview: humanRev,
    },
    unmatchedGtCodes,
    unmatchedParsedCodes,
  };
}

/**
 * 對多張圖片的驗證結果彙總。
 */
export interface MultiImageSummary {
  totalImages: number;
  totalRows: number;
  grandTotals: VerifyResult["summary"];
  images: VerifyResult[];
  imagesByStatus: Record<string, string>; // imagePath -> dominant rowStatus
}

export function summarizeMulti(results: VerifyResult[]): MultiImageSummary {
  const grand = {
    independentlyVerified: 0,
    parserAgreementOnly: 0,
    parserConflict: 0,
    insufficientSource: 0,
    mappingUncertain: 0,
    humanReview: 0,
  };
  const imagesByStatus: Record<string, string> = {};
  let totalRows = 0;

  for (const r of results) {
    totalRows += r.totalRows;
    grand.independentlyVerified += r.summary.independentlyVerified;
    grand.parserAgreementOnly += r.summary.parserAgreementOnly;
    grand.parserConflict += r.summary.parserConflict;
    grand.insufficientSource += r.summary.insufficientSource;
    grand.mappingUncertain += r.summary.mappingUncertain;
    grand.humanReview += r.summary.humanReview;

    // 該圖片的主導 rowStatus
    const rowStatuses = r.rows.map((row) => row.rowStatus);
    const dominant = rowStatuses.sort((a, b) => {
      const ca = rowStatuses.filter((s) => s === a).length;
      const cb = rowStatuses.filter((s) => s === b).length;
      return cb - ca;
    })[0];
    imagesByStatus[r.imagePath] = dominant as string;
  }

  return {
    totalImages: results.length,
    totalRows,
    grandTotals: grand,
    images: results,
    imagesByStatus,
  };
}