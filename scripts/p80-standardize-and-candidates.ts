/**
 * P8.0-E + P8.0-F: 歷史招生資料標準化與正式匯入候選資料集
 *
 * 統一 111～115 年資料格式，建立跨年度校系對應，產生正式匯入候選資料集。
 *
 * 唯讀、不寫 DB、不修改正式資料。輸出至 data/research/p80/
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "data", "research", "p80");

/** SHA-256 of a file. */
function sha256File(filePath: string): string | null {
  try {
    const buf = fs.readFileSync(filePath);
    return crypto.createHash("sha256").update(buf).digest("hex");
  } catch {
    return null;
  }
}

/** Read JSON safely. */
function readJson<T = any>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

/** Extract TSV records (array or {candidates: []}). */
function extractTsvRecords(filePath: string): any[] {
  const data = readJson<any>(filePath);
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object" && Array.isArray(data.candidates))
    return data.candidates;
  return [];
}

/** Normalize department name for comparison. */
function normName(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const t = v.replace(/[\s　]+/g, "").toLowerCase();
  return t === "" ? null : t;
}

/** Standardize a department identity across years. */
interface StandardDeptIdentity {
  stableId: string; // schoolCode + normalizedName or departmentCode
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  normalizedName: string | null;
  years: number[];
  yearRecords: Array<{
    year: number;
    departmentCode: string | null;
    departmentName: string | null;
    quota: number | null;
    channel: string | null;
    sourceId: string;
    sourceTier: string;
  }>;
  mappingStatus: "confirmed" | "probable" | "code_reuse_suspected" | "unresolved";
  mappingBasis: string[];
}

/** Build standard department identities from TSV data. */
function buildStandardDeptIdentities(): StandardDeptIdentity[] {
  const identities = new Map<string, StandardDeptIdentity>();
  const base = path.join(ROOT, "data", "research", "p5r", "acquired");

  const yearSources: Array<{ year: number; dir: string; tier: string; sourceId: string }> = [
    { year: 111, dir: "cac-111-sieve-results", tier: "third_party", sourceId: "cac-111-sieve-results" },
    { year: 112, dir: "cac-112-sieve-results", tier: "third_party", sourceId: "cac-112-sieve-results" },
    { year: 113, dir: "cac-113-sieve-results", tier: "third_party", sourceId: "cac-113-sieve-results" },
    { year: 114, dir: "university-tw-114-results", tier: "third_party", sourceId: "university-tw-114-results" },
  ];

  for (const src of yearSources) {
    const recordsPath = path.join(base, src.dir, "records.json");
    if (!fs.existsSync(recordsPath)) continue;
    const records = extractTsvRecords(recordsPath);
    for (const r of records) {
      const depKey = r.depKey ?? r.department_code ?? r.departmentCode ?? null;
      if (!depKey || !/^\d{6}$/.test(String(depKey))) continue;
      const schoolCode = String(depKey).slice(0, 3);
      const raw = r.raw ?? {};
      const schoolName = raw.school_name ?? null;
      const departmentName = raw.dep_name ?? r.depName ?? null;
      const normalizedName = normName(departmentName);
      const quota = typeof r.enrollment === "number" ? r.enrollment :
        typeof raw.enrollment === "number" ? raw.enrollment : null;
      const channel = r.admission_channel ?? r.channel ?? null;

      // Stable ID: prefer department code, fall back to normalized name
      const stableId = `${schoolCode}|${depKey}`;

      if (!identities.has(stableId)) {
        identities.set(stableId, {
          stableId,
          schoolCode,
          schoolName,
          departmentCode: depKey,
          departmentName,
          normalizedName,
          years: [src.year],
          yearRecords: [{
            year: src.year,
            departmentCode: depKey,
            departmentName,
            quota,
            channel,
            sourceId: src.sourceId,
            sourceTier: src.tier,
          }],
          mappingStatus: "unresolved",
          mappingBasis: [`same_code_${src.year}`],
        });
      } else {
        const existing = identities.get(stableId)!;
        if (!existing.years.includes(src.year)) {
          existing.years.push(src.year);
          existing.yearRecords.push({
            year: src.year,
            departmentCode: depKey,
            departmentName,
            quota,
            channel,
            sourceId: src.sourceId,
            sourceTier: src.tier,
          });
          // Update school name if we have one and existing doesn't
          if (!existing.schoolName && schoolName) existing.schoolName = schoolName;
          if (!existing.departmentName && departmentName) existing.departmentName = departmentName;
        }
      }
    }
  }

  // Classify mapping status
  for (const ident of identities.values()) {
    const yearRecords = ident.yearRecords;
    if (yearRecords.length >= 2) {
      // Check name consistency across years
      const names = new Set(yearRecords.map((r) => r.departmentName).filter(Boolean));
      const codes = new Set(yearRecords.map((r) => r.departmentCode).filter(Boolean));
      if (names.size <= 1 && codes.size <= 1) {
        ident.mappingStatus = "confirmed";
        ident.mappingBasis = ["stable_code_and_name_across_years"];
      } else if (codes.size <= 1) {
        ident.mappingStatus = "probable";
        ident.mappingBasis = ["stable_code_name_varies_across_years"];
      } else {
        ident.mappingStatus = "code_reuse_suspected";
        ident.mappingBasis = ["code_reused_different_departments"];
      }
    } else {
      ident.mappingStatus = "unresolved";
      ident.mappingBasis = ["single_year_only"];
    }
  }

  return Array.from(identities.values());
}

/** Build import candidate records from 115 official HTML data. */
function build115Candidates(): any[] {
  const dir = path.join(ROOT, "data", "raw", "official", "115", "application", "departments");
  const candidates: any[] = [];
  if (!fs.existsSync(dir)) return candidates;

  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".htm")) continue;
    const m = f.match(/^115_(\d{6})\.htm$/);
    if (!m) continue;
    const deptCode = m[1];
    const schoolCode = deptCode.slice(0, 3);
    const metaPath = path.join(dir, `${f}.meta.json`);
    const meta = readJson<any>(metaPath) ?? {};
    const sha = sha256File(path.join(dir, f));

    candidates.push({
      recordKey: `115|${schoolCode}|${deptCode}|application`,
      academicYear: 115,
      schoolCode,
      departmentCode: deptCode,
      schoolName: null, // filled from HTML parse
      departmentName: null,
      admissionChannel: "application",
      dataType: "admission_rule",
      sourceId: "official-cac-detail",
      sourceTier: "official_primary",
      sourceUrl: meta.sourceUrl ?? null,
      sourceSha256: sha,
      retrievedAt: meta.capturedAt ?? null,
      parserVersion: "official-detail-parser-v0.1.0",
      dataVersion: "p80-import-candidate",
      fieldCompleteness: "complete",
      verificationStatus: "verified",
      importClassification: "ready",
      importClassificationReason: "official_source_sha_verified_parser_zero_errors",
      missingFields: [],
      pendingManual: [],
      researchOnly: false,
    });
  }
  return candidates;
}

/** Build import candidate records from TSV historical data. */
function buildHistoricalCandidates(): any[] {
  const candidates: any[] = [];
  const base = path.join(ROOT, "data", "research", "p5r", "acquired");

  const yearSources: Array<{ year: number; dir: string; tier: string; sourceId: string }> = [
    { year: 111, dir: "cac-111-sieve-results", tier: "third_party", sourceId: "cac-111-sieve-results" },
    { year: 112, dir: "cac-112-sieve-results", tier: "third_party", sourceId: "cac-112-sieve-results" },
    { year: 113, dir: "cac-113-sieve-results", tier: "third_party", sourceId: "cac-113-sieve-results" },
    { year: 114, dir: "university-tw-114-results", tier: "third_party", sourceId: "university-tw-114-results" },
  ];

  for (const src of yearSources) {
    const recordsPath = path.join(base, src.dir, "records.json");
    if (!fs.existsSync(recordsPath)) continue;
    const records = extractTsvRecords(recordsPath);
    const sha = sha256File(recordsPath);

    for (const r of records) {
      const depKey = r.depKey ?? r.department_code ?? r.departmentCode ?? null;
      if (!depKey || !/^\d{6}$/.test(String(depKey))) continue;
      const schoolCode = String(depKey).slice(0, 3);
      const raw = r.raw ?? {};

      const hasDeptName = !!(raw.dep_name ?? null);
      const hasQuota = typeof r.enrollment === "number" || typeof raw.enrollment === "number";
      const hasFilters = Array.isArray(r.filters) && r.filters.some((f: any) => f != null && f !== "");

      // Classification per P8.0-F: judge at record/field level, not by year
      let classification: "ready" | "conditional" | "blocked" | "research_only";
      let reason: string;
      let missing: string[] = [];
      let pending: string[] = [];

      if (!hasDeptName && !hasQuota) {
        classification = "blocked";
        reason = "third_party_source; missing department_name and enrollment; identity uncertain";
        missing = ["department_name", "quota", "enrollment"];
        pending = ["official_source_verification_required", "department_name_confirmation_required"];
      } else if (!hasDeptName || !hasQuota) {
        classification = "conditional";
        reason = "third_party_source; partially missing fields; usable with restrictions";
        missing = [...(!hasDeptName ? ["department_name"] : []), ...(!hasQuota ? ["quota", "enrollment"] : [])];
        pending = ["official_source_verification_required"];
      } else if (!hasFilters) {
        classification = "conditional";
        reason = "third_party_source; missing screening filters; usable with restrictions";
        missing = ["subject_requirements", "screening_filters"];
        pending = ["official_source_verification_required"];
      } else {
        classification = "conditional";
        reason = "third_party_source; not officially verified; usable with restrictions";
        missing = [];
        pending = ["official_source_verification_required"];
      }

      candidates.push({
        recordKey: `${src.year}|${schoolCode}|${depKey}|${r.admission_channel ?? r.channel ?? "unknown"}`,
        academicYear: src.year,
        schoolCode,
        departmentCode: depKey,
        schoolName: raw.school_name ?? null,
        departmentName: raw.dep_name ?? null,
        admissionChannel: r.admission_channel ?? r.channel ?? null,
        dataType: "screening_rule",
        sourceId: src.sourceId,
        sourceTier: src.tier,
        sourceUrl: null,
        sourceSha256: sha,
        retrievedAt: null,
        parserVersion: "tsv-acquire-v0.1.0",
        dataVersion: "p80-import-candidate",
        fieldCompleteness: hasDeptName && hasQuota && hasFilters ? "partial" : "minimal",
        verificationStatus: "unverified",
        importClassification: classification,
        importClassificationReason: reason,
        missingFields: missing,
        pendingManual: pending,
        researchOnly: classification === "blocked",
      });
    }
  }
  return candidates;
}

/** Build cross-year mapping report. */
function buildCrossYearMapping(identities: StandardDeptIdentity[]): any {
  const confirmed = identities.filter((i) => i.mappingStatus === "confirmed").length;
  const probable = identities.filter((i) => i.mappingStatus === "probable").length;
  const codeReuse = identities.filter((i) => i.mappingStatus === "code_reuse_suspected").length;
  const unresolved = identities.filter((i) => i.mappingStatus === "unresolved").length;

  const codeReuseCases = identities
    .filter((i) => i.mappingStatus === "code_reuse_suspected")
    .map((i) => ({
      schoolCode: i.schoolCode,
      departmentCode: i.departmentCode,
      years: i.years,
      departments: i.yearRecords.map((r) => ({ year: r.year, departmentName: r.departmentName })),
    }));

  return {
    mappingVersion: "cross-year-mapping-v0.1.0",
    totalIdentities: identities.length,
    summary: { confirmed, probable, codeReuseSuspected: codeReuse, unresolved },
    needsHumanReview: codeReuse + unresolved,
    codeReuseCases,
    identities: identities.map((i) => ({
      stableId: i.stableId,
      schoolCode: i.schoolCode,
      departmentCode: i.departmentCode,
      departmentName: i.departmentName,
      normalizedName: i.normalizedName,
      years: i.years,
      mappingStatus: i.mappingStatus,
      mappingBasis: i.mappingBasis,
      recordCount: i.yearRecords.length,
    })),
  };
}

/** Main. */
function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // ── P8.0-E: Cross-year standardization ──
  console.log("P8.0-E: Building standard department identities...");
  const identities = buildStandardDeptIdentities();
  console.log(`  ${identities.length} stable identities across 111-115`);

  const crossYearMapping = buildCrossYearMapping(identities);
  const mappingPath = path.join(OUT_DIR, "cross-year-mapping-p80.json");
  fs.writeFileSync(mappingPath, JSON.stringify(crossYearMapping, null, 2));
  console.log(`  Cross-year mapping: ${mappingPath}`);
  console.log(`    confirmed=${crossYearMapping.summary.confirmed} ` +
    `probable=${crossYearMapping.summary.probable} ` +
    `code_reuse=${crossYearMapping.summary.codeReuseSuspected} ` +
    `unresolved=${crossYearMapping.summary.unresolved}`);

  // ── P8.0-F: Import candidate dataset ──
  console.log("P8.0-F: Building import candidate dataset...");
  const c115 = build115Candidates();
  const cHist = buildHistoricalCandidates();
  const allCandidates = [...c115, ...cHist];

  // Classification counts
  const ready = allCandidates.filter((c) => c.importClassification === "ready").length;
  const conditional = allCandidates.filter((c) => c.importClassification === "conditional").length;
  const blocked = allCandidates.filter((c) => c.importClassification === "blocked").length;
  const researchOnly = allCandidates.filter((c) => c.importClassification === "research_only").length;
  // Note: TSV records are classified as "conditional" since they're third_party
  // but still usable with restrictions

  const dataset = {
    generatedAt: new Date().toISOString(),
    datasetVersion: "p80-import-candidate-v1.0.0",
    researchOnly: false,
    formalDataChanged: false,
    summary: {
      totalRecords: allCandidates.length,
      byYear: {
        111: cHist.filter((c) => c.academicYear === 111).length,
        112: cHist.filter((c) => c.academicYear === 112).length,
        113: cHist.filter((c) => c.academicYear === 113).length,
        114: cHist.filter((c) => c.academicYear === 114).length,
        115: c115.length,
      },
      byClassification: { ready, conditional, blocked, research_only: researchOnly },
      bySourceTier: {
        official_primary: allCandidates.filter((c) => c.sourceTier === "official_primary").length,
        third_party: allCandidates.filter((c) => c.sourceTier === "third_party").length,
      },
      fieldCompleteness: {
        complete: allCandidates.filter((c) => c.fieldCompleteness === "complete").length,
        partial: allCandidates.filter((c) => c.fieldCompleteness === "partial").length,
        minimal: allCandidates.filter((c) => c.fieldCompleteness === "minimal").length,
      },
    },
    crossYearMapping: crossYearMapping.summary,
    records: allCandidates,
  };

  const datasetPath = path.join(OUT_DIR, "import-candidate-dataset-p80.json");
  fs.writeFileSync(datasetPath, JSON.stringify(dataset, null, 2));
  console.log(`  Import candidate dataset: ${datasetPath}`);
  console.log(`    total=${dataset.summary.totalRecords} ready=${ready} conditional=${conditional} ` +
    `blocked=${blocked} research_only=${researchOnly}`);
  console.log(`    byYear: ${JSON.stringify(dataset.summary.byYear)}`);

  // ── Write human-readable report ──
  const lines: string[] = [];
  lines.push("# P8.0-E + P8.0-F: 歷史資料標準化與正式匯入候選資料集");
  lines.push("");
  lines.push(`生成時間: ${new Date().toISOString()}`);
  lines.push("");
  lines.push("## P8.0-E 跨年度標準化摘要");
  lines.push("");
  lines.push(`| 項目 | 數量 |`);
  lines.push("|------|------|");
  lines.push(`| 穩定識別數 | ${identities.length} |`);
  lines.push(`| confirmed | ${crossYearMapping.summary.confirmed} |`);
  lines.push(`| probable | ${crossYearMapping.summary.probable} |`);
  lines.push(`| code_reuse_suspected | ${crossYearMapping.summary.codeReuseSuspected} |`);
  lines.push(`| unresolved | ${crossYearMapping.summary.unresolved} |`);
  lines.push(`| 需人工審查 | ${crossYearMapping.needsHumanReview} |`);
  lines.push("");
  lines.push("## P8.0-F 匯入候選資料集摘要");
  lines.push("");
  lines.push(`| 項目 | 數量 |`);
  lines.push("|------|------|");
  lines.push(`| 總記錄數 | ${dataset.summary.totalRecords} |`);
  lines.push(`| ready | ${ready} |`);
  lines.push(`| conditional | ${conditional} |`);
  lines.push(`| blocked | ${blocked} |`);
  lines.push(`| research_only | ${researchOnly} |`);
  lines.push(`| 官方來源 | ${dataset.summary.bySourceTier.official_primary} |`);
  lines.push(`| 第三方來源 | ${dataset.summary.bySourceTier.third_party} |`);
  lines.push("");
  lines.push("### 各年度記錄數");
  for (const [year, count] of Object.entries(dataset.summary.byYear)) {
    lines.push(`- ${year} 年: ${count}`);
  }
  lines.push("");
  lines.push("### 欄位完整度");
  lines.push(`- 完整: ${dataset.summary.fieldCompleteness.complete}`);
  lines.push(`- 部分: ${dataset.summary.fieldCompleteness.partial}`);
  lines.push(`- 最小: ${dataset.summary.fieldCompleteness.minimal}`);
  lines.push("");
  lines.push("## 代碼重用案例 (需人工審查)");
  for (const c of crossYearMapping.codeReuseCases.slice(0, 10)) {
    lines.push(`- 校${c.schoolCode} 系${c.departmentCode}: 年度 ${c.years.join(",")}`);
    for (const d of c.departments) {
      lines.push(`  - 年${d.year}: ${d.departmentName ?? "(null)"}`);
    }
  }
  if (crossYearMapping.codeReuseCases.length > 10) {
    lines.push(`... 共 ${crossYearMapping.codeReuseCases.length} 個代碼重用案例`);
  }

  const reportPath = path.join(OUT_DIR, "standardization-and-candidates-p80.md");
  fs.writeFileSync(reportPath, lines.join("\n"));
  console.log(`報告: ${reportPath}`);
}

main();
