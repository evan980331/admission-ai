/**
 * P6.10 historical photo, OCR, provenance, and ground-truth report.
 *
 * Reads only research artifacts and raw-photo metadata. It never writes to the
 * source-photo directory or a production database.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();
const YEARS = [111, 112, 113, 114] as const;
const SUBJECTS = ["國文", "英文", "數學A", "數學B", "社會", "自然", "英聽"] as const;
const P610_ROOT = path.join(ROOT, "data", "research", "p610");

type JsonObject = Record<string, unknown>;

interface SourceMeta {
  sha256?: string;
  sourceUrl?: string;
  sourcePageUrl?: string;
  capturedAt?: string | null;
}

interface OcrMeta {
  engine?: string;
  input_sha256?: string;
  elapsed_ms?: number;
}

interface OcrOutput {
  meta?: OcrMeta;
  lines?: unknown[];
}

interface GeminiRow {
  code?: string | null;
  name?: string | null;
  gender?: string | null;
  quota?: string | null;
  other_fields?: Record<string, unknown>;
  uncertain_fields?: string[];
}

interface GeminiOutput {
  model?: string;
  image?: string;
  image_bytes?: number;
  elapsed_ms?: number;
  attempts?: number;
  manually_verified?: boolean;
  usage?: {
    total_token_count?: number;
  };
  result?: {
    rows?: GeminiRow[];
  };
}

interface StandardizedRecord {
  academicYear: number;
  schoolCode: string;
  departmentCode: string | null;
  departmentName: string | null;
  quota: string | null;
  genderRequirement: string | null;
  checkStandards?: Record<string, string | null>;
  multipliers?: Record<string, string | null>;
  screeningOrder?: string | null;
  eqFlag: string | null;
  needsReview: boolean;
  reviewReasons: string[];
  provenance: {
    sourceUrl: string;
    sourcePageUrl?: string;
    sha256: string;
  };
  [key: string]: unknown;
}

interface P67PhotoResult {
  school: string;
  year: number;
  status: string;
  runId?: string;
  runDir?: string;
  error?: string;
}

interface P67BatchManifest {
  photos: P67PhotoResult[];
}

interface OcrEvent {
  year: number;
  school: string;
  status: string;
  category?: string;
  inputSha256?: string | null;
  elapsedMs?: number;
  error?: string;
}

interface FieldMetric {
  correct: number;
  total: number;
}

interface GroundTruthRow {
  code: string;
  status?: string;
  gender?: string;
  name?: string;
  quota?: string;
  eq?: string;
  check?: string[];
  mult?: string[];
  exclude?: string[];
  quotaGt?: string | null;
  eqGt?: string | null;
}

interface GroundTruthSource {
  rows: GroundTruthRow[];
  method?: string;
  frozenAt?: string;
  inputHashes?: Record<string, string>;
}

interface Correction {
  year: number;
  schoolCode: string;
  departmentCode: string;
  field: string;
  ocrValue: string | null;
  verifiedValue: string | null;
  sourceUrl: string;
  sourceTitle: string;
  confidence: string;
  reason: string;
}

interface CorrectionResult {
  corrections?: Correction[];
}

function readJson<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
}

function readJsonl<T>(filePath: string): T[] {
  if (!fs.existsSync(filePath)) return [];
  return fs.readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as T);
}

function shaFile(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function relative(filePath: string): string {
  return path.relative(ROOT, filePath);
}

function key(year: number, school: string): string {
  return `${year}_${school}`;
}

function latestMatchingFile(dir: string, prefix: string): string | null {
  if (!fs.existsSync(dir)) return null;
  const matches = fs.readdirSync(dir)
    .filter((name) => name.startsWith(prefix) && name.endsWith(".json"))
    .sort();
  return matches.length ? path.join(dir, matches[matches.length - 1]!) : null;
}

function verifyImageReadability(imagePaths: string[]): Map<string, boolean> {
  const pythonCode = [
    "import json, sys",
    "from PIL import Image",
    "paths = json.load(sys.stdin)",
    "result = []",
    "for path in paths:",
    "    try:",
    "        with Image.open(path) as image: image.load()",
    "        result.append(True)",
    "    except Exception:",
    "        result.append(False)",
    "print(json.dumps(result))",
  ].join("\n");
  const command = process.env.PYTHON ?? "py";
  const args = process.env.PYTHON
    ? ["-c", pythonCode]
    : ["-3.12", "-c", pythonCode];
  const result = spawnSync(command, args, {
    encoding: "utf8",
    input: JSON.stringify(imagePaths.map((imagePath) => path.relative(ROOT, imagePath))),
    cwd: ROOT,
    timeout: 120_000,
    windowsHide: true,
  });
  if (result.error) throw new Error(`Unable to verify photo readability: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`Photo readability check failed: ${(result.stderr ?? "").slice(0, 500)}`);
  }
  const values = JSON.parse(result.stdout) as boolean[];
  if (values.length !== imagePaths.length) throw new Error("Pillow readability result count does not match inputs");
  return new Map(imagePaths.map((imagePath, index) => [imagePath, values[index] ?? false]));
}

export function addMetric(
  metrics: Record<string, FieldMetric>,
  field: string,
  expected: string,
  actual: string | null | undefined,
): void {
  const metric = metrics[field] ?? { correct: 0, total: 0 };
  metric.total++;
  if (actual === expected) metric.correct++;
  metrics[field] = metric;
}

export function serializeJsonl(values: unknown[]): string {
  return values.length ? values.map((value) => JSON.stringify(value)).join("\n") + "\n" : "";
}

export function benchmarkGroundTruthRows(
  school: "001" | "008",
  truth: GroundTruthSource,
): GroundTruthRow[] {
  return truth.rows.filter((row) =>
    /^\d{6}$/.test(row.code) &&
    (school === "001" || row.status === "verified-visual"),
  );
}

function recordMap(rows: StandardizedRecord[]): Map<string, StandardizedRecord[]> {
  const out = new Map<string, StandardizedRecord[]>();
  for (const row of rows) {
    if (!row.departmentCode) continue;
    const existing = out.get(row.departmentCode) ?? [];
    existing.push(row);
    out.set(row.departmentCode, existing);
  }
  return out;
}

function compareGroundTruth(
  label: string,
  school: "001" | "008",
  truth: GroundTruthSource,
  candidates: StandardizedRecord[],
): JsonObject {
  const observedByCode = recordMap(candidates);
  const metrics: Record<string, FieldMetric> = {};
  const eligibleRows = benchmarkGroundTruthRows(school, truth);
  let exactGtCoveredRows = 0;
  let exactGtCoveredRowsCorrect = 0;
  let eligibleCodeMatches = 0;
  const expectedCodes = new Set(eligibleRows.map((row) => row.code));

  for (const truthRow of eligibleRows) {
    const observedRows = observedByCode.get(truthRow.code) ?? [];
    const observed = observedRows.length === 1 ? observedRows[0] : undefined;
    const expectedFields: Array<{ name: string; value: string; actual: string | null | undefined }> = [];
    addMetric(metrics, "departmentCode", truthRow.code, observed?.departmentCode);
    if (observed?.departmentCode === truthRow.code) eligibleCodeMatches++;

    const exclusions = new Set(truthRow.exclude ?? []);
    const compareScalar = (
      gtField: string,
      outField: string,
      expected: string | undefined,
      actual: string | null | undefined,
    ) => {
      if (expected === undefined || exclusions.has(gtField)) return;
      addMetric(metrics, outField, expected, actual);
      expectedFields.push({ name: outField, value: expected, actual });
    };

    if (school === "001") {
      compareScalar("gender", "genderRequirement", truthRow.gender, observed?.genderRequirement);
      compareScalar("name", "departmentName", truthRow.name, observed?.departmentName);
      compareScalar("quota", "quota", truthRow.quota, observed?.quota);
      compareScalar("eq", "eqFlag", truthRow.eq, observed?.eqFlag);
      if (truthRow.check?.length && !exclusions.has("check")) {
        truthRow.check.forEach((expected, index) => {
          const subject = SUBJECTS[index];
          if (subject) {
            const field = `checkStandards.${subject}`;
            const actual = observed?.checkStandards?.[subject];
            addMetric(metrics, field, expected, actual);
            expectedFields.push({ name: field, value: expected, actual });
          }
        });
      }
      if (truthRow.mult?.length && !exclusions.has("mult")) {
        truthRow.mult.forEach((expected, index) => {
          const subject = SUBJECTS[index];
          if (subject) {
            const field = `multipliers.${subject}`;
            const actual = observed?.multipliers?.[subject];
            addMetric(metrics, field, expected, actual);
            expectedFields.push({ name: field, value: expected, actual });
          }
        });
      }
    } else {
      compareScalar("quotaGt", "quota", truthRow.quotaGt ?? undefined, observed?.quota);
      compareScalar("eqGt", "eqFlag", truthRow.eqGt ?? undefined, observed?.eqFlag);
    }

    if (expectedFields.length > 0) {
      exactGtCoveredRows++;
      if (observed && expectedFields.every((field) => field.actual === field.value)) {
        exactGtCoveredRowsCorrect++;
      }
    }
  }

  const metricOutput = Object.fromEntries(
    Object.entries(metrics).map(([field, value]) => [
      field,
      {
        ...value,
        accuracy: value.total ? value.correct / value.total : null,
      },
    ]),
  );
  const predictedCodeRows = candidates.filter((row) => row.departmentCode !== null);
  const truePositiveRows = predictedCodeRows.filter((row) =>
    row.departmentCode !== null && expectedCodes.has(row.departmentCode),
  ).length;
  return {
    label,
    school,
    expectedCodeCount: eligibleRows.length,
    detectedExpectedCodes: eligibleCodeMatches,
    codeRecall: eligibleRows.length ? eligibleCodeMatches / eligibleRows.length : null,
    predictedCodeRows: predictedCodeRows.length,
    matchedPredictedCodes: truePositiveRows,
    codePrecision: predictedCodeRows.length ? truePositiveRows / predictedCodeRows.length : null,
    gtCoveredRowsExactlyCorrect: exactGtCoveredRowsCorrect,
    gtCoveredRowsDenominator: exactGtCoveredRows,
    gtCoveredRowAccuracy: exactGtCoveredRows
      ? exactGtCoveredRowsCorrect / exactGtCoveredRows
      : null,
    byField: metricOutput,
    fullRowAccuracyAvailable: false,
    fullRowAccuracyNote: "Ground truth covers only selected fields; this is not full canonical-row accuracy.",
  };
}

function evaluateCorrection(
  correction: Correction,
  truthBySchool: Map<string, GroundTruthRow>,
  sourceRetrievedAt: string | null,
): JsonObject {
  const truth = truthBySchool.get(`${correction.schoolCode}|${correction.departmentCode}`);
  const independentlyConfirmed = correction.schoolCode === "001"
    ? truth !== undefined && truth.status === undefined
    : truth?.status === "verified-visual";
  const gtValue = truth && ({
    quota: truth.quota ?? truth.quotaGt ?? null,
    eq: truth.eq ?? truth.eqGt ?? null,
    name: truth.name ?? null,
  } as Record<string, string | null>)[correction.field];
  const independentlyMatches = independentlyConfirmed && gtValue !== undefined && gtValue !== null &&
    correction.verifiedValue === gtValue;
  return {
    ...correction,
    sourceRetrievedAt,
    independentlyMatchesGroundTruth: independentlyMatches,
    status: independentlyMatches
      ? "candidate_value_agrees_with_independent_ground_truth"
      : "pending_cross_check",
  };
}

function main(): void {
  const photoPaths: Array<{ year: number; school: string; imagePath: string }> = [];
  for (const year of YEARS) {
    const reportDir = path.join(ROOT, "data", "raw", "official", String(year), "apply-sieve", "report");
    if (!fs.existsSync(reportDir)) continue;
    for (const file of fs.readdirSync(reportDir)) {
      const match = file.match(/^(\d{3})_(\d{3})\.png$/i);
      if (match && Number(match[1]) === year) {
        photoPaths.push({ year, school: match[2]!, imagePath: path.join(reportDir, file) });
      }
    }
  }
  photoPaths.sort((a, b) => a.year - b.year || a.school.localeCompare(b.school));
  const readableByPath = verifyImageReadability(photoPaths.map((photo) => photo.imagePath));

  const acquisitionEvents = readJsonl<JsonObject>(path.join(ROOT, "data", "research", "p68-download", "results.jsonl"));
  const acquisitionByKey = new Map<string, JsonObject>();
  for (const event of acquisitionEvents) {
    if (typeof event.year === "number" && typeof event.schoolCode === "string") {
      acquisitionByKey.set(key(event.year, event.schoolCode), event);
    }
  }

  const auditByKey = new Map<string, JsonObject>();
  const candidates: JsonObject[] = [];
  const reviewQueue: JsonObject[] = [];
  const verifiedCandidateRows: JsonObject[] = [];
  const yearStats: JsonObject[] = [];
  const benchmarkSources: Array<{
    label: string;
    school: "001" | "008";
    rows: StandardizedRecord[];
    runtime?: JsonObject;
  }> = [];
  const p67RunAudit: JsonObject[] = [];

  for (const year of YEARS) {
    const p610OcrRoot = path.join(P610_ROOT, `tesseract-${year}`);
    const ocrEvents = readJsonl<OcrEvent>(path.join(p610OcrRoot, "events.jsonl"));
    const latestEvent = new Map<string, OcrEvent>();
    for (const event of ocrEvents) latestEvent.set(key(event.year, event.school), event);

    const normalizedRoot = path.join(P610_ROOT, `normalized-${year}`);
    const batchPath = latestMatchingFile(normalizedRoot, "batch-manifest-");
    const batch = batchPath ? readJson<P67BatchManifest>(batchPath) : null;
    const normalizedByKey = new Map<string, P67PhotoResult>();
    for (const photo of batch?.photos ?? []) normalizedByKey.set(key(photo.year, photo.school), photo);

    const yearPhotos = photoPaths.filter((photo) => photo.year === year);
    let sourceReadable = 0;
    let sourceHashMatches = 0;
    let localOcrSucceeded = 0;
    let localOcrEmpty = 0;
    let localOcrFailed = 0;
    let normalized = 0;
    let normalizationFailed = 0;
    let totalRows = 0;
    let needsReviewRows = 0;

    for (const photo of yearPhotos) {
      const photoKey = key(photo.year, photo.school);
      const sourceSha256 = shaFile(photo.imagePath);
      const metadataPath = `${photo.imagePath}.meta.json`;
      const metadata = readJson<SourceMeta>(metadataPath);
      const metadataShaMatches = metadata?.sha256 === sourceSha256;
      const readable = readableByPath.get(photo.imagePath) ?? false;
      if (readable) sourceReadable++;
      if (metadataShaMatches) sourceHashMatches++;

      const oldOcrPath = photo.imagePath.replace(/\.png$/i, ".ocr.json");
      const oldOcr = readJson<OcrOutput | unknown[]>(oldOcrPath);
      const oldMeta = oldOcr && !Array.isArray(oldOcr) ? (oldOcr as OcrOutput).meta : undefined;
      const oldOcrEngine = oldMeta?.engine ?? (oldOcr ? "legacy-unidentified" : null);
      const oldOcrShaMatches = oldMeta?.input_sha256 === sourceSha256;

      const newOcrPath = path.join(p610OcrRoot, "ocr", `${photoKey}.ocr.json`);
      const newOcr = readJson<OcrOutput>(newOcrPath);
      const event = latestEvent.get(photoKey);
      const newOcrShaMatches = newOcr?.meta?.input_sha256 === sourceSha256;
      const ocrStatus = newOcr
        ? !newOcrShaMatches
          ? "provenance_mismatch"
          : !Array.isArray(newOcr.lines)
            ? "invalid_output"
            : newOcr.lines.length
              ? "processed"
              : "empty_ocr"
        : event?.status === "failed"
          ? event.category ?? "failed"
          : "pending";
      if (ocrStatus === "processed") localOcrSucceeded++;
      if (ocrStatus === "empty_ocr") {
        localOcrSucceeded++;
        localOcrEmpty++;
      }
      if (ocrStatus !== "processed" && ocrStatus !== "empty_ocr" && ocrStatus !== "pending") {
        localOcrFailed++;
      }

      const normalizedPhoto = normalizedByKey.get(photoKey);
      let rowCount = 0;
      let reviewCount = 0;
      let normalizationStatus = normalizedPhoto?.status ?? "pending";
      if (normalizedPhoto?.status === "processed" && normalizedPhoto.runDir) {
        const standardizedPath = path.join(normalizedPhoto.runDir, "standardized.json");
        const rulesPath = path.join(normalizedPhoto.runDir, "rules.json");
        const rows = readJson<StandardizedRecord[]>(standardizedPath) ?? [];
        const rules = readJson<Array<{ needsHumanReview?: boolean }>>(rulesPath) ?? [];
        rowCount = rows.length;
        reviewCount = rows.filter((row, index) =>
          row.needsReview || rules[index]?.needsHumanReview !== false,
        ).length;
        normalized++;
        totalRows += rowCount;
        needsReviewRows += reviewCount;
        for (const [index, row] of rows.entries()) {
          const ruleNeedsReview = rules[index]?.needsHumanReview !== false;
          const rowStatus = row.needsReview || ruleNeedsReview
            ? "needs_review"
            : "candidate_unverified";
          const candidate = {
            ...row,
            dataVersion: "p610-candidate-v1",
            datasetStatus: rowStatus,
            validationStatus: ruleNeedsReview ? "rule_review_required" : "rules_passed_not_ground_truth_verified",
            groundTruthStatus: "partial_or_unavailable",
            rawOcrPath: relative(path.join(normalizedPhoto.runDir, "raw-ocr.json")),
            normalizationRunId: normalizedPhoto.runId ?? null,
            rawImagePath: relative(photo.imagePath),
            rawImageSha256: sourceSha256,
          };
          candidates.push(candidate);
          reviewQueue.push({
            academicYear: row.academicYear,
            schoolCode: row.schoolCode,
            departmentCode: row.departmentCode,
            datasetStatus: rowStatus,
            dataVersion: "p610-candidate-v1",
            parserVersion: row.parserVersion,
            sourceUrl: row.provenance.sourceUrl,
            sourcePageUrl: row.provenance.sourcePageUrl,
            reason: rowStatus === "needs_review"
              ? row.reviewReasons
              : ["No complete independent ground truth; manual verification is still required."],
            rawImagePath: relative(photo.imagePath),
            rawImageSha256: sourceSha256,
            rawOcrPath: relative(path.join(normalizedPhoto.runDir, "raw-ocr.json")),
            normalizationRunId: normalizedPhoto.runId ?? null,
          });
        }
      } else if (normalizedPhoto?.status === "failed") {
        normalizationFailed++;
        normalizationStatus = "failed";
      }

      const schoolResult = {
        year,
        school: photo.school,
        photoPath: relative(photo.imagePath),
        sourceSha256,
        metadataPath: relative(metadataPath),
        metadataSha256Matches: metadataShaMatches,
        readable,
        acquisitionLedgerStatus: acquisitionByKey.get(photoKey)?.status ?? null,
        oldOcrPath: fs.existsSync(oldOcrPath) ? relative(oldOcrPath) : null,
        oldOcrEngine,
        oldOcrInputShaMatches: oldMeta?.input_sha256 ? oldOcrShaMatches : null,
        newOcrPath: fs.existsSync(newOcrPath) ? relative(newOcrPath) : null,
        newOcrStatus: ocrStatus,
        newOcrInputShaMatches: newOcr?.meta?.input_sha256
          ? newOcrShaMatches
          : null,
        newOcrEngine: newOcr?.meta?.engine ?? null,
        elapsedMs: newOcr?.meta?.elapsed_ms ?? event?.elapsedMs ?? null,
        normalizationStatus,
        normalizationRunId: normalizedPhoto?.runId ?? null,
        rowCount,
        needsReviewRows: reviewCount,
        normalizationError: normalizedPhoto?.error ?? event?.error ?? null,
      };
      auditByKey.set(photoKey, schoolResult);
    }

    yearStats.push({
      year,
      photoCount: yearPhotos.length,
      schoolCount: new Set(yearPhotos.map((photo) => photo.school)).size,
      readable: sourceReadable,
      sourceMetadataShaMatches: sourceHashMatches,
      ocrProcessed: localOcrSucceeded,
      ocrEmpty: localOcrEmpty,
      ocrFailed: localOcrFailed,
      ocrPendingOrMissing: yearPhotos.length - localOcrSucceeded - localOcrFailed,
      normalized,
      normalizationFailed,
      normalizationPending: yearPhotos.length - normalized - normalizationFailed,
      standardizedRows: totalRows,
      needsReviewRows,
      autoUseEligibleRows: 0,
      averageOcrElapsedMs: (() => {
        const samples = yearPhotos
          .map((photo) => {
            const output = readJson<OcrOutput>(path.join(p610OcrRoot, "ocr", `${key(year, photo.school)}.ocr.json`));
            return output?.meta?.elapsed_ms;
          })
          .filter((value): value is number => typeof value === "number");
        return samples.length ? samples.reduce((sum, value) => sum + value, 0) / samples.length : null;
      })(),
    });
  }

  const gt001Path = path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", "114_001.groundtruth.json");
  const gt001 = readJson<GroundTruthSource>(gt001Path);
  const gt008 = readJson<GroundTruthSource>(path.join(ROOT, "data", "research", "p5r", "gt-008-frozen.json"));
  const benchmarkDir = path.join(P610_ROOT, "normalized-114");
  for (const school of ["001", "008"] as const) {
    const photoResult = normalizedBySchool(benchmarkDir, school);
    if (photoResult) {
      const sourcePhotoPath = path.join(
        ROOT, "data", "raw", "official", "114", "apply-sieve", "report", `114_${school}.png`,
      );
      const ocr = readJson<OcrOutput>(path.join(P610_ROOT, "tesseract-114", "ocr", `114_${school}.ocr.json`));
      benchmarkSources.push({
        label: `P6.10 Tesseract, 114-${school}`,
        school,
        rows: photoResult,
        runtime: {
          engine: ocr?.meta?.engine ?? "Tesseract 5.4",
          elapsedMs: ocr?.meta?.elapsed_ms ?? null,
          apiCalls: 0,
          apiCost: 0,
          inputSha256Verified: ocr?.meta?.input_sha256 === shaFile(sourcePhotoPath),
        },
      });
    }
  }
  if (gt001) {
    const legacy001 = readJson<StandardizedRecord[]>(path.join(ROOT, "data", "research", "p67", "c7947c2cc403", "standardized.json"));
    if (legacy001) benchmarkSources.push({ label: "P6.7 legacy OCR input (114-001)", school: "001", rows: legacy001 });
  }
  if (gt008) {
    const legacy008 = readJson<StandardizedRecord[]>(path.join(ROOT, "data", "research", "p67", "69ac35584525", "standardized.json"));
    if (legacy008) benchmarkSources.push({ label: "P6.7 pre-overwrite OCR input (114-008; engine not recorded)", school: "008", rows: legacy008 });
  }
  const geminiPath = path.join(ROOT, "data", "research", "gemini-ocr", "114_008.gemini.json");
  const gemini = readJson<GeminiOutput>(geminiPath);
  if (gemini?.result?.rows && gt008) {
    const imagePath = path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", "114_008.png");
    const sourceBytes = fs.statSync(imagePath).size;
    const imageNameMatches = gemini.image === path.basename(imagePath);
    const imageBytesMatch = gemini.image_bytes === sourceBytes;
    const geminiRows: StandardizedRecord[] = gemini.result.rows.map((row) => ({
      academicYear: 114,
      schoolCode: "008",
      departmentCode: row.code ?? null,
      departmentName: row.name ?? null,
      quota: row.quota ?? null,
      genderRequirement: row.gender ?? null,
      screeningOrder: null,
      eqFlag: typeof row.other_fields?.eq === "string" ? row.other_fields.eq : null,
      needsReview: true,
      reviewReasons: row.uncertain_fields ?? ["Existing unverified Gemini candidate"],
      provenance: {
        sourceUrl: "Existing Gemini OCR result; source image SHA-256 not recorded",
        sha256: "not-recorded",
      },
    }));
    benchmarkSources.push({
      label: `Existing Gemini ${gemini.model ?? "model"}, 114-008`,
      school: "008",
      rows: geminiRows,
      runtime: {
        engine: gemini.model ?? "Gemini",
        elapsedMs: gemini.elapsed_ms ?? null,
        apiCallsThisRun: 0,
        apiCallsHistorical: gemini.attempts ?? null,
        apiCostThisRun: 0,
        apiCostHistorical: null,
        totalTokens: gemini.usage?.total_token_count ?? null,
        manuallyVerified: gemini.manually_verified ?? false,
        inputSha256Recorded: false,
        imageNameMatches,
        imageBytesMatch,
      },
    });
  }

  const benchmarks = benchmarkSources.map((source) => {
    const truth = source.school === "001" ? gt001 : gt008;
    return truth ? {
      ...compareGroundTruth(source.label, source.school, truth, source.rows),
      runtime: source.runtime ?? null,
    } : {
      label: source.label,
      school: source.school,
      status: "ground truth unavailable",
    };
  });

  const verifyQueue = readJson<{ total?: number; items?: JsonObject[] }>(
    path.join(ROOT, "data", "research", "p68-verify", "verify-queue.json"),
  );
  const correctionEvidence = readJson<CorrectionResult>(
    path.join(ROOT, "data", "research", "p68-verify", "correction-evidence.json"),
  );
  const correctionSummary = readJson<JsonObject>(
    path.join(ROOT, "data", "research", "p68-corrected", "correction-summary.json"),
  );
  const universityResults = readJsonl<JsonObject>(
    path.join(ROOT, "data", "research", "p68-verify", "university-tw-results.jsonl"),
  );
  const sourceDateByKey = new Map<string, string>();
  for (const result of universityResults) {
    if (typeof result.sourceUrl === "string" && typeof result.fetchedAt === "string") {
      sourceDateByKey.set(result.sourceUrl, result.fetchedAt);
    }
  }
  const truthBySchool = new Map<string, GroundTruthRow>();
  for (const row of gt001?.rows ?? []) {
    if (/^\d{6}$/.test(row.code)) truthBySchool.set(`001|${row.code}`, row);
  }
  for (const row of gt008?.rows ?? []) {
    if (/^\d{6}$/.test(row.code)) truthBySchool.set(`008|${row.code}`, row);
  }
  const correctionAudit = (correctionEvidence?.corrections ?? []).map((correction) =>
    evaluateCorrection(correction, truthBySchool, sourceDateByKey.get(correction.sourceUrl) ?? null),
  );

  for (const runDirName of fs.existsSync(path.join(ROOT, "data", "research", "p67"))
    ? fs.readdirSync(path.join(ROOT, "data", "research", "p67"))
    : []) {
    const runDir = path.join(ROOT, "data", "research", "p67", runDirName);
    const manifestPath = path.join(runDir, "run-manifest.md");
    const quality = readJson<JsonObject>(path.join(runDir, "quality.json"));
    if (!fs.existsSync(manifestPath) || !quality) continue;
    const manifest = fs.readFileSync(manifestPath, "utf8");
    const imageMatch = manifest.match(/- image_sha256: ([a-f0-9]{64})/);
    const yearMatch = manifest.match(/- academic_year: (\d{3})/);
    const schoolMatch = manifest.match(/- school: (\d{3})/);
    if (!imageMatch || !yearMatch || !schoolMatch) continue;
    const currentImagePath = path.join(
      ROOT, "data", "raw", "official", yearMatch[1]!, "apply-sieve", "report",
      `${yearMatch[1]}_${schoolMatch[1]}.png`,
    );
    const currentImageSha = fs.existsSync(currentImagePath) ? shaFile(currentImagePath) : null;
    const ocrInputMatch = manifest.match(/- report\/(\d{3}_\d{3}\.ocr\.json): ([a-f0-9]{64})/);
    const currentOcrPath = ocrInputMatch
      ? path.join(path.dirname(currentImagePath), ocrInputMatch[1]!)
      : null;
    const currentOcrSha = currentOcrPath && fs.existsSync(currentOcrPath) ? shaFile(currentOcrPath) : null;
    p67RunAudit.push({
      runId: runDirName,
      year: Number(yearMatch[1]),
      school: schoolMatch[1],
      rows: (quality.standardization as JsonObject | undefined)?.totalRows ?? null,
      imageShaMatchesCurrent: currentImageSha === imageMatch[1],
      ocrShaMatchesCurrent: ocrInputMatch ? currentOcrSha === ocrInputMatch[2] : null,
      recordedOcrSha256: ocrInputMatch?.[2] ?? null,
      currentOcrSha256: currentOcrSha,
    });
  }

  const acquisitionDistinct = acquisitionByKey.size;
  const byYear = Object.fromEntries(YEARS.map((year) => [
    year,
    acquisitionEvents.filter((event) => event.year === year).length,
  ]));
  const unmatchedAcquisition = photoPaths
    .filter((photo) => !acquisitionByKey.has(key(photo.year, photo.school)))
    .map((photo) => key(photo.year, photo.school));
  const unmatchedAcquisitionByYear = Object.fromEntries(YEARS.map((year) => [
    year,
    unmatchedAcquisition.filter((photoKey) => photoKey.startsWith(`${year}_`)),
  ]));

  const reportId = new Date().toISOString().replace(/[:.]/g, "-");
  const oldOcrCount = photoPaths.filter((photo) =>
    fs.existsSync(photo.imagePath.replace(/\.png$/i, ".ocr.json")),
  ).length;
  const result = {
    research_only: true,
    generatedAt: new Date().toISOString(),
    reportId,
    photoInventory: {
      total: photoPaths.length,
      byYear: Object.fromEntries(YEARS.map((year) => [
        year,
        photoPaths.filter((photo) => photo.year === year).length,
      ])),
      readable: [...readableByPath.values()].filter(Boolean).length,
      unreadable: [...readableByPath.values()].filter((value) => !value).length,
      metadataShaMatches: [...auditByKey.values()].filter((photo) => photo.metadataSha256Matches === true).length,
      metadataShaMismatches: [...auditByKey.values()].filter((photo) => photo.metadataSha256Matches === false).length,
      acquisitionLedgerEvents: acquisitionEvents.length,
      acquisitionDistinctImages: acquisitionDistinct,
      acquisitionEventsByYear: byYear,
      imagesNotInAcquisitionLedger: unmatchedAcquisition,
      imagesNotInAcquisitionLedgerByYear: unmatchedAcquisitionByYear,
      acquisitionLedgerReconciliationNote:
        "114_001, 114_002, and 114_008 exist, decode, and match their metadata SHA-256, but have no matching acquisition-ledger key; the reason is not recorded.",
    },
    previousOcr: {
      files: oldOcrCount,
      actualEngineCounts: countBy(
        photoPaths.map((photo) => auditByKey.get(key(photo.year, photo.school))?.oldOcrEngine),
      ),
      p69TemporaryArtifacts: fs.existsSync(path.join(ROOT, "data", "research", "p69-ocr-tmp"))
        ? fs.readdirSync(path.join(ROOT, "data", "research", "p69-ocr-tmp")).length
        : 0,
    },
    yearlyProcessing: yearStats,
    perSchool: [...auditByKey.values()],
    historicalP67Runs: p67RunAudit,
    historicalP67Summary: {
      runCount: p67RunAudit.length,
      rows: p67RunAudit.reduce((sum, run) => sum + (typeof run.rows === "number" ? run.rows : 0), 0),
      runsWhoseOcrInputNoLongerMatchesSource: p67RunAudit.filter((run) => run.ocrShaMatchesCurrent === false),
    },
    groundTruth: {
      school001: gt001 ? {
        source: relative(gt001Path),
        method: gt001.method ?? "not recorded",
        totalRows: gt001.rows.length,
        excludedRows: gt001.rows.filter((row) => row.code === "?").length,
        usableRows: gt001.rows.filter((row) => /^\d{6}$/.test(row.code)).length,
        imageShaEmbedded: false,
      } : null,
      school008: gt008 ? {
        source: "data/research/p5r/gt-008-frozen.json",
        frozenAt: gt008.frozenAt ?? null,
        inputHashes: gt008.inputHashes ?? {},
        inputHashesVerified: Object.entries(gt008.inputHashes ?? {}).map(([file, expected]) => ({
          file,
          matches: fs.existsSync(path.join(ROOT, file)) && shaFile(path.join(ROOT, file)) === expected,
        })),
        rowStates: countBy(gt008.rows.map((row) => row.status)),
      } : null,
      benchmarks,
      fullRowAccuracyStatus: "not_claimed: the independent standards do not cover complete rows",
    },
    engineEvaluation: {
      tesseract: {
        engine: "Tesseract 5.4",
        language: "chi_tra",
        trainedDataPath: "data/research/tessdata/chi_tra.traineddata",
        verticalLanguageModelAvailable: false,
        batchPhotos: photoPaths.length,
        apiCalls: 0,
        apiCost: 0,
      },
      paddleOcr: {
        engine: "PaddleOCR 3.7.0 / PaddlePaddle 3.3.1",
        installedInIsolatedTemporaryEnvironment: true,
        batchUsed: false,
        cpuStatus: "not usable for this batch",
        observedFailures: [
          "PP-OCRv6 raised NotImplementedError for pir::ArrayAttribute<pir::DoubleAttribute>.",
          "Disabling oneDNN did not complete the smoke test within 120 seconds.",
          "PP-OCRv5 mobile without oneDNN also exceeded 120 seconds.",
        ],
        apiCost: 0,
      },
      winrt: {
        status: "unavailable",
        error: "Unable to find type [Windows.Storage.StorageFile]",
        apiCost: 0,
      },
      gemini: {
        currentRunApiCalls: 0,
        currentRunApiCost: 0,
        existing114008Result: gemini ? relative(geminiPath) : null,
        historicalCostKnown: false,
      },
    },
    verificationQueue: {
      totalEntries: verifyQueue?.total ?? verifyQueue?.items?.length ?? 0,
      entriesWithAnyCorrection: new Set((correctionEvidence?.corrections ?? [])
        .map((correction) => `${correction.year}|${correction.schoolCode}|${correction.departmentCode}`)).size,
      candidateFieldCorrections: correctionAudit,
      candidateCorrectionCount: correctionAudit.length,
      appliedFieldCorrections: correctionSummary?.totalCorrectionsApplied ?? 0,
      correctionValuesAgreeingWithVisualGroundTruth: correctionAudit.filter(
        (correction) => correction.status === "candidate_value_agrees_with_independent_ground_truth",
      ).length,
      correctionValuesPendingGroundTruth: correctionAudit.filter(
        (correction) => correction.status === "pending_cross_check",
      ).length,
      beforeAfterQualityDelta:
        "Not computed: University TW pages are for 115 and are not equivalent to the 114 photo; corrections remain candidates and are not merged into the OCR dataset.",
      fullyVerifiedEntries: 0,
      pendingEntries: verifyQueue?.total ?? verifyQueue?.items?.length ?? 0,
      limitation: "Queue rows have no explicit completion state; external corrections are evidence candidates, not final verification.",
    },
    dataset: {
      candidateRows: candidates.length,
      needsHumanReviewRows: candidates.filter((row) => row.datasetStatus === "needs_review").length,
      unverifiedCandidateRows: candidates.filter((row) => row.datasetStatus === "candidate_unverified").length,
      verifiedCompleteRows: verifiedCandidateRows.length,
      automaticUseRows: 0,
    },
  };

  const markdown = renderMarkdown(result, yearStats, benchmarks, p67RunAudit, correctionAudit);
  const outputs = [
    [`quality-report-${reportId}.json`, JSON.stringify(result, null, 2) + "\n"],
    [`quality-report-${reportId}.md`, markdown],
    [`candidate-dataset-${reportId}.jsonl`, serializeJsonl(candidates)],
    [`review-queue-${reportId}.jsonl`, serializeJsonl(reviewQueue)],
    [`verified-candidate-${reportId}.jsonl`, serializeJsonl(verifiedCandidateRows)],
  ] as const;
  fs.mkdirSync(P610_ROOT, { recursive: true });
  for (const [file, content] of outputs) {
    fs.writeFileSync(path.join(P610_ROOT, file), content, { flag: "wx" });
  }
  console.log(`P6.10 report: ${relative(path.join(P610_ROOT, `quality-report-${reportId}.md`))}`);
  console.log(`Candidate rows: ${candidates.length}; fully verified rows: ${verifiedCandidateRows.length}`);
}

function normalizedBySchool(root: string, school: string): StandardizedRecord[] | null {
  const manifestPath = latestMatchingFile(root, "batch-manifest-");
  const manifest = manifestPath ? readJson<P67BatchManifest>(manifestPath) : null;
  const entry = manifest?.photos.find((photo) => photo.school === school && photo.status === "processed");
  if (!entry?.runDir) return null;
  return readJson<StandardizedRecord[]>(path.join(entry.runDir, "standardized.json"));
}

function countBy(values: Array<unknown>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) {
    const label = typeof value === "string" ? value : value == null ? "missing" : String(value);
    counts[label] = (counts[label] ?? 0) + 1;
  }
  return counts;
}

function renderMarkdown(
  report: JsonObject,
  years: JsonObject[],
  benchmarks: JsonObject[],
  historicalRuns: JsonObject[],
  corrections: JsonObject[],
): string {
  const inventory = report.photoInventory as JsonObject;
  const groundTruth = report.groundTruth as JsonObject;
  const truth008 = groundTruth.school008 as JsonObject | null;
  const truth008States = truth008?.rowStates as Record<string, number> | undefined;
  const queue = report.verificationQueue as JsonObject;
  const dataset = report.dataset as JsonObject;
  const lines = [
    "# P6.10 本機 OCR 品質與完整性報告",
    "",
    `- 產生時間：${String(report.generatedAt)}`,
    "- 資料用途：research_only；不是正式標準資料集。",
    "",
    "## 原始照片與下載台帳",
    "",
    `- 實際照片：${inventory.total} 張；可解碼：${inventory.readable}；不可解碼：${inventory.unreadable}。`,
    `- metadata SHA 相符：${inventory.metadataShaMatches}/${inventory.total}；不相符：${inventory.metadataShaMismatches}。`,
    `- 下載台帳事件：${inventory.acquisitionLedgerEvents}；台帳不同照片：${inventory.acquisitionDistinctImages}。`,
    `- 台帳未列但實際存在：${JSON.stringify(inventory.imagesNotInAcquisitionLedger)}。`,
    `- 台帳差異說明：${String(inventory.acquisitionLedgerReconciliationNote)}`,
    "",
    "| 年度 | 實際照片 | 學校 | SHA 相符 | OCR 完成 | 空白 OCR | OCR 失敗 | OCR 待處理 | 標準化完成 | 列數 | 需複核列 |",
    "|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ...years.map((year) => {
      const y = year as Record<string, number>;
      return `| ${y.year} | ${y.photoCount} | ${y.schoolCount} | ${y.sourceMetadataShaMatches}/${y.photoCount} | ${y.ocrProcessed} | ${y.ocrEmpty} | ${y.ocrFailed} | ${y.ocrPendingOrMissing} | ${y.normalized} | ${y.standardizedRows} | ${y.needsReviewRows} |`;
    }),
    "",
    "## OCR 引擎與標準答案",
    "",
    "- Tesseract 輸出保留於每個 P6.10 run 的 `ocr/`、`raw/`、`preprocessed/`；每筆記錄原圖 SHA、模型 SHA、設定、執行時間與輸出路徑。",
    "- 本階段 API 呼叫與費用：0；Gemini 僅納入既有 114_008 結果，不重跑 API。",
    "- PaddleOCR 3.7.0 / PaddlePaddle 3.3.1：PP-OCRv6 遇到 `pir::ArrayAttribute<pir::DoubleAttribute>` NotImplementedError；停用 oneDNN 的 PP-OCRv6 與 PP-OCRv5 mobile 測試均超過 120 秒，未列入批次。",
    "- WinRT 測試錯誤：`Unable to find type [Windows.Storage.StorageFile]`。",
    "",
    "| 測試資料 | 校碼 | 欄位 | 正確 | 分母 | 準確率 |",
    "|---|---:|---|---:|---:|---:|",
    ...renderBenchmarkRows(benchmarks),
    "",
    "| 引擎樣本 | 引擎／模型 | 處理時間 (ms) | Token | 本階段 API 呼叫／費用 | 歷史輸入證據 |",
    "|---|---|---:|---:|---|---|",
    ...renderRuntimeRows(benchmarks),
    "",
    `- 001 標準答案：影像人工轉錄，${String((groundTruth.school001 as JsonObject | null)?.usableRows ?? 0)} 個可用校系代碼；「?」列排除。`,
    `- 008 標準答案狀態：視覺確認 ${truth008States?.["verified-visual"] ?? 0} 列、僅外部名額交叉查證 ${truth008States?.["quota-cross-checked"] ?? 0} 列、未解 ${truth008States?.unresolved ?? 0} 列、114 報表不存在 ${truth008States?.["unresolved-absent-in-114"] ?? 0} 列。名稱欄均未形成獨立 GT，故不計名稱準確率；外部交叉查證列不納入 OCR 準確率分母。`,
    "- Gemini 114_008 歷史結果只記錄圖片檔名與位元組數，與目前照片相符但沒有輸入 SHA-256；歷史 API 費用無可重現記錄。",
    "",
    "## 舊 OCR 與覆寫稽核",
    "",
    `- 舊 OCR JSON：${(report.previousOcr as JsonObject).files}；P6.9 暫存目錄目前僅 ${String((report.previousOcr as JsonObject).p69TemporaryArtifacts)} 個檔案（10 PNG + 10 TSV），不足以驗證曾報告的 45 張輸出。`,
    `- P6.7 舊 run 數：${historicalRuns.length}；目前原始 OCR SHA 已不符的 run：${historicalRuns.filter((run) => run.ocrShaMatchesCurrent === false).length}。`,
    ...historicalRuns
      .filter((run) => run.ocrShaMatchesCurrent === false)
      .map((run) => `- run ${String(run.runId)} (${String(run.year)}-${String(run.school)}) 的輸入 OCR SHA 與目前原始檔不同；舊 raw OCR 無法由目前來源檔重建。`),
    "",
    "## 167 列查證佇列與修正",
    "",
    `- 佇列列數：${queue.totalEntries}；具有候選修正的獨立列：${queue.entriesWithAnyCorrection}；候選欄位修正：${queue.candidateCorrectionCount}。`,
    `- 完整標為已驗證：${queue.fullyVerifiedEntries}；待查證：${queue.pendingEntries}。`,
    `- P6.8 修正輸出套用欄位數：${queue.appliedFieldCorrections}；候選修正不自動等於已驗證。`,
    `- 候選修正中與人工／視覺 GT 值一致：${queue.correctionValuesAgreeingWithVisualGroundTruth}/${queue.candidateCorrectionCount}；GT 未覆蓋而待複核：${queue.correctionValuesPendingGroundTruth}。`,
    `- 修正前後品質差異：${String(queue.beforeAfterQualityDelta)}`,
    ...corrections.map((correction) => {
      const status = String(correction.status);
      const field = String(correction.field);
      const school = String(correction.schoolCode);
      const code = String(correction.departmentCode);
      return `- ${school}/${code} ${field}: ${status}; source title: ${String(correction.sourceTitle)}; retrieved_at: ${String(correction.sourceRetrievedAt ?? "not recorded")}.`;
    }),
    "",
    "## 候選資料集狀態",
    "",
    `- 候選列：${dataset.candidateRows}；需複核：${dataset.needsHumanReviewRows}；規則通過但尚未獨立驗證：${dataset.unverifiedCandidateRows}。`,
    `- 完整已驗證列：${dataset.verifiedCompleteRows}；可自動使用：${dataset.automaticUseRows}。`,
    "- 完整資料列正確率未宣稱；GT 僅覆蓋部分欄位。",
    "- 未知、空值、`--`、`0`、`*` 保持原語義，不因 OCR 成功而轉為已驗證。",
    "",
    "## 輸出",
    "",
    `- JSON/Markdown 報告、候選資料集、複核佇列與 verified 候選清單均以 report ID ${String(report.reportId)} 寫入 \`data/research/p610/\`。`,
  ];
  return lines.join("\n") + "\n";
}

function renderBenchmarkRows(benchmarks: JsonObject[]): string[] {
  const lines: string[] = [];
  for (const benchmark of benchmarks) {
    const fields = benchmark.byField as Record<string, { correct: number; total: number; accuracy: number | null }> | undefined;
    if (!fields) continue;
    for (const [field, metric] of Object.entries(fields)) {
      const rate = metric.accuracy === null ? "—" : `${(metric.accuracy * 100).toFixed(2)}%`;
      lines.push(`| ${String(benchmark.label)} | ${String(benchmark.school)} | ${field} | ${metric.correct} | ${metric.total} | ${rate} |`);
    }
  }
  return lines.length ? lines : ["| 尚未完成 | — | — | 0 | 0 | — |"];
}

function renderRuntimeRows(benchmarks: JsonObject[]): string[] {
  const rows: string[] = [];
  for (const benchmark of benchmarks) {
    const runtime = benchmark.runtime as Record<string, unknown> | null;
    if (!runtime) continue;
    const apiCalls = runtime.apiCallsThisRun ?? runtime.apiCalls ?? "not recorded";
    const apiCost = runtime.apiCostThisRun ?? runtime.apiCost ?? "not recorded";
    const inputEvidence = runtime.inputSha256Verified === true
      ? "SHA-256 verified"
      : runtime.inputSha256Recorded === false
        ? `SHA not recorded; filename=${String(runtime.imageNameMatches)}, bytes=${String(runtime.imageBytesMatch)}`
        : "not recorded";
    rows.push(
      `| ${String(benchmark.label)} | ${String(runtime.engine ?? "unknown")} | ` +
      `${String(runtime.elapsedMs ?? "not recorded")} | ${String(runtime.totalTokens ?? "not recorded")} | ` +
      `${apiCalls} / ${apiCost} | ${inputEvidence} |`,
    );
  }
  return rows.length ? rows : ["| 尚無可比較引擎 | — | — | — | — | — |"];
}
const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p610-quality-report.ts") ?? false;
if (isMain) main();
