/**
 * P6.1 一階照片解析品質驗證 - 雙路徑獨立解析器 (research_only)
 *
 * 提供兩條具有實質差異的解析路徑，用於交叉驗證：
 *   - Path A: 行頻帶 → 欄位 → 儲存格 (既有 sieve pipeline)
 *   - Path B: 欄位優先 (獨立欄位提取，再以 y 接近度合併列)
 *
 * 兩條路徑絕不共享解析邏輯，僅共享原始 OCR Token 輸入與欄位幾何定義。
 * 所有輸出均保留原始 OCR 證據，不重寫 raw_text。
 */

import type { SieveToken } from "./tokens";
import {
  standardizeOcrWords,
  type OcrWord,
} from "./tokens";
import { buildRowBands, type RowBand } from "./rows";
import {
  calibrateColumns,
  assignTokenColumns,
  type ColumnSpec,
} from "./columns";
import { resolveBandCells, type ResolvedCell } from "./fields";
import { classifyRawValue, type RawKind } from "./values";

/* ─────────────────────────────────────────────────────────────
 * 共用型別
 * ───────────────────────────────────────────────────────────── */

export type FieldSemantic = "code" | "gender" | "name" | "quota" | "check" | "mult" | "s1" | "eq" | "unknown";

export interface ParsedField {
  semantic: FieldSemantic;
  columnId: string | null;
  text: string;
  kind: RawKind;
  tokenOrders: number[];
  confidence: number;               // 0-1，解析器內部信心
  evidence: string[];               // 可追溯至原始 OCR 證據
  needsReview: boolean;
  reviewNote: string;
}

export interface ParsedRow {
  code: string | null;
  rowId: string;
  y0: number;
  y1: number;
  fields: ParsedField[];
  rawRowText: string;               // x 排序後的原始連接
}

export interface ParseResult {
  imagePath: string;
  imageSha256: string;
  imageWidth: number;
  imageHeight: number;
  parserPath: "A" | "B";
  parserVersion: string;
  rows: ParsedRow[];
  unassignedTokens: number;
  totalTokens: number;
}

/* ─────────────────────────────────────────────────────────────
 * 欄位幾何定義 (114 薄選報表，由 columns.ts calibrate 從 header zone 取得)
 * 這裡僅記錄預期欄位與語義對應，不寫死於解析邏輯。
 * ───────────────────────────────────────────────────────────── */

const FIELD_X_ZONES: Array<{ semantic: FieldSemantic; x0: number; x1: number }> = [
  { semantic: "code", x0: 0, x1: 90 },
  { semantic: "gender", x0: 90, x1: 145 },
  { semantic: "name", x0: 145, x1: 520 },
  { semantic: "quota", x0: 520, x1: 620 },
  { semantic: "check", x0: 620, x1: 790 },
  { semantic: "mult", x0: 790, x1: 1000 },
  { semantic: "s1", x0: 1000, x1: 1180 },
  { semantic: "eq", x0: 1180, x1: 1450 },
];

export function semanticForColumn(columnId: string): FieldSemantic {
  const m = columnId.match(/^col-(\d+)$/);
  if (!m) return "unknown";
  const idx = Number(m[1]);
  return FIELD_X_ZONES[idx]?.semantic ?? "unknown";
}

/* ─────────────────────────────────────────────────────────────
 * Path A: 行頻帶 → 欄位 → 儲存格 (既有 sieve pipeline)
 * ───────────────────────────────────────────────────────────── */

export function parsePathA(
  ocrWords: OcrWord[],
  imageSha256: string,
  imageWidth: number,
  imageHeight: number,
): ParseResult {
  const toks = standardizeOcrWords(ocrWords, imageSha256);
  const { rows: bands, unassigned } = buildRowBands(toks);

  // 從 header zone (y 150-250) 校準欄位
  const colBins = calibrateColumns(toks, imageWidth, {
    binPx: 20,
    gapBins: 2,
    minWidth: 40,
    yRange: { yMin: 150, yMax: 250 },
  });
  const columns: ColumnSpec[] = colBins.map((b, i) => ({
    id: `col-${i}`,
    x0: b.x0,
    x1: b.x1,
    semantic: null,
    labelReason: "geometry-only, unlabeled",
  }));

  const rows: ParsedRow[] = [];
  for (const band of bands) {
    const cells = resolveBandCells(band, columns);
    const parsedFields: ParsedField[] = [];
    for (const cell of cells) {
      if (cell.tokenOrders.length === 0) continue;
      const semantic = semanticForColumn(cell.columnId);
      parsedFields.push({
        semantic,
        columnId: cell.columnId,
        text: cell.text,
        kind: cell.kind,
        tokenOrders: cell.tokenOrders,
        confidence: cell.suggested !== null ? 0.7 : cell.semantic === null ? 0.3 : 0.6,
        evidence: [`row:${band.id}`, `col:${cell.columnId}`, `tokens:${cell.tokenOrders.join(",")}`],
        needsReview: cell.needsReview,
        reviewNote: cell.reviewNote,
      });
    }
    const codeCell = parsedFields.find((f) => f.semantic === "code");
    rows.push({
      code: codeCell?.text ?? null,
      rowId: band.id,
      y0: band.y0,
      y1: band.y1,
      fields: parsedFields,
      rawRowText: band.tokens.map((t) => t.normalized_text).join(""),
    });
  }

  return {
    imagePath: "",
    imageSha256,
    imageWidth,
    imageHeight,
    parserPath: "A",
    parserVersion: "photo-parse-a-v0.1.0",
    rows,
    unassignedTokens: unassigned.length,
    totalTokens: toks.length,
  };
}

/* ─────────────────────────────────────────────────────────────
 * Path B: 欄位優先獨立提取
 *
 * 不使用 buildRowBands → resolveBandCells 流程。而是：
 *  1. 從 header zone 校準欄位 x 範圍
 *  2. 對每個欄位獨立提取該 x 範圍內的所有 token
 *  3. 將各欄位 token 按 y 接近度歸到獨立的 row-band
 *  4. 以 y 接近度將各欄位的 row 值合併為同一列
 *
 * 與 Path A 的關鍵差異：
 *   - Path A 先切行再切欄；Path B 先切欄再切行
 *   - Path A 的跨欄合併規則與 Path B 的獨立欄位歸屬規則不同
 *   - 兩路徑僅共享標準化 OCR token 與欄位幾何定義
 * ───────────────────────────────────────────────────────────── */

export function parsePathB(
  ocrWords: OcrWord[],
  imageSha256: string,
  imageWidth: number,
  imageHeight: number,
): ParseResult {
  const toks = standardizeOcrWords(ocrWords, imageSha256);

  // 從 header zone 校準欄位 x 範圍 (與 Path A 相同輸入，但獨立計算)
  const colBins = calibrateColumns(toks, imageWidth, {
    binPx: 20,
    gapBins: 2,
    minWidth: 40,
    yRange: { yMin: 150, yMax: 250 },
  });

  // 建立欄位資料結構：以 col-0, col-1, ... 為鍵
  const colMap = new Map<string, { x0: number; x1: number; semantic: FieldSemantic; tokens: SieveToken[] }>();
  for (let i = 0; i < colBins.length; i++) {
    const b = colBins[i];
    const semantic = FIELD_X_ZONES[i]?.semantic ?? "unknown";
    // 取出落在此 x 區間內的所有 token (獨立於其他欄位)
    const colTokens = toks.filter((t) => {
      const bx = t.bounding_box.x;
      const bw = t.bounding_box.w;
      return bw > 0 && bx >= b.x0 && bx + bw <= b.x1;
    });
    colMap.set(`col-${i}`, { x0: b.x0, x1: b.x1, semantic, tokens: colTokens });
  }

  const codeCol = colMap.get("col-0");
  if (!codeCol || codeCol.tokens.length === 0) {
    return {
      imagePath: "", imageSha256, imageWidth, imageHeight,
      parserPath: "B", parserVersion: "photo-parse-b-v0.1.0",
      rows: [], unassignedTokens: toks.length, totalTokens: toks.length,
    };
  }

  // 以 code 欄位的 token 作為列錨點：將 code token 按 y 分組為列
  const codeTokens = [...codeCol.tokens].sort((a, b) => {
    const ca = a.bounding_box.y + a.bounding_box.h / 2;
    const cb = b.bounding_box.y + b.bounding_box.h / 2;
    return ca - cb || a.source_order - b.source_order;
  });

  const codeRows: Array<{ y0: number; y1: number; centerY: number; tokens: SieveToken[] }> = [];
  let cur: { y0: number; y1: number; centerY: number; tokens: SieveToken[] } | null = null;
  for (const t of codeTokens) {
    const cy = t.bounding_box.y + t.bounding_box.h / 2;
    const tol = Math.max(0.55 * t.bounding_box.h, 6);
    if (cur && Math.abs(cy - cur.centerY) <= tol) {
      cur.tokens.push(t);
      cur.y1 = Math.max(cur.y1, t.bounding_box.y + t.bounding_box.h);
      cur.centerY = (cur.y0 + cur.y1) / 2;
    } else {
      if (cur) codeRows.push(cur);
      cur = {
        y0: t.bounding_box.y,
        y1: t.bounding_box.y + t.bounding_box.h,
        centerY: cy,
        tokens: [t],
      };
    }
  }
  if (cur) codeRows.push(cur);

  // 對每個 code row，在相同 y 範圍內收集其他欄位的 token
  const rows: ParsedRow[] = [];
  for (const codeRow of codeRows) {
    const fields: ParsedField[] = [];
    let codeText = "";
    for (const t of codeRow.tokens) codeText += t.normalized_text;

    fields.push({
      semantic: "code",
      columnId: "col-0",
      text: codeText,
      kind: classifyRawValue(codeText),
      tokenOrders: codeRow.tokens.map((t) => t.source_order),
      confidence: 0.8,
      evidence: [`pathB:col-0`, `tokens:${codeRow.tokens.map((t) => t.source_order).join(",")}`],
      needsReview: classifyRawValue(codeText) === "empty-absent",
      reviewNote: classifyRawValue(codeText) === "empty-absent" ? "no-code-tokens" : "",
    });

    // 其他欄位：在 codeRow 的 y 範圍內尋找該欄位的 token
    for (let i = 1; i < colBins.length; i++) {
      const col = colMap.get(`col-${i}`)!;
      const matched: SieveToken[] = col.tokens.filter((t) => {
        const cy = t.bounding_box.y + t.bounding_box.h / 2;
        return cy >= codeRow.y0 && cy <= codeRow.y1;
      });
      if (matched.length === 0) {
        fields.push({
          semantic: col.semantic,
          columnId: `col-${i}`,
          text: "",
          kind: "empty-absent",
          tokenOrders: [],
          confidence: 0.9,
          evidence: [`pathB:col-${i}`, "no-tokens-in-y-range"],
          needsReview: false,
          reviewNote: "no-tokens-in-cell",
        });
        continue;
      }
      const matchedText = matched.sort((a, b) => a.bounding_box.x - b.bounding_box.x || a.source_order - b.source_order).map((t) => t.normalized_text).join("");
      fields.push({
        semantic: col.semantic,
        columnId: `col-${i}`,
        text: matchedText,
        kind: classifyRawValue(matchedText),
        tokenOrders: matched.map((t) => t.source_order),
        confidence: 0.65,
        evidence: [`pathB:col-${i}`, `tokens:${matched.map((t) => t.source_order).join(",")}`],
        needsReview: classifyRawValue(matchedText) === "composite" || classifyRawValue(matchedText) === "text",
        reviewNote: classifyRawValue(matchedText) === "composite" ? "composite-value" : "",
      });
    }

    rows.push({
      code: codeText || null,
      rowId: `pathB-row-${codeRow.centerY.toFixed(0)}`,
      y0: codeRow.y0,
      y1: codeRow.y1,
      fields,
      rawRowText: fields.map((f) => f.text).join("|"),
    });
  }

  return {
    imagePath: "", imageSha256, imageWidth, imageHeight,
    parserPath: "B", parserVersion: "photo-parse-b-v0.1.0",
    rows,
    unassignedTokens: 0,
    totalTokens: toks.length,
  };
}

/* ─────────────────────────────────────────────────────────────
 * 公共入口：解析單一圖片 (兩路徑皆跑)
 * ───────────────────────────────────────────────────────────── */

export interface ParseImageInput {
  imagePath: string;
  imageSha256: string;
  imageWidth: number;
  imageHeight: number;
  ocrLines: { text: string; x: number; y: number; w: number; h: number }[][];
}

export interface ParseImageOutput {
  pathA: ParseResult;
  pathB: ParseResult;
}

export function parseImage(input: ParseImageInput): ParseImageOutput {
  // ocrLines 已是 word[][]（來自 OCR JSON 的 lines 陣列），直接扁平化
  const ocrWords = input.ocrLines.flat();
  const pathA = parsePathA(ocrWords, input.imageSha256, input.imageWidth, input.imageHeight);
  const pathB = parsePathB(ocrWords, input.imageSha256, input.imageWidth, input.imageHeight);
  pathA.imagePath = input.imagePath;
  pathB.imagePath = input.imagePath;
  return { pathA, pathB };
}