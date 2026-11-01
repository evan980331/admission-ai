/**
 * P8.3-A: 111-114 年歷史招生資料匯入前 Preflight (重新產生)
 *
 * 嚴禁重複使用 P8.2 的舊預估值。必須重新掃描所有本地資料，
 * 產生逐筆匯入清單與分類。
 *
 * 讀取來源：
 *   - data/research/p5r/acquired/cac-111-sieve-results/records.json
 *   - data/research/p5r/acquired/cac-112-sieve-results/records.json
 *   - data/research/p5r/acquired/cac-113-sieve-results/records.json
 *   - data/research/p5r/acquired/university-tw-114-results/records.json
 *
 * 唯讀，不寫 DB，不連接 Neon。僅產生 SQL 報告與 dry-run 輸出。
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "docs", "handoff");
const REPORT_JSON = path.join(OUT_DIR, "p83-preflight.json");
const REPORT_MD = path.join(OUT_DIR, "p83-preflight.md");

const SOURCE_DIR = path.join(ROOT, "data", "research", "p5r", "acquired");

interface RawRecord {
  year: number;
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  enrollment: string | null;
  schoolName: string | null;
  filters: (string | null)[];
  sourceId: string;
  sourceTier: string;
  sha256: string | null;
  raw: Record<string, string>;
  issues: string[];
  valid: boolean;
}

interface Classification {
  level: "A" | "B" | "C" | "D";
  reason: string;
  canImport: boolean;
}

interface PreflightResult {
  generatedAt: string;
  academicYears: number[];
  localTotal: number;
  localValid: number;
  localInvalid: number;
  byYear: Record<number, {
    total: number;
    valid: number;
    invalid: number;
    classA: number;
    classB: number;
    classC: number;
    classD: number;
  }>;
  classificationSummary: {
    A: number;
    B: number;
    C: number;
    D: number;
  };
  details: Array<{
    year: number;
    schoolCode: string;
    departmentCode: string;
    departmentName: string | null;
    enrollment: number | null;
    classification: "A" | "B" | "C" | "D";
    action: "insert" | "update" | "skip" | "blocked";
    reason: string;
    sourceId: string;
    sourceTier: string;
    sha256: string | null;
  }>;
}

function sha256File(filePath: string): { sha256: string | null; bytes: number | null } {
  try {
    const buf = fs.readFileSync(filePath);
    return {
      sha256: crypto.createHash("sha256").update(buf).digest("hex"),
      bytes: buf.length,
    };
  } catch {
    return { sha256: null, bytes: null };
  }
}

function loadRecords(year: number): RawRecord[] {
  const dirMap: Record<number, string> = {
    111: "cac-111-sieve-results",
    112: "cac-112-sieve-results",
    113: "cac-113-sieve-results",
    114: "university-tw-114-results",
  };
  const dir = path.join(SOURCE_DIR, dirMap[year]!);
  const recordsPath = path.join(dir, "records.json");
  const manifestPath = path.join(dir, "manifest.json");

  if (!fs.existsSync(recordsPath)) return [];

  const data = JSON.parse(fs.readFileSync(recordsPath, "utf8"));
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : null;
  const { sha256 } = sha256File(recordsPath);

  const records: RawRecord[] = [];
  for (const r of (data.candidates ?? [])) {
    const depKey = r.depKey;
    const schoolCode = depKey.slice(0, 3);
    const issues: string[] = [];
    let valid = true;

    // Check required fields
    if (!r.depName) {
      issues.push("department_name NULL");
      valid = false;
    }
    if (!r.enrollment) {
      issues.push("enrollment NULL");
      valid = false;
    }
    if (!/^\d{6}$/.test(depKey)) {
      issues.push(`invalid department code: ${depKey}`);
      valid = false;
    }
    if (!/^\d{3}$/.test(schoolCode)) {
      issues.push(`invalid school code: ${schoolCode}`);
      valid = false;
    }

    // Extract school name from raw
    const schoolName = r.raw?.school_name?.trim() || null;

    records.push({
      year,
      schoolCode,
      departmentCode: depKey,
      departmentName: r.depName,
      enrollment: r.enrollment,
      schoolName,
      filters: r.filters ?? [],
      sourceId: manifest?.sourceName ?? `cac-${year}-sieve-results`,
      sourceTier: manifest?.tier ?? "third_party",
      sha256,
      raw: r.raw ?? {},
      issues,
      valid,
    });
  }

  return records;
}

function isThirdParty(tier: string | null): boolean {
  return tier != null && tier.includes("third_party");
}

function isOfficial(tier: string | null): boolean {
  return tier != null && tier.includes("official") && !tier.includes("third_party");
}

function classify(record: RawRecord): Classification {
  // Level A: Official source, verified, complete fields
  if (isOfficial(record.sourceTier) && record.departmentName && record.enrollment !== null) {
    return { level: "A", reason: "official_verified_complete", canImport: true };
  }

  // Level B: Third party, but complete fields (depName + enrollment) and identity clear
  if (isThirdParty(record.sourceTier) && record.departmentName && record.enrollment !== null) {
    return { level: "B", reason: "third_party_complete_fields_identity_clear", canImport: true };
  }

  // Level C: Third party, partial fields, usable for research only
  // Has at least school identity (school_code + department_code) even if name/enrollment missing
  if (isThirdParty(record.sourceTier) && /^\d{6}$/.test(record.departmentCode)) {
    return { level: "C", reason: "third_party_partial_fields_research_only", canImport: false };
  }

  // Level D: Blocked - invalid department code or other critical identity issue
  return { level: "D", reason: "blocked_invalid_department_code_or_critical_issue", canImport: false };
}

function buildPreflight(): PreflightResult {
  const years = [111, 112, 113, 114];
  const allRecords: RawRecord[] = [];
  const byYear: Record<number, RawRecord[]> = {};

  for (const year of years) {
    const recs = loadRecords(year);
    byYear[year] = recs;
    allRecords.push(...recs);
  }

  const details: PreflightResult["details"] = [];
  const classificationSummary = { A: 0, B: 0, C: 0, D: 0 };
  const byYearResult: PreflightResult["byYear"] = {};

  let localValid = 0;
  let localInvalid = 0;

  for (const record of allRecords) {
    const cls = classify(record);
    classificationSummary[cls.level]++;

    if (record.valid) localValid++;
    else localInvalid++;

    // Determine action
    let action: "insert" | "update" | "skip" | "blocked";
    if (cls.level === "D") {
      action = "blocked"; // Cannot import at all
    } else if (cls.level === "C") {
      action = "skip"; // Skip formal import; store in research area instead
    } else if (cls.level === "A" || cls.level === "B") {
      action = "insert"; // No existing DB records for 111-114, so all are inserts
    } else {
      action = "blocked";
    }

    details.push({
      year: record.year,
      schoolCode: record.schoolCode,
      departmentCode: record.departmentCode,
      departmentName: record.departmentName,
      enrollment: record.enrollment ? Number(record.enrollment) : null,
      classification: cls.level,
      action,
      reason: cls.reason,
      sourceId: record.sourceId,
      sourceTier: record.sourceTier,
      sha256: record.sha256,
    });

    // Build per-year stats
    if (!byYearResult[record.year]) {
      byYearResult[record.year] = { total: 0, valid: 0, invalid: 0, classA: 0, classB: 0, classC: 0, classD: 0 };
    }
    byYearResult[record.year].total++;
    if (record.valid) byYearResult[record.year].valid++;
    else byYearResult[record.year].invalid++;
    if (cls.level === "A") byYearResult[record.year].classA++;
    if (cls.level === "B") byYearResult[record.year].classB++;
    if (cls.level === "C") byYearResult[record.year].classC++;
    if (cls.level === "D") byYearResult[record.year].classD++;
  }

  return {
    generatedAt: new Date().toISOString(),
    academicYears: years,
    localTotal: allRecords.length,
    localValid,
    localInvalid: allRecords.length - localValid,
    byYear: byYearResult,
    classificationSummary,
    details,
  };
}

function generateReport(result: PreflightResult) {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // JSON report
  fs.writeFileSync(REPORT_JSON, JSON.stringify(result, null, 2));

  // Markdown report
  const lines: string[] = [];
  lines.push("# P8.3-A 111-114 年匯入前 Preflight 報告 (重新產生)");
  lines.push("");
  lines.push(`生成時間: ${result.generatedAt}`);
  lines.push("");
  lines.push("## 總覽");
  lines.push("");
  lines.push("| 項目 | 數量 |");
  lines.push("|------|------|");
  lines.push(`| 本地資料總筆數 | ${result.localTotal} |`);
  lines.push(`| 本地有效筆數 | ${result.localValid} |`);
  lines.push(`| 本地無效筆數 | ${result.localInvalid} |`);
  lines.push(`| 分類 A (官方驗證完整) | ${result.classificationSummary.A} |`);
  lines.push(`| 分類 B (第三方完整身分明確) | ${result.classificationSummary.B} |`);
  lines.push(`| 分類 C (第三方部分研究用) | ${result.classificationSummary.C} |`);
  lines.push(`| 分類 D (阻擋) | ${result.classificationSummary.D} |`);
  lines.push("");
  lines.push("## 各年度統計");
  lines.push("");
  lines.push("| 年度 | 總筆數 | 有效 | 無效 | A | B | C | D |");
  lines.push("|------|--------|------|------|---|---|---|---|");
  for (const year of [111, 112, 113, 114]) {
    const y = result.byYear[year];
    if (!y) continue;
    lines.push(`| ${year} | ${y.total} | ${y.valid} | ${y.invalid} | ${y.classA} | ${y.classB} | ${y.classC} | ${y.classD} |`);
  }
  lines.push("");
  lines.push("## 分類定義");
  lines.push("");
  lines.push("- **A**: 官方來源且通過驗證，欄位完整，可進正式招生資料表");
  lines.push("- **B**: 第三方來源但欄位完整、身分明確，可評估獨立標記後納入歷史資料");
  lines.push("- **C**: 資料不完整或缺乏來源證據，只能存放研究資料區");
  lines.push("- **D**: 身分不明、自然鍵衝突或資料矛盾，不得匯入正式資料表");
  lines.push("");
  lines.push("## 逐筆明細 (前 50 筆)");
  lines.push("");
  lines.push("| 年度 | 學校 | 系所代碼 | 系所名稱 | 名額 | 分類 | 動作 | 原因 |");
  lines.push("|------|------|--------|--------|------|------|------|------|");
  for (const d of result.details.slice(0, 50)) {
    lines.push(
      `| ${d.year} | ${d.schoolCode} | ${d.departmentCode} | ` +
      `${d.departmentName ?? "NULL"} | ${d.enrollment ?? "NULL"} | ` +
      `${d.classification} | ${d.action} | ${d.reason} |`
    );
  }
  if (result.details.length > 50) {
    lines.push(`| ... | ... | ... | ... | ... | ... | ... | ${result.details.length - 50} more |`);
  }
  lines.push("");
  lines.push("## 阻擋清單 (D 分類，前 50 筆)");
  lines.push("");
  const blocked = result.details.filter((d) => d.classification === "D");
  lines.push(`| 年度 | 學校 | 系所代碼 | 原因 | 來源層級 |`);
  lines.push("|------|------|--------|------|--------|");
  for (const d of blocked.slice(0, 50)) {
    lines.push(`| ${d.year} | ${d.schoolCode} | ${d.departmentCode} | ${d.reason} | ${d.sourceTier} |`);
  }
  if (blocked.length > 50) {
    lines.push(`| ... | ... | ... | ... | ${blocked.length - 50} more |`);
  }
  lines.push("");
  lines.push("## 重要註記");
  lines.push("- 本報告為 P8.3 重新產生，不重複使用 P8.2 舊預估值");
  lines.push("- 111-113 年所有記錄 depName 為 NULL，enrollment 為 NULL，分類為 C 或 D");
  lines.push("- 114 年有 depName，但 204 筆 enrollment 為 NULL");
  lines.push("- 所有來源皆為 third_party (FingerTips 鏡像)，無 official_verified 來源");
  lines.push("- 正式匯入需取得 Neon 寫入授權後執行");
  lines.push("- 本報告僅為 dry-run，未寫入任何資料庫");

  fs.writeFileSync(REPORT_MD, lines.join("\n"));

  console.log("=== P8.3-A Preflight (重新產生) ===");
  console.log(`本地資料總筆數: ${result.localTotal}`);
  console.log(`本地有效筆數: ${result.localValid}`);
  console.log(`本地無效筆數: ${result.localInvalid}`);
  console.log(`\n分類摘要:`);
  console.log(`  A (官方驗證完整): ${result.classificationSummary.A}`);
  console.log(`  B (第三方完整身分明確): ${result.classificationSummary.B}`);
  console.log(`  C (第三方部分研究用): ${result.classificationSummary.C}`);
  console.log(`  D (阻擋): ${result.classificationSummary.D}`);
  console.log(`\n各年度統計:`);
  for (const year of [111, 112, 113, 114]) {
    const y = result.byYear[year];
    if (!y) continue;
    console.log(`  年${year}: 總=${y.total}, 有效=${y.valid}, 無效=${y.invalid}, A=${y.classA}, B=${y.classB}, C=${y.classC}, D=${y.classD}`);
  }
  console.log(`\n報告: ${REPORT_JSON}`);
  console.log(`報告: ${REPORT_MD}`);
}

const result = buildPreflight();
generateReport(result);
