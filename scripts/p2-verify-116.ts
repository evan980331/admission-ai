import fs from "node:fs";
import path from "node:path";
import { parseDetailHtml } from "../src/data/importers/official/application115/detail/parser";

/**
 * P2: 116 學年度離線解析與完整性驗證工具（零網路）。
 *
 * 讀取 data/raw/official/116/application/departments/116_<6code>.htm，
 * 使用 115/116 年度化 parser 解析，驗證：
 *  1. 校系代碼與官方索引一致
 *  2. academicYear 全部為 116
 *  3. BASIC、G_GRD、G_CMP、step_sd、step_st、step_no 區塊存在
 *  4. 各欄位缺漏、解析失敗及格式異常統計
 *
 * 輸出：
 *   data/processed/official/116/application/p2-verify-report.json
 *   data/processed/official/116/application/detail/116_<6code>.json（解析後 JSON）
 *
 * 使用方式：
 *   npx tsx scripts/p2-verify-116.ts
 */

const RAW_DEPT_DIR = path.join(process.cwd(), "data", "raw", "official", "116", "application", "departments");
const UNIVERSE_DIR = path.join(process.cwd(), "data", "raw", "official", "116", "application", "universe");
const OUT_DETAIL_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application", "detail");
const OUT_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application");
const ACADEMIC_YEAR = 116;

interface VerifyResult {
  filename: string;
  departmentCode: string | null;
  sha256: string | null;
  academicYear: number | null;
  schoolCode: string | null;
  hasBasic: boolean;
  hasG_GRD: boolean;
  hasG_CMP: boolean;
  hasStepSd: boolean;
  hasStepSt: boolean;
  hasStepNo: boolean;
  subjectCount: number;
  secondStageCount: number;
  quota: number | null;
  issues: string[];
  status: "ok" | "warning" | "error";
}

function main() {
  if (!fs.existsSync(RAW_DEPT_DIR)) {
    console.error(`Department directory not found: ${RAW_DEPT_DIR}`);
    process.exit(1);
  }

  // 讀取 school-index.json 作為官方參考
  const schoolIndexPath = path.join(UNIVERSE_DIR, "school-index.json");
  let officialSchools: Array<{ schoolCode: string; listedDepartmentCount: number }> = [];
  if (fs.existsSync(schoolIndexPath)) {
    const si = JSON.parse(fs.readFileSync(schoolIndexPath, "utf8"));
    officialSchools = si.schools.map((s: any) => ({ schoolCode: s.schoolCode, listedDepartmentCount: s.listedDepartmentCount || 0 }));
  }

  // 建立官方系所代碼集合（從 p2-department-index.json，若存在）
  const deptIndexPath = path.join(OUT_DIR, "p2-department-index.json");
  let officialDeptCodes: Set<string> = new Set();
  if (fs.existsSync(deptIndexPath)) {
    const di = JSON.parse(fs.readFileSync(deptIndexPath, "utf8"));
    for (const d of di.departments) {
      officialDeptCodes.add(d.departmentCode);
    }
  }

  const files = fs.readdirSync(RAW_DEPT_DIR).filter((f) => /^116_\d{6}\.htm$/i.test(f));
  if (files.length === 0) {
    console.error(`No Detail HTML files found in ${RAW_DEPT_DIR}`);
    process.exit(1);
  }

  fs.mkdirSync(OUT_DETAIL_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const results: VerifyResult[] = [];

  for (const f of files.sort()) {
    const m = f.match(/^116_(\d{6})\.htm$/i);
    const filenameCode = m ? m[1] : null;
    const filePath = path.join(RAW_DEPT_DIR, f);
    const metaPath = filePath + ".meta.json";

    // 讀取 meta.json 獲取 SHA256
    let sha256: string | null = null;
    try {
      if (fs.existsSync(metaPath)) {
        const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
        sha256 = typeof meta.sha256 === "string" ? meta.sha256 : null;
      }
    } catch {
      // meta 讀取失敗，繼續
    }

    // 讀取 HTML（處理 Big5/雙重編碼）
    let html: string;
    try {
      const buf = fs.readFileSync(filePath);
      const utf8Html = new TextDecoder("utf-8", { fatal: false }).decode(buf);
      const replacementCount = (utf8Html.match(/\ufffd/g) || []).length;
      html = replacementCount > 50 ? new TextDecoder("big5", { fatal: false }).decode(buf) : utf8Html;
    } catch (err) {
      results.push({
        filename: f, departmentCode: filenameCode, sha256,
        academicYear: null, schoolCode: null,
        hasBasic: false, hasG_GRD: false, hasG_CMP: false,
        hasStepSd: false, hasStepSt: false, hasStepNo: false,
        subjectCount: 0, secondStageCount: 0, quota: null,
        issues: [`unreadable: ${err}`],
        status: "error",
      });
      continue;
    }

    // 解析
    const { record, issues } = parseDetailHtml(html, {
      sourceUrl: `local:${f}`,
      academicYear: ACADEMIC_YEAR,
    });
    const fatalIssues = issues.filter((i) => i.level === "error");
    const warnIssues = issues.filter((i) => i.level === "warning");

    let status: VerifyResult["status"] = "ok";
    if (fatalIssues.length > 0) status = "error";
    else if (warnIssues.length > 0) status = "warning";

    const result: VerifyResult = {
      filename: f,
      departmentCode: record?.departmentCode ?? null,
      sha256,
      academicYear: record?.academicYear ?? null,
      schoolCode: record?.schoolCode ?? null,
      hasBasic: !!record,
      hasG_GRD: (record?.subjectRequirements ?? []).length > 0,
      hasG_CMP: (record?.tieBreakingRules ?? []).length > 0,
      hasStepSd: record?.reviewItems !== null || record?.reviewNotes !== null,
      hasStepSt: record?.interviewNotes !== null,
      hasStepNo: (record?.notes ?? []).length > 0,
      subjectCount: (record?.subjectRequirements ?? []).length,
      secondStageCount: (record?.secondStageItems ?? []).length,
      quota: record?.quota ?? null,
      issues: [...fatalIssues.map((i) => `${i.check}: ${i.detail}`), ...warnIssues.map((i) => `${i.check}: ${i.detail}`)],
      status,
    };

    // 代碼一致性檢查
    if (filenameCode && result.departmentCode && filenameCode !== result.departmentCode) {
      result.issues.push(`filename code ${filenameCode} != HTML code ${result.departmentCode}`);
      if (status === "ok") status = "warning";
    }

    // academicYear 檢查
    if (result.academicYear !== ACADEMIC_YEAR) {
      result.issues.push(`academicYear ${result.academicYear} != ${ACADEMIC_YEAR}`);
      if (status === "ok") status = "warning";
    }

    // 官方代碼集合檢查
    if (result.departmentCode && officialDeptCodes.size > 0 && !officialDeptCodes.has(result.departmentCode)) {
      result.issues.push(`department code ${result.departmentCode} not in official index`);
      if (status === "ok") status = "warning";
    }

    // 保存解析後 JSON
    if (record) {
      const outPath = path.join(OUT_DETAIL_DIR, `116_${result.departmentCode}.json`);
      fs.writeFileSync(outPath, JSON.stringify(record, null, 2));
    }

    results.push(result);
  }

  // 統計
  const total = results.length;
  const okCount = results.filter((r) => r.status === "ok").length;
  const warnCount = results.filter((r) => r.status === "warning").length;
  const errorCount = results.filter((r) => r.status === "error").length;
  const year116Count = results.filter((r) => r.academicYear === ACADEMIC_YEAR).length;
  const codeMatchCount = results.filter((r) => r.departmentCode !== null).length;

  // 缺漏統計
  const missingBasic = results.filter((r) => !r.hasBasic).length;
  const missingG_GRD = results.filter((r) => !r.hasG_GRD).length;
  const missingG_CMP = results.filter((r) => !r.hasG_CMP).length;
  const missingStepSd = results.filter((r) => !r.hasStepSd).length;
  const missingStepSt = results.filter((r) => !r.hasStepSt).length;
  const missingStepNo = results.filter((r) => !r.hasStepNo).length;
  const missingQuota = results.filter((r) => r.quota === null).length;

  // 與官方索引比對
  const officialTotal = officialSchools.reduce((sum, s) => sum + s.listedDepartmentCount, 0);
  const foundCodes = new Set<string>(results.map((r) => r.departmentCode).filter((c): c is string => c !== null));
  const missingFromOfficial = officialDeptCodes.size > 0 ? [...officialDeptCodes].filter((c) => !foundCodes.has(c)) : [];
  const extraCodes = [...foundCodes].filter((c) => officialDeptCodes.size > 0 && !officialDeptCodes.has(c));

  const report = {
    academicYear: ACADEMIC_YEAR,
    generatedAt: new Date().toISOString(),
    totalHtml: files.length,
    totalParsed: total,
    ok: okCount,
    warning: warnCount,
    error: errorCount,
    academicYear116: year116Count,
    departmentCodeMatched: codeMatchCount,
    officialTotalDepartments: officialTotal,
    officialSchools: officialSchools.length,
    missingFromOfficialCount: missingFromOfficial.length,
    missingFromOfficial: missingFromOfficial.slice(0, 50),
    extraCodesCount: extraCodes.length,
    extraCodes: extraCodes.slice(0, 50),
    sectionCoverage: {
      hasBasic: total - missingBasic,
      missingBasic,
      hasG_GRD: total - missingG_GRD,
      missingG_GRD,
      hasG_CMP: total - missingG_CMP,
      missingG_CMP,
      hasStepSd: total - missingStepSd,
      missingStepSd,
      hasStepSt: total - missingStepSt,
      missingStepSt,
      hasStepNo: total - missingStepNo,
      missingStepNo,
    },
    fieldCoverage: {
      hasQuota: total - missingQuota,
      missingQuota,
    },
    results,
  };

  fs.writeFileSync(path.join(OUT_DIR, "p2-verify-report.json"), JSON.stringify(report, null, 2));

  console.log("");
  console.log(`=== P2 Verify Report (116) ===`);
  console.log(`Total HTML: ${report.totalHtml}`);
  console.log(`Total parsed: ${report.totalParsed}`);
  console.log(`OK: ${report.ok}`);
  console.log(`Warning: ${report.warning}`);
  console.log(`Error: ${report.error}`);
  console.log(`academicYear=116: ${report.academicYear116}`);
  console.log(`Department code matched: ${report.departmentCodeMatched}`);
  console.log(`Official schools: ${report.officialSchools}`);
  console.log(`Official total departments: ${report.officialTotalDepartments}`);
  console.log(`Missing from official: ${report.missingFromOfficialCount}`);
  console.log(`Extra codes: ${report.extraCodesCount}`);
  console.log("");
  console.log(`Section coverage:`);
  console.log(`  BASIC: ${report.sectionCoverage.hasBasic}/${total} (missing ${report.sectionCoverage.missingBasic})`);
  console.log(`  G_GRD: ${report.sectionCoverage.hasG_GRD}/${total} (missing ${report.sectionCoverage.missingG_GRD})`);
  console.log(`  G_CMP: ${report.sectionCoverage.hasG_CMP}/${total} (missing ${report.sectionCoverage.missingG_CMP})`);
  console.log(`  step_sd: ${report.sectionCoverage.hasStepSd}/${total} (missing ${report.sectionCoverage.missingStepSd})`);
  console.log(`  step_st: ${report.sectionCoverage.hasStepSt}/${total} (missing ${report.sectionCoverage.missingStepSt})`);
  console.log(`  step_no: ${report.sectionCoverage.hasStepNo}/${total} (missing ${report.sectionCoverage.missingStepNo})`);
  console.log(`  quota: ${report.fieldCoverage.hasQuota}/${total} (missing ${report.fieldCoverage.missingQuota})`);
  console.log("");
  console.log(`Output: ${OUT_DIR}/p2-verify-report.json`);
  console.log(`Detail JSON: ${OUT_DETAIL_DIR}/`);
  if (missingFromOfficial.length > 0) {
    console.log(`\nMissing from official (first 20):`);
    for (const c of missingFromOfficial.slice(0, 20)) console.log(`  ${c}`);
  }
}

main();
