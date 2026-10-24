/**
 * P6.1 一階照片解析品質驗證 - 測試
 *
 * 使用既有本地檔案（114_001.ocr.json + groundtruth-114-001.json）驗證：
 * 1. Path A 與 Path B 皆能產出解析結果
 * 2. 001 有 ground truth 時，能正確分級
 * 3. verifyImage 的分級邏輯正確
 * 4. summarizeMulti 彙總正確
 *
 * 若 OCR 檔案不存在（新 CI checkout），測試 SKIP 而非失敗。
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseImage, type ParseImageInput } from "../src/data/sieve/photo-parse";
import { verifyImage, summarizeMulti, type VerifyResult } from "../src/data/sieve/photo-verify";
import type { ParseResult, ParsedRow, ParsedField } from "../src/data/sieve/photo-parse";
import { classifyRawValue } from "../src/data/sieve/values";

const ROOT = process.cwd();
const OCR_PATH = path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", "114_001.ocr.json");
const GT_PATH = path.join(ROOT, "tests", "fixtures", "sieve", "groundtruth-114-001.json");

const hasOcr = fs.existsSync(OCR_PATH);
const hasGt = fs.existsSync(GT_PATH);

const runIfOcr = hasOcr ? describe : describe.skip;
const runIfGt = hasGt ? describe : describe.skip;

function loadOcrLines(imagePath: string): { text: string; x: number; y: number; w: number; h: number }[][] {
  const raw = JSON.parse(fs.readFileSync(imagePath, "utf8")) as {
    text: string;
    words: { text: string; x: number; y: number; w: number; h: number }[];
  }[];
  return raw.map((l) => l.words);
}

function makeField(
  semantic: string,
  text: string,
  columnId: string | null = "col-0",
): ParsedField {
  return {
    semantic: semantic as any,
    columnId,
    text,
    kind: classifyRawValue(text),
    tokenOrders: text ? [1] : [],
    confidence: text ? 0.8 : 0.0,
    evidence: ["test"],
    needsReview: !text || text === "",
    reviewNote: text ? "" : "no-text",
  };
}

function makeRow(
  code: string | null,
  fields: ParsedField[],
): ParsedRow {
  return {
    code,
    rowId: code ?? "unknown",
    y0: 100,
    y1: 110,
    fields,
    rawRowText: fields.map((f) => f.text ?? "").join("|"),
  };
}

function makeParseResult(
  rows: ParsedRow[],
): ParseResult {
  return {
    imagePath: "test.png",
    imageSha256: "test-sha",
    imageWidth: 2008,
    imageHeight: 3011,
    parserPath: "A",
    parserVersion: "test-v0.1.0",
    rows,
    unassignedTokens: 0,
    totalTokens: rows.length,
  };
}

runIfOcr("photo-parse real data", () => {
  it("Path A 解析 001 產出非空 rows", () => {
    const input: ParseImageInput = {
      imagePath: OCR_PATH,
      imageSha256: "test-sha",
      imageWidth: 2008,
      imageHeight: 3011,
      ocrLines: loadOcrLines(OCR_PATH),
    };
    const { pathA, pathB } = parseImage(input);
    expect(pathA.rows.length).toBeGreaterThan(0);
    expect(pathB.rows.length).toBeGreaterThan(0);
    expect(pathA.parserPath).toBe("A");
    expect(pathB.parserPath).toBe("B");
  });

  it("Path A 應能解析出 code 欄位", () => {
    const input: ParseImageInput = {
      imagePath: OCR_PATH,
      imageSha256: "test-sha",
      imageWidth: 2008,
      imageHeight: 3011,
      ocrLines: loadOcrLines(OCR_PATH),
    };
    const { pathA } = parseImage(input);
    const codeRows = pathA.rows.filter((r) => r.code !== null);
    expect(codeRows.length).toBeGreaterThan(0);
  });

  it("Path B 應能解析出 code 欄位", () => {
    const input: ParseImageInput = {
      imagePath: OCR_PATH,
      imageSha256: "test-sha",
      imageWidth: 2008,
      imageHeight: 3011,
      ocrLines: loadOcrLines(OCR_PATH),
    };
    const { pathB } = parseImage(input);
    const codeRows = pathB.rows.filter((r) => r.code !== null);
    expect(codeRows.length).toBeGreaterThan(0);
  });
});

runIfGt("verifyImage with ground truth", () => {
  const input: ParseImageInput = {
    imagePath: OCR_PATH,
    imageSha256: "test-sha",
    imageWidth: 2008,
    imageHeight: 3011,
    ocrLines: loadOcrLines(OCR_PATH),
  };
  const { pathA, pathB } = parseImage(input);

  const gt = JSON.parse(fs.readFileSync(GT_PATH, "utf8")) as {
    rows: { code: string; gender?: string; name?: string; quota?: string; s1?: string; eq?: string; check?: string[]; mult?: string[] }[];
  };
  const gtByCode = new Map<string, ParsedField[]>();
  for (const r of gt.rows) {
    const fields: ParsedField[] = [];
    if (r.gender) fields.push(makeField("gender", r.gender));
    if (r.name) fields.push(makeField("name", r.name));
    if (r.quota) fields.push(makeField("quota", r.quota));
    if (r.s1) fields.push(makeField("s1", r.s1));
    if (r.eq) fields.push(makeField("eq", r.eq));
    gtByCode.set(r.code, fields);
  }

  it("verifyImage 可執行並產出結果", () => {
    const result = verifyImage(pathA, pathB, gtByCode, 114, "001");
    expect(result.totalRows).toBeGreaterThanOrEqual(0);
    expect(result.imagePath).toBe(OCR_PATH);
    expect(result.imageSha256).toBeTruthy();
  });

  it("summarizeMulti 彙總正確", () => {
    const result = verifyImage(pathA, pathB, gtByCode, 114, "001");
    const multi = summarizeMulti([result]);
    expect(multi.totalImages).toBe(1);
    expect(multi.totalRows).toBe(result.totalRows);
    const total = multi.grandTotals.independentlyVerified +
      multi.grandTotals.parserAgreementOnly +
      multi.grandTotals.parserConflict +
      multi.grandTotals.insufficientSource +
      multi.grandTotals.mappingUncertain;
    expect(total).toBe(result.totalRows * 8);
  });
});

describe("verifyImage edge cases (constructed data)", () => {
  it("空 rows 陣列應產出空結果", () => {
    const emptyA: ParseResult = makeParseResult([]);
    const emptyB: ParseResult = makeParseResult([]);
    const result = verifyImage(emptyA, emptyB, new Map(), 114, "001");
    expect(result.totalRows).toBe(0);
    expect(result.summary.independentlyVerified).toBe(0);
  });

  it("兩路徑 code 不一致時歸類 parser_conflict", () => {
    // 建構兩個 code 不同的 row（不同 y 避免被合併）
    const pathA: ParseResult = makeParseResult([
      makeRow("001012", [
        makeField("code", "001012"),
        makeField("quota", "23"),
      ]),
    ]);
    const pathB: ParseResult = makeParseResult([
      makeRow("001013", [
        makeField("code", "001013"),
        makeField("quota", "23"),
      ]),
    ]);
    // 人為設定不同 y 座標以避免被 alignRows 合併
    pathB.rows[0].y0 = 200;
    pathB.rows[0].y1 = 210;
    const result = verifyImage(pathA, pathB, new Map(), 114, "001");
    expect(result.rows.length).toBe(2);
    const conflictRow = result.rows.find((r) => r.rowStatus === "parser_conflict");
    expect(conflictRow).toBeDefined();
    if (conflictRow) {
      expect(conflictRow.codeStatus).toBe("parser_conflict");
    }
  });

  it("兩路徑 code 一致時歸類 parser_agreement_only（無 GT）", () => {
    const pathA: ParseResult = makeParseResult([
      makeRow("001012", [
        makeField("code", "001012"),
        makeField("quota", "23"),
      ]),
    ]);
    const pathB: ParseResult = makeParseResult([
      makeRow("001012", [
        makeField("code", "001012"),
        makeField("quota", "23"),
      ]),
    ]);
    const result = verifyImage(pathA, pathB, new Map(), 114, "001");
    expect(result.rows.length).toBe(1);
    const row = result.rows[0];
    expect(row.rowStatus).toBe("parser_agreement_only");
    const quotaField = row.fields.find((f) => f.semantic === "quota");
    expect(quotaField?.status).toBe("parser_agreement_only");
  });

  it("有 GT 時 matching code 與 quota 一致應為 independently_verified", () => {
    const pathA: ParseResult = makeParseResult([
      makeRow("001012", [
        makeField("code", "001012"),
        makeField("quota", "23"),
      ]),
    ]);
    const pathB: ParseResult = makeParseResult([
      makeRow("001012", [
        makeField("code", "001012"),
        makeField("quota", "23"),
      ]),
    ]);
    const gtByCode = new Map<string, { semantic: string; text: string }[]>();
    gtByCode.set("001012", [
      { semantic: "quota", text: "23" },
    ]);
    const result = verifyImage(pathA, pathB, gtByCode, 114, "001");
    expect(result.rows.length).toBe(1);
    const row = result.rows[0];
    const quotaField = row.fields.find((f) => f.semantic === "quota");
    expect(quotaField?.status).toBe("independently_verified");
    expect(quotaField?.needsReview).toBe(false);
  });
});
