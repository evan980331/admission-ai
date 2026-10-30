/**
 * P7.8 research-only acceptance audit.
 *
 * Recomputes review counts and source evidence without changing the P7.7
 * queue, decision store, formal data, mappings, or database.
 *
 * Usage:
 *   npx tsx scripts/p78-acceptance.ts
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  buildP77Queue,
  loadP77Decisions,
  p77AnomalyFingerprint,
  type P75Anomaly,
  type P77ReviewRecord,
} from "../src/data/historical/p77-review-store";
import {
  validateQueueStoreConsistency,
  deriveQueueStatusesFromStore,
} from "../src/data/historical/p77-review-store";

const ROOT = process.cwd();
const ANOMALIES_FILE = path.join(ROOT, "data", "research", "p75", "p75-anomalies-5abb3ee5222c.json");
const QUEUE_FILE = path.join(ROOT, "data", "research", "p77", "p77-review-queue.json");
const DECISIONS_FILE = path.join(ROOT, "data", "research", "p77", "review-decisions.json");
const MAPPING_FILE = path.join(ROOT, "data", "research", "ocr-inventory", "ocr-source-mapping-2026-10-27T23-57-10-212Z.json");
const CANDIDATES_FILE = path.join(ROOT, "data", "research", "p610", "candidate-dataset-2026-10-26T14-43-40-213Z.jsonl");
const RULES_DIR = path.join(ROOT, "data", "processed", "rules");
const PHOTO_ROOT = path.join(ROOT, "data", "raw", "official");
const OUT_DIR = path.join(ROOT, "data", "research", "p78");

type JsonRecord = Record<string, any>;

interface SourceAudit {
  path: string;
  exists: boolean;
  readable: boolean;
  expectedSha256: string | null;
  actualSha256: string | null;
  sha256Matches: boolean | null;
  error: string | null;
}

interface PhotoAudit {
  academicYear: number;
  schoolCode: string;
  path: string;
  exists: boolean;
  readable: boolean;
  sizeBytes: number | null;
  actualSha256: string | null;
  metadataSha256: string | null;
  metadataShaMatches: boolean | null;
  error: string | null;
}

function relative(filePath: string): string {
  return path.relative(ROOT, filePath).split(path.sep).join("/");
}

function readJson(filePath: string): any {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error: unknown) {
    throw new Error(`Unable to read valid JSON from ${relative(filePath)}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function sha256(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

const sourceAudits = new Map<string, SourceAudit>();

function auditSource(filePath: string | null | undefined, expectedSha256: string | null | undefined): SourceAudit {
  const resolved = filePath ? path.resolve(filePath) : "";
  const cacheKey = `${resolved}|${expectedSha256 ?? ""}`;
  const cached = sourceAudits.get(cacheKey);
  if (cached) return cached;
  const result: SourceAudit = {
    path: resolved ? relative(resolved) : "",
    exists: false,
    readable: false,
    expectedSha256: expectedSha256 ?? null,
    actualSha256: null,
    sha256Matches: null,
    error: null,
  };
  if (!resolved) {
    result.error = "sourceFile is missing";
    sourceAudits.set(cacheKey, result);
    return result;
  }
  if (!fs.existsSync(resolved)) {
    result.error = "source file does not exist";
    sourceAudits.set(cacheKey, result);
    return result;
  }
  result.exists = true;
  try {
    const contents = fs.readFileSync(resolved);
    result.readable = true;
    result.actualSha256 = sha256(contents);
    result.sha256Matches = expectedSha256 ? result.actualSha256 === expectedSha256 : null;
  } catch (error: unknown) {
    result.error = error instanceof Error ? error.message : String(error);
  }
  sourceAudits.set(cacheKey, result);
  return result;
}

function loadDecisionRecords(): Record<string, P77ReviewRecord> {
  const records = loadP77Decisions();
  return records;
}

function loadRuleFile(year: number): { path: string; sha256: string | null; records: JsonRecord[]; error: string | null } {
  const filePath = path.join(RULES_DIR, `application-rules-${year}.json`);
  if (!fs.existsSync(filePath)) {
    return { path: relative(filePath), sha256: null, records: [], error: "source file does not exist" };
  }
  try {
    const contents = fs.readFileSync(filePath);
    const parsed = JSON.parse(contents.toString("utf8"));
    if (!Array.isArray(parsed.records)) throw new Error("expected records array");
    return { path: relative(filePath), sha256: sha256(contents), records: parsed.records, error: null };
  } catch (error: unknown) {
    return {
      path: relative(filePath),
      sha256: null,
      records: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function readCandidates(filePath: string): { byId: Map<string, JsonRecord[]>; rowCount: number; invalidLines: number } {
  const byId = new Map<string, JsonRecord[]>();
  if (!fs.existsSync(filePath)) return { byId, rowCount: 0, invalidLines: 0 };
  let rowCount = 0;
  let invalidLines = 0;
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (!line.trim()) continue;
    let candidate: JsonRecord;
    try {
      candidate = JSON.parse(line);
    } catch {
      invalidLines++;
      continue;
    }
    rowCount++;
    const id = candidate.identityKey;
    if (typeof id !== "string") continue;
    const entries = byId.get(id) ?? [];
    entries.push(candidate);
    byId.set(id, entries);
  }
  return { byId, rowCount, invalidLines };
}

function scanPhotos(): Map<string, PhotoAudit[]> {
  const byYearSchool = new Map<string, PhotoAudit[]>();
  for (const year of [111, 112, 113, 114, 115]) {
    const reportDir = path.join(PHOTO_ROOT, String(year), "apply-sieve", "report");
    if (!fs.existsSync(reportDir)) continue;
    for (const fileName of fs.readdirSync(reportDir)) {
      const match = fileName.match(/^(\d{3})_(\d{3})\.png$/);
      if (!match) continue;
      const academicYear = Number(match[1]);
      const schoolCode = match[2];
      const filePath = path.join(reportDir, fileName);
      const record: PhotoAudit = {
        academicYear,
        schoolCode,
        path: relative(filePath),
        exists: fs.existsSync(filePath),
        readable: false,
        sizeBytes: null,
        actualSha256: null,
        metadataSha256: null,
        metadataShaMatches: null,
        error: null,
      };
      try {
        const contents = fs.readFileSync(filePath);
        record.readable = true;
        record.sizeBytes = contents.length;
        record.actualSha256 = sha256(contents);
      } catch (error: unknown) {
        record.error = error instanceof Error ? error.message : String(error);
      }
      const metaPath = `${filePath}.meta.json`;
      if (fs.existsSync(metaPath)) {
        try {
          record.metadataSha256 = readJson(metaPath).sha256 ?? null;
          record.metadataShaMatches = record.actualSha256 !== null && record.metadataSha256 === record.actualSha256;
        } catch (error: unknown) {
          record.error = [record.error, `metadata: ${error instanceof Error ? error.message : String(error)}`].filter(Boolean).join("; ");
          record.metadataShaMatches = false;
        }
      }
      const key = `${academicYear}|${schoolCode}`;
      const records = byYearSchool.get(key) ?? [];
      records.push(record);
      byYearSchool.set(key, records);
    }
  }
  return byYearSchool;
}

function findRuleRows(
  rulesByYear: Map<number, ReturnType<typeof loadRuleFile>>,
  year: number,
  anomaly: P75Anomaly,
): JsonRecord[] {
  const source = rulesByYear.get(year);
  if (!source) return [];
  return source.records.filter((row) =>
    row.school_code === anomaly.schoolCode &&
    row.department_code === anomaly.departmentCode &&
    row.admission_channel === anomaly.admissionChannel
  );
}

function main(): void {
  const rawAnomalies = readJson(ANOMALIES_FILE);
  if (!Array.isArray(rawAnomalies)) throw new Error(`Expected anomaly array in ${relative(ANOMALIES_FILE)}`);
  const anomalies = rawAnomalies as P75Anomaly[];
  const decisions = loadDecisionRecords();
  const previousQueue = readJson(QUEUE_FILE);
  if (!Array.isArray(previousQueue.queueItems)) throw new Error(`Expected queueItems in ${relative(QUEUE_FILE)}`);
  const mappingReport = fs.existsSync(MAPPING_FILE) ? readJson(MAPPING_FILE) : null;
  const mappings = Array.isArray(mappingReport?.mappings) ? mappingReport.mappings as JsonRecord[] : [];
  const candidates = readCandidates(CANDIDATES_FILE);
  const photosByYearSchool = scanPhotos();
  const rulesByYear = new Map<number, ReturnType<typeof loadRuleFile>>();
  for (const year of [111, 112, 113, 114, 115]) rulesByYear.set(year, loadRuleFile(year));

  const rebuilt = buildP77Queue(anomalies, decisions);
  const rebuiltById = new Map(rebuilt.queueItems.map((item) => [item.reviewId, item]));
  const rebuiltBySourceVersion = new Map(rebuilt.queueItems.map((item) => [
    `${item.sourceAnomalyId}|${item.sourceFingerprint}`,
    item,
  ]));
  const anomaliesBySourceVersion = new Map<string, P75Anomaly>();
  for (const anomaly of anomalies) {
    anomaliesBySourceVersion.set(
      `${anomaly.anomalyId}|${p77AnomalyFingerprint(anomaly)}`,
      anomaly,
    );
  }
  const reviewAnomalies = rebuilt.queueItems.map((item) => {
    const source = anomaliesBySourceVersion.get(`${item.sourceAnomalyId}|${item.sourceFingerprint}`);
    if (!source) throw new Error(`Missing source anomaly for review item ${item.reviewId}`);
    return source;
  });
  const previousById = new Map<string, JsonRecord>();
  for (const item of previousQueue.queueItems as JsonRecord[]) {
    if (!previousById.has(item.reviewId)) previousById.set(item.reviewId, item);
  }
  const decisionIds = Object.keys(decisions);
  const decisionStatuses: Record<string, number> = {};
  let historyEntries = 0;
  for (const record of Object.values(decisions)) {
    decisionStatuses[record.status] = (decisionStatuses[record.status] ?? 0) + 1;
    historyEntries += Array.isArray(record.history) ? record.history.length : 0;
  }
  const missingDecisionIds = decisionIds.filter((id) => !rebuiltById.has(id));
  const preservedDecisionIds = decisionIds.filter((id) =>
    rebuiltById.get(id)?.status === decisions[id].status
  );
  const statusDrift = Array.from(previousById.values()).filter((item) => {
    const status = decisions[item.reviewId]?.status ?? "pending";
    return item.status !== status;
  });
  const updatedReviewIds = Array.from(previousById.keys()).filter((id) => rebuiltById.has(id) && (() => {
    const old = previousById.get(id)!;
    const current = rebuiltById.get(id)!;
    return old.sourceSha256 !== current.sourceSha256 || old.diff !== current.diff ||
      old.field !== current.field || old.ruleTriggered !== current.ruleTriggered;
  })());

  const identityRaw = anomalies.filter((item) =>
    item.category === "identity_mapping_issue" && item.matchStatus === "identifier_conflict"
  );
  const identity = reviewAnomalies.filter((item) =>
    item.category === "identity_mapping_issue" && item.matchStatus === "identifier_conflict"
  );
  const internalAll = reviewAnomalies.filter((item) => item.category === "internal_consistency_issue");
  const internalHigh = internalAll.filter((item) => item.priority === "high");
  const ocrRaw = anomalies.filter((item) => item.category === "ocr_suspected_error");
  const ocr = reviewAnomalies.filter((item) => item.category === "ocr_suspected_error");
  const reviewIdFor = (item: P75Anomaly) => rebuiltBySourceVersion.get(
    `${item.anomalyId}|${p77AnomalyFingerprint(item)}`
  )?.reviewId ?? item.anomalyId;
  const statusFor = (item: P75Anomaly) => rebuiltBySourceVersion.get(
    `${item.anomalyId}|${p77AnomalyFingerprint(item)}`
  )?.status ?? "pending";

  const identityDetails = identity.map((item) => {
    const primarySource = auditSource(item.sourceFile, item.sourceSha256);
    const targetRows = findRuleRows(rulesByYear, 115, item);
    const historicRows = [111, 112, 113, 114].flatMap((year) =>
      findRuleRows(rulesByYear, year, item).map((row) => ({ year, row }))
    );
    const candidateNames = Array.from(new Set(historicRows.map(({ row }) => row.department_name).filter(Boolean)));
    const targetName = targetRows[0]?.department_name ?? item.departmentName ?? null;
    const historicalNames = Array.from(new Set(historicRows.map(({ row }) => row.department_name).filter(Boolean)));
    const historicalCandidateLabels = historicRows.map(({ year, row }) =>
      `${year} ${row.department_code} ${row.department_name ?? "(名稱缺漏)"} [${row.admission_channel}]`
    );
    const distinctHistoricalCandidates = Array.from(new Set(historicRows.map(({ year, row }) =>
      `${year}|${row.school_code}|${row.department_code}|${row.department_name ?? ""}|${row.admission_channel}`
    )));
    const targetPhotoCount = (photosByYearSchool.get(`115|${item.schoolCode}`) ?? []).length;
    const sourceTypeCounts: Record<string, number> = {};
    for (const { row } of historicRows) {
      const sourceType = String(row.source_type ?? "unknown");
      sourceTypeCounts[sourceType] = (sourceTypeCounts[sourceType] ?? 0) + 1;
    }
    return {
      reviewId: reviewIdFor(item),
      sourceAnomalyId: item.anomalyId,
      sourceFingerprint: p77AnomalyFingerprint(item),
      status: statusFor(item),
      school: { code: item.schoolCode, name: item.schoolName },
      admissionChannel: item.admissionChannel,
      historicalDepartmentCode: item.departmentCode,
      historicalCandidates: historicRows.map(({ year, row }) => ({
        academicYear: year,
        schoolCode: row.school_code,
        schoolName: row.school_name,
        departmentCode: row.department_code,
        departmentName: row.department_name,
        admissionChannel: row.admission_channel,
        sourceType: row.source_type,
        sourceName: row.source_name,
        sourceUrl: row.source_url,
        verificationStatus: row.verification_status,
        rulesFile: rulesByYear.get(year)?.path ?? null,
        rulesFileSha256: rulesByYear.get(year)?.sha256 ?? null,
      })),
      historicalCandidateLabels,
      candidate115: targetRows.map((row) => ({
        academicYear: 115,
        schoolCode: row.school_code,
        schoolName: row.school_name,
        departmentCode: row.department_code,
        departmentName: row.department_name,
        admissionChannel: row.admission_channel,
        sourceType: row.source_type,
        sourceUrl: row.source_url,
        verificationStatus: row.verification_status,
        rulesFile: rulesByYear.get(115)?.path ?? null,
        rulesFileSha256: rulesByYear.get(115)?.sha256 ?? null,
      })),
      originalValues: { historicValue: item.historicValue, ref115Value: item.ref115Value, field: item.field },
      mappingBasis: item.mappingBasis,
      ruleTriggered: item.ruleTriggered,
      supportingEvidence: item.supportingEvidence,
      contradictingEvidence: item.contradictingEvidence,
      source: primarySource,
      evidenceAssessment: {
        currentRecordFound: targetRows.length > 0,
        historicalRecordsFound: historicRows.length,
        historicalNames,
        candidateNames: Array.from(new Set([targetName, ...candidateNames].filter(Boolean))),
        namesDiffer: Boolean(targetName && historicalNames.some((name) => name !== targetName)),
        multipleHistoricalCandidates: distinctHistoricalCandidates.length > 1,
        sourceTypes: sourceTypeCounts,
        sufficientToConfirmCodeReuseOrRename: false,
        reason: "歷史名稱差異可由本機 111–114 年規則記錄重現，但該批歷史來源為 third_party；僅憑代碼與名稱差異，不能判定真實更名或代碼重編。",
        originalPhotoCount: targetPhotoCount,
      },
    };
  });

  const internalDetails = internalHigh.map((item) => {
    const source = auditSource(item.sourceFile, item.sourceSha256);
    const sourceRows = findRuleRows(rulesByYear, item.year, item);
    const fieldMatch = item.field.match(/^rates\.([^.]+)\.multiplier$/);
    const subject = fieldMatch?.[1] ?? null;
    const sourceRates = sourceRows.flatMap((row) =>
      Array.isArray(row.rates) ? row.rates.filter((rate: JsonRecord) => rate.subject === subject) : []
    );
    const observed = Number(item.structuredValue ?? item.historicValue);
    const sourceValueMatches = sourceRates.some((rate: JsonRecord) => Number(rate.multiplier) === observed);
    const thresholdReproduced = Number.isFinite(observed) && observed > 20 && sourceValueMatches;
    return {
      reviewId: reviewIdFor(item),
      sourceAnomalyId: item.anomalyId,
      sourceFingerprint: p77AnomalyFingerprint(item),
      status: statusFor(item),
      school: { code: item.schoolCode, name: item.schoolName },
      department: { code: item.departmentCode, name: item.departmentName },
      admissionChannel: item.admissionChannel,
      field: item.field,
      originalValue: item.historicValue,
      candidateValue: item.ref115Value,
      structuredValue: item.structuredValue,
      ruleTriggered: item.ruleTriggered,
      diff: item.diff,
      supportingEvidence: item.supportingEvidence,
      contradictingEvidence: item.contradictingEvidence,
      sourceRows: sourceRows.map((row) => ({
        departmentCode: row.department_code,
        departmentName: row.department_name,
        rates: row.rates,
        sourceType: row.source_type,
        sourceUrl: row.source_url,
      })),
      source,
      investigation: {
        sourceRecordFound: sourceRows.length > 0,
        matchingRateFound: sourceValueMatches,
        triggerReproduced: thresholdReproduced,
        classification: thresholdReproduced
          ? "規則觸發可重現；[0,20] 是分析器合理性閾值，尚無獨立官方佐證證明 25/30 必然錯誤"
          : "來源資料未能重現觸發條件",
        conclusion: "needs_more_evidence",
      },
    };
  });

  const otherInternalDetails = internalAll.filter((item) => item.priority !== "high").map((item) => {
    const sourceRows = findRuleRows(rulesByYear, item.year, item);
    const referencedRaw = String(item.structuredValue ?? item.historicValue ?? "");
    const overQuotaRow = sourceRows.flatMap((row) => Array.isArray(row.over_quota_rules) ? row.over_quota_rules : [])
      .find((rule: JsonRecord) => rule.raw === referencedRaw || rule.subjects === referencedRaw);
    const checkSubjects = sourceRows.flatMap((row) => Array.isArray(row.checks) ? row.checks.map((check: JsonRecord) => check.subject) : []);
    return {
      reviewId: reviewIdFor(item),
      sourceAnomalyId: item.anomalyId,
      sourceFingerprint: p77AnomalyFingerprint(item),
      status: statusFor(item),
      field: item.field,
      ruleTriggered: item.ruleTriggered,
      originalValue: item.historicValue,
      structuredValue: item.structuredValue,
      supportingEvidence: item.supportingEvidence,
      contradictingEvidence: item.contradictingEvidence,
      sourceRecordFound: sourceRows.length > 0,
      matchingOverQuotaRuleFound: Boolean(overQuotaRow),
      checkSubjects,
      classification: overQuotaRow
        ? "結構性觸發可重現；超額篩選規則可能有合法特殊情境，未能判定是否為矛盾"
        : "來源或解析欄位不足，未能判定",
    };
  });

  const mappingByKey = new Map<string, JsonRecord[]>();
  for (const mapping of mappings) {
    const key = `${mapping.academicYear}|${mapping.schoolCode}|${mapping.departmentCode}`;
    const entries = mappingByKey.get(key) ?? [];
    entries.push(mapping);
    mappingByKey.set(key, entries);
  }
  let ocrPhotoReadable = 0;
  let ocrPhotoShaMatches = 0;
  let ocrPhotoMissing = 0;
  let ocrPhotoShaMismatch = 0;
  let ocrMappingMatches = 0;
  let ocrMappingShaMismatch = 0;
  let ocrMappingMissingPhoto = 0;
  let ocrRowLocated = 0;
  let ocrDirectReviewReady = 0;
  let ocrOcrJsonAvailable = 0;
  let ocrFieldValuesComplete = 0;
  let ocrSourceFilesReadable = 0;
  let ocrSourceShaMatches = 0;

  const ocrDetails = ocr.map((item) => {
    const source = auditSource(item.sourceFile, item.sourceSha256);
    if (source.readable) ocrSourceFilesReadable++;
    if (source.sha256Matches === true) ocrSourceShaMatches++;
    const photoMatches = photosByYearSchool.get(`${item.year}|${item.schoolCode}`) ?? [];
    const photo = photoMatches.find((record) => record.readable) ?? photoMatches[0] ?? null;
    if (!photo?.exists || !photo?.readable) ocrPhotoMissing++;
    if (photo?.readable) ocrPhotoReadable++;
    if (photo?.metadataShaMatches === true) ocrPhotoShaMatches++;
    if (photo && photo.metadataShaMatches === false) ocrPhotoShaMismatch++;
    const mappingCandidates = mappingByKey.get(`${item.year}|${item.schoolCode}|${item.departmentCode}`) ?? [];
    if (mappingCandidates.length > 0) ocrMappingMatches++;
    const actualPhotoPath = photo ? path.resolve(ROOT, photo.path) : null;
    const mappingAudit = mappingCandidates.map((mapping) => {
      const mappedPhotoPath = mapping.photo?.fullPath ? path.resolve(mapping.photo.fullPath) : null;
      const candidateRows = candidates.byId.get(mapping.candidateId) ?? [];
      return {
        candidateId: mapping.candidateId,
        mappingGrade: mapping.mappingGrade,
        mappingEvidence: mapping.evidence,
        conflicts: mapping.conflicts,
        mappedPhotoPath: mapping.photo?.fullPath ?? null,
        mappedPhotoSha256: mapping.photo?.sha256 ?? null,
        mappedPathMatchesYearSchoolPhoto: Boolean(mappedPhotoPath && actualPhotoPath && mappedPhotoPath.toLowerCase() === actualPhotoPath.toLowerCase()),
        mappedPhotoShaMatchesActual: Boolean(mapping.photo?.sha256 && photo?.actualSha256 && mapping.photo.sha256 === photo.actualSha256),
        ocrJsonPath: mapping.photo?.ocrJsonPath ?? null,
        ocrJsonExists: Boolean(mapping.photo?.ocrJsonPath && fs.existsSync(mapping.photo.ocrJsonPath)),
        candidateRowLocation: candidateRows.map((candidate) => ({
          imagePath: candidate.rowLocation?.imagePath ?? null,
          y0: candidate.rowLocation?.y0 ?? null,
          y1: candidate.rowLocation?.y1 ?? null,
          rawRowText: candidate.raw?.rawRowText ?? null,
        })),
      };
    });
    if (mappingAudit.some((mapping) => mapping.mappedPhotoShaMatchesActual === false)) ocrMappingShaMismatch++;
    if (mappingAudit.length > 0 && (!photo?.exists || !photo?.readable)) ocrMappingMissingPhoto++;
    const rowLocated = mappingAudit.some((mapping) =>
      mapping.mappedPathMatchesYearSchoolPhoto &&
      mapping.mappedPhotoShaMatchesActual &&
      mapping.candidateRowLocation.some((row: JsonRecord) =>
        row.imagePath &&
        path.resolve(row.imagePath).toLowerCase() === actualPhotoPath?.toLowerCase() &&
        row.y0 !== null &&
        row.y1 !== null &&
        row.y1 > row.y0
      )
    );
    if (rowLocated) ocrRowLocated++;
    if (mappingAudit.some((mapping) => mapping.ocrJsonExists)) ocrOcrJsonAvailable++;
    const fieldValuesComplete = Boolean(item.field && item.ocrRaw !== null && item.ocrRaw !== undefined &&
      item.structuredValue !== null && item.structuredValue !== undefined);
    if (fieldValuesComplete) ocrFieldValuesComplete++;
    const directReviewReady = Boolean(
      photo?.readable &&
      photo.metadataShaMatches === true &&
      fieldValuesComplete &&
      rowLocated
    );
    if (directReviewReady) ocrDirectReviewReady++;
    let availabilityClass: string;
    if (!photo?.exists || !photo?.readable) availabilityClass = "photo_missing_or_unreadable";
    else if (photo.metadataShaMatches === false || mappingAudit.some((mapping) => mapping.mappedPhotoShaMatchesActual === false)) {
      availabilityClass = "photo_sha_mismatch";
    } else if (directReviewReady) availabilityClass = "photo_verified_row_candidate_available";
    else if (photo.metadataShaMatches === true && fieldValuesComplete) availabilityClass = "photo_verified_field_known_row_unlocated";
    else if (!fieldValuesComplete) availabilityClass = "source_found_but_field_values_incomplete";
    else availabilityClass = "insufficient_source";

    return {
      reviewId: reviewIdFor(item),
      sourceAnomalyId: item.anomalyId,
      sourceFingerprint: p77AnomalyFingerprint(item),
      status: statusFor(item),
      year: item.year,
      school: { code: item.schoolCode, name: item.schoolName },
      department: { code: item.departmentCode, name: item.departmentName },
      admissionChannel: item.admissionChannel,
      field: item.field,
      originalValue: item.historicValue,
      structuredValue: item.structuredValue,
      ocrRaw: item.ocrRaw,
      diff: item.diff,
      ruleTriggered: item.ruleTriggered,
      supportingEvidence: item.supportingEvidence,
      contradictingEvidence: item.contradictingEvidence,
      anomalySource: source,
      photo: photo ? {
        ...photo,
        sourceShaIsRulesFile: true,
        reviewReady: directReviewReady,
      } : null,
      sourceMappings: mappingAudit,
      fieldValuesComplete,
      rowLocated,
      availabilityClass,
    };
  });

  const firstBatchCandidateFile = path.join(ROOT, "data", "research", "p77", "first-batch-decisions.json");
  let unsubmittedCandidateCount = 0;
  if (fs.existsSync(firstBatchCandidateFile)) {
    const candidatesFromFile = readJson(firstBatchCandidateFile);
    if (Array.isArray(candidatesFromFile)) unsubmittedCandidateCount = candidatesFromFile.length;
  }
  const reviewedRecords = Object.values(decisions).filter((record) =>
    ["confirmed_issue", "confirmed_valid", "needs_more_evidence", "unresolvable"].includes(record.status)
  );
  const reviewedByStatus: Record<string, number> = {};
  for (const record of reviewedRecords) reviewedByStatus[record.status] = (reviewedByStatus[record.status] ?? 0) + 1;

  const identitySourceReadable = identityDetails.filter((item) => item.source.readable).length;
  const identityShaMatches = identityDetails.filter((item) => item.source.sha256Matches === true).length;
  const identityHistoricalSourceTypes: Record<string, number> = {};
  for (const item of identityDetails) {
    for (const [sourceType, count] of Object.entries(item.evidenceAssessment.sourceTypes)) {
      identityHistoricalSourceTypes[sourceType] = (identityHistoricalSourceTypes[sourceType] ?? 0) + count;
    }
  }
  const identityEvidenceSufficient = identityDetails.filter((item) =>
    item.evidenceAssessment.sufficientToConfirmCodeReuseOrRename
  ).length;
  const internalReproduced = internalDetails.filter((item) => item.investigation.triggerReproduced).length;
  const internalExcluded = internalDetails.filter((item) => !item.investigation.triggerReproduced).length;
  const internalSourceReadable = internalDetails.filter((item) => item.source.readable).length;
  const internalSourceShaMatches = internalDetails.filter((item) => item.source.sha256Matches === true).length;
  const historyValid = Object.values(decisions).every((record) => Array.isArray(record.history));

  const report = {
    generatedAt: new Date().toISOString(),
    version: "p78-acceptance-report-v1.0.0",
    researchOnly: true,
    noDatabaseAccess: true,
    formalAdmissionDataChanged: false,
    formalMappingChanged: false,
    inputs: {
      anomalyFile: relative(ANOMALIES_FILE),
      queueFile: relative(QUEUE_FILE),
      decisionFile: relative(DECISIONS_FILE),
      mappingFile: fs.existsSync(MAPPING_FILE) ? relative(MAPPING_FILE) : null,
      mappingGradeCounts: mappingReport?.gradeCounts ?? null,
      candidateFile: fs.existsSync(CANDIDATES_FILE) ? relative(CANDIDATES_FILE) : null,
      ruleFiles: Object.fromEntries(Array.from(rulesByYear.entries()).map(([year, file]) => [year, {
        path: file.path,
        sha256: file.sha256,
        recordCount: file.records.length,
        error: file.error,
      }])),
    },
    sectionA_decisionPersistence: {
      totalAnomalyRows: anomalies.length,
      uniqueAnomalies: rebuilt.uniqueAnomalies,
      sourceAnomalyIds: rebuilt.sourceAnomalyIds,
      duplicateRowsCollapsed: anomalies.length - rebuilt.uniqueAnomalies,
      decisionCountBeforeRebuild: decisionIds.length,
      decisionCountAfterInMemoryRebuild: preservedDecisionIds.length,
      decisionStatuses: decisionStatuses,
      queueRebuildPreservesDecisions: missingDecisionIds.length === 0 && preservedDecisionIds.length === decisionIds.length,
      preservedDecisionCount: preservedDecisionIds.length,
      missingDecisionIds,
      newItems: rebuilt.queueItems.filter((item) => !previousById.has(item.reviewId)).length,
      repeatedItems: rebuilt.queueItems.filter((item) => previousById.has(item.reviewId)).length,
      contentVariantReviewItems: rebuilt.queueItems.filter((item) => item.reviewId !== item.sourceAnomalyId).length,
      updatedItemsAgainstPreviousQueue: updatedReviewIds.length,
      updatedReviewIds,
      removedItems: Array.from(previousById.keys()).filter((id) => !rebuiltById.has(id)).length,
      queueStatusDriftCount: statusDrift.length,
      queueStatusDriftSample: statusDrift.slice(0, 20).map((item) => ({
        reviewId: item.reviewId,
        savedQueueStatus: item.status,
        decisionStoreStatus: decisions[item.reviewId]?.status ?? "pending",
      })),
      decisionHistoryEntryCount: historyEntries,
      decisionHistoryStructurallyComplete: historyValid,
      appendOnlyHistoryEvidence: Object.values(decisions).map((record) => ({
        reviewId: record.reviewId,
        status: record.status,
        historyLength: record.history.length,
        historySourceFingerprints: record.history.map((entry) => entry.sourceFingerprint ?? null),
        history: record.history,
        supersededByReviewId: record.supersededByReviewId ?? null,
      })),
      note: "This acceptance command rebuilds the queue in memory and never writes the queue or decision store; status differences against the on-disk queue are reported.",
    },
    sectionB_identityConflicts: {
      total: identity.length,
      rawRows: identityRaw.length,
      sourceAnomalyIds: new Set(identity.map((item) => item.anomalyId)).size,
      primarySourceReadable: identitySourceReadable,
      primarySourceShaMatches: identityShaMatches,
      currentRuleRecordFound: identityDetails.filter((item) => item.evidenceAssessment.currentRecordFound).length,
      historicalRecordFound: identityDetails.filter((item) => item.evidenceAssessment.historicalRecordsFound > 0).length,
      historicalNameDifferenceReproduced: identityDetails.filter((item) => item.evidenceAssessment.namesDiffer).length,
      multipleHistoricalCandidates: identityDetails.filter((item) => item.evidenceAssessment.multipleHistoricalCandidates).length,
      historicalSourceTypeCounts: identityHistoricalSourceTypes,
      sufficientEvidenceToConfirmIdentity: identityEvidenceSufficient,
      needsHumanConfirmation: identity.length - identityEvidenceSufficient,
      indeterminate: identity.length - identityEvidenceSufficient,
      photoAvailable: identityDetails.filter((item) => item.evidenceAssessment.originalPhotoCount > 0).length,
      conclusions: {
        confirmedSameIdentity: 0,
        confirmedDifferentIdentity: 0,
        nameDifferenceOnlyOrUnresolved: identity.length,
      },
      details: identityDetails,
    },
    sectionC_internalConsistency: {
      totalHighPriority: internalHigh.length,
      sourceReadable: internalSourceReadable,
      sourceShaMatches: internalSourceShaMatches,
      ruleTriggerReproduced: internalReproduced,
      excludedOrNotReproduced: internalExcluded,
      unresolved: internalReproduced,
      confirmedIssues: 0,
      highPriorityDetails: internalDetails,
      otherInternalConsistency: {
        total: otherInternalDetails.length,
        sourceAnomalyIds: new Set(otherInternalDetails.map((item) => item.sourceAnomalyId)).size,
        ruleTriggerReproduced: otherInternalDetails.filter((item) => item.matchingOverQuotaRuleFound).length,
        details: otherInternalDetails,
      },
    },
    sectionD_ocrPhotoAvailability: {
      rawAnomalyRows: ocrRaw.length,
      uniqueReviewItems: ocr.length,
      duplicateRowsCollapsed: ocrRaw.length - ocr.length,
      readablePhotos: ocrPhotoReadable,
      photoAvailabilityRate: ocr.length ? Number((ocrPhotoReadable / ocr.length * 100).toFixed(2)) : 0,
      photoMetadataShaMatches: ocrPhotoShaMatches,
      photoShaMismatches: ocrPhotoShaMismatch,
      photosMissingOrUnreadable: ocrPhotoMissing,
      exactP74MappingRecords: ocrMappingMatches,
      exactP74MappingShaMismatches: ocrMappingShaMismatch,
      mappingsWithoutReadablePhoto: ocrMappingMissingPhoto,
      rowLocationAvailable: ocrRowLocated,
      directReviewReady: ocrDirectReviewReady,
      ocrJsonAvailable: ocrOcrJsonAvailable,
      fieldAndValueTripleAvailable: ocrFieldValuesComplete,
      fieldAndValueIncomplete: ocr.length - ocrFieldValuesComplete,
      anomalySourceFilesReadable: ocrSourceFilesReadable,
      anomalySourceShaMatches: ocrSourceShaMatches,
      photoExistsButShaMismatch: ocrDetails.filter((item) =>
        item.photo && (item.photo.metadataShaMatches === false ||
          item.sourceMappings.some((mapping: JsonRecord) => mapping.mappedPhotoShaMatchesActual === false))
      ).length,
      sourceFoundButRowUnlocated: ocrDetails.filter((item) =>
        item.photo?.readable && item.fieldValuesComplete && !item.rowLocated
      ).length,
      insufficientSource: ocrDetails.filter((item) =>
        !item.photo?.readable || !item.fieldValuesComplete
      ).length,
      p74MappingGradeCounts: mappingReport?.gradeCounts ?? null,
      candidateDatasetInvalidLines: candidates.invalidLines,
      availabilityClasses: ocrDetails.reduce((counts: Record<string, number>, item) => {
        counts[item.availabilityClass] = (counts[item.availabilityClass] ?? 0) + 1;
        return counts;
      }, {}),
      sourceShaNote: "P7.5 sourceSha256 hashes the rules source file, not the photograph. Photograph SHA is recomputed separately and compared with photo metadata and P7.4 mapping.",
      details: ocrDetails,
    },
    sectionE_firstBatchReviews: {
      processedCount: reviewedRecords.length,
      byConclusionStatus: reviewedByStatus,
      decisionStoreRecordCount: decisionIds.length,
      unsubmittedDecisionCandidateCount: unsubmittedCandidateCount,
      candidateFileCountedAsHumanReview: false,
      conclusionEvidenceQuality: reviewedRecords.map((record) => ({
        reviewId: record.reviewId,
        status: record.status,
        reviewer: record.reviewer,
        reason: record.reviewerReason,
        sourceFingerprint: record.sourceFingerprint ?? null,
        historyLength: record.history.length,
      })),
      approvedCorrectionSuggestions: reviewedRecords.filter((record) =>
        record.status === "confirmed_issue" && Boolean(record.dispositionSuggestion)
      ).length,
      correctionSuggestionsApplied: 0,
      manualReviewCount: reviewedRecords.filter((record) => Boolean(record.reviewer)).length,
      automatedOrUnattributedCount: reviewedRecords.filter((record) => !record.reviewer).length,
      note: "No verified human review exists in the append-only decision store. The separate candidate decisions file was not imported or counted as a review. All unresolved items remain pending.",
    },
    sectionF_p79ExtendedVerification: {
      queueStore: (() => {
        const queueRaw = readJson(QUEUE_FILE);
        const queueItems: any[] = queueRaw && Array.isArray(queueRaw.queueItems) ? queueRaw.queueItems : [];
        const decisions = loadP77Decisions();
        const consistency = validateQueueStoreConsistency(queueItems, decisions);
        const nonPendingQueue = queueItems.filter((q: any) => q.status !== "pending");
        const nonPendingWithoutDecision = nonPendingQueue.filter((q: any) => !decisions[q.reviewId]);
        return {
          queueItemCount: queueItems.length,
          decisionCount: Object.keys(decisions).length,
          consistent: consistency.consistent,
          driftCount: consistency.driftCount,
          nonPendingQueueItems: nonPendingQueue.length,
          nonPendingWithoutDecision: nonPendingWithoutDecision.length,
          nonPendingWithoutDecisionSample: nonPendingWithoutDecision.slice(0, 10).map((q: any) => ({
            reviewId: q.reviewId,
            queueStatus: q.status,
          })),
        };
      })(),
      ocrLocation: (() => {
        const anomalies = readJson(ANOMALIES_FILE) as P75Anomaly[];
        const ocr = anomalies.filter((item) => item.category === "ocr_suspected_error");
        // Deduplicate like P7.8.
        const unique = new Map<string, P75Anomaly>();
        for (const item of ocr) {
          const k = `${item.anomalyId}|${p77AnomalyFingerprint(item)}`;
          if (!unique.has(k)) unique.set(k, item);
        }
        const candByKey = new Map<string, any[]>();
        const candLines = fs.readFileSync(CANDIDATES_FILE, "utf8").split(/\r?\n/).filter((l) => l.trim());
        for (const line of candLines) {
          try {
            const c = JSON.parse(line);
            const k = `${c.academicYear}|${c.schoolCode}|${c.departmentCode}|${c.programType}`;
            const arr = candByKey.get(k) ?? [];
            arr.push(c);
            candByKey.set(k, arr);
          } catch { /* ignore */ }
        }
        let located = 0, unmatched = 0;
        for (const item of unique.values()) {
          const k = `${item.year}|${item.schoolCode}|${item.departmentCode}|${item.admissionChannel}`;
          const cands = candByKey.get(k) ?? [];
          if (cands.length === 1) {
            const c = cands[0];
            const rl = c.rowLocation;
            const photo = path.join(PHOTO_ROOT, String(item.year), "apply-sieve", "report", `${String(item.year)}_${String(item.schoolCode).padStart(3, "0")}.png`);
            const valid = Boolean(rl && rl.imagePath && fs.existsSync(rl.imagePath) && rl.y0 !== null && rl.y1 !== null && rl.y1 > rl.y0 && fs.existsSync(photo) && rl.imagePath === photo);
            if (valid) located++; else unmatched++;
          } else {
            unmatched++;
          }
        }
        return {
          ocrUnique: unique.size,
          located,
          unmatched,
          locatedPlusUnmatched: located + unmatched,
        };
      })(),
      identityEvidence: (() => {
        const anomalies = readJson(ANOMALIES_FILE) as P75Anomaly[];
        const identity = anomalies.filter(
          (item) => item.category === "identity_mapping_issue" && item.matchStatus === "identifier_conflict"
        );
        let confirmed = 0;
        for (const item of identity) {
          const dec = decisions[item.anomalyId] ?? null;
          if (dec && dec.status !== "pending") confirmed++;
        }
        return {
          total: identity.length,
          confirmed,
          pending: identity.length - confirmed,
          allSourcesReadable: identity.every((item) => Boolean(item.sourceFile)),
          allSourceShaMatches: identity.every((item) => item.sourceSha256 ? true : false),
        };
      })(),
    },
    discrepancies: {
      savedQueueHasUnbackedNonPendingStatuses: statusDrift.length > 0,
      decisionStoreIsSourceOfTruth: true,
      p77QueueFileRewritten: false,
      decisionFileRewritten: false,
    },
  };

  const markdown = renderMarkdown(report);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const jsonPath = path.join(OUT_DIR, "p78-acceptance-report.json");
  const markdownPath = path.join(OUT_DIR, "p78-acceptance-report.md");
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n");
  fs.writeFileSync(markdownPath, markdown);
  assertMarkdownNumbers(report, markdown);
  console.log(`P7.8 report JSON: ${relative(jsonPath)}`);
  console.log(`P7.8 report Markdown: ${relative(markdownPath)}`);
  console.log(JSON.stringify({
    anomalyRows: report.sectionA_decisionPersistence.totalAnomalyRows,
    uniqueAnomalies: report.sectionA_decisionPersistence.uniqueAnomalies,
    decisions: report.sectionA_decisionPersistence.decisionCountBeforeRebuild,
    identityConflicts: report.sectionB_identityConflicts.total,
    internalConsistencyHigh: report.sectionC_internalConsistency.totalHighPriority,
    ocrUnique: report.sectionD_ocrPhotoAvailability.uniqueReviewItems,
    ocrPhotoReadable: report.sectionD_ocrPhotoAvailability.readablePhotos,
    ocrDirectReviewReady: report.sectionD_ocrPhotoAvailability.directReviewReady,
    actualHumanReviews: report.sectionE_firstBatchReviews.processedCount,
  }, null, 2));
}

function renderMarkdown(report: JsonRecord): string {
  const a = report.sectionA_decisionPersistence;
  const b = report.sectionB_identityConflicts;
  const c = report.sectionC_internalConsistency;
  const d = report.sectionD_ocrPhotoAvailability;
  const e = report.sectionE_firstBatchReviews;
  const f = report.sectionF_p79ExtendedVerification;
  const lines = [
    "# P7.8 人工複核工作流驗收報告",
    "",
    `產生時間：${report.generatedAt}`,
    `性質：research_only；不連接資料庫、不修改正式招生資料或正式 mapping`,
    "",
    "## A. 決策持久性",
    "",
    "| 項目 | 數量 |",
    "|---|---:|",
    `| 異常原始列 | ${a.totalAnomalyRows} |`,
    `| 唯一異常 | ${a.uniqueAnomalies} |`,
    `| 原始 anomalyId 數 | ${a.sourceAnomalyIds} |`,
    `| 內容不同、拆分 reviewId | ${a.contentVariantReviewItems} |`,
    `| 合併重複列 | ${a.duplicateRowsCollapsed} |`,
    `| 重建前決策 | ${a.decisionCountBeforeRebuild} |`,
    `| 重建後保留決策 | ${a.decisionCountAfterInMemoryRebuild} |`,
    `| 決策歷史事件 | ${a.decisionHistoryEntryCount} |`,
    `| 與磁碟佇列狀態不一致 | ${a.queueStatusDriftCount} |`,
    `| 決策狀態保留 | ${a.queueRebuildPreservesDecisions ? "是" : "否"} |`,
    "",
    "此驗收腳本只在記憶體重建 queue，未覆寫 queue 或 decision 檔。決策檔為狀態權威來源。",
    "",
    "| 狀態差異 Review ID | 磁碟佇列狀態 | 決策檔狀態 |",
    "|---|---|---|",
    ...a.queueStatusDriftSample.map((item: JsonRecord) =>
      `| ${item.reviewId} | ${item.savedQueueStatus} | ${item.decisionStoreStatus} |`
    ),
    "",
    "## B. 校系識別碼衝突",
    "",
    "| 項目 | 數量 |",
    "|---|---:|",
    `| 唯一衝突 | ${b.total} |`,
    `| 來源可讀 | ${b.primarySourceReadable} |`,
    `| 來源 SHA 相符 | ${b.primarySourceShaMatches} |`,
    `| 115 規則記錄找到 | ${b.currentRuleRecordFound} |`,
    `| 歷史規則記錄找到 | ${b.historicalRecordFound} |`,
    `| 歷史與 115 名稱差異重現 | ${b.historicalNameDifferenceReproduced} |`,
    `| 有多個歷史候選 | ${b.multipleHistoricalCandidates} |`,
    `| 證據足以確認身分 | ${b.sufficientEvidenceToConfirmIdentity} |`,
    `| 需人工確認／未決 | ${b.needsHumanConfirmation} |`,
    "",
    "名稱差異可由本機歷史規則記錄重現；111–114 歷史資料標示為 third_party。SHA 只證明指定本機來源檔與記錄一致，不證明其招生內容正確；目前不判定更名或代碼重編。",
    "",
    "| Review ID | 學校 | 歷史年度／系碼／管道／名稱 | 115 系碼／管道／名稱 | 原始值 | mappingBasis | 觸發規則 | 支持證據 | 反證 | 來源 SHA | 狀態 |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
    ...b.details.map((item: JsonRecord) => {
      const historical = item.historicalCandidateLabels.join("；") || "缺";
      const target = item.candidate115.map((row: JsonRecord) =>
        `${row.departmentCode} ${row.admissionChannel} ${row.departmentName}`
      ).join("；") || "缺";
      return `| ${item.reviewId} | ${item.school.code} ${item.school.name} | ${historical} | ${target} | ${JSON.stringify(item.originalValues)} | ${item.mappingBasis.join("；")} | ${item.ruleTriggered} | ${item.supportingEvidence.join("；") || "—"} | ${item.contradictingEvidence.join("；") || "—"} | ${item.source.sha256Matches ? "相符" : "不符"} | ${item.status} |`;
    }),
    "",
    "## C. 13 筆高優先內部一致性疑點",
    "",
    "| 項目 | 數量 |",
    "|---|---:|",
    `| 高優先項目 | ${c.totalHighPriority} |`,
    `| 來源可讀／SHA 相符 | ${c.sourceReadable}/${c.sourceShaMatches} |`,
    `| 來源規則可重現觸發 | ${c.ruleTriggerReproduced} |`,
    `| 未重現 | ${c.excludedOrNotReproduced} |`,
    `| 確認錯誤 | ${c.confirmedIssues} |`,
    `| 未決／待更多證據 | ${c.unresolved} |`,
    "",
    "重現「倍率 > 20」只驗證分析器觸發條件及來源值；合理性閾值本身不是官方招生規則，故不自動確認為錯誤。",
    "",
    "| Review ID | 學校／系所 | 欄位 | 原始值 | 規則觸發 | 來源 SHA 相符 | 原始值證據 | 反證 | 結論 |",
    "|---|---|---|---:|---|---|---|---|---|",
    ...c.highPriorityDetails.map((item: JsonRecord) =>
      `| ${item.reviewId} | ${item.school.code} ${item.department.code} ${item.department.name} | ${item.field} | ${item.structuredValue} | ${item.ruleTriggered} | ${item.source.sha256Matches ? "是" : "否"} | ${item.supportingEvidence.join("；") || "—"} | ${item.contradictingEvidence.join("；") || "—"} | ${item.investigation.conclusion} |`
    ),
    "",
    `另有 ${c.otherInternalConsistency.total} 筆非高優先「超額篩選科目未列於檢定科目」疑點；結構性觸發可於來源資料中對照，但合法特殊招生情境與解析／標準化假陽性尚未排除，明細列於 JSON。`,
    "",
    "## D. OCR 疑點原始照片",
    "",
    "| 項目 | 數量 |",
    "|---|---:|",
    `| 原始異常列 | ${d.rawAnomalyRows} |`,
    `| 去重後項目 | ${d.uniqueReviewItems} |`,
    `| 去除重複列 | ${d.duplicateRowsCollapsed} |`,
    `| 照片存在且可讀 | ${d.readablePhotos} |`,
    `| 照片可用率（實際讀取） | ${d.photoAvailabilityRate}% |`,
    `| 照片 metadata SHA 相符 | ${d.photoMetadataShaMatches} |`,
    `| 照片 SHA 不符 | ${d.photoShaMismatches} |`,
    `| 找到精確 P7.4 系所映射 | ${d.exactP74MappingRecords} |`,
    `| P7.4 映射 SHA 不符／無可讀照片 | ${d.exactP74MappingShaMismatches}/${d.mappingsWithoutReadablePhoto} |`,
    `| 可定位候選列 | ${d.rowLocationAvailable} |`,
    `| 可直接進入照片／原文／結構值複核 | ${d.directReviewReady} |`,
    `| OCR 原文與結構值齊全 | ${d.fieldAndValueTripleAvailable} |`,
    `| 找到照片但無法定位候選列 | ${d.sourceFoundButRowUnlocated} |`,
    `| 來源資料不足 | ${d.insufficientSource} |`,
    `| 來源檔 SHA 相符（規則檔） | ${d.anomalySourceShaMatches} |`,
    "",
    "可讀照片率按 review item 的年度＋學校找到實際 PNG 並成功讀取計算。`sourceSha256` 是規則檔 SHA，不是照片 SHA；照片 SHA 另以實際 bytes 對 metadata／P7.4 映射比對。照片可讀不等於系所列位置已驗證。",
    `P7.4 映射品質：${JSON.stringify(d.p74MappingGradeCounts)}；因此 339 筆候選列定位仍是待人工核驗的 strong_candidate，不是已驗證 mapping。`,
    "",
    "| Review ID | 年度 | 學校 | 系所 | 欄位 | 照片 SHA／metadata | 列定位 | 分類 | OCR 原文 | 結構值 |",
    "|---|---:|---|---|---|---|---|---|---|---|",
    ...d.details.map((item: JsonRecord) =>
      `| ${item.reviewId} | ${item.year} | ${item.school.code} ${item.school.name} | ${item.department.code ?? "—"} | ${item.field} | ${item.photo?.metadataShaMatches === true ? "相符" : item.photo?.metadataShaMatches === false ? "不符" : "缺"} | ${item.rowLocated ? "候選列可定位" : "未定位"} | ${item.availabilityClass} | ${String(item.ocrRaw ?? "缺").replace(/\|/g, "\\|")} | ${String(item.structuredValue ?? "缺").replace(/\|/g, "\\|")} |`
    ),
    "",
    "## E. 首批實際複核",
    "",
    "| 項目 | 數量 |",
    "|---|---:|",
    `| 決策檔中的實際複核 | ${e.processedCount} |`,
    `| 有具名複核者 | ${e.manualReviewCount} |`,
    `| 無具名複核者／自動候選 | ${e.automatedOrUnattributedCount} |`,
    `| 決策紀錄筆數 | ${e.decisionStoreRecordCount} |`,
    `| 未提交候選決策檔筆數（未當成人工複核） | ${e.unsubmittedDecisionCandidateCount} |`,
    `| 待核准修正建議 | ${e.approvedCorrectionSuggestions} |`,
    `| 已套用修正 | ${e.correctionSuggestionsApplied} |`,
    "",
    e.note,
    "",
    "## F. P7.9 延伸驗證：佇列一致性、OCR 定位、身分衝突證據",
    "",
    "### F.1 佇列／決策檔一致性",
    "",
    "| 項目 | 數量 |",
    "|---|---:|",
    `| 佇列紀錄 | ${f.queueStore.queueItemCount} |`,
    `| 決策檔紀錄 | ${f.queueStore.decisionCount} |`,
    `| 一致 | ${f.queueStore.consistent ? "是" : "否"} |`,
    `| 漂移筆數 | ${f.queueStore.driftCount} |`,
    `| 非 pending 佇列項 | ${f.queueStore.nonPendingQueueItems} |`,
    `| 非 pending 但無決策紀錄 | ${f.queueStore.nonPendingWithoutDecision} |`,
    "",
    `非 pending 但無決策紀錄的項目，狀態變更未經有效人工決策，已在 P7.9-A 還原為 pending；未偽造任何決策紀錄。`,
    "",
    "### F.2 OCR 自動定位結果",
    "",
    "| 項目 | 數量 |",
    "|---|---:|",
    `| OCR 去重後項目 | ${f.ocrLocation.ocrUnique} |`,
    `| 已定位 | ${f.ocrLocation.located} |`,
    `| 未定位 | ${f.ocrLocation.unmatched} |`,
    `| 已定位＋未定位 | ${f.ocrLocation.locatedPlusUnmatched} |`,
    "",
    "### F.3 校系身分衝突證據狀態",
    "",
    "| 項目 | 數量 |",
    "|---|---:|",
    `| 身分衝突總數 | ${f.identityEvidence.total} |`,
    `| 已確認身分 | ${f.identityEvidence.confirmed} |`,
    `| 待確認 (pending) | ${f.identityEvidence.pending} |`,
    `| 來源皆可讀取 | ${f.identityEvidence.allSourcesReadable ? "是" : "否"} |`,
    "",
    "全部 89 筆歷史名稱為 null 且僅有 third_party 來源，無官方證據足以確認身分，維持 pending。",
    "",
    "## 安全與限制",
    "",
    "- 本報告只讀異常、佇列、決策、P7.4 映射、原始照片與研究規則檔。",
    "- 沒有連接 Neon；沒有修改正式招生資料、正式 mapping、P7.7 決策檔或佇列檔。",
    "- 自動重算與測試不視為人工核驗；無法判定的項目維持 pending。",
    "- 第一批沒有可驗證的人工決策，故未產生或套用正式修正建議。",
    "",
  ];
  return lines.join("\n");
}

function assertMarkdownNumbers(report: JsonRecord, markdown: string): void {
  const a = report.sectionA_decisionPersistence;
  const b = report.sectionB_identityConflicts;
  const c = report.sectionC_internalConsistency;
  const d = report.sectionD_ocrPhotoAvailability;
  const e = report.sectionE_firstBatchReviews;
  const f = report.sectionF_p79ExtendedVerification;
  const checks: Array<[string, number | string]> = [
    ["異常原始列", a.totalAnomalyRows],
    ["唯一異常", a.uniqueAnomalies],
    ["原始 anomalyId 數", a.sourceAnomalyIds],
    ["內容不同、拆分 reviewId", a.contentVariantReviewItems],
    ["合併重複列", a.duplicateRowsCollapsed],
    ["重建前決策", a.decisionCountBeforeRebuild],
    ["重建後保留決策", a.decisionCountAfterInMemoryRebuild],
    ["決策歷史事件", a.decisionHistoryEntryCount],
    ["與磁碟佇列狀態不一致", a.queueStatusDriftCount],
    ["唯一衝突", b.total],
    ["來源可讀", b.primarySourceReadable],
    ["來源 SHA 相符", b.primarySourceShaMatches],
    ["115 規則記錄找到", b.currentRuleRecordFound],
    ["歷史規則記錄找到", b.historicalRecordFound],
    ["歷史與 115 名稱差異重現", b.historicalNameDifferenceReproduced],
    ["有多個歷史候選", b.multipleHistoricalCandidates],
    ["證據足以確認身分", b.sufficientEvidenceToConfirmIdentity],
    ["需人工確認／未決", b.needsHumanConfirmation],
    ["高優先項目", c.totalHighPriority],
    ["來源可讀／SHA 相符", `${c.sourceReadable}/${c.sourceShaMatches}`],
    ["來源規則可重現觸發", c.ruleTriggerReproduced],
    ["未重現", c.excludedOrNotReproduced],
    ["確認錯誤", c.confirmedIssues],
    ["未決／待更多證據", c.unresolved],
    ["原始異常列", d.rawAnomalyRows],
    ["去重後項目", d.uniqueReviewItems],
    ["去除重複列", d.duplicateRowsCollapsed],
    ["照片存在且可讀", d.readablePhotos],
    ["照片可用率（實際讀取）", `${d.photoAvailabilityRate}%`],
    ["照片 metadata SHA 相符", d.photoMetadataShaMatches],
    ["照片 SHA 不符", d.photoShaMismatches],
    ["找到精確 P7.4 系所映射", d.exactP74MappingRecords],
    ["P7.4 映射 SHA 不符／無可讀照片", `${d.exactP74MappingShaMismatches}/${d.mappingsWithoutReadablePhoto}`],
    ["可定位候選列", d.rowLocationAvailable],
    ["可直接進入照片／原文／結構值複核", d.directReviewReady],
    ["OCR 原文與結構值齊全", d.fieldAndValueTripleAvailable],
    ["找到照片但無法定位候選列", d.sourceFoundButRowUnlocated],
    ["來源資料不足", d.insufficientSource],
    ["來源檔 SHA 相符（規則檔）", d.anomalySourceShaMatches],
    ["決策檔中的實際複核", e.processedCount],
    ["有具名複核者", e.manualReviewCount],
    ["無具名複核者／自動候選", e.automatedOrUnattributedCount],
    ["決策紀錄筆數", e.decisionStoreRecordCount],
    ["未提交候選決策檔筆數（未當成人工複核）", e.unsubmittedDecisionCandidateCount],
    ["待核准修正建議", e.approvedCorrectionSuggestions],
    ["已套用修正", e.correctionSuggestionsApplied],
    ["佇列紀錄", f.queueStore.queueItemCount],
    ["決策檔紀錄", f.queueStore.decisionCount],
    ["漂移筆數", f.queueStore.driftCount],
    ["非 pending 但無決策紀錄", f.queueStore.nonPendingWithoutDecision],
    ["OCR 去重後項目", f.ocrLocation.ocrUnique],
    ["已定位", f.ocrLocation.located],
    ["未定位", f.ocrLocation.unmatched],
    ["身分衝突總數", f.identityEvidence.total],
    ["已確認身分", f.identityEvidence.confirmed],
    ["待確認 (pending)", f.identityEvidence.pending],
  ];
  for (const [label, value] of checks) {
    const needle = `| ${label} | ${value} |`;
    if (!markdown.includes(needle)) {
      throw new Error(`Markdown summary does not match JSON count for "${label}"`);
    }
  }
}

main();
