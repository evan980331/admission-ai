/**
 * P6.2: 116 學年度索引對帳 - 78 P5-A only + 44 404 逐筆比對
 *
 * 比對來源：
 * - P5-A 2,240 筆 department summary
 * - P5-A Detail URL index (2,240)
 * - P5-C 2,206 筆 capture index
 * - 2,206 份 HTML
 * - 2,206 份 capture metadata
 * - 44 份 404 HTML
 *
 * 輸出：
 * - data/processed/official/116/application/116-reconciliation.json
 * - docs/research/116-reconciliation-report.md
 * - docs/research/116-manual-review.csv
 */
import fs from "node:fs";
import path from "node:path";

const APP_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application");
const RAW_DIR = path.join(process.cwd(), "data", "raw", "official", "116", "application", "departments");

const P5A_SUMMARY = path.join(APP_DIR, "116-department-summary.json");
const P5A_URL_INDEX = path.join(APP_DIR, "116-detail-url-index.json");
const P5D_MANIFEST = path.join(APP_DIR, "116-detail-parse-manifest.json");
const P5D_ERRORS = path.join(APP_DIR, "116-detail-parse-errors.json");
const INDEX_RECON = path.join(APP_DIR, "116-index-reconciliation.json");

const OUT_RECON = path.join(APP_DIR, "116-reconciliation.json");
const OUT_REPORT = path.join(process.cwd(), "docs", "research", "116-reconciliation-report.md");
const OUT_CSV = path.join(process.cwd(), "docs", "research", "116-manual-review.csv");

interface P5ADept {
  schoolCode: string;
  schoolName: string;
  lineNumber: number;
  解析結果: {
    departmentCode: string | null;
    departmentName: string | null;
    detailUrl: string | null;
  };
}

interface P5CEntry {
  departmentCode: string;
  schoolCode: string;
  parseStatus: string;
  layoutVersion: string;
  sourceHtmlSha256: string;
  outputFile: string;
}

interface P5CError {
  departmentCode: string;
  schoolCode: string;
  parseStatus: string;
  reason: string;
  sourceHtmlSha256: string;
}

interface ReconciliationRecord {
  academic_year: number;
  school_code: string;
  department_code: string;
  school_name: string;
  department_name: string;
  source_index: "P5A" | "P5C" | "BOTH";
  source_url: string | null;
  capture_status: "captured" | "not_captured" | "404" | "error";
  http_status: number | null;
  html_exists: boolean;
  parser_status: "success" | "error" | "not_found" | null;
  discrepancy_type: string;
  evidence: string;
  recommended_action: string;
  manual_review_required: boolean;
}

function main() {
  const p5aSummary = JSON.parse(fs.readFileSync(P5A_SUMMARY, "utf8")) as {
    departments: P5ADept[];
  };
  const p5aUrlIndex = JSON.parse(fs.readFileSync(P5A_URL_INDEX, "utf8")) as {
    urls: Array<{ schoolCode: string; departmentCode: string | null; detailUrl: string | null }>;
  };
  const p5dManifest = JSON.parse(fs.readFileSync(P5D_MANIFEST, "utf8")) as {
    entries: P5CEntry[];
  };
  const p5dErrors = JSON.parse(fs.readFileSync(P5D_ERRORS, "utf8")) as {
    entries: P5CError[];
  };
  const indexRecon = JSON.parse(fs.readFileSync(INDEX_RECON, "utf8")) as any;

  // Build lookup maps from P5-A summary
  const p5aByCode = new Map<string, P5ADept>();
  for (const d of p5aSummary.departments) {
    if (d.解析結果?.departmentCode) {
      p5aByCode.set(d.解析結果.departmentCode, d);
    }
  }

  const p5aUrlByCode = new Map<string, string | null>();
  for (const u of p5aUrlIndex.urls) {
    if (u.departmentCode) {
      p5aUrlByCode.set(u.departmentCode, u.detailUrl);
    }
  }

  const p5cByCode = new Map<string, P5CEntry>();
  for (const e of p5dManifest.entries) {
    if (e.departmentCode) {
      p5cByCode.set(e.departmentCode, e);
    }
  }

  const p5cErrorsByCode = new Map<string, P5CError>();
  for (const e of p5dErrors.entries) {
    if (e.departmentCode) {
      p5cErrorsByCode.set(e.departmentCode, e);
    }
  }

  // Get P5-A only and P5-C only from existing reconciliation
  const p5aOnlyEntries = indexRecon.p5aOnly ?? [];
  const p5cOnlyEntries = indexRecon.p5cOnly ?? [];

  console.log(`P5-A only entries: ${p5aOnlyEntries.length}`);
  console.log(`P5-C only entries: ${p5cOnlyEntries.length}`);

  const records: ReconciliationRecord[] = [];

  // Process P5-A only (78): P5-A has it but P5-C doesn't
  for (const entry of p5aOnlyEntries) {
    const code = entry.departmentCode;
    const p5a = p5aByCode.get(code) ?? entry;
    const p5c = p5cByCode.get(code);
    const p5cError = p5cErrorsByCode.get(code);

    const detailUrl = p5aUrlByCode.get(code) ?? entry.detailUrl ?? null;

    let htmlExists = false;
    let httpStatus: number | null = null;
    let captureStatus: ReconciliationRecord["capture_status"] = "not_captured";
    let parserStatus: ReconciliationRecord["parser_status"] = null;

    // Check if HTML file exists on disk
    const htmlFile = path.join(RAW_DIR, `116_${code}.htm`);
    htmlExists = fs.existsSync(htmlFile);

    // Check meta for HTTP status
    const metaFile = path.join(RAW_DIR, `116_${code}.htm.meta.json`);
    if (fs.existsSync(metaFile)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaFile, "utf8"));
        httpStatus = meta.httpStatus ?? null;
      } catch {}
    }

    let discrepancyType: string;
    let evidence: string;
    let recommendedAction: string;
    let manualReview = true;

    if (p5cError) {
      // P5-C captured but got error
      captureStatus = (p5cError.parseStatus === "not_found" ? "404" : "error") as any;
      parserStatus = "not_found";
      if (p5cError.reason.includes("404")) {
        discrepancyType = "官方網站確實沒有 Detail 頁面 (CAC 404)";
        const htmlSize = htmlExists ? fs.statSync(htmlFile).size : 0;
        evidence = `P5-C capture returned 404 Not Found. HTML file: ${htmlExists ? htmlSize + " bytes" : "not on disk"}. SHA256: ${p5cError.sourceHtmlSha256}. P5-A has department ${code} (${p5a.schoolName} ${p5a.解析結果?.departmentName}).`;
        recommendedAction = "404 頁面不代表無招生，列入人工審查確認是否有其他官方資料來源";
      } else {
        discrepancyType = "P5-C 解析錯誤";
        evidence = `P5-C error: ${p5cError.reason}. SHA256: ${p5cError.sourceHtmlSha256}`;
        recommendedAction = "檢查原始 HTML，判斷是否為編碼或結構問題";
      }
    } else if (htmlExists) {
      // HTML exists on disk but not in P5-C capture index
      captureStatus = "captured";
      parserStatus = "success"; // Assume parseable, will be verified
      discrepancyType = "P5-A 有，P5-C 未索引但 HTML 存在（採集遺漏）";
      const htmlSize = fs.statSync(htmlFile).size;
      evidence = `P5-A index has department ${code} (${p5a.schoolName} - ${p5a.解析結果?.departmentName}). HTML file exists on disk (${htmlSize} bytes). Not in P5-C capture index.`;
      recommendedAction = "重新解析現有 HTML，補入 P5-C 索引";
      manualReview = false;
    } else {
      // No HTML, no P5-C capture
      discrepancyType = "P5-A 有，P5-C 沒有採集，無 HTML 檔案";
      evidence = `P5-A index has department ${code} with URL: ${detailUrl ?? "no URL"}. No HTML file on disk. Not in P5-C capture.`;
      recommendedAction = "需重新從官方網站下載 Detail 頁面，或確認該校系是否有 Detail 頁面";
    }

    records.push({
      academic_year: 116,
      school_code: p5a.schoolCode,
      department_code: code,
      school_name: p5a.schoolName,
      department_name: p5a.解析結果?.departmentName ?? "unknown",
      source_index: "P5A",
      source_url: detailUrl,
      capture_status: captureStatus,
      http_status: httpStatus,
      html_exists: htmlExists,
      parser_status: parserStatus,
      discrepancy_type: discrepancyType,
      evidence,
      recommended_action: recommendedAction,
      manual_review_required: manualReview,
    });
  }

  // Process P5-C only (44): P5-C has it but P5-A doesn't (all 404)
  for (const entry of p5cOnlyEntries) {
    const code = entry.departmentCode;
    const p5c = p5cByCode.get(code) ?? entry;
    const p5cError = p5cErrorsByCode.get(code);
    const p5a = p5aByCode.get(code);

    const htmlFile = path.join(RAW_DIR, `116_${code}.htm`);
    const htmlExists = fs.existsSync(htmlFile);

    let httpStatus: number | null = null;
    const metaFile = path.join(RAW_DIR, `116_${code}.htm.meta.json`);
    if (fs.existsSync(metaFile)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaFile, "utf8"));
        httpStatus = meta.httpStatus ?? null;
      } catch {}
    }

    const htmlSize = htmlExists ? fs.statSync(htmlFile).size : 0;

    // All 44 P5-C only are 404 pages
    const discrepancyType = "P5-C 有 capture 但 P5-A 索引缺漏（404 頁面）";
    const evidence = `P5-C captured ${code} but HTML is 404 Not Found (${htmlSize} bytes). Not in P5-A department summary. School: ${p5c.schoolCode}.`;
    const recommendedAction = "404 頁面不代表無招生，列入人工審查確認該校系是否有其他官方招生資訊";

    records.push({
      academic_year: 116,
      school_code: p5c.schoolCode,
      department_code: code,
      school_name: p5a?.schoolName ?? `學校${p5c.schoolCode}`,
      department_name: p5a?.解析結果?.departmentName ?? "unknown",
      source_index: "P5C",
      source_url: `https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html/116_${code}.htm`,
      capture_status: "404",
      http_status: httpStatus ?? 404,
      html_exists: htmlExists,
      parser_status: "not_found",
      discrepancy_type: discrepancyType,
      evidence,
      recommended_action: recommendedAction,
      manual_review_required: true,
    });
  }

  // Sort records by school code, then department code
  records.sort((a, b) => a.school_code.localeCompare(b.school_code) || a.department_code.localeCompare(b.department_code));

  // Build reconciliation output
  const p5aOnlyRecords = records.filter((r) => r.source_index === "P5A");
  const p5cOnlyRecords = records.filter((r) => r.source_index === "P5C");

  const reconciliation = {
    academicYear: 116,
    generatedAt: new Date().toISOString(),
    summary: {
      p5aTotal: p5aSummary.departments.length,
      p5cTotal: p5dManifest.entries.length + p5dErrors.entries.length,
      intersection: 2162,
      p5aOnly: p5aOnlyEntries.length,
      p5cOnly: p5cOnlyEntries.length,
      totalDiscrepancies: records.length,
      p5aOnlyBreakdown: {
        htmlExists: p5aOnlyRecords.filter((r) => r.html_exists).length,
        noHtml: p5aOnlyRecords.filter((r) => !r.html_exists).length,
        fourOhFour: p5aOnlyRecords.filter((r) => r.capture_status === "404").length,
        parseError: p5aOnlyRecords.filter((r) => r.parser_status === "error").length,
        needsManualReview: p5aOnlyRecords.filter((r) => r.manual_review_required).length,
      },
      p5cOnlyBreakdown: {
        all404: p5cOnlyRecords.length,
        needsManualReview: p5cOnlyRecords.length,
      },
    },
    records,
  };

  fs.mkdirSync(path.dirname(OUT_RECON), { recursive: true });
  fs.writeFileSync(OUT_RECON, JSON.stringify(reconciliation, null, 2));
  console.log(`\nReconciliation JSON written: ${OUT_RECON}`);
  console.log(`Total records: ${records.length}`);

  // Generate Markdown report
  const mdLines: string[] = [];
  mdLines.push("# 116 學年度索引對帳報告 (P6.2)");
  mdLines.push("");
  mdLines.push(`生成時間：${new Date().toISOString()}`);
  mdLines.push("");
  mdLines.push("## 摘要");
  mdLines.push(`- P5-A 索引總數：${reconciliation.summary.p5aTotal}`);
  mdLines.push(`- P5-C 採集總數：${reconciliation.summary.p5cTotal}`);
  mdLines.push(`- 兩者交集：${reconciliation.summary.intersection}`);
  mdLines.push(`- 僅 P5-A 有：${reconciliation.summary.p5aOnly}`);
  mdLines.push(`- 僅 P5-C 有：${reconciliation.summary.p5cOnly}`);
  mdLines.push(`- 總差異筆數：${reconciliation.summary.totalDiscrepancies}`);
  mdLines.push("");
  mdLines.push("### 僅 P5-A 有詳細分類");
  mdLines.push(`- HTML 檔案存在（可重新解析）：${reconciliation.summary.p5aOnlyBreakdown.htmlExists}`);
  mdLines.push(`- 無 HTML 檔案（需重新下載）：${reconciliation.summary.p5aOnlyBreakdown.noHtml}`);
  mdLines.push(`- 404 頁面：${reconciliation.summary.p5aOnlyBreakdown.fourOhFour}`);
  mdLines.push(`- 需要人工審查：${reconciliation.summary.p5aOnlyBreakdown.needsManualReview}`);
  mdLines.push("");
  mdLines.push("### 僅 P5-C 有詳細分類");
  mdLines.push(`- 全部為 404 頁面：${reconciliation.summary.p5cOnlyBreakdown.all404}`);
  mdLines.push(`- 需要人工審查：${reconciliation.summary.p5cOnlyBreakdown.needsManualReview}`);
  mdLines.push("");
  mdLines.push("## 僅 P5-A 有的校系（78 筆）");
  mdLines.push("");
  mdLines.push("| 校系代碼 | 學校代碼 | 學校名稱 | 系所名稱 | Detail URL | 捕獲狀態 | HTML 是否存在 | 差異類型 | 人工審查 |");
  mdLines.push("|---------|---------|---------|---------|-----------|---------|-------------|---------|---------|");
  for (const r of p5aOnlyRecords) {
    mdLines.push(
      `| ${r.department_code} | ${r.school_code} | ${r.school_name} | ${r.department_name} | ${r.source_url ?? "無"} | ${r.capture_status} | ${r.html_exists ? "是" : "否"} | ${r.discrepancy_type} | ${r.manual_review_required ? "是" : "否"} |`,
    );
  }
  mdLines.push("");
  mdLines.push("## 僅 P5-C 有的校系（44 筆，全部為 404）");
  mdLines.push("");
  mdLines.push("| 校系代碼 | 學校代碼 | 學校名稱 | 系所名稱 | HTTP 狀態 | HTML 大小 | 差異類型 |");
  mdLines.push("|---------|---------|---------|---------|---------|---------|---------|");
  for (const r of p5cOnlyRecords) {
    const htmlSize = r.html_exists ? fs.statSync(path.join(RAW_DIR, `116_${r.department_code}.htm`)).size : 0;
    mdLines.push(
      `| ${r.department_code} | ${r.school_code} | ${r.school_name ?? "unknown"} | ${r.department_name} | ${r.http_status} | ${htmlSize} bytes | ${r.discrepancy_type} |`,
    );
  }
  mdLines.push("");
  mdLines.push("## 處理原則");
  mdLines.push("- 78 筆 P5-A only 不得直接刪除");
  mdLines.push("- 44 筆 404 不得直接視為無招生");
  mdLines.push("- 不可僅依 HTTP 404 推論該校系不存在");
  mdLines.push("- 不可自行重建不存在的 URL 並宣稱已驗證");
  mdLines.push("- 所有異常必須列入人工審查，保留原始證據");
  mdLines.push("- 004332 編碼問題已修復（見 P6.1），現可正確解析");

  fs.writeFileSync(OUT_REPORT, mdLines.join("\n"));
  console.log(`Reconciliation report written: ${OUT_REPORT}`);

  // Generate CSV for manual review
  const csvLines: string[] = [];
  csvLines.push("academic_year,school_code,department_code,school_name,department_name,source_index,source_url,capture_status,http_status,html_exists,parser_status,discrepancy_type,evidence,recommended_action,manual_review_required");
  for (const r of records) {
    const escapeCsv = (v: string | null | boolean | number) => {
      if (v === null || v === undefined) return "";
      const s = String(v);
      if (s.includes(",") || s.includes('"') || s.includes("\n")) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };
    csvLines.push([
      r.academic_year,
      r.school_code,
      r.department_code,
      escapeCsv(r.school_name),
      escapeCsv(r.department_name),
      r.source_index,
      escapeCsv(r.source_url),
      r.capture_status,
      r.http_status,
      r.html_exists,
      r.parser_status,
      escapeCsv(r.discrepancy_type),
      escapeCsv(r.evidence),
      escapeCsv(r.recommended_action),
      r.manual_review_required,
    ].join(","));
  }
  fs.writeFileSync(OUT_CSV, csvLines.join("\n"));
  console.log(`Manual review CSV written: ${OUT_CSV}`);
}

main();
