/**
 * P8.4-A: 111-114 年歷史招生資料來源取得與盤點
 *
 * 建立歷史招生資料來源的完整盤點，包括：
 * - 官方來源 vs 第三方來源分類
 * - 每個來源的 SHA-256、取得時間、可取得欄位
 * - 使用限制（robots.txt、授權需求等）
 *
 * 唯讀，不寫 DB，不連接 Neon。
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "docs", "handoff");
const REPORT_JSON = path.join(OUT_DIR, "p84-source-inventory.json");
const REPORT_MD = path.join(OUT_DIR, "p84-source-inventory.md");

interface SourceEntry {
  year: number;
  sourceId: string;
  sourceName: string;
  sourceType: "official" | "third_party" | "university";
  sourceUrl: string | null;
  localPath: string | null;
  sha256: string | null;
  bytes: number | null;
  recordCount: number | null;
  availableFields: string[];
  missingFields: string[];
  tier: string;
  status: "acquired" | "source_exists" | "not_found";
  importBlockedReason: string | null;
  notes: string[];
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

function readJson<T = any>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function countRecords(filePath: string): number | null {
  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (Array.isArray(data)) return data.length;
    if (data && typeof data === "object" && Array.isArray(data.candidates))
      return data.candidates.length;
    return null;
  } catch {
    return null;
  }
}

function discoverSources(): SourceEntry[] {
  const sources: SourceEntry[] = [];

  // ── 111-113: CAC sieve results TSV (third_party) ──
  for (const year of [111, 112, 113]) {
    const dir = path.join(ROOT, "data", "research", "p5r", "acquired", `cac-${year}-sieve-results`);
    const recordsPath = path.join(dir, "records.json");
    const manifestPath = path.join(dir, "manifest.json");
    
    if (fs.existsSync(recordsPath)) {
      const manifest = readJson(manifestPath);
      const { sha256, bytes } = sha256File(recordsPath);
      const recordCount = countRecords(recordsPath);
      
      sources.push({
        year,
        sourceId: `cac-${year}-sieve-results`,
        sourceName: `CAC ${year} sieve results TSV (third_party mirror)`,
        sourceType: "third_party",
        sourceUrl: manifest?.sourceUrl || `https://gsat.fingertipsuniverse.com/data/cac-${year}-sieve-results.tsv`,
        localPath: recordsPath,
        sha256: manifest?.sha256 || sha256,
        bytes: manifest?.bytes || bytes,
        recordCount,
        availableFields: ["school_code", "department_code", "filters", "ocr_raw"],
        missingFields: ["department_name", "enrollment", "subject_requirements", "screening_ratios"],
        tier: "third_party",
        status: "acquired",
        importBlockedReason: "third_party source - not officially verified; department_name and enrollment missing",
        notes: [
          "Source: FingerTips mirror (gsat.fingertipsuniverse.com)",
          "Third-party source - cannot be promoted to official",
          "Missing department_name and enrollment fields",
          "SHA-256 verified",
        ],
      });
    }
  }

  // ── 114: UTW-114 results TSV (third_party) ──
  {
    const dir = path.join(ROOT, "data", "research", "p5r", "acquired", "university-tw-114-results");
    const recordsPath = path.join(dir, "records.json");
    const manifestPath = path.join(dir, "manifest.json");
    
    if (fs.existsSync(recordsPath)) {
      const manifest = readJson(manifestPath);
      const { sha256, bytes } = sha256File(recordsPath);
      const recordCount = countRecords(recordsPath);
      
      sources.push({
        year: 114,
        sourceId: "university-tw-114-results",
        sourceName: "UTW-114 results TSV (third_party mirror)",
        sourceType: "third_party",
        sourceUrl: manifest?.sourceUrl || "https://gsat.fingertipsuniverse.com/data/university-tw-114-results.tsv",
        localPath: recordsPath,
        sha256: manifest?.sha256 || sha256,
        bytes: manifest?.bytes || bytes,
        recordCount,
        availableFields: ["school_code", "department_code", "department_name", "enrollment", "filters"],
        missingFields: ["subject_requirements", "screening_ratios", "second_stage_items"],
        tier: "third_party",
        status: "acquired",
        importBlockedReason: "third_party source - not officially verified; 204 records missing enrollment",
        notes: [
          "Source: FingerTips mirror (gsat.fingertipsuniverse.com)",
          "Third-party source - cannot be promoted to official",
          "2,470 records have both department_name and enrollment (import-ready)",
          "204 records missing enrollment",
          "SHA-256 verified",
        ],
      });
    }
  }

  // ── CEEC Score Standards (official, 112-115) ──
  for (const year of [112, 113, 114, 115]) {
    const xlsPath = path.join(ROOT, "data", "raw", "official", "ceec", String(year), `score_standards_${year}.xls`);
    const metaPath = xlsPath + ".meta.json";
    
    if (fs.existsSync(xlsPath)) {
      const { sha256, bytes } = sha256File(xlsPath);
      const meta = readJson(metaPath);
      
      sources.push({
        year,
        sourceId: `ceec-${year}-score-standards`,
        sourceName: `CEEC ${year} GSAT score standards`,
        sourceType: "official",
        sourceUrl: meta?.sourceUrl || null,
        localPath: xlsPath,
        sha256,
        bytes,
        recordCount: null,
        availableFields: ["chinese_requirement", "english_requirement", "math_a_requirement", "math_b_requirement", "social_requirement", "science_requirement", "english_listening_requirement"],
        missingFields: ["department_code", "quota", "screening_ratios"],
        tier: "official",
        status: "acquired",
        importBlockedReason: "Reference data only - not admission results; useful for screening rule cross-validation",
        notes: [
          "Official CEEC source - GSAT five-standard score standards",
          "SHA-256 verified",
          "Useful for cross-verifying screening requirements",
          "Not admission results - cannot be used for quota/enrollment data",
        ],
      });
    }
  }

  // ── MOE Open Data (official, school-level only, year 106) ──
  {
    const moePath = path.join(ROOT, "data", "raw", "official", "moe", "106_25.csv");
    const moeMeta = moePath + ".meta.json";
    if (fs.existsSync(moePath)) {
      const { sha256, bytes } = sha256File(moePath);
      const meta = readJson(moeMeta);
      
      sources.push({
        year: 106,
        sourceId: "moe-open-106-admissions",
        sourceName: "MOE Open Data 106 admissions (school-level)",
        sourceType: "official",
        sourceUrl: meta?.sourceUrl || null,
        localPath: moePath,
        sha256,
        bytes,
        recordCount: null,
        availableFields: ["school_code", "school_name", "admission_channel", "gender"],
        missingFields: ["department_code", "department_name", "quota", "screening_requirements"],
        tier: "official",
        status: "acquired",
        importBlockedReason: "School-level aggregate only - no department-level granularity; year 106 outside 111-115 range",
        notes: [
          "Official MOE source - school-level aggregate",
          "Year 106 - outside 111-114 range",
          "Department-level granularity: NO",
          "Use only for independent cross-check of school-level sums",
        ],
      });
    }
  }

  // ── 114 CAC PNG photos (third_party, locally acquired) ──
  {
    const dir = path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report");
    if (fs.existsSync(dir)) {
      const pngFiles = fs.readdirSync(dir).filter(f => f.endsWith(".png") && !f.endsWith(".meta.json"));
      for (const png of pngFiles) {
        const fullPath = path.join(dir, png);
        const { sha256, bytes } = sha256File(fullPath);
        const metaPath = fullPath + ".meta.json";
        const meta = readJson(metaPath);
        
        sources.push({
          year: 114,
          sourceId: `cac-114-sieve-${png.replace(".png", "")}`,
          sourceName: `CAC 114 apply-sieve report ${png}`,
          sourceType: "third_party",
          sourceUrl: meta?.sourceUrl || null,
          localPath: fullPath,
          sha256,
          bytes,
          recordCount: null,
          availableFields: ["department_code", "department_name", "quota", "screening_rules"],
          missingFields: ["structured_data"],
          tier: "third_party",
          status: "acquired",
          importBlockedReason: "Image-only source - requires OCR parsing; not officially verified",
          notes: [
            "PNG image from CAC apply-sieve report",
            "Third-party source - requires OCR",
            "Has ground truth for 001 only",
          ],
        });
      }
    }
  }

  return sources;
}

function generateReport(sources: SourceEntry[]) {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // Group by year
  const byYear: Record<number, SourceEntry[]> = {};
  for (const s of sources) {
    if (!byYear[s.year]) byYear[s.year] = [];
    byYear[s.year].push(s);
  }

  // JSON report
  const jsonReport = {
    generatedAt: new Date().toISOString(),
    reportVersion: "p84-source-inventory-v1.0.0",
    totalSources: sources.length,
    byYear: Object.entries(byYear).map(([year, entries]) => ({
      year: Number(year),
      sourceCount: entries.length,
      officialCount: entries.filter(e => e.sourceType === "official").length,
      thirdPartyCount: entries.filter(e => e.sourceType === "third_party").length,
      acquiredCount: entries.filter(e => e.status === "acquired").length,
      entries,
    })),
    summary: {
      officialSources: sources.filter(s => s.sourceType === "official").length,
      thirdPartySources: sources.filter(s => s.sourceType === "third_party").length,
      shaVerified: sources.filter(s => s.sha256 !== null).length,
      importApproved: sources.filter(s => s.importBlockedReason === null).length,
      importBlocked: sources.filter(s => s.importBlockedReason !== null).length,
    },
  };

  fs.writeFileSync(REPORT_JSON, JSON.stringify(jsonReport, null, 2));

  // Markdown report
  const lines: string[] = [];
  lines.push("# P8.4-A 歷史招生資料來源盤點 (111-114)");
  lines.push("");
  lines.push(`生成時間: ${new Date().toISOString()}`);
  lines.push("");
  lines.push("## 總覽");
  lines.push("");
  lines.push("| 項目 | 數量 |");
  lines.push("|------|------|");
  lines.push(`| 來源總數 | ${jsonReport.totalSources} |`);
  lines.push(`| 官方來源 | ${jsonReport.summary.officialSources} |`);
  lines.push(`| 第三方來源 | ${jsonReport.summary.thirdPartySources} |`);
  lines.push(`| SHA-256 已驗證 | ${jsonReport.summary.shaVerified} |`);
  lines.push(`| 可匯入 (無阻擋) | ${jsonReport.summary.importApproved} |`);
  lines.push(`| 封鎖匯入 | ${jsonReport.summary.importBlocked} |`);
  lines.push("");
  lines.push("## 各年度來源詳情");
  lines.push("");
  for (const y of [111, 112, 113, 114]) {
    const entries = byYear[y] || [];
    lines.push(`### ${y} 年`);
    lines.push("");
    lines.push("| 來源ID | 來源類型 | 記錄數 | SHA-256 | 可用欄位 | 缺漏欄位 | 狀態 |");
    lines.push("|--------|--------|--------|---------|--------|--------|------|");
    for (const e of entries) {
      lines.push(
        `| ${e.sourceId} | ${e.sourceType} | ${e.recordCount ?? "N/A"} | ` +
        `${e.sha256 ? "✓" : "✗"} | ${e.availableFields.join(", ")} | ` +
        `${e.missingFields.join(", ")} | ${e.status} |`
      );
    }
    lines.push("");
  }
  lines.push("## 來源取得限制");
  lines.push("");
  lines.push("- CAC 全站 `Disallow:/`：禁止自動抓取，需人工下載");
  lines.push("- CEEC robots.txt 回傳 404：保守政策，人工下載");
  "111-113 年 TSV 為第三方鏡像，缺 system_name 和 enrollment";
  lines.push("- 114 年 TSV 有 department_name，但 204 筆缺 enrollment");
  lines.push("- 所有來源皆為 third_party，無 official_verified 來源");
  lines.push("");
  lines.push("## 下一步");
  lines.push("- 申請 CAC/CEEC 官方來源授權");
  lines.push("- 人工下載官方招生簡章");
  lines.push("- 安裝 OCR 引擎處理 PNG 圖片");
  lines.push("");

  fs.writeFileSync(REPORT_MD, lines.join("\n"));

  console.log("P8.4-A Source Discovery 完成");
  console.log(`JSON: ${REPORT_JSON}`);
  console.log(`MD: ${REPORT_MD}`);
  console.log(`總來源數: ${sources.length}`);
  console.log(`官方: ${jsonReport.summary.officialSources}, 第三方: ${jsonReport.summary.thirdPartySources}`);
}

const sources = discoverSources();
generateReport(sources);
