/**
 * P5-D Parts 3 & 4: Parser Adapter + Full Re-parse
 *
 * Auto-detects layout type and encoding for all 2,206 HTML files:
 * - Layout-A: mobile template with #BASIC section IDs
 * - Layout-B: desktop template with td.school_title
 * - 404 Error: no table structure, CAC doesn't have the page
 *
 * Encoding detection: UTF-8 first, Big5 fallback when UTF-8 yields 0 CJK chars.
 * Routes to the correct parser, records layoutVersion and source tracking.
 */

import fs from "node:fs";
import path from "node:path";
import { parseDetailHtml, type DetailParseResult } from "../src/data/importers/official/application115/detail/parser";
import { DETAIL_PARSER_VERSION, DEFAULT_DETAIL_YEAR } from "../src/data/importers/official/application115/detail/types";

const DEPT_DIR = "data/raw/official/116/application/departments";
const OUT_DIR = "data/processed/official/116/application/detail";
const MANIFEST_PATH = "data/processed/official/116/application/116-detail-parse-manifest.json";
const ERRORS_PATH = "data/processed/official/116/application/116-detail-parse-errors.json";
const REPORT_PATH = "data/processed/official/116/application/116-detail-parse-report.md";

const ACADEMIC_YEAR = 116;
const PARSER_VERSION = "116-detail-parser-v0.2.0";

interface ParseOutput {
  departmentCode: string;
  schoolCode: string;
  academicYear: number;
  layoutVersion: string;
  parserVersion: string;
  sourceUrl: string | null;
  sourceHtmlSha256: string;
  htmlFileName: string;
  metaFileName: string | null;
  capturedAt: string | null;
  parseStatus: "success" | "error" | "not_found";
  record: any | null;
  issues: Array<{ level: string; check: string; detail: string }>;
  layoutDetection: {
    hasBASIC: boolean;
    hasSchoolTitle: boolean;
    detectedLayout: "layout-A" | "layout-B" | "error-page" | "unknown";
  };
  encoding: "utf-8" | "big5";
}

interface ManifestEntry {
  departmentCode: string;
  schoolCode: string;
  parseStatus: "success" | "error" | "not_found";
  layoutVersion: string;
  sourceHtmlSha256: string;
  outputFile: string | null;
}

function detectLayout(html: string): "layout-A" | "layout-B" | "error-page" | "unknown" {
  if (html.includes('id="BASIC"')) return "layout-A";
  if (html.includes('class="school_title"') || html.includes("school_title")) return "layout-B";
  if (html.includes("404") || html.includes("Not Found") || !html.includes("<table")) return "error-page";
  return "unknown";
}

function countCJK(html: string): number {
  return (html.match(/[\u4e00-\u9fff]/g) || []).length;
}

function readMeta(metaPath: string): { sha256: string | null; capturedAt: string | null; sourceUrl: string | null } | null {
  try {
    if (!fs.existsSync(metaPath)) return null;
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
    return {
      sha256: meta.sha256 ?? null,
      capturedAt: meta.capturedAt ?? null,
      sourceUrl: meta.sourceUrl ?? null,
    };
  } catch {
    return null;
  }
}

function sha256Hex(s: string): string {
  const crypto = require("node:crypto");
  return crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

function decodeHtml(rawBuf: Buffer): { html: string; encoding: "utf-8" | "big5" } {
  const utf8Html = new TextDecoder("utf-8", { fatal: false }).decode(rawBuf);
  const utf8CJK = countCJK(utf8Html);
  if (utf8CJK === 0) {
    const big5Html = new TextDecoder("big5", { fatal: false }).decode(rawBuf);
    const big5CJK = countCJK(big5Html);
    if (big5CJK > utf8CJK) {
      return { html: big5Html, encoding: "big5" };
    }
  }
  return { html: utf8Html, encoding: "utf-8" };
}

function main() {
  const files = fs.readdirSync(DEPT_DIR);
  const mainHtm = files.filter((f) => /^116_\d{6}\.htm$/.test(f)).sort();

  console.log(`Total main HTM files: ${mainHtm.length}`);

  fs.mkdirSync(OUT_DIR, { recursive: true });

  const outputs: ParseOutput[] = [];
  const manifest: ManifestEntry[] = [];
  const errors: Array<{ departmentCode: string; schoolCode: string; parseStatus: string; reason: string; sourceHtmlSha256: string }> = [];

  let successCount = 0;
  let parseErrorCount = 0;
  let notFoundCount = 0;
  let layoutACount = 0;
  let layoutBCount = 0;
  let errorPageCount = 0;
  let big5Count = 0;

  for (const fileName of mainHtm) {
    const code = fileName.match(/^116_(\d{6})\.htm$/)?.[1]!;
    const filePath = path.join(DEPT_DIR, fileName);
    const metaPath = path.join(DEPT_DIR, fileName + ".meta.json");

    const rawBuf = fs.readFileSync(filePath);
    const { html, encoding } = decodeHtml(rawBuf);
    if (encoding === "big5") big5Count++;
    const sourceHtmlSha256 = sha256Hex(html);
    const meta = readMeta(metaPath);

    const layout = detectLayout(html);
    const schoolCode = code.slice(0, 3);

    let parseResult: DetailParseResult | null = null;
    let parseStatus: "success" | "error" | "not_found";
    let reason: string | null = null;

    if (layout === "error-page") {
      parseStatus = "not_found";
      errorPageCount++;
      reason = "CAC 404 Not Found - department detail page does not exist on CAC server";
    } else if (layout === "layout-A" || layout === "layout-B") {
      if (layout === "layout-A") layoutACount++;
      else layoutBCount++;

      parseResult = parseDetailHtml(html, {
        sourceUrl: meta?.sourceUrl ?? `local-file:${fileName}`,
        academicYear: ACADEMIC_YEAR,
        dataVersion: `p5d-reparse-${PARSER_VERSION}`,
      });

      const errorIssues = parseResult.issues.filter((i) => i.level === "error");
      if (!parseResult.record || errorIssues.length > 0) {
        parseStatus = "error";
        parseErrorCount++;
        reason = errorIssues.map((i) => `${i.check}: ${i.detail}`).join("; ") ?? "Parse error";
      } else {
        parseStatus = "success";
        successCount++;
      }
    } else {
      parseStatus = "error";
      parseErrorCount++;
      reason = "Unknown layout - cannot determine parser";
    }

    const output: ParseOutput = {
      departmentCode: code,
      schoolCode,
      academicYear: ACADEMIC_YEAR,
      layoutVersion: layout === "error-page" ? "error-page" : layout,
      parserVersion: PARSER_VERSION,
      sourceUrl: meta?.sourceUrl ?? null,
      sourceHtmlSha256,
      htmlFileName: fileName,
      metaFileName: meta ? `${fileName}.meta.json` : null,
      capturedAt: meta?.capturedAt ?? null,
      parseStatus,
      record: parseResult?.record ?? null,
      issues: (parseResult?.issues ?? []).map((i) => ({ level: i.level, check: i.check, detail: i.detail })),
      layoutDetection: {
        hasBASIC: html.includes('id="BASIC"'),
        hasSchoolTitle: html.includes("school_title"),
        detectedLayout: layout,
      },
      encoding,
    };

    outputs.push(output);
    manifest.push({
      departmentCode: code,
      schoolCode,
      parseStatus,
      layoutVersion: layout,
      sourceHtmlSha256,
      outputFile: parseStatus === "success" ? `116_${code}.json` : null,
    });

    if (parseStatus === "not_found" || parseStatus === "error") {
      errors.push({
        departmentCode: code,
        schoolCode,
        parseStatus,
        reason: reason!,
        sourceHtmlSha256,
      });
    }

    // Write individual JSON for successful parses
    if (parseStatus === "success" && parseResult?.record) {
      const outPath = path.join(OUT_DIR, `116_${code}.json`);
      fs.writeFileSync(outPath, JSON.stringify(parseResult.record, null, 2));
    }
  }

  // Write manifest
  const manifestData = {
    academicYear: ACADEMIC_YEAR,
    generatedAt: new Date().toISOString(),
    parserVersion: PARSER_VERSION,
    totalProcessed: outputs.length,
    successCount,
    parseErrorCount,
    notFoundCount: errorPageCount,
    layoutBreakdown: {
      layoutA: layoutACount,
      layoutB: layoutBCount,
      errorPage: errorPageCount,
    },
    encodingBreakdown: {
      utf8: outputs.length - big5Count,
      big5: big5Count,
    },
    entries: manifest,
  };
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifestData, null, 2));

  // Write errors
  const errorsData = {
    academicYear: ACADEMIC_YEAR,
    generatedAt: new Date().toISOString(),
    totalErrors: errors.length,
    notFoundCount: errorPageCount,
    parseErrorCount,
    entries: errors,
  };
  fs.writeFileSync(ERRORS_PATH, JSON.stringify(errorsData, null, 2));

  // Write report
  const mdLines: string[] = [];
  mdLines.push("# 116 學年度 Detail HTML 全量重新解析報告");
  mdLines.push("");
  mdLines.push(`生成時間：${new Date().toISOString()}`);
  mdLines.push("");
  mdLines.push("## 摘要");
  mdLines.push("");
  mdLines.push(`- 總處理數：${outputs.length}`);
  mdLines.push(`- 解析成功：${successCount}`);
  mdLines.push(`- 解析失敗：${parseErrorCount}`);
  mdLines.push(`- 404 錯誤頁面：${errorPageCount}`);
  mdLines.push("");
  mdLines.push("## 版型分布");
  mdLines.push("");
  mdLines.push(`- Layout-A (行動版 #BASIC): ${layoutACount}`);
  mdLines.push(`- Layout-B (桌機版 td.school_title): ${layoutBCount}`);
  mdLines.push(`- 404 錯誤頁面：${errorPageCount}`);
  mdLines.push("");
  mdLines.push("## 編碼分布");
  mdLines.push("");
  mdLines.push(`- UTF-8: ${outputs.length - big5Count}`);
  mdLines.push(`- Big5: ${big5Count}`);
  mdLines.push("");
  mdLines.push("## 解析錯誤清單");
  mdLines.push("");
  mdLines.push("| 校系代碼 | 學校代碼 | 狀態 | 原因 |");
  mdLines.push("|---------|---------|------|------|");
  for (const e of errors) {
    mdLines.push(`| ${e.departmentCode} | ${e.schoolCode} | ${e.parseStatus} | ${e.reason} |`);
  }
  mdLines.push("");
  mdLines.push("## 資料追溯性");
  mdLines.push("");
  mdLines.push("- 每個解析結果都記錄 sourceHtmlSha256，可與原始 HTML 對照");
  mdLines.push("- 每個解析結果都記錄 htmlFileName 與 metaFileName");
  mdLines.push("- 每個解析結果都記錄 parserVersion 與 layoutVersion");
  mdLines.push("- 相同輸入及 Parser 版本必須產生相同結果（決定性解析）");
  mdLines.push("");
  mdLines.push("## 輸出檔案");
  mdLines.push("");
  mdLines.push("- `data/processed/official/116/application/detail/116_<code>.json`：單一校系結構化結果");
  mdLines.push("- `116-detail-parse-manifest.json`：全量解析清單");
  mdLines.push("- `116-detail-parse-errors.json`：失敗與警告");
  mdLines.push("- `116-detail-parse-report.md`：完整統計");

  fs.writeFileSync(REPORT_PATH, mdLines.join("\n"));

  console.log("\n=== Full Re-parse Complete ===");
  console.log(`Total processed: ${outputs.length}`);
  console.log(`Success: ${successCount}`);
  console.log(`Parse errors: ${parseErrorCount}`);
  console.log(`404 error pages: ${errorPageCount}`);
  console.log(`Layout-A: ${layoutACount}, Layout-B: ${layoutBCount}, Error pages: ${errorPageCount}`);
  console.log(`Encoding - UTF-8: ${outputs.length - big5Count}, Big5: ${big5Count}`);
  console.log(`\nOutput files:`);
  console.log(`  Individual JSONs: ${OUT_DIR}/`);
  console.log(`  Manifest: ${MANIFEST_PATH}`);
  console.log(`  Errors: ${ERRORS_PATH}`);
  console.log(`  Report: ${REPORT_PATH}`);
}

main();
