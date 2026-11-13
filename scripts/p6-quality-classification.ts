/**
 * P6.4: 建立正式資料品質分級與匯入候選資料集
 *
 * 分級規則（程式化，非 LLM 主觀判斷）：
 *
 * READY: 具備可靠官方來源、解析成功、欄位格式合理、沒有未解決的關鍵錯誤
 * PARTIAL: 主要資料可靠，但存在部分缺值、合法 NULL 或非關鍵 warning
 * QUARANTINE: 存在來源不明、編碼錯誤、關鍵欄位解析錯誤、校系身分無法確認
 *
 * 輸出：
 * - data/processed/official/116/application/116-import-candidates.json
 * - data/processed/official/116/application/116-quality-report.json
 * - docs/research/116-quality-classification.md
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const APP_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application");
const DETAIL_DIR = path.join(APP_DIR, "detail");
const MANIFEST_PATH = path.join(APP_DIR, "116-detail-parse-manifest.json");
const ERRORS_PATH = path.join(APP_DIR, "116-detail-parse-errors.json");
const RECON_PATH = path.join(APP_DIR, "116-reconciliation.json");
const ENCODING_REPAIR_PATH = path.join(APP_DIR, "encoding-repair", "116-004332-encoding-repair.json");

const OUT_CANDIDATES = path.join(APP_DIR, "116-import-candidates.json");
const OUT_QUALITY = path.join(APP_DIR, "116-quality-report.json");
const OUT_REPORT = path.join(process.cwd(), "docs", "research", "116-quality-classification.md");

interface DetailRecord {
  academicYear: number;
  schoolCode: string;
  departmentCode: string;
  schoolName: string | null;
  departmentName: string | null;
  quota: number | null;
  expectedInterviewCount: number | null;
  subjectRequirements: any[];
  secondStageItems: any[];
  sourceUrl: string;
  parserVersion: string;
  dataVersion: string;
  rawFields: Record<string, string>;
  unmapped: string[];
  [key: string]: any;
}

interface QualityAssessment {
  departmentCode: string;
  schoolCode: string;
  schoolName: string | null;
  departmentName: string | null;
  qualityStatus: "READY" | "PARTIAL" | "QUARANTINE";
  qualityScore: number; // 0-100
  issues: string[];
  keyFieldsPresent: {
    departmentCode: boolean;
    schoolCode: boolean;
    departmentName: boolean;
    quota: boolean;
    subjects: boolean;
    stage2: boolean;
  };
  sourceHtmlSha256: string | null;
  sourceUrl: string | null;
  parserVersion: string;
  layoutVersion: string;
  warningCount: number;
  errorCount: number;
  nullFields: string[];
  nullReasons: Record<string, string>;
  evidenceLocator: string | null;
  recommendedAction: string;
  manualReviewRequired: boolean;
}

function assessQuality(
  record: DetailRecord | null,
  parseError: string | null,
  layoutVersion: string,
  sourceHtmlSha256: string,
  isEncodingRepaired: boolean,
  is404: boolean,
  isP5AOnlyNoHtml: boolean,
): QualityAssessment {
  const issues: string[] = [];
  const nullFields: string[] = [];
  const nullReasons: Record<string, string> = {};
  let qualityScore = 100;

  // Identity check
  const deptCodeOk = record?.departmentCode && /^\d{6}$/.test(record.departmentCode);
  const schoolCodeOk = record?.schoolCode && /^\d{3}$/.test(record.schoolCode);
  const deptNameOk = !!record?.departmentName;
  const schoolNameOk = !!record?.schoolName;

  if (!deptCodeOk) {
    issues.push("校系代碼缺失或格式錯誤");
    qualityScore -= 30;
  }
  if (!schoolCodeOk) {
    issues.push("學校代碼缺失或格式錯誤");
    qualityScore -= 20;
  }
  if (!deptNameOk) {
    nullFields.push("departmentName");
    nullReasons.departmentName = "官方頁面未提供或解析失敗";
    qualityScore -= 10;
  }
  if (!schoolNameOk) {
    nullFields.push("schoolName");
    nullReasons.schoolName = "官方頁面未提供或解析失敗";
    qualityScore -= 10;
  }

  // Quota check - quota=0 is valid, quota=null is missing
  const quotaOk = record?.quota !== null;
  if (!quotaOk) {
    nullFields.push("quota");
    nullReasons.quota = "官方頁面未提供招生名額";
    qualityScore -= 15;
  }

  // Subjects check
  const subjectsOk = record?.subjectRequirements?.length > 0;
  if (!subjectsOk) {
    nullFields.push("subjectRequirements");
    nullReasons.subjectRequirements = "未解析到一階篩選科目";
    qualityScore -= 10;
  }

  // Stage2 check
  const stage2Ok = record?.secondStageItems?.length > 0;
  if (!stage2Ok) {
    nullFields.push("secondStageItems");
    nullReasons.secondStageItems = "未解析到二階項目";
    qualityScore -= 5;
  }

  // Parse errors
  if (parseError) {
    issues.push(`解析錯誤：${parseError}`);
    qualityScore -= 40;
  }

  // Encoding repair
  if (isEncodingRepaired) {
    issues.push("編碼已修復（雙重 UTF-8 解碼），建議人工複核");
    qualityScore -= 5;
  }

  // 404 page
  if (is404) {
    issues.push("來源頁面為 404 Not Found");
    qualityScore -= 50;
  }

  // No HTML (P5-A only)
  if (isP5AOnlyNoHtml) {
    issues.push("無 Detail HTML 頁面，僅有 P5-A 摘要");
    qualityScore -= 40;
  }

  // Determine quality status
  let qualityStatus: "READY" | "PARTIAL" | "QUARANTINE";

  if (is404 || isP5AOnlyNoHtml || !deptCodeOk || !schoolCodeOk || parseError) {
    qualityStatus = "QUARANTINE";
  } else if (qualityScore >= 70 && !nullFields.includes("quota") && !nullFields.includes("departmentName")) {
    qualityStatus = "READY";
  } else {
    qualityStatus = "PARTIAL";
  }

  // Build evidence locator
  const evidenceLocator = sourceHtmlSha256
    ? `html:116_${record?.departmentCode}.htm#sha256:${sourceHtmlSha256.slice(0,16)}`
    : null;

  return {
    departmentCode: record?.departmentCode ?? "unknown",
    schoolCode: record?.schoolCode ?? "unknown",
    schoolName: record?.schoolName ?? null,
    departmentName: record?.departmentName ?? null,
    qualityStatus,
    qualityScore: Math.max(0, qualityScore),
    issues,
    keyFieldsPresent: {
      departmentCode: deptCodeOk,
      schoolCode: schoolCodeOk,
      departmentName: deptNameOk,
      quota: quotaOk,
      subjects: subjectsOk,
      stage2: stage2Ok,
    },
    sourceHtmlSha256: sourceHtmlSha256 || null,
    sourceUrl: record?.sourceUrl ?? null,
    parserVersion: record?.parserVersion ?? "unknown",
    layoutVersion,
    warningCount: record?.unmapped?.length ?? 0,
    errorCount: parseError ? 1 : 0,
    nullFields,
    nullReasons,
    evidenceLocator,
    recommendedAction: qualityStatus === "QUARANTINE"
      ? "不得進入正式資料庫，列入人工審查"
      : qualityStatus === "PARTIAL"
        ? "可匯入，未確認欄位保留 NULL，標示品質狀態"
        : "可正式匯入",
    manualReviewRequired: qualityStatus === "QUARANTINE" || qualityScore < 50,
  };
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) as any;
  const errors = JSON.parse(fs.readFileSync(ERRORS_PATH, "utf8")) as any;
  const recon = JSON.parse(fs.readFileSync(RECON_PATH, "utf8")) as any;
  const encodingRepair = fs.existsSync(ENCODING_REPAIR_PATH)
    ? JSON.parse(fs.readFileSync(ENCODING_REPAIR_PATH, "utf8"))
    : null;

  // Build lookup from reconciliation
  const reconByCode = new Map<string, any>();
  for (const r of recon.records) {
    reconByCode.set(r.department_code, r);
  }

  // Build set of P5-C only (404) codes
  const p5cOnlyCodes = new Set(recon.records.filter((r: any) => r.source_index === "P5C").map((r: any) => r.department_code));

  // Build set of P5-A only with no HTML
  const p5aOnlyNoHtmlCodes = new Set(
    recon.records
      .filter((r: any) => r.source_index === "P5A" && !r.html_exists)
      .map((r: any) => r.department_code),
  );

  // Build set of P5-A only with HTML
  const p5aOnlyWithHtmlCodes = new Set(
    recon.records
      .filter((r: any) => r.source_index === "P5A" && r.html_exists)
      .map((r: any) => r.department_code),
  );

  const encodingRepairedCodes = encodingRepair?.parserResult?.record?.departmentCode
    ? new Set([encodingRepair.parserResult.record.departmentCode])
    : new Set();

  const assessments: QualityAssessment[] = [];
  const candidates: any[] = [];

  // Process all successfully parsed entries from manifest
  for (const entry of manifest.entries) {
    if (entry.parseStatus !== "success") continue;

    const detailFile = path.join(DETAIL_DIR, entry.outputFile);
    if (!fs.existsSync(detailFile)) continue;

    const record = JSON.parse(fs.readFileSync(detailFile, "utf8")) as DetailRecord;
    const reconEntry = reconByCode.get(entry.departmentCode);
    const is404 = p5cOnlyCodes.has(entry.departmentCode);
    const isP5AOnlyNoHtml = p5aOnlyNoHtmlCodes.has(entry.departmentCode);
    const isEncodingRepaired = encodingRepairedCodes.has(entry.departmentCode);

    const parseError = entry.parseStatus === "error" ? entry.reason : null;

    const assessment = assessQuality(
      record,
      parseError,
      entry.layoutVersion,
      entry.sourceHtmlSha256,
      isEncodingRepaired,
      is404,
      isP5AOnlyNoHtml,
    );

    assessments.push(assessment);

    // Build import candidate
    if (assessment.qualityStatus !== "QUARANTINE") {
      candidates.push({
        academic_year: 116,
        school_code: assessment.schoolCode,
        department_code: assessment.departmentCode,
        school_name: assessment.schoolName,
        department_name: assessment.departmentName,
        quality_status: assessment.qualityStatus,
        quality_score: assessment.qualityScore,
        quota: record.quota,
        quota_null_reason: assessment.nullReasons.quota ?? null,
        expected_interview_count: record.expectedInterviewCount,
        gender_requirement: record.genderRequirement ?? null,
        subject_requirements: record.subjectRequirements,
        second_stage_items: record.secondStageItems,
        over_quota_rules: record.overQuotaRules,
        tie_breaking_rules: record.tieBreakingRules,
        review_items: record.reviewItems ?? null,
        interview_notes: record.interviewNotes ?? null,
        extra_quotas: record.extraQuotas,
        application_fee: record.applicationFee ?? null,
        notification_date: record.notificationDate ?? null,
        material_deadline: record.materialDeadline ?? null,
        second_stage_date: record.secondStageDate ?? null,
        result_date: record.resultDate ?? null,
        recheck_deadline: record.recheckDeadline ?? null,
        offshore_restriction: record.offshoreRestriction ?? null,
        apcs: record.apcs ?? null,
        tech_screening: record.techScreening ?? null,
        source_html_path: `data/raw/official/116/application/departments/116_${entry.departmentCode}.htm`,
        source_html_sha256: entry.sourceHtmlSha256,
        source_url: record.sourceUrl,
        parser_version: record.parserVersion,
        layout_version: entry.layoutVersion,
        extraction_method: "official-detail-parser",
        null_fields: assessment.nullFields,
        null_reasons: assessment.nullReasons,
        evidence_locator: assessment.evidenceLocator,
        quality_issues: assessment.issues,
        manual_review_required: assessment.manualReviewRequired,
      });
    }
  }

  // Process P5-A only entries with no HTML (from reconciliation)
  for (const code of p5aOnlyNoHtmlCodes) {
    const reconEntry = reconByCode.get(code);
    if (!reconEntry) continue;

    const assessment: QualityAssessment = {
      departmentCode: code,
      schoolCode: reconEntry.school_code,
      schoolName: reconEntry.school_name,
      departmentName: reconEntry.department_name,
      qualityStatus: "QUARANTINE",
      qualityScore: 20,
      issues: ["無 Detail HTML 頁面，僅有 P5-A 摘要，無法驗證詳細資料"],
      keyFieldsPresent: {
        departmentCode: true,
        schoolCode: true,
        departmentName: !!reconEntry.department_name,
        quota: false,
        subjects: false,
        stage2: false,
      },
      sourceHtmlSha256: null,
      sourceUrl: reconEntry.source_url,
      parserVersion: "none",
      layoutVersion: "none",
      warningCount: 0,
      errorCount: 1,
      nullFields: ["quota", "subjectRequirements", "secondStageItems", "departmentName"],
      nullReasons: {
        quota: "無 Detail HTML，無法取得招生名額",
        departmentName: "無 Detail HTML，無法確認系所名稱",
      },
      evidenceLocator: null,
      recommendedAction: "需重新從官方網站下載 Detail 頁面",
      manualReviewRequired: true,
    };
    assessments.push(assessment);
  }

  // Process P5-C only entries (404)
  for (const code of p5cOnlyCodes) {
    const reconEntry = reconByCode.get(code);
    if (!reconEntry) continue;

    const assessment: QualityAssessment = {
      departmentCode: code,
      schoolCode: reconEntry.school_code,
      schoolName: reconEntry.school_name,
      departmentName: reconEntry.department_name,
      qualityStatus: "QUARANTINE",
      qualityScore: 10,
      issues: ["來源頁面為 404 Not Found，無法確認是否有招生"],
      keyFieldsPresent: {
        departmentCode: true,
        schoolCode: true,
        departmentName: !!reconEntry.department_name,
        quota: false,
        subjects: false,
        stage2: false,
      },
      sourceHtmlSha256: reconEntry.source_url ? "404-page" : null,
      sourceUrl: reconEntry.source_url,
      parserVersion: "none",
      layoutVersion: "404",
      warningCount: 0,
      errorCount: 1,
      nullFields: ["quota", "subjectRequirements", "secondStageItems", "departmentName"],
      nullReasons: {
        quota: "404 頁面，無法取得招生名額",
      },
      evidenceLocator: null,
      recommendedAction: "404 頁面不代表無招生，列入人工審查",
      manualReviewRequired: true,
    };
    assessments.push(assessment);
  }

  // Count by quality status
  const readyCount = assessments.filter((a) => a.qualityStatus === "READY").length;
  const partialCount = assessments.filter((a) => a.qualityStatus === "PARTIAL").length;
  const quarantineCount = assessments.filter((a) => a.qualityStatus === "QUARANTINE").length;
  const totalCount = assessments.length;

  // Build quality report
  const qualityReport = {
    academicYear: 116,
    generatedAt: new Date().toISOString(),
    totalAssessed: totalCount,
    readyCount,
    partialCount,
    quarantineCount,
    readyPercentage: totalCount > 0 ? Math.round((readyCount / totalCount) * 100) : 0,
    partialPercentage: totalCount > 0 ? Math.round((partialCount / totalCount) * 100) : 0,
    quarantinePercentage: totalCount > 0 ? Math.round((quarantineCount / totalCount) * 100) : 0,
    assessments,
  };

  // Build import candidates
  const importCandidates = {
    academicYear: 116,
    generatedAt: new Date().toISOString(),
    totalCandidates: candidates.length,
    readyCandidates: candidates.filter((c) => c.quality_status === "READY").length,
    partialCandidates: candidates.filter((c) => c.quality_status === "PARTIAL").length,
    candidates,
  };

  // Write outputs
  fs.mkdirSync(path.dirname(OUT_CANDIDATES), { recursive: true });
  fs.writeFileSync(OUT_QUALITY, JSON.stringify(qualityReport, null, 2));
  fs.writeFileSync(OUT_CANDIDATES, JSON.stringify(importCandidates, null, 2));

  // Generate markdown report
  const mdLines: string[] = [];
  mdLines.push("# 116 學年度資料品質分類 (P6.4)");
  mdLines.push("");
  mdLines.push(`生成時間：${new Date().toISOString()}`);
  mdLines.push("");
  mdLines.push("## 品質分級規則");
  mdLines.push("");
  mdLines.push("### READY");
  mdLines.push("具備可靠官方來源、解析成功、欄位格式合理、沒有未解決的關鍵錯誤，可以進入正式資料庫。");
  mdLines.push("");
  mdLines.push("### PARTIAL");
  mdLines.push("主要資料可靠，但存在部分缺值、合法 NULL 或非關鍵 warning，可以匯入已確認欄位；未確認欄位保留 NULL，並標示品質狀態。");
  mdLines.push("");
  mdLines.push("### QUARANTINE");
  mdLines.push("存在來源不明、編碼錯誤、關鍵欄位解析錯誤、校系身分無法確認或其他重大問題，不得進入正式可用招生規則。");
  mdLines.push("");
  mdLines.push("## 分級結果");
  mdLines.push("");
  mdLines.push(`| 分級 | 筆數 | 比例 |`);
  mdLines.push(`|------|------|------|`);
  mdLines.push(`| READY | ${readyCount} | ${qualityReport.readyPercentage}% |`);
  mdLines.push(`| PARTIAL | ${partialCount} | ${qualityReport.partialPercentage}% |`);
  mdLines.push(`| QUARANTINE | ${quarantineCount} | ${qualityReport.quarantinePercentage}% |`);
  mdLines.push(`| 總計 | ${totalCount} | 100% |`);
  mdLines.push("");
  mdLines.push("## 依學校分類");
  const bySchool: Record<string, { ready: number; partial: number; quarantine: number }> = {};
  for (const a of assessments) {
    if (!bySchool[a.schoolCode]) {
      bySchool[a.schoolCode] = { ready: 0, partial: 0, quarantine: 0, schoolName: a.schoolName };
    }
    bySchool[a.schoolCode][a.qualityStatus as "READY" | "PARTIAL" | "QUARANTINE"]++;
  }
  mdLines.push("| 學校代碼 | 學校名稱 | READY | PARTIAL | QUARANTINE |");
  mdLines.push("|---------|---------|-------|---------|------------|");
  for (const [code, info] of Object.entries(bySchool)) {
    mdLines.push(`| ${code} | ${info.schoolName} | ${info.ready} | ${info.partial} | ${info.quarantine} |`);
  }
  mdLines.push("");
  mdLines.push("## NULL 欄位分布");
  const nullFieldCounts: Record<string, number> = {};
  for (const a of assessments) {
    for (const f of a.nullFields) {
      nullFieldCounts[f] = (nullFieldCounts[f] || 0) + 1;
    }
  }
  mdLines.push("| 欄位 | NULL 筆數 | 原因 |");
  mdLines.push("|------|----------|------|");
  const nullReasonsMap: Record<string, string> = {};
  for (const a of assessments) {
    for (const [f, reason] of Object.entries(a.nullReasons)) {
      if (!nullReasonsMap[f]) nullReasonsMap[f] = reason;
    }
  }
  for (const [field, count] of Object.entries(nullFieldCounts).sort(([,a],[,b]) => b - a)) {
    mdLines.push(`| ${field} | ${count} | ${nullReasonsMap[field] ?? ""} |`);
  }
  mdLines.push("");
  mdLines.push("## 重要原則提醒");
  mdLines.push("- 招生名額 0 與 NULL 必須區分，未取得名額不可當成 0");
  mdLines.push("- 沒有第二階段項目，不代表第二階段完全不存在");
  mdLines.push("- 未確認篩選條件不可視為沒有篩選");
  mdLines.push("- 各校系可能有不同招生管道，不可將不同管道資料混在一起");
  mdLines.push("- 校系摘要與 Detail 資料不可互相覆蓋");

  fs.writeFileSync(OUT_REPORT, mdLines.join("\n"));
  console.log(`\n=== Quality Classification ===`);
  console.log(`Total assessed: ${totalCount}`);
  console.log(`READY: ${readyCount} (${qualityReport.readyPercentage}%)`);
  console.log(`PARTIAL: ${partialCount} (${qualityReport.partialPercentage}%)`);
  console.log(`QUARANTINE: ${quarantineCount} (${qualityReport.quarantinePercentage}%)`);
  console.log(`Import candidates: ${candidates.length}`);
  console.log(`\nQuality report: ${OUT_QUALITY}`);
  console.log(`Import candidates: ${OUT_CANDIDATES}`);
  console.log(`Report: ${OUT_REPORT}`);
}

main();
