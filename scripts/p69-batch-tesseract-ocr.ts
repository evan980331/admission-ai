/**
 * P6.9 批次 Tesseract OCR (research_only).
 *
 * 使用 Tesseract (chi_tra) 對 CAC 歷史照片執行 OCR，
 * 輸出與 WinRT OCR 相容的 JSON 格式（lines + words with bounding boxes）。
 *
 * 流程：讀取照片 → 預處理（對比度增強）→ Tesseract OCR (TSV) → 解析 TSV → 保存 JSON
 *
 * 用法：
 *   npx tsx scripts/p69-batch-tesseract-ocr.ts [--year 111] [--schools 001,002] [--limit N] [--resume]
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";

const ROOT = process.cwd();
const TESSERACT = "C:\\Program Files\\Tesseract-OCR\\tesseract.exe";
const TESSDATA = path.join(ROOT, "data", "research", "tessdata");
const PYTHON = process.env.PYTHON ?? "python";
const PREPROCESSOR = path.join(ROOT, "scripts", "p69-preprocess-ocr.py");
const OUTPUT_ROOT = path.join(ROOT, "data", "research", "p610", "tesseract-runs");
const LANGUAGE = "chi_tra";
const PSM = "6";
const OEM = "1";
// Concurrency: one Tesseract process per image, limited workers so each
// engine keeps a single thread (OMP_THREAD_LIMIT=1).
const CONCURRENCY = Number(process.env.OCR_CONCURRENCY ?? "3");
const RUNNER_VERSION = "p610-tesseract-runner-v2";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function flag(name: string): boolean {
  return process.argv.includes(name);
}

function shaFile(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

function ensureDir(p: string): void {
  fs.mkdirSync(p, { recursive: true });
}

function hasBestTessdata(): boolean {
  return fs.existsSync(path.join(TESSDATA, `${LANGUAGE}_best.traineddata`));
}

/**
 * Run Tesseract asynchronously (spawn, not spawnSync) so multiple images can
 * be OCR'd in parallel. Each engine instance is pinned to a single thread via
 * OMP_THREAD_LIMIT=1, which is usually faster than one multi-threaded process.
 */
function runTesseract(args: string[], env: NodeJS.ProcessEnv): Promise<{
  stdout: string;
  stderr: string;
  status: number | null;
  error: Error | null;
}> {
  return new Promise((resolve) => {
    const child = spawn(TESSERACT, args, { windowsHide: true, env });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d: string) => (stdout += d));
    child.stderr.on("data", (d: string) => (stderr += d));
    child.on("error", (e: Error) => resolve({ stdout, stderr, status: null, error: e }));
    child.on("close", (code: number | null) =>
      resolve({ stdout, stderr, status: code, error: null }),
    );
  });
}

function getPhotoDir(year: number): string {
  return path.join(ROOT, "data", "raw", "official", String(year), "apply-sieve", "report");
}

function discoverPhotos(years: number[], schools: Set<string> | null): { year: number; school: string; imagePath: string }[] {
  const photos: { year: number; school: string; imagePath: string }[] = [];
  for (const year of years) {
    const photoDir = getPhotoDir(year);
    if (!fs.existsSync(photoDir)) continue;
    for (const file of fs.readdirSync(photoDir)) {
      const match = file.match(/^(\d{3})_(\d{3})\.png$/i);
      if (!match || Number(match[1]) !== year || (schools && !schools.has(match[2]!))) continue;
      photos.push({ year, school: match[2]!, imagePath: path.join(photoDir, file) });
    }
  }
  return photos.sort((a, b) => a.year - b.year || a.school.localeCompare(b.school));
}

export interface WrLine {
  pageNum: number;
  text: string;
  words: { text: string; x: number; y: number; w: number; h: number; confidence: number }[];
}

export function parseTsvToWinRtFormat(tsvContent: string): WrLine[] {
  const lineMap = new Map<string, WrLine>();

  for (const row of tsvContent.split(/\r?\n/)) {
    const cols = row.split("\t");
    if (cols.length < 12 || cols[0] !== "5") continue;
    const text = cols[11]?.trim() ?? "";
    if (!text) continue;

    const pageNum = Number(cols[1]);
    const left = Number(cols[6]);
    const top = Number(cols[7]);
    const width = Number(cols[8]);
    const height = Number(cols[9]);
    const confidence = Number(cols[10]);
    if (![pageNum, left, top, width, height, confidence].every(Number.isFinite)) continue;

    const lineKey = `${cols[1]}_${cols[2]}_${cols[3]}_${cols[4]}`;
    const line = lineMap.get(lineKey) ?? { pageNum, text: "", words: [] };
    line.words.push({ text, x: left, y: top, w: width, h: height, confidence });
    lineMap.set(lineKey, line);
  }

  return [...lineMap.values()]
    .map((line) => {
      line.words.sort((a, b) => a.x - b.x);
      line.text = line.words.map((word) => word.text).join("");
      return line;
    })
    // Multi-page Tesseract input emits page_num per image. Sort by page first,
    // then by the first word's y so cell order is stable across pages.
    .sort((a, b) => a.pageNum - b.pageNum || (a.words[0]?.y ?? 0) - (b.words[0]?.y ?? 0));
}

export function ocrOutputMatchesRun(
  output: unknown,
  inputSha256: string,
  configurationSha256: string,
): boolean {
  if (typeof output !== "object" || output === null || !("meta" in output)) return false;
  const meta = output.meta;
  if (typeof meta !== "object" || meta === null) return false;
  const recordedConfigurationSha256 = "configuration_sha256" in meta
    ? meta.configuration_sha256
    : "configurationSha256" in meta
      ? meta.configurationSha256
      : undefined;
  return "input_sha256" in meta && meta.input_sha256 === inputSha256 &&
    recordedConfigurationSha256 === configurationSha256;
}

export function assertRunDirectoryState(runDir: string, exists: boolean, resume: boolean): void {
  if (exists && !resume) throw new Error(`Output run already exists; use a new --out or --resume: ${runDir}`);
  if (resume && !exists) throw new Error(`Cannot resume missing run directory: ${runDir}`);
}

export function assertEngineSucceeded(result: {
  error?: Error | null;
  status: number | null;
  stderr?: string | null;
}): void {
  if (result.error) throw new Error(`OCR engine process failed: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`OCR engine exited with status ${result.status}: ${(result.stderr ?? "").slice(0, 500)}`);
  }
}

async function main(): Promise<void> {
  const yearStr = arg("--year");
  const schoolsStr = arg("--schools");
  const limit = Number(arg("--limit") ?? "0");
  const resume = flag("--resume");
  const outArg = arg("--out");
  if (resume && !outArg) throw new Error("--resume requires --out pointing to an existing run directory");
  if (!Number.isInteger(limit) || limit < 0) throw new Error("--limit must be a non-negative integer");

  const years = yearStr ? [Number(yearStr)] : [111, 112, 113, 114];
  if (years.some((year) => ![111, 112, 113, 114].includes(year))) {
    throw new Error("--year must be one of 111, 112, 113, or 114");
  }
  const schools = schoolsStr
    ? new Set(schoolsStr.split(",").map((school) => school.trim()).filter(Boolean))
    : null;
  const photos = discoverPhotos(years, schools);
  if (photos.length === 0) throw new Error("No matching source photos were found");
  const selectedPhotos = photos.slice(0, limit > 0 ? limit : undefined);
  const selectedPhotoKeys = selectedPhotos.map((photo) => `${photo.year}_${photo.school}`);

  const runId = new Date().toISOString().replace(/[:.]/g, "-");
  const runDir = outArg ? path.resolve(ROOT, outArg) : path.join(OUTPUT_ROOT, `tesseract-${runId}`);
  const runExists = fs.existsSync(runDir);
  assertRunDirectoryState(runDir, runExists, resume);

  if (!fs.existsSync(TESSERACT)) throw new Error(`Tesseract executable not found: ${TESSERACT}`);
  if (!fs.existsSync(path.join(TESSDATA, `${LANGUAGE}.traineddata`))) {
    throw new Error(`Missing language data: ${path.join(TESSDATA, `${LANGUAGE}.traineddata`)}`);
  }
  if (!fs.existsSync(PREPROCESSOR)) throw new Error(`Missing image preprocessor: ${PREPROCESSOR}`);

  const versionResult = spawnSync(TESSERACT, ["--version"], { encoding: "utf8", windowsHide: true });
  assertEngineSucceeded(versionResult);
  const engineVersion = versionResult.stdout.split(/\r?\n/, 1)[0] ?? "unknown";
  const trainedDataSha256 = shaFile(path.join(TESSDATA, `${LANGUAGE}.traineddata`));
  const preprocessorSha256 = shaFile(PREPROCESSOR);
  const configuration = {
    runnerVersion: RUNNER_VERSION,
    engineVersion,
    language: LANGUAGE,
    psm: PSM,
    oem: Number(OEM),
    trainedDataSha256,
    preprocessorSha256,
    preprocessVersion: path.basename(PREPROCESSOR),
    tessdataMode: hasBestTessdata() ? "best" : "standard",
  };
  const configurationSha256 = crypto.createHash("sha256").update(JSON.stringify(configuration)).digest("hex");

  if (!runExists) fs.mkdirSync(runDir, { recursive: true });
  const runInfoPath = path.join(runDir, "run.json");
  const runInfo = {
    research_only: true,
    runId: path.basename(runDir),
    createdAt: new Date().toISOString(),
    years,
    schoolFilter: schools ? [...schools].sort() : null,
    selectedPhotoKeys,
    engine: configuration,
    configurationSha256,
    sourceRoot: "data/raw/official",
  };
  if (resume) {
    const existingInfo = JSON.parse(fs.readFileSync(runInfoPath, "utf8"));
    if (existingInfo.configurationSha256 !== configurationSha256) {
      throw new Error("Cannot resume: engine configuration differs from the original run");
    }
    if (JSON.stringify(existingInfo.years) !== JSON.stringify(years) ||
      JSON.stringify(existingInfo.schoolFilter) !== JSON.stringify(schools ? [...schools].sort() : null) ||
      JSON.stringify(existingInfo.selectedPhotoKeys) !== JSON.stringify(selectedPhotoKeys)) {
      throw new Error("Cannot resume: selected photo scope differs from the original run");
    }
  } else {
    fs.writeFileSync(runInfoPath, JSON.stringify(runInfo, null, 2) + "\n", { flag: "wx" });
  }

  const manifestPath = path.join(runDir, "events.jsonl");
  const ocrRoot = path.join(runDir, "ocr");
  const rawRoot = path.join(runDir, "raw");
  const processedRoot = path.join(runDir, "preprocessed");
  ensureDir(ocrRoot);
  let processed = 0;
  let skipped = 0;
  let failed = 0;
  let deduplicated = 0;
  const outputBySha = new Map<string, { photoKey: string; ocrPath: string }>();

  for (const photo of selectedPhotos) {
    const key = `${photo.year}_${photo.school}`;
    const ocrPath = path.join(ocrRoot, `${key}.ocr.json`);
    const metadataPath = path.join(path.dirname(photo.imagePath), `${key}.png.meta.json`);
    const attemptId = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    const attemptRoot = path.join(rawRoot, key, attemptId);
    const preprocessedPath = path.join(processedRoot, key, `${attemptId}.png`);
    const tsvPath = path.join(attemptRoot, `${key}.tsv`);
    const startedAt = new Date().toISOString();
    const started = process.hrtime.bigint();
    let inputSha256 = "";
    let stage: "integrity" | "preprocessing" | "engine" | "layout" = "integrity";

    try {
      inputSha256 = shaFile(photo.imagePath);
      const sourceMeta = fs.existsSync(metadataPath)
        ? JSON.parse(fs.readFileSync(metadataPath, "utf8"))
        : {};
      if (fs.existsSync(metadataPath)) {
        if (sourceMeta.sha256 && sourceMeta.sha256 !== inputSha256) {
          throw new Error(`source metadata SHA-256 mismatch: expected ${sourceMeta.sha256}, got ${inputSha256}`);
        }
      }

      if (fs.existsSync(ocrPath)) {
        if (!resume) throw new Error(`output already exists and will not be overwritten: ${ocrPath}`);
        const prior = JSON.parse(fs.readFileSync(ocrPath, "utf8"));
        if (!ocrOutputMatchesRun(prior, inputSha256, configurationSha256)) {
          throw new Error(`existing output provenance does not match current input/configuration: ${ocrPath}`);
        }
        if (!outputBySha.has(inputSha256)) outputBySha.set(inputSha256, { photoKey: key, ocrPath });
        skipped++;
        fs.appendFileSync(manifestPath, JSON.stringify({
          year: photo.year, school: photo.school, status: "skipped", inputSha256, ocrPath,
          configurationSha256, timestamp: new Date().toISOString(),
        }) + "\n");
        console.log(`[${key}] skipped (matching OCR output already exists)`);
        continue;
      }

      const existingOutput = outputBySha.get(inputSha256);
      if (existingOutput) {
        const sourceOutput = JSON.parse(fs.readFileSync(existingOutput.ocrPath, "utf8"));
        const duplicateOutput = {
          ...sourceOutput,
          meta: {
            ...sourceOutput.meta,
            source_url: sourceMeta.sourceUrl ?? null,
            source_page_url: sourceMeta.sourcePageUrl ?? null,
            retrieved_at: sourceMeta.capturedAt ?? null,
            academic_year: photo.year,
            school_code: photo.school,
            deduplicated_from: existingOutput.photoKey,
            source_elapsed_ms: sourceOutput.meta.elapsed_ms,
            elapsed_ms: 0,
          },
        };
        fs.writeFileSync(ocrPath, JSON.stringify(duplicateOutput, null, 2) + "\n", { flag: "wx" });
        deduplicated++;
        fs.appendFileSync(manifestPath, JSON.stringify({
          year: photo.year, school: photo.school, status: "deduplicated",
          inputSha256, ocrPath, deduplicatedFrom: existingOutput.photoKey,
          configurationSha256, timestamp: new Date().toISOString(),
        }) + "\n");
        console.log(`[${key}] reused OCR from identical image ${existingOutput.photoKey}`);
        continue;
      }

      ensureDir(path.dirname(preprocessedPath));
      ensureDir(attemptRoot);
      stage = "preprocessing";
      execFileSync(PYTHON, [PREPROCESSOR, photo.imagePath, preprocessedPath], {
        encoding: "utf8",
        timeout: 30000,
        windowsHide: true,
      });

      const env = {
        ...process.env,
        TESSDATA_PREFIX: TESSDATA,
        OMP_THREAD_LIMIT: "1",
      };
      stage = "engine";
      const result = spawnSync(TESSERACT, [
        preprocessedPath,
        path.join(attemptRoot, key),
        "--tessdata-dir", TESSDATA,
        "-l", LANGUAGE,
        "--oem", OEM,
        "--psm", PSM,
        "-c", "tessedit_create_tsv=1",
      ], { encoding: "utf8", timeout: 120000, windowsHide: true, env, maxBuffer: 256 * 1024 * 1024 });
      assertEngineSucceeded(result);
      const generatedTsvPath = path.join(attemptRoot, `${key}.tsv`);
      if (!fs.existsSync(generatedTsvPath)) throw new Error("Tesseract TSV output was not created");
      const tsvContent = fs.readFileSync(generatedTsvPath, "utf8");
      if (!tsvContent.trim()) throw new Error("Tesseract TSV output is empty");
      stage = "layout";
      const lines = parseTsvToWinRtFormat(tsvContent);
      const elapsedMs = Number(process.hrtime.bigint() - started) / 1_000_000;
      const ocrJson = {
        meta: {
          research_only: true,
          engine: engineVersion,
          language: LANGUAGE,
          pageSegmentationMode: Number(PSM),
          runnerVersion: RUNNER_VERSION,
          configurationSha256,
          trainedDataSha256,
          input_sha256: inputSha256,
          input_bytes: fs.statSync(photo.imagePath).size,
          width: sourceMeta.width ?? null,
          height: sourceMeta.height ?? null,
          elapsed_ms: Math.round(elapsedMs),
          raw_tsv: path.relative(ROOT, generatedTsvPath),
          preprocessing_image: path.relative(ROOT, preprocessedPath),
          source_url: sourceMeta.sourceUrl ?? null,
          source_page_url: sourceMeta.sourcePageUrl ?? null,
          retrieved_at: sourceMeta.capturedAt ?? null,
        },
        text: lines.map((line) => line.text).join("\n"),
        lines,
      };
      fs.writeFileSync(ocrPath, JSON.stringify(ocrJson, null, 2) + "\n", { flag: "wx" });
      outputBySha.set(inputSha256, { photoKey: key, ocrPath });
      processed++;
      const event = {
        year: photo.year, school: photo.school, status: lines.length ? "processed" : "empty_ocr",
        inputSha256, ocrPath, rawTsvPath: generatedTsvPath, configurationSha256,
        startedAt, completedAt: new Date().toISOString(), elapsedMs: Math.round(elapsedMs),
        lineCount: lines.length, wordCount: lines.reduce((sum, line) => sum + line.words.length, 0),
        warning: result.stderr?.trim() || null,
      };
      fs.appendFileSync(manifestPath, JSON.stringify(event) + "\n");
      console.log(`[${key}] OCR ${lines.length ? "complete" : "empty"}: ${event.lineCount} lines, ${event.wordCount} words, ${event.elapsedMs} ms`);
    } catch (error) {
      failed++;
      const message = error instanceof Error ? error.message : String(error);
      fs.appendFileSync(manifestPath, JSON.stringify({
        year: photo.year,
        school: photo.school,
        status: "failed",
        category: {
          integrity: "integrity_failure",
          preprocessing: "corrupt_image",
          engine: "engine_error",
          layout: "ocr_output_invalid",
        }[stage],
        inputSha256: inputSha256 || null, startedAt, completedAt: new Date().toISOString(), error: message,
      }) + "\n");
      console.error(`[${key}] failed: ${message}`);
    }
  }

  const summary = {
    research_only: true,
    runId: path.basename(runDir),
    generatedAt: new Date().toISOString(),
    engine: configuration,
    inputPhotos: photos.length,
    selectedPhotos: selectedPhotos.length,
    processed,
    skipped,
    deduplicated,
    failed,
    ocrExecutions: processed,
    apiCalls: 0,
    apiCost: 0,
  };
  const summaryPath = path.join(runDir, `summary-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", { flag: "wx" });
  console.log(`P6.10 Tesseract run=${path.basename(runDir)} processed=${processed} skipped=${skipped} failed=${failed}`);
  console.log(`Summary: ${path.relative(ROOT, summaryPath)}`);
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p69-batch-tesseract-ocr.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.stack ?? e.message : String(e));
    process.exit(1);
  });
}
