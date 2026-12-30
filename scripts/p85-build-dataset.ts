/**
 * P8.5 第六階段：建立標準化歷史資料集
 *
 * 從 v5 提取結果建立標準化表結構：
 * - historical_admissions: 核心招生記錄
 * - historical_screening_rules: 第一階段篩選規則
 * - historical_second_stage_items: 第二階段甄試項目
 * - historical_department_identity: 校系識別對應
 * - historical_source_evidence: 來源證據
 * - historical_ocr_results: OCR 結果
 * - historical_data_quality: 資料品質檢查
 * - historical_conflicts: 資料衝突
 *
 * 讀取僅：不寫入 DB。
 */

import fs from "node:fs";
import path from "node:path";

const EXTRACTED_DIR = path.join(process.cwd(), "data", "research", "p85-extracted-v4");
const OUT_DIR = path.join(process.cwd(), "data", "research", "p85-dataset");
const MAPPING_FILE = path.join(process.cwd(), "data", "research", "p80", "cross-year-mapping-p80.json");
const GT_FILE = path.join(process.cwd(), "data", "raw", "official", "114", "apply-sieve", "report", "114_001.groundtruth.json");

function readJson<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

function findLatestExtracted(): string | null {
  if (!fs.existsSync(EXTRACTED_DIR)) return null;
  const files = fs
    .readdirSync(EXTRACTED_DIR)
    .filter((f) => f.startsWith("historical_extracted-") && f.endsWith(".json"))
    .sort();
  if (files.length === 0) return null;
  return path.join(EXTRACTED_DIR, files[files.length - 1]);
}

function sha256String(str: string): string {
  const crypto = require("node:crypto");
  return crypto.createHash("sha256").update(str).digest("hex");
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const extractedPath = findLatestExtracted();
  if (!extractedPath) {
    console.error("找不到提取結果，請先運行 p85-extract-fields-v4.ts");
    process.exit(1);
  }

  const extracted = readJson(extractedPath);
  if (!extracted) {
    console.error("無法讀取提取結果");
    process.exit(1);
  }

  const mapping = readJson(MAPPING_FILE);
  const groundTruth = readJson(GT_FILE);

  // 建立 GT 查找表
  const gtLookup = new Map<string, any>();
  if (groundTruth?.rows) {
    for (const row of groundTruth.rows) {
      if (row.code && row.code !== "?") {
        gtLookup.set(row.code, row);
      }
    }
  }

  // 建立 mapping 查找表
  const mappingLookup = new Map<string, any>();
  if (mapping?.identities) {
    for (const ident of mapping.identities) {
      const key = `${ident.schoolCode}|${ident.departmentCode}`;
      mappingLookup.set(key, ident);
    }
  }

  // 1. historical_admissions - 核心招生記錄
  const historicalAdmissions: any[] = [];

  // 2. historical_screening_rules - 第一階段篩選規則
  const historicalScreeningRules: any[] = [];

  // 3. historical_second_stage_items - 第二階段甄試項目
  const historicalSecondStageItems: any[] = [];

  // 4. historical_department_identity - 校系識別對應
  const historicalDepartmentIdentity: any[] = [];

  // 5. historical_source_evidence - 來源證據
  const historicalSourceEvidence: any[] = [];

  // 6. historical_ocr_results - OCR 結果
  const historicalOcrResults: any[] = [];

  // 7. historical_data_quality - 資料品質檢查
  const historicalDataQuality: any[] = [];

  // 8. historical_conflicts - 資料衝突
  const historicalConflicts: any[] = [];

  const records = extracted.records as any[];

  for (const rec of records) {
    const { year, schoolCode, schoolName, fileName, sha256, dataSource, departments } = rec;

    // Source evidence
    const sourceEvidence: any = {
      sourceId: `${dataSource}-${year}-${schoolCode}`,
      sourceType: dataSource === "tsv" ? "official_tsv" : "ocr_text",
      sourceUrl: `data/raw/official/${year}/apply-sieve/report/${fileName}`,
      academicYear: year,
      schoolCode,
      retrievedAt: new Date().toISOString(),
      parserVersion: "p8.5-extract-v5",
      dataVersion: "1.0.0",
      sha256,
      fileName,
      dataSource,
    };
    historicalSourceEvidence.push(sourceEvidence);

    // OCR result
    const ocrResult: any = {
      imagePath: `data/raw/official/${year}/apply-sieve/report/${fileName}`,
      imageSha256: sha256,
      ocrEngine: dataSource === "tsv" ? "tesseract-tsv" : "tesseract.js",
      ocrLanguage: "chi_tra",
      dataSource,
      extractionStatus: rec.extractionStatus,
      departmentCount: rec.departmentCount,
      processedAt: new Date().toISOString(),
    };
    historicalOcrResults.push(ocrResult);

    // Data quality for this image
    const deptsWithName = departments.filter((d: any) => d.name != null).length;
    const deptsWithQuota = departments.filter((d: any) => d.quota != null).length;
    const deptsMapped = departments.filter((d: any) => d.hasMapping).length;

    const dataQuality: any = {
      imagePath: `data/raw/official/${year}/apply-sieve/report/${fileName}`,
      year,
      schoolCode,
      totalDepartments: departments.length,
      departmentsWithName: deptsWithName,
      departmentsWithQuota: deptsWithQuota,
      departmentsMapped: deptsMapped,
      nameCoverageRate: departments.length > 0 ? ((deptsWithName / departments.length) * 100).toFixed(1) : "0",
      quotaCoverageRate: departments.length > 0 ? ((deptsWithQuota / departments.length) * 100).toFixed(1) : "0",
      mappingCoverageRate: departments.length > 0 ? ((deptsMapped / departments.length) * 100).toFixed(1) : "0",
      schoolNameResolved: schoolName != null,
      issues: rec.issues,
      qualityScore: departments.length > 0
        ? Math.round(
            ((deptsWithName + deptsWithQuota + deptsMapped) / (departments.length * 3)) * 100
          )
        : 0,
    };
    historicalDataQuality.push(dataQuality);

    for (const dept of departments) {
      const { code, name, nameSource, quota, gender, mappingStatus, hasMapping, hasGroundTruth } = dept;

      // historical_admissions
      const admissionRecord: any = {
        admissionYear: year,
        schoolCode,
        schoolName: schoolName ?? null,
        departmentCode: code,
        departmentName: name ?? null,
        departmentNameSource: nameSource ?? "none",
        enrollmentQuota: quota ?? null,
        admissionChannel: "application", // 申請入學
        sourceId: sourceEvidence.sourceId,
        sourceType: dataSource === "tsv" ? "official_tsv" : "ocr_text",
        extractionMethod: dataSource,
        sha256,
        verifiedAgainstGroundTruth: hasGroundTruth ?? false,
        verificationStatus: hasGroundTruth ? "verified" : "unresolved",
        extractedAt: new Date().toISOString(),
      };
      historicalAdmissions.push(admissionRecord);

      // Screening rules - from GT where available, otherwise unresolved
      const gtRow = gtLookup.get(code);
      if (gtRow) {
        // GT has check[], mult[], s1, eq
        if (gtRow.check && gtRow.check.length > 0) {
          gtRow.check.forEach((check: string, idx: number) => {
            if (check && check !== "--") {
              historicalScreeningRules.push({
                admissionYear: year,
                schoolCode,
                departmentCode: code,
                ruleType: "first_stage_check",
                subject: check,
                value: null,
                sourceId: "ground_truth_114_001",
                verified: true,
              });
            }
          });
        }
        if (gtRow.mult && gtRow.mult.length > 0) {
          gtRow.mult.forEach((mult: string, idx: number) => {
            if (mult && mult !== "--") {
              historicalScreeningRules.push({
                admissionYear: year,
                schoolCode,
                departmentCode: code,
                ruleType: "first_stage_multiplier",
                subject: `factor_${idx + 1}`,
                value: parseFloat(mult) ?? null,
                sourceId: "ground_truth_114_001",
                verified: true,
              });
            }
          });
        }
        if (gtRow.s1) {
          historicalScreeningRules.push({
            admissionYear: year,
            schoolCode,
            departmentCode: code,
            ruleType: "first_stage_filter",
            subject: gtRow.s1,
            value: null,
            sourceId: "ground_truth_114_001",
            verified: true,
          });
        }
        if (gtRow.eq) {
          historicalScreeningRules.push({
            admissionYear: year,
            schoolCode,
            departmentCode: code,
            ruleType: "excess_screening",
            subject: gtRow.eq,
            value: null,
            sourceId: "ground_truth_114_001",
            verified: true,
          });
        }
      } else {
        // No GT data - mark as unresolved
        historicalScreeningRules.push({
          admissionYear: year,
          schoolCode,
          departmentCode: code,
          ruleType: "first_stage_check",
          subject: null,
          value: null,
          sourceId: sourceEvidence.sourceId,
          verified: false,
          unresolvedReason: "ocr_quality_insufficient",
        });
      }

      // Second stage items - not available from OCR
      historicalSecondStageItems.push({
        admissionYear: year,
        schoolCode,
        departmentCode: code,
        itemType: "unspecified",
        itemName: null,
        ratio: null,
        sourceId: sourceEvidence.sourceId,
        verified: false,
        unresolvedReason: "ocr_quality_insufficient",
      });

      // Department identity
      const mapInfo = mappingLookup.get(`${schoolCode}|${code}`);
      historicalDepartmentIdentity.push({
        stableId: `${schoolCode}|${code}`,
        schoolCode,
        departmentCode: code,
        departmentName: name ?? null,
        departmentNameSource: nameSource ?? "none",
        normalizedName: null,
        years: [year],
        mappingStatus: mappingStatus ?? "unresolved",
        mappingBasis: mapInfo?.mappingBasis ?? ["code_prefix_match"],
        recordCount: 1,
        crossYearConfirmed: mapInfo?.mappingStatus === "confirmed",
        sourceId: sourceEvidence.sourceId,
        humanConfirmed: false,
      });
    }
  }

  // 統計
  const stats = {
    totalAdmissions: historicalAdmissions.length,
    totalScreeningRules: historicalScreeningRules.length,
    totalSecondStageItems: historicalSecondStageItems.length,
    totalDepartmentIdentities: historicalDepartmentIdentity.length,
    totalSourceEvidence: historicalSourceEvidence.length,
    totalOcrResults: historicalOcrResults.length,
    totalDataQuality: historicalDataQuality.length,
    totalConflicts: historicalConflicts.length,
    verifiedAdmissions: historicalAdmissions.filter((a) => a.verifiedAgainstGroundTruth).length,
    unverifiedAdmissions: historicalAdmissions.filter((a) => !a.verifiedAgainstGroundTruth).length,
  };

  const dataset = {
    generatedAt: new Date().toISOString(),
    version: "p8.5-dataset-v1",
    source: extractedPath,
    stats,
    tables: {
      historical_admissions: historicalAdmissions,
      historical_screening_rules: historicalScreeningRules,
      historical_second_stage_items: historicalSecondStageItems,
      historical_department_identity: historicalDepartmentIdentity,
      historical_source_evidence: historicalSourceEvidence,
      historical_ocr_results: historicalOcrResults,
      historical_data_quality: historicalDataQuality,
      historical_conflicts: historicalConflicts,
    },
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(OUT_DIR, `historical_dataset-${stamp}.json`);
  fs.writeFileSync(jsonPath, JSON.stringify(dataset, null, 2));

  // 也輸出每個表的單獨 JSON
  for (const [tableName, tableData] of Object.entries(dataset.tables)) {
    const tablePath = path.join(OUT_DIR, `${tableName}-${stamp}.json`);
    fs.writeFileSync(tablePath, JSON.stringify(tableData, null, 2));
  }

  console.log(`\n=== 標準化歷史資料集建立完成 ===`);
  console.log(`historical_admissions: ${stats.totalAdmissions}`);
  console.log(`historical_screening_rules: ${stats.totalScreeningRules}`);
  console.log(`historical_second_stage_items: ${stats.totalSecondStageItems}`);
  console.log(`historical_department_identity: ${stats.totalDepartmentIdentities}`);
  console.log(`historical_source_evidence: ${stats.totalSourceEvidence}`);
  console.log(`historical_ocr_results: ${stats.totalOcrResults}`);
  console.log(`historical_data_quality: ${stats.totalDataQuality}`);
  console.log(`historical_conflicts: ${stats.totalConflicts}`);
  console.log(`\n驗證記錄: ${stats.verifiedAdmissions}`);
  console.log(`未驗證記錄: ${stats.unverifiedAdmissions}`);
  console.log(`\n輸出目錄: ${OUT_DIR}`);
  console.log(`主文件: ${jsonPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
