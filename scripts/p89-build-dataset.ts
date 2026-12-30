/**
 * P8.9 Build Standardized Historical Dataset
 *
 * Builds the final standardized historical admission dataset from P8.6 pipeline output.
 * Creates:
 * 1. historical_admissions_dataset - core admission records
 * 2. historical_screening_rules_dataset - first-stage screening rules
 * 3. historical_second_stage_dataset - second-stage items (empty, needs official sources)
 * 4. historical_department_identity - cross-year mapping
 * 5. historical_source_evidence - source tracking
 * 6. historical_data_quality_report - quality metrics
 * 7. historical_conflicts - conflict tracking
 * 8. historical_manual_review_queue - items needing human review
 *
 * Read-only: No DB writes.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const PIPELINE_DIR = path.join(process.cwd(), "data", "research", "p86-pipeline-v2");
const OUT_DIR = path.join(process.cwd(), "data", "research", "p89-dataset");

function readJson<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

function findLatestPipeline(): string | null {
  if (!fs.existsSync(PIPELINE_DIR)) return null;
  const files = fs
    .readdirSync(PIPELINE_DIR)
    .filter((f) => f.startsWith("historical_p86-") && f.endsWith(".json"))
    .sort();
  if (files.length === 0) return null;
  return path.join(PIPELINE_DIR, files[files.length - 1]);
}

function sha256String(str: string): string {
  return crypto.createHash("sha256").update(str).digest("hex");
}

function classifySource(dataSource: string): "official" | "third_party" | "ocr" | "unverified" {
  if (dataSource === "tsv") return "third_party";
  return "unverified";
}

function classifyVerification(
  hasGroundTruth: boolean,
  hasMapping: boolean,
  hasQuota: boolean,
  hasName: boolean
): "verified" | "partially_verified" | "unverified" {
  if (hasGroundTruth) return "verified";
  if (hasMapping && hasQuota && hasName) return "partially_verified";
  return "unverified";
}

function classifyImport(
  verificationStatus: string,
  hasGroundTruth: boolean,
  hasMapping: boolean
): "A" | "B" | "C" | "D" | "E" | "F" {
  if (hasGroundTruth) return "A";
  if (verificationStatus === "partially_verified") return "B";
  if (hasMapping) return "C";
  return "E";
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const pipelinePath = findLatestPipeline();
  if (!pipelinePath) {
    console.error("找不到 P8.6 pipeline 結果");
    process.exit(1);
  }

  const pipeline = readJson(pipelinePath);
  if (!pipeline) {
    console.error("無法讀取 pipeline 結果");
    process.exit(1);
  }

  const records = pipeline.records as any[];
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");

  // === 1. historical_admissions_dataset ===
  const admissions: any[] = [];

  // === 2. historical_screening_rules_dataset ===
  const allScreeningRules: any[] = [];

  // === 3. historical_second_stage_dataset ===
  const secondStageItems: any[] = [];

  // === 4. historical_department_identity ===
  const departmentIdentity: any[] = [];

  // === 5. historical_source_evidence ===
  const sourceEvidence: any[] = [];

  // === 6. historical_data_quality_report ===
  const dataQuality: any[] = [];

  // === 7. historical_conflicts ===
  const conflicts: any[] = [];

  // === 8. historical_manual_review_queue ===
  const manualReviewQueue: any[] = [];

  // Track unique schools and source IDs
  const schoolSet = new Set<string>();
  const sourceSet = new Set<string>();

  for (const rec of records) {
    const { year, schoolCode, schoolName, fileName, sha256, dataSource, departments } = rec;

    const sourceId = `src-${year}-${schoolCode}-${sha256.substring(0, 16)}`;
    sourceSet.add(sourceId);
    schoolSet.add(schoolCode);

    // Source evidence
    sourceEvidence.push({
      sourceId,
      sourceType: classifySource(dataSource),
      sourceName: dataSource === "tsv" ? "CAC Tesseract TSV" : "OCR text",
      sourceUrl: `data/raw/official/${year}/apply-sieve/report/${fileName}`,
      academicYear: year,
      schoolCode,
      retrievedAt: new Date().toISOString(),
      parserVersion: "p8.6-pipeline-v2",
      dataVersion: "1.0.0",
      contentHash: sha256,
      verificationLevel: "structural",
      importApproved: false,
      researchOnly: true,
    });

    // Data quality per image
    const deptsWithName = departments.filter((d: any) => d.name != null).length;
    const deptsWithQuota = departments.filter((d: any) => d.quota != null).length;
    const deptsMapped = departments.filter((d: any) => d.hasMapping).length;
    const deptsWithRules = departments.filter(
      (d: any) =>
        d.screeningRules?.check ||
        d.screeningRules?.multiplier ||
        d.screeningRules?.s1 ||
        d.screeningRules?.eq
    ).length;

    dataQuality.push({
      imagePath: `data/raw/official/${year}/apply-sieve/report/${fileName}`,
      year,
      schoolCode,
      schoolName,
      totalDepartments: departments.length,
      departmentsWithName: deptsWithName,
      departmentsWithQuota: deptsWithQuota,
      departmentsMapped: deptsMapped,
      departmentsWithScreeningRules: deptsWithRules,
      nameCoverageRate:
        departments.length > 0
          ? ((deptsWithName / departments.length) * 100).toFixed(1)
          : "0",
      quotaCoverageRate:
        departments.length > 0
          ? ((deptsWithQuota / departments.length) * 100).toFixed(1)
          : "0",
      mappingCoverageRate:
        departments.length > 0
          ? ((deptsMapped / departments.length) * 100).toFixed(1)
          : "0",
      screeningRuleCoverageRate:
        departments.length > 0
          ? ((deptsWithRules / departments.length) * 100).toFixed(1)
          : "0",
      schoolNameResolved: schoolName != null,
      dataSource,
      issues: rec.issues,
      qualityScore: departments.length > 0
        ? Math.round(
            ((deptsWithName + deptsWithQuota + deptsMapped) /
              (departments.length * 3)) *
              100
          )
        : 0,
    });

    for (const dept of departments) {
      const {
        code,
        name,
        nameSource,
        quota,
        gender,
        mappingStatus,
        hasMapping,
        hasGroundTruth,
        screeningRules,
      } = dept;

      const verificationStatus = classifyVerification(
        hasGroundTruth,
        hasMapping,
        quota != null,
        name != null
      );
      const importClass = classifyImport(verificationStatus, hasGroundTruth, hasMapping);

      // === Admission record ===
      admissions.push({
        recordId: `${year}|${schoolCode}|${code}|application`,
        academicYear: year,
        schoolCode,
        schoolName: schoolName ?? null,
        departmentCode: code,
        departmentName: name ?? null,
        departmentNameSource: nameSource ?? "none",
        departmentGroup: null,
        enrollmentQuota: quota ?? null,
        admissionChannel: "application",
        sourceId,
        sourceType: classifySource(dataSource),
        sourceUrl: `data/raw/official/${year}/apply-sieve/report/${fileName}`,
        extractionMethod: dataSource,
        contentHash: sha256,
        verificationStatus,
        verifiedAgainstGroundTruth: hasGroundTruth ?? false,
        importClass,
        importClassReason:
          importClass === "A"
            ? "ground_truth_verified"
            : importClass === "B"
            ? "mapping_quota_name_complete"
            : importClass === "C"
            ? "mapped_third_party"
            : importClass === "E"
            ? "unresolved_identity"
            : "insufficient_data",
        missingFields: [],
        pendingManual: importClass === "E" || importClass === "F" ? ["identity_verification"] : [],
        researchOnly: true,
        extractedAt: new Date().toISOString(),
      });

      // === Screening rules ===
      const deptSr = dept.screeningRules || {};
      if (deptSr.check || deptSr.multiplier || deptSr.s1 || deptSr.eq) {
        // Has some screening rule data
        if (deptSr.check) {
          deptSr.check.forEach((check: string, idx: number) => {
            allScreeningRules.push({
              ruleId: `${year}|${schoolCode}|${code}|sr_${idx}`,
              admissionRecordId: `${year}|${schoolCode}|${code}|application`,
              position: idx + 1,
              subject: null,
              requirement: check,
              multiplier: null,
              scoreMethod: null,
              status: "active",
              sourceText: dept.rawLine ?? null,
              sourceId,
              verificationLevel: hasGroundTruth ? "primary_verified" : "structural",
              notes: null,
            });
          });
        }
        if (deptSr.multiplier) {
          deptSr.multiplier.forEach((mult: string, idx: number) => {
            allScreeningRules.push({
              ruleId: `${year}|${schoolCode}|${code}|mult_${idx}`,
              admissionRecordId: `${year}|${schoolCode}|${code}|application`,
              position: idx + 1,
              subject: null,
              requirement: null,
              multiplier: parseFloat(mult) ?? null,
              scoreMethod: null,
              status: "active",
              sourceText: dept.rawLine ?? null,
              sourceId,
              verificationLevel: hasGroundTruth ? "primary_verified" : "structural",
              notes: null,
            });
          });
        }
        if (deptSr.s1) {
          allScreeningRules.push({
            ruleId: `${year}|${schoolCode}|${code}|s1`,
            admissionRecordId: `${year}|${schoolCode}|${code}|application`,
            position: 1,
            subject: deptSr.s1,
            requirement: null,
            multiplier: null,
            scoreMethod: null,
            status: "active",
            sourceText: dept.rawLine ?? null,
            sourceId,
            verificationLevel: hasGroundTruth ? "primary_verified" : "structural",
            notes: null,
          });
        }
        if (deptSr.eq) {
          allScreeningRules.push({
            ruleId: `${year}|${schoolCode}|${code}|eq`,
            admissionRecordId: `${year}|${schoolCode}|${code}|application`,
            position: 1,
            subject: null,
            requirement: deptSr.eq,
            multiplier: null,
            scoreMethod: null,
            status: "active",
            sourceText: dept.rawLine ?? null,
            sourceId,
            verificationLevel: hasGroundTruth ? "primary_verified" : "structural",
            notes: null,
          });
        }
      } else {
        // No screening rules extracted - mark as unresolved
        allScreeningRules.push({
          ruleId: `${year}|${schoolCode}|${code}|unresolved`,
          admissionRecordId: `${year}|${schoolCode}|${code}|application`,
          position: 1,
          subject: null,
          requirement: null,
          multiplier: null,
          scoreMethod: null,
          status: "unknown",
          sourceText: null,
          sourceId,
          verificationLevel: "none",
          notes: "ocr_quality_insufficient",
        });
      }

      // === Second-stage items ===
      secondStageItems.push({
        itemId: `${year}|${schoolCode}|${code}|stage2`,
        admissionRecordId: `${year}|${schoolCode}|${code}|application`,
        position: 1,
        itemType: null,
        itemName: null,
        requirement: null,
        weight: null,
        evaluationMethod: null,
        scoringCriteria: null,
        requiredDocuments: null,
        sourceText: null,
        sourceId,
        verificationLevel: "none",
        notes: "second_stage_not_in_photo",
      });

      // === Department identity ===
      departmentIdentity.push({
        stableId: `${schoolCode}|${code}`,
        schoolCode,
        departmentCode: code,
        departmentName: name ?? null,
        departmentNameSource: nameSource ?? "none",
        normalizedName: null,
        years: [year],
        mappingStatus: mappingStatus ?? "unresolved",
        mappingBasis: [],
        recordCount: 1,
        crossYearConfirmed: mappingStatus === "confirmed",
        sourceId,
        humanConfirmed: false,
        conflictStatus: hasMapping ? "none" : "unresolved",
      });

      // === Conflicts ===
      if (!hasMapping) {
        conflicts.push({
          conflictId: `conf-${year}-${schoolCode}-${code}`,
          year,
          schoolCode,
          departmentCode: code,
          departmentName: name ?? null,
          conflictType: "unresolved_identity",
          description: `Department code ${code} not found in cross-year mapping`,
          evidence: [],
          resolution: null,
          status: "pending",
          requiresManualReview: true,
        });
      }

      // === Manual review queue ===
      if (importClass === "E" || importClass === "F" || !hasMapping || quota == null) {
        manualReviewQueue.push({
          queueId: `queue-${year}-${schoolCode}-${code}`,
          year,
          schoolCode,
          schoolName: schoolName ?? null,
          departmentCode: code,
          departmentName: name ?? null,
          reviewReason:
            !hasMapping
              ? "unresolved_identity"
              : quota == null
              ? "missing_quota"
              : "insufficient_data",
          priority: hasGroundTruth ? "low" : !hasMapping ? "high" : "medium",
          sourceImage: fileName,
          sourceSha256: sha256,
          ocrText: dept.rawLine ?? null,
          suggestedValues: {
            departmentName: name ?? null,
            quota: quota ?? null,
          },
          requiredAction:
            !hasMapping ? "manual_identity_verification" : "quota_recovery",
          status: "pending",
        });
      }
    }
  }

  // Build summaries
  const admissionSummary = {
    totalRecords: admissions.length,
    byYear: {} as Record<string, number>,
    byImportClass: {
      A: admissions.filter((a) => a.importClass === "A").length,
      B: admissions.filter((a) => a.importClass === "B").length,
      C: admissions.filter((a) => a.importClass === "C").length,
      D: admissions.filter((a) => a.importClass === "D").length,
      E: admissions.filter((a) => a.importClass === "E").length,
      F: admissions.filter((a) => a.importClass === "F").length,
    },
    byVerificationStatus: {
      verified: admissions.filter((a) => a.verificationStatus === "verified").length,
      partially_verified: admissions.filter(
        (a) => a.verificationStatus === "partially_verified"
      ).length,
      unverified: admissions.filter((a) => a.verificationStatus === "unverified").length,
    },
    withQuota: admissions.filter((a) => a.enrollmentQuota != null).length,
    withName: admissions.filter((a) => a.departmentName != null).length,
    verifiedAgainstGroundTruth: admissions.filter(
      (a) => a.verifiedAgainstGroundTruth
    ).length,
  };

  for (const a of admissions) {
    const y = String(a.academicYear);
    admissionSummary.byYear[y] = (admissionSummary.byYear[y] || 0) + 1;
  }

  const screeningSummary = {
    totalRules: allScreeningRules.length,
    withCheck: allScreeningRules.filter((r) => r.requirement != null).length,
    withMultiplier: allScreeningRules.filter((r) => r.multiplier != null).length,
    withS1: allScreeningRules.filter((r) => r.subject != null).length,
    withEq: allScreeningRules.filter((r) => r.requirement === "*" || r.requirement === "--").length,
    unresolved: allScreeningRules.filter((r) => r.status === "unknown").length,
  };

  const secondStageSummary = {
    totalItems: secondStageItems.length,
    unresolved: secondStageItems.filter((i) => i.itemType == null).length,
  };

  const qualitySummary = {
    totalImages: dataQuality.length,
    totalDepartments: admissions.length,
    departmentsWithName: admissionSummary.withName,
    departmentsWithQuota: admissionSummary.withQuota,
    departmentsMapped: admissionSummary.byImportClass.A +
      admissionSummary.byImportClass.B +
      admissionSummary.byImportClass.C,
    departmentsUnmapped: admissionSummary.byImportClass.E +
      admissionSummary.byImportClass.F,
    avgQualityScore:
      dataQuality.length > 0
        ? Math.round(
            dataQuality.reduce((sum, d) => sum + d.qualityScore, 0) /
              dataQuality.length
          )
        : 0,
    imagesWithSchoolName: dataQuality.filter((d) => d.schoolNameResolved).length,
  };

  const dataset = {
    generatedAt: new Date().toISOString(),
    version: "p8.9-dataset-v1",
    source: pipelinePath,
    researchOnly: true,
    summary: {
      admissions: admissionSummary,
      screeningRules: screeningSummary,
      secondStageItems: secondStageSummary,
      dataQuality: qualitySummary,
      conflicts: conflicts.length,
      manualReviewQueue: manualReviewQueue.length,
    },
    tables: {
      historical_admissions: admissions,
      historical_screening_rules: allScreeningRules,
      historical_second_stage_items: secondStageItems,
      historical_department_identity: departmentIdentity,
      historical_source_evidence: sourceEvidence,
      historical_data_quality: dataQuality,
      historical_conflicts: conflicts,
      historical_manual_review_queue: manualReviewQueue,
    },
  };

  const jsonPath = path.join(OUT_DIR, `historical_dataset-${stamp}.json`);
  fs.writeFileSync(jsonPath, JSON.stringify(dataset, null, 2));

  // Individual table exports
  for (const [tableName, tableData] of Object.entries(dataset.tables)) {
    const tablePath = path.join(OUT_DIR, `${tableName}-${stamp}.json`);
    fs.writeFileSync(tablePath, JSON.stringify(tableData, null, 2));
  }

  // CSV export for admissions
  const csvLines = [
    "record_id,academic_year,school_code,school_name,department_code,department_name,department_name_source,enrollment_quota,admission_channel,source_id,source_type,verification_status,import_class,import_class_reason,verified_against_ground_truth,missing_fields,pending_manual,research_only,extracted_at",
  ];
  for (const a of admissions) {
    csvLines.push(
      `${a.recordId},${a.academicYear},${a.schoolCode},"${a.schoolName ?? ""}","${a.departmentCode ?? ""}","${a.departmentName ?? ""}",${a.departmentNameSource},${a.enrollmentQuota ?? ""},${a.admissionChannel},${a.sourceId},${a.sourceType},${a.verificationStatus},${a.importClass},${a.importClassReason},${a.verifiedAgainstGroundTruth},"${a.missingFields.join(";")}","${a.pendingManual.join(";")}",${a.researchOnly},${a.extractedAt}`
    );
  }
  const csvPath = path.join(OUT_DIR, `historical_admissions-${stamp}.csv`);
  fs.writeFileSync(csvPath, csvLines.join("\n"));

  console.log(`\n=== P8.9 Standardized Dataset Complete ===\n`);
  console.log(`Total admission records: ${admissionSummary.totalRecords}`);
  console.log(`By year:`, JSON.stringify(admissionSummary.byYear));
  console.log(`By import class:`, JSON.stringify(admissionSummary.byImportClass));
  console.log(`By verification:`, JSON.stringify(admissionSummary.byVerificationStatus));
  console.log(`With quota: ${admissionSummary.withQuota}`);
  console.log(`With name: ${admissionSummary.withName}`);
  console.log(`GT verified: ${admissionSummary.verifiedAgainstGroundTruth}`);
  console.log(`Screening rules: ${screeningSummary.totalRules} (unresolved: ${screeningSummary.unresolved})`);
  console.log(`Second-stage items: ${secondStageSummary.totalItems} (all unresolved)`);
  console.log(`Conflicts: ${conflicts.length}`);
  console.log(`Manual review queue: ${manualReviewQueue.length}`);
  console.log(`Avg quality score: ${qualitySummary.avgQualityScore}`);
  console.log(`\nOutput: ${jsonPath}`);
  console.log(`CSV: ${csvPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
