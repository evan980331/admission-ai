/**
 * P8.0-A: 歷史招生資料完整度矩陣生成器 (111-115)
 *
 * 盤點 111～115 年歷史招生資料，以校系、年度、招生管道及資料欄位為單位，
 * 建立完整度矩陣與逐校系缺口清單。
 *
 * 唯讀、不寫 DB、不修改正式資料。輸出至 data/research/p80/
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "data", "research", "p80");
const YEARS = [111, 112, 113, 114, 115] as const;

interface YearMatrix {
  year: number;
  schoolCount: number;
  departmentCount: number;
  channelCount: number;
  recordCounts: Record<string, number>;
  officialSourceRecords: number;
  thirdPartySourceRecords: number;
  missingFieldCount: number;
  unobtainableCount: number;
  pendingManualCount: number;
  departments: DepartmentGap[];
}

interface DepartmentGap {
  schoolCode: string | null;
  schoolName: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  channel: string | null;
  year: number;
  recordCount: number;
  officialSources: string[];
  thirdPartySources: string[];
  missingFields: string[];
  unobtainable: string[];
  pendingManual: string[];
  status: "complete" | "partial" | "missing" | "unobtainable";
}

/** SHA-256 of a file. */
function sha256File(filePath: string): string | null {
  try {
    const buf = fs.readFileSync(filePath);
    return crypto.createHash("sha256").update(buf).digest("hex");
  } catch {
    return null;
  }
}

/** Read JSON file safely. */
function readJson<T = any>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

/** Count records from a JSON file (array or {candidates: []} wrapper). */
function countRecords(filePath: string): number {
  const data = readJson<any>(filePath);
  if (Array.isArray(data)) return data.length;
  if (data && typeof data === "object" && Array.isArray(data.candidates))
    return data.candidates.length;
  return 0;
}

/** Extract records from TSV JSON (array or {candidates: []}). */
function extractTsvRecords(filePath: string): any[] {
  const data = readJson<any>(filePath);
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object" && Array.isArray(data.candidates))
    return data.candidates;
  return [];
}

/** Scan detail HTML files for a given year. */
function scanDetailHtml(year: number): {
  count: number;
  schools: Set<string>;
  departments: Map<string, { schoolCode: string; departmentCode: string }>;
} {
  const dir = path.join(
    ROOT, "data", "raw", "official", String(year), "application", "departments",
  );
  const schools = new Set<string>();
  const departments = new Map<string, { schoolCode: string; departmentCode: string }>();
  let count = 0;

  if (fs.existsSync(dir)) {
    const prefix = `${year}_`;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".htm")) continue;
      const m = f.match(new RegExp(`^${prefix}(\\d{6})\\.htm$`));
      if (!m) continue;
      const deptCode = m[1];
      const schoolCode = deptCode.slice(0, 3);
      schools.add(schoolCode);
      departments.set(deptCode, { schoolCode, departmentCode: deptCode });
      count++;
    }
  }

  return { count, schools, departments };
}

/** Scan PNG photos for a given year. */
function scanPhotos(year: number): { count: number; schools: string[] } {
  const dir = path.join(
    ROOT, "data", "raw", "official", String(year), "apply-sieve", "report",
  );
  const schools: string[] = [];
  let count = 0;

  if (fs.existsSync(dir)) {
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".png")) continue;
      const m = f.match(/^(\d{3})\.png$/);
      if (m) {
        schools.push(m[1]);
        count++;
      }
    }
  }

  return { count, schools };
}

/** Scan OCR JSON files for a given year. */
function scanOcrJson(year: number): { count: number } {
  const dir = path.join(
    ROOT, "data", "raw", "official", String(year), "apply-sieve", "report",
  );
  let count = 0;

  if (fs.existsSync(dir)) {
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith(".ocr.json")) count++;
    }
  }

  return { count };
}

/** Scan PDF files in application directory. */
function scanPdfs(year: number): { count: number; schools: Set<string> } {
  const dir = path.join(ROOT, "data", "raw", "official", String(year), "application");
  const schools = new Set<string>();
  let count = 0;

  if (fs.existsSync(dir)) {
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".pdf")) continue;
      count++;
      const m = f.match(/^(\d{3})/);
      if (m) schools.add(m[1]);
    }
  }

  return { count, schools };
}

/** Scan acquired TSV sources. */
function scanAcquiredTsv(): Record<number, { recordCount: number; sourcePath: string }> {
  const result: Record<number, { recordCount: number; sourcePath: string }> = {};
  const base = path.join(ROOT, "data", "research", "p5r", "acquired");

  const yearMap: Record<number, string> = {
    111: "cac-111-sieve-results",
    112: "cac-112-sieve-results",
    113: "cac-113-sieve-results",
    114: "university-tw-114-results",
    115: "university-tw-115-full",
  };

  for (const [year, dirName] of Object.entries(yearMap)) {
    const y = Number(year);
    const dir = path.join(base, dirName);
    const recordsPath = path.join(dir, "records.json");
    if (fs.existsSync(recordsPath)) {
      result[y] = { recordCount: countRecords(recordsPath), sourcePath: recordsPath };
    }
  }

  return result;
}

/** Scan CEEC five-standards files. */
function scanCeecStandards(): Record<number, { found: boolean; path: string }> {
  const result: Record<number, { found: boolean; path: string }> = {};
  for (const year of [112, 113]) {
    const p = path.join(
      ROOT, "data", "raw", "official", "ceec", String(year),
      `score_standards_${year}.xls`,
    );
    result[year] = { found: fs.existsSync(p), path: p };
  }
  return result;
}

/** Extract per-department info from TSV records. */
function extractTsvDepartments(records: any[]): Map<string, { schoolCode: string; schoolName: string | null; departmentCode: string; departmentName: string | null; channel: string | null }> {
  const depts = new Map<string, { schoolCode: string; schoolName: string | null; departmentCode: string; departmentName: string | null; channel: string | null }>();
  for (const r of records) {
    const code = r.depKey ?? r.department_code ?? r.departmentCode ?? null;
    if (!code || !/^\d{6}$/.test(String(code))) continue;
    const schoolCode = String(code).slice(0, 3);
    const raw = r.raw ?? {};
    const schoolName = raw.school_name ?? r.schoolKey ?? null;
    const departmentName = raw.dep_name ?? r.depName ?? null;
    const channel = r.admission_channel ?? r.channel ?? null;
    depts.set(String(code), {
      schoolCode,
      schoolName,
      departmentCode: String(code),
      departmentName,
      channel,
    });
  }
  return depts;
}

/** Build the gap matrix for all years. */
function buildGapMatrix(): YearMatrix[] {
  const tsvData = scanAcquiredTsv();
  const ceecData = scanCeecStandards();
  const detail115 = scanDetailHtml(115);

  const photoData: Record<number, { count: number; schools: string[] }> = {};
  const ocrData: Record<number, { count: number }> = {};
  const pdfData: Record<number, { count: number }> = {};

  for (const year of YEARS) {
    photoData[year] = scanPhotos(year);
    ocrData[year] = scanOcrJson(year);
    pdfData[year] = scanPdfs(year);
  }

  const matrices: YearMatrix[] = [];

  for (const year of YEARS) {
    const deptGaps: DepartmentGap[] = [];

    let schoolCount = 0;
    let departmentCount = 0;
    const recordCounts: Record<string, number> = {};

    if (year === 115) {
      // 115: official detail HTML (complete)
      schoolCount = detail115.schools.size;
      departmentCount = detail115.departments.size;
      recordCounts["detail_html"] = detail115.count;
      recordCounts["pdf"] = pdfData[year].count;
      for (const [deptCode, info] of detail115.departments) {
        deptGaps.push({
          schoolCode: info.schoolCode,
          schoolName: null,
          departmentCode: deptCode,
          departmentName: null,
          channel: "application",
          year: 115,
          recordCount: 1,
          officialSources: [
            `data/raw/official/115/application/departments/115_${deptCode}.htm`,
          ],
          thirdPartySources: [],
          missingFields: [],
          unobtainable: [],
          pendingManual: [],
          status: "complete",
        });
      }
    } else if (tsvData[year]) {
      // 111-114: TSV third-party data - extract per-department
      const tsv = tsvData[year];
      const records = extractTsvRecords(tsv.sourcePath);
      const tsvDepts = extractTsvDepartments(records);

      schoolCount = new Set(Array.from(tsvDepts.values()).map((d) => d.schoolCode).filter(Boolean)).size;
      departmentCount = tsvData[year].recordCount;
      recordCounts["tsv_records"] = tsvData[year].recordCount;
      if (photoData[year].count > 0) recordCounts["photos"] = photoData[year].count;
      if (ocrData[year].count > 0) recordCounts["ocr_json"] = ocrData[year].count;

      for (const [deptCode, info] of tsvDepts) {
        deptGaps.push({
          schoolCode: info.schoolCode,
          schoolName: info.schoolName,
          departmentCode: deptCode,
          departmentName: info.departmentName,
          channel: info.channel,
          year,
          recordCount: 1,
          officialSources: [],
          thirdPartySources: [tsv.sourcePath],
          missingFields: info.departmentName ? ["quota", "enrollment"] : ["department_name", "quota", "enrollment"],
          unobtainable: [],
          pendingManual: ["third_party_source; not officially verified"],
          status: "partial",
        });
      }
    } else {
      // No acquired data for this year
      schoolCount = photoData[year].schools.length;
      departmentCount = 0;
    }
    if (ceecData[year]?.found) recordCounts["ceec_standards"] = 1;
    const officialSourceRecords = year === 115 ? detail115.count : 0;
    const thirdPartySourceRecords = tsvData[year]?.recordCount ?? 0;

    let missingFieldCount = 0;
    let unobtainableCount = 0;
    let pendingManualCount = 0;

    for (const d of deptGaps) {
      missingFieldCount += d.missingFields.length;
      unobtainableCount += d.unobtainable.length;
      pendingManualCount += d.pendingManual.length;
    }

    matrices.push({
      year,
      schoolCount,
      departmentCount,
      channelCount: year === 115 ? 1 : 0,
      recordCounts,
      officialSourceRecords,
      thirdPartySourceRecords,
      missingFieldCount,
      unobtainableCount,
      pendingManualCount,
      departments: deptGaps,
    });
  }

  return matrices;
}

/** Main. */
function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const matrix = buildGapMatrix();

  // Write machine-readable matrix
  const matrixPath = path.join(OUT_DIR, "gap-matrix-111-115.json");
  fs.writeFileSync(matrixPath, JSON.stringify(matrix, null, 2));

  // Write human-readable report
  const lines: string[] = [];
  lines.push("# P8.0-A 歷史招生資料完整度矩陣 (111-115)");
  lines.push("");
  lines.push(`生成時間: ${new Date().toISOString()}`);
  lines.push("");
  lines.push("## 年度完整度摘要");
  lines.push("");
  lines.push("| 年度 | 學校數 | 校系數 | 招生管道數 | 官方來源筆數 | 第三方來源筆數 | 缺欄位數 | 無法取得數 | 待人工確認數 | 狀態 |");
  lines.push("|------|--------|--------|------------|--------------|--------------|----------|------------|--------------|------|");

  for (const m of matrix) {
    const status =
      m.departments.every((d) => d.status === "complete")
        ? "complete"
        : m.departments.some((d) => d.status === "missing")
          ? "missing"
          : "partial";
    lines.push(
      `| ${m.year} | ${m.schoolCount} | ${m.departmentCount} | ${m.channelCount} | ` +
        `${m.officialSourceRecords} | ${m.thirdPartySourceRecords} | ${m.missingFieldCount} | ` +
        `${m.unobtainableCount} | ${m.pendingManualCount} | ${status} |`
    );
  }

  lines.push("");
  lines.push("## 各年度資料類型筆數");
  lines.push("");
  for (const m of matrix) {
    lines.push(`### ${m.year} 年`);
    for (const [type, count] of Object.entries(m.recordCounts)) {
      lines.push(`- ${type}: ${count}`);
    }
    lines.push("");
  }

  lines.push("## 逐校系缺口清單");
  lines.push("");
  for (const m of matrix) {
    lines.push(`### ${m.year} 年`);
    if (m.departments.length === 0) {
      lines.push("- 無資料");
    }
    for (const d of m.departments.slice(0, 50)) {
      lines.push(
        `- 年${m.year} | 校${d.schoolCode ?? "-"} | 系${d.departmentCode ?? "-"} | ` +
          `管道=${d.channel ?? "-"} | 筆數=${d.recordCount} | 狀態=${d.status} | ` +
          `官方來源=${d.officialSources.length} | 第三方來源=${d.thirdPartySources.length} | ` +
          `缺欄=${d.missingFields.join(",") || "無"} | 待人工=${d.pendingManual.join(",") || "無"}`
      );
    }
    if (m.departments.length > 50) {
      lines.push(`... (共 ${m.departments.length} 筆，前 50 筆顯示)`);
    }
    lines.push("");
  }

  const reportPath = path.join(OUT_DIR, "gap-matrix-111-115.md");
  fs.writeFileSync(reportPath, lines.join("\n"));

  console.log("P8.0-A Gap Matrix 完成");
  console.log(`JSON: ${matrixPath}`);
  console.log(`報告: ${reportPath}`);
  for (const m of matrix) {
    console.log(
      `  年${m.year}: 學校=${m.schoolCount}, 校系=${m.departmentCount}, ` +
        `官方=${m.officialSourceRecords}, 第三方=${m.thirdPartySourceRecords}, ` +
        `缺欄=${m.missingFieldCount}, 無法取得=${m.unobtainableCount}, 待人工=${m.pendingManualCount}`
    );
  }
}

main();
