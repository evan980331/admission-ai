import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { parseDetailHtml } from "../src/data/importers/official/application115/detail/parser";

/**
 * P2: 116 學年度 Detail HTML 本地匯入與驗證工具（離線，零網路）。
 *
 * 掃描 data/raw/official/116/application/departments/116_<6code>.htm，
 * 驗證內容有效性、計算 SHA256、建立 .meta.json、解析 HTML 提取校系代碼。
 *
 * 支援中斷續傳：已有有效 meta.json 且 SHA256 匹配的檔案會被跳過。
 *
 * 輸出：
 *   data/raw/official/116/application/departments/116_<6code>.htm.meta.json
 *   data/processed/official/116/application/p2-import-report.json
 *
 * 使用方式：
 *   npx tsx scripts/p2-import-116-local.ts [--dry-run]
 */

const RAW_DEPT_DIR = path.join(process.cwd(), "data", "raw", "official", "116", "application", "departments");
const OUT_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application");
const ACADEMIC_YEAR = 116;

interface FileResult {
  path: string;
  filename: string;
  departmentCode: string | null;
  sha256: string | null;
  bytes: number;
  status: "valid" | "invalid_html" | "parser_error" | "code_mismatch" | "year_mismatch" | "already_verified";
  reasons: string[];
  parsedCode: string | null;
}

function sha256Hex(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

function isErrorOrBlockPage(html: string): boolean {
  const head = html.slice(0, 2000);
  return /流量過大|請稍後再試|查詢系統錯誤|Forbidden|403|404 Not Found|登入|login/i.test(head);
}

function readExistingMeta(metaPath: string): { sha256: string | null; verified: boolean } | null {
  try {
    if (!fs.existsSync(metaPath)) return null;
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
    const sha = typeof meta.sha256 === "string" && meta.sha256.length > 0 ? meta.sha256 : null;
    return { sha256: sha, verified: meta.status === "captured" && !!sha };
  } catch {
    return null;
  }
}

function main() {
  const dryRun = process.argv.includes("--dry-run");

  if (!fs.existsSync(RAW_DEPT_DIR)) {
    console.error(`Department directory not found: ${RAW_DEPT_DIR}`);
    console.error("Please manually download Detail HTML files first (see p2-detail-download-list.txt)");
    process.exit(1);
  }

  const files = fs.readdirSync(RAW_DEPT_DIR).filter((f) => /^116_\d{6}\.htm$/i.test(f));
  if (files.length === 0) {
    console.error(`No Detail HTML files found in ${RAW_DEPT_DIR}`);
    console.error("Please manually download Detail HTML files first");
    process.exit(1);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });

  const results: FileResult[] = [];
  let verifiedCount = 0;
  let skippedCount = 0;

  for (const f of files.sort()) {
    const m = f.match(/^116_(\d{6})\.htm$/i);
    const expectedCode = m ? m[1] : null;
    const filePath = path.join(RAW_DEPT_DIR, f);
    const metaPath = filePath + ".meta.json";

    let rawBuf: Buffer;
    try {
      rawBuf = fs.readFileSync(filePath);
    } catch (err) {
      results.push({
        path: filePath, filename: f, departmentCode: expectedCode, sha256: null, bytes: 0,
        status: "invalid_html", reasons: [`unreadable: ${err}`], parsedCode: null,
      });
      continue;
    }

    // 116 年 CAC 頁面為 Big5 編碼（meta 聲明 utf-8 但實際為 Big5）。
    // 先嘗試 UTF-8，若偵測到大量替換字符則改用 Big5 重解。
    let html: string;
    const utf8Html = new TextDecoder("utf-8", { fatal: false }).decode(rawBuf);
    const replacementCount = (utf8Html.match(/\ufffd/g) || []).length;
    if (replacementCount > 50) {
      html = new TextDecoder("big5", { fatal: false }).decode(rawBuf);
    } else {
      html = utf8Html;
    }

    const bytes = Buffer.byteLength(html, "utf8");
    const sha256 = sha256Hex(html);
    const reasons: string[] = [];
    let status: FileResult["status"] = "valid";
    let parsedCode: string | null = null;

    // Check for error/block page
    if (isErrorOrBlockPage(html)) {
      status = "invalid_html";
      reasons.push("HTML appears to be error/block page (traffic limit, forbidden, or login)");
    }

    // Check empty
    if (bytes <= 0) {
      status = "invalid_html";
      reasons.push("Empty file");
    }

    // Check HTML signature
    if (bytes > 0 && !/<html|<!doctype html/i.test(html.slice(0, 500))) {
      status = "invalid_html";
      reasons.push("Not HTML content");
    }

    // Parse HTML to extract department code
    if (status === "valid") {
      const { record, issues } = parseDetailHtml(html, {
        sourceUrl: `manual-local:${f}`,
        academicYear: ACADEMIC_YEAR,
      });
      const fatalIssues = issues.filter((i) => i.level === "error");
      if (fatalIssues.length > 0) {
        status = "parser_error";
        reasons.push(...fatalIssues.map((i) => `${i.check}: ${i.detail}`));
      } else {
        parsedCode = record?.departmentCode ?? null;
        if (!parsedCode) {
          status = "parser_error";
          reasons.push("No department code parsed from HTML");
        } else if (expectedCode && parsedCode !== expectedCode) {
          status = "code_mismatch";
          reasons.push(`Filename code ${expectedCode} != HTML code ${parsedCode}`);
        }
        // Check academic year
        if (record?.academicYear !== ACADEMIC_YEAR) {
          if (status === "valid") status = "year_mismatch";
          reasons.push(`academicYear ${record?.academicYear} != ${ACADEMIC_YEAR}`);
        }
      }
    }

    // Check existing meta for resume support
    const existing = readExistingMeta(metaPath);
    if (existing?.sha256 === sha256 && existing.verified && status === "valid") {
      status = "already_verified";
      skippedCount++;
    }

    if (status === "valid") verifiedCount++;

    results.push({
      path: filePath, filename: f, departmentCode: expectedCode, sha256, bytes,
      status, reasons, parsedCode,
    });

    // Write meta.json (unless dry-run and already verified)
    if (!dryRun) {
      const meta = {
        academicYear: ACADEMIC_YEAR,
        sourceType: "official-cac-department",
        sourceUrl: `manual-local:${f}`,
        departmentCode: expectedCode,
        schoolCode: expectedCode ? expectedCode.slice(0, 3) : null,
        sha256,
        bytes,
        fetchedAt: new Date().toISOString(),
        captureMethod: "manual-browser-download",
        parserVersion: "official-detail-parser-v0.1.0",
        status: status === "already_verified" ? "captured" : "captured",
        httpStatus: 200,
        acquisitionNote: "Manual download (robots.txt Disallow: /). SHA256 computed from local file.",
        validation: {
          status,
          reasons,
          parsedDepartmentCode: parsedCode,
          filenameCodeMatches: expectedCode ? parsedCode === expectedCode : null,
        },
      };
      fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
    }
  }

  const report = {
    academicYear: ACADEMIC_YEAR,
    generatedAt: new Date().toISOString(),
    inputDir: RAW_DEPT_DIR,
    dryRun,
    total: files.length,
    valid: verifiedCount,
    alreadyVerified: skippedCount,
    invalidHtml: results.filter((r) => r.status === "invalid_html").length,
    parserErrors: results.filter((r) => r.status === "parser_error").length,
    codeMismatches: results.filter((r) => r.status === "code_mismatch").length,
    yearMismatches: results.filter((r) => r.status === "year_mismatch").length,
    files: results,
  };

  fs.writeFileSync(path.join(OUT_DIR, "p2-import-report.json"), JSON.stringify(report, null, 2));

  console.log("");
  console.log(`=== P2 Import Report (116) ===`);
  console.log(`Total files: ${report.total}`);
  console.log(`Valid: ${report.valid}`);
  console.log(`Already verified (skipped): ${report.alreadyVerified}`);
  console.log(`Invalid HTML: ${report.invalidHtml}`);
  console.log(`Parser errors: ${report.parserErrors}`);
  console.log(`Code mismatches: ${report.codeMismatches}`);
  console.log(`Year mismatches: ${report.yearMismatches}`);
  console.log(`Effective valid: ${report.valid + report.alreadyVerified}`);
  console.log(`Missing to reach 2,240: ${2240 - (report.valid + report.alreadyVerified)}`);
  console.log(`Output: ${OUT_DIR}/p2-import-report.json`);
  for (const r of results) {
    if (r.status !== "valid" && r.status !== "already_verified") {
      console.log(`  ${r.status}: ${r.filename} (${r.reasons.join("; ")})`);
    }
  }
}

main();
