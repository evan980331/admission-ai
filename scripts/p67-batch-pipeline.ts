/**
 * P6.7-E 批次照片自動化管線 (research_only, offline, no network).
 *
 * 流程：取得來源 → 保存原始照片 → 雜湊去重 → OCR → 表格解析 → 校系映射
 * → 規則驗證 → 標準資料集 → 品質報告
 *
 * 特性：
 *   - 按年度、學校、校系批次執行
 *   - 支援中斷續跑（runId 基於輸入雜湊，重跑原地重寫）
 *   - 相同照片不重複處理（SHA-256 去重）
 *   - 解析器版本更新後可重新處理（版本號納入 runId）
 *   - 保留來源 URL、擷取時間、原始檔案雜湊、解析器版本、原始辨識結果及標準化結果
 *   - 五態分離：缺漏 / 無法辨識 / 不適用 / 有效 0 / 驗證失敗
 *   - 輸出 JSONL / CSV（機器可讀）
 *   - 人工複核佇列（正常資料自動通過）
 *
 * 用法：
 *   npx tsx scripts/p67-batch-pipeline.ts --year 114 --schools 001,002,008 [--out data/research/p67-batch]
 *   npx tsx scripts/p67-batch-pipeline --resume  # 續跑未完成的 run
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const RPT = path.join(ROOT, "data", "raw", "official");

function shaFile(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

export function readPngDimensions(pngPath: string): { width: number; height: number } {
  const header = Buffer.alloc(24);
  const fd = fs.openSync(pngPath, "r");
  try {
    const bytesRead = fs.readSync(fd, header, 0, header.length, 0);
    const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (bytesRead < header.length || !header.subarray(0, 8).equals(signature) ||
      header.toString("ascii", 12, 16) !== "IHDR") {
      throw new Error(`Invalid PNG header: ${pngPath}`);
    }
    const width = header.readUInt32BE(16);
    const height = header.readUInt32BE(20);
    if (width <= 0 || height <= 0) throw new Error(`Invalid PNG dimensions: ${pngPath}`);
    return { width, height };
  } finally {
    fs.closeSync(fd);
  }
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function argList(name: string): string[] {
  const out: string[] = [];
  let i = process.argv.indexOf(name);
  while (i >= 0) {
    out.push(process.argv[i + 1]);
    i = process.argv.indexOf(name, i + 1);
  }
  return out;
}

interface ProcessedPhoto {
  school: string;
  year: number;
  pngPath: string;
  ocrPath: string;
  metaPath: string;
  manifestPath: string | null;
  sha256: string;
  status: "pending" | "processed" | "skipped" | "failed";
  error?: string;
  runId?: string;
  runDir?: string;
}

interface BatchManifest {
  research_only: true;
  batchVersion: string;
  year: number;
  schools: string[];
  totalPhotos: number;
  processed: number;
  skipped: number;
  failed: number;
  photos: ProcessedPhoto[];
  generatedAt: string;
}

const BATCH_VERSION = "p67-batch-pipeline-v0.2.1";

function getPhotoPaths(year: number, school: string): {
  pngPath: string; ocrPath: string; metaPath: string; manifestPath: string | null;
} | null {
  const rptDir = path.join(RPT, String(year), "apply-sieve", "report");
  const pngPath = path.join(rptDir, `${year}_${school}.png`);
  const ocrRootArg = arg("--ocr-root");
  const ocrRoot = ocrRootArg ? path.resolve(ROOT, ocrRootArg) : rptDir;
  const ocrPath = path.join(ocrRoot, `${year}_${school}.ocr.json`);
  const metaPath = path.join(rptDir, `${year}_${school}.png.meta.json`);
  const manifestPath = path.join(rptDir, `${year}_${school}.manifest.json`);
  if (!fs.existsSync(pngPath)) return null;
  return { pngPath, ocrPath, metaPath, manifestPath: fs.existsSync(manifestPath) ? manifestPath : null };
}

/**
 * 檢查是否已有相同輸入的 run 目錄（去重/續跑）。
 * runId 基於：年、校、照片 SHA、OCR SHA、meta SHA、manifest SHA、pipeline 版本。
 */
function findExistingRun(outRoot: string, year: number, school: string, hashes: Record<string, string>): string | null {
  const p67Root = path.join(outRoot);
  if (!fs.existsSync(p67Root)) return null;
  for (const d of fs.readdirSync(p67Root)) {
    const dir = path.join(p67Root, d);
    if (!fs.statSync(dir).isDirectory()) continue;
    const manifestPath = path.join(dir, "run-manifest.md");
    if (!fs.existsSync(manifestPath)) continue;
    const content = fs.readFileSync(manifestPath, "utf8");
    // 檢查是否為同一校、同年、同輸入
    const schoolMatch = content.match(/- school: (\d+)/);
    const yearMatch = content.match(/- academic_year: (\d+)/);
    if (schoolMatch?.[1] !== school || yearMatch?.[1] !== String(year)) continue;
    if (!content.includes(`- batch_version: ${BATCH_VERSION}`)) continue;
    // 比對輸入雜湊
    let hashMatch = true;
    for (const [k, v] of Object.entries(hashes)) {
      if (!content.includes(`${k}: ${v}`)) { hashMatch = false; break; }
    }
    if (hashMatch) return d;
  }
  return null;
}

async function main(): Promise<void> {
  const yearStr = arg("--year");
  const schoolsStr = arg("--schools");
  const resume = process.argv.includes("--resume");
  const outArg = arg("--out");
  if (resume && !outArg) {
    console.error("--resume requires --out pointing to an existing run directory");
    process.exit(2);
  }
  const batchRunId = new Date().toISOString().replace(/[:.]/g, "-");
  const outRoot = outArg
    ? path.resolve(ROOT, outArg)
    : path.join(ROOT, "data", "research", "p67-batch", batchRunId);
  const outputExists = fs.existsSync(outRoot);
  if (outputExists && !resume) {
    console.error(`Output run already exists; choose a new --out or use --resume: ${outRoot}`);
    process.exit(2);
  }
  if (resume && !outputExists) {
    console.error(`Cannot resume missing run directory: ${outRoot}`);
    process.exit(2);
  }

  if (!yearStr || !schoolsStr) {
    console.error("用法：npx tsx scripts/p67-batch-pipeline.ts --year <年> --schools <代碼,代碼,...> [--out <目錄>] [--resume]");
    process.exit(2);
  }

  const year = Number(yearStr);
  const schools = schoolsStr.split(",").map((s) => s.trim()).filter(Boolean);

  console.log(`[p67-batch] year=${year} schools=${schools.join(",")} out=${outRoot} ocrRoot=${arg("--ocr-root") ?? "source report"} resume=${resume}`);

  // ---- 發現待處理照片 ----
  const photos: ProcessedPhoto[] = [];
  for (const school of schools) {
    const paths = getPhotoPaths(year, school);
    if (!paths) {
      console.warn(`[p67-batch] 找不到照片：${year}_${school}.png (跳過)`);
      photos.push({
        school, year, pngPath: "", ocrPath: "", metaPath: "", manifestPath: null,
        sha256: "", status: "failed", error: "photo not found",
      });
      continue;
    }
    let sha256 = "";
    try { sha256 = shaFile(paths.pngPath); } catch { sha256 = ""; }
    photos.push({
      school, year,
      pngPath: paths.pngPath, ocrPath: paths.ocrPath,
      metaPath: paths.metaPath, manifestPath: paths.manifestPath,
      sha256, status: "pending",
    });
  }

  console.log(`[p67-batch] 發現照片：${photos.length} 張（其中已有檔案 ${photos.filter((p) => p.status !== "failed").length} 張）`);

  fs.mkdirSync(outRoot, { recursive: true });

  // ---- 載入既有 batch manifest（續跑） ----
  const summaryId = new Date().toISOString().replace(/[:.]/g, "-");
  const batchManifestPath = path.join(outRoot, `batch-manifest-${summaryId}.json`);

  // ---- 處理每張照片 ----
  const results: ProcessedPhoto[] = [];
  let processed = 0, skipped = 0, failed = 0;

  for (const photo of photos) {
    if (photo.status === "failed") {
      results.push(photo);
      failed++;
      continue;
    }

    // 計算輸入雜湊
    const hashes: Record<string, string> = {};
    try {
      hashes[`report/${year}_${photo.school}.png`] = shaFile(photo.pngPath);
      hashes[`report/${year}_${photo.school}.ocr.json`] = shaFile(photo.ocrPath);
      hashes[`report/${year}_${photo.school}.png.meta.json`] = shaFile(photo.metaPath);
      if (photo.manifestPath) {
        hashes[`report/${year}_${photo.school}.manifest.json`] = shaFile(photo.manifestPath);
      }
    } catch (e) {
      console.warn(`[p67-batch] 雜湊計算失敗 ${photo.school}: ${e}`);
      results.push({ ...photo, status: "failed", error: String(e) });
      failed++;
      continue;
    }

    // 續跑：檢查是否已有相同輸入的 run
    if (resume) {
      const existingRun = findExistingRun(outRoot, year, photo.school, hashes);
      if (existingRun) {
        console.log(`[p67-batch] 跳過（已存在相同輸入 run）：${year}_${photo.school} -> ${existingRun}`);
        results.push({ ...photo, status: "skipped", runId: existingRun, runDir: path.join(outRoot, existingRun) });
        skipped++;
        continue;
      }
    }

    // 執行單校管線（呼叫 p67-photo-pipeline 的邏輯，這裡內聯以避免子行程開銷）
    try {
      const runId = crypto.createHash("sha256")
        .update(JSON.stringify({
          v: BATCH_VERSION, batchRunId, year, school: photo.school, hashes,
          parserVersion: "photo-standardize-v0.1.0",
        }))
        .digest("hex").slice(0, 12);

      const runDir = path.join(outRoot, runId);
      fs.mkdirSync(runDir, { recursive: false });

      // 讀取 meta
      const meta = JSON.parse(fs.readFileSync(photo.metaPath, "utf8"));
      if (meta.sha256 && meta.sha256 !== photo.sha256) {
        throw new Error(`photo metadata SHA-256 mismatch: expected ${meta.sha256}, got ${photo.sha256}`);
      }
      const imageDimensions = readPngDimensions(photo.pngPath);

      // 讀取 OCR
      const ocrRaw = JSON.parse(fs.readFileSync(photo.ocrPath, "utf8"));
      if (!Array.isArray(ocrRaw) && ocrRaw.meta?.input_sha256 &&
        ocrRaw.meta.input_sha256 !== photo.sha256) {
        throw new Error(`OCR input SHA-256 mismatch: expected ${photo.sha256}, got ${ocrRaw.meta.input_sha256}`);
      }
      // Support both WinRT format (array of {text, words}) and Tesseract format ({meta, lines})
      const ocrLines = Array.isArray(ocrRaw)
        ? ocrRaw.map((l: any) => l.words ?? [])
        : (ocrRaw.lines ?? []).map((l: any) => l.words ?? []);

      // 動態 import 管線模組（避免在非主模組中頂層 await）
      const { parseImage } = await import("../src/data/sieve/photo-parse");
      const { verifyImage } = await import("../src/data/sieve/photo-verify");
      const { standardizeOcrWordsInput, summarizeStandardize, PHOTO_STANDARDIZE_VERSION } =
        await import("../src/data/sieve/photo-standardize");
      const { verifyRecord, summarizeRules } = await import("../src/data/sieve/photo-rules");

      const input = {
        imagePath: photo.pngPath,
        imageSha256: photo.sha256,
        imageWidth: imageDimensions.width,
        imageHeight: imageDimensions.height,
        ocrLines,
      };
      const { pathA, pathB } = parseImage(input);
      fs.writeFileSync(
        path.join(runDir, "raw-ocr.json"),
        fs.readFileSync(photo.ocrPath),
        { flag: "wx" },
      );

      // 交叉驗證（若有 GT）
      const gtPath = path.join(path.dirname(photo.pngPath), `${year}_${photo.school}.groundtruth.json`);
      let gtByCode: Map<string, { semantic: string; text: string }[]> | null = null;
      if (fs.existsSync(gtPath)) {
        const gtRaw = JSON.parse(fs.readFileSync(gtPath, "utf8")) as {
          rows: { code: string; gender?: string; name?: string; quota?: string; s1?: string; eq?: string }[];
        };
        gtByCode = new Map();
        for (const r of gtRaw.rows) {
          const fields: { semantic: string; text: string }[] = [];
          if (r.gender) fields.push({ semantic: "gender", text: r.gender });
          if (r.name) fields.push({ semantic: "name", text: r.name });
          if (r.quota) fields.push({ semantic: "quota", text: r.quota });
          if (r.s1) fields.push({ semantic: "s1", text: r.s1 });
          if (r.eq) fields.push({ semantic: "eq", text: r.eq });
          gtByCode.set(r.code, fields);
        }
      }

      const verifyResult = verifyImage(pathA, pathB, gtByCode, year, photo.school);

      // 標準化
      const columnZones = [
        { semantic: "code", x0: 0, x1: 90 },
        { semantic: "gender", x0: 90, x1: 145 },
        { semantic: "name", x0: 145, x1: 520 },
        { semantic: "quota", x0: 520, x1: 620 },
        { semantic: "check", x0: 620, x1: 790 },
        { semantic: "mult", x0: 790, x1: 1000 },
        { semantic: "s1", x0: 1000, x1: 1180 },
        { semantic: "eq", x0: 1180, x1: 1450 },
      ];

      // 扁平化 OCR words
      const ocrWords = ocrLines.flat();

      const stdOpts = {
        academicYear: year,
        schoolCode: photo.school,
        sourceUrl: meta.sourceUrl as string,
        sourcePageUrl: meta.sourcePageUrl as string,
        capturedAt: meta.capturedAt as string | null,
        sha256: photo.sha256,
        originVerified: meta.origin_verified ?? false,
        imageWidth: imageDimensions.width,
        imageHeight: imageDimensions.height,
        imagePath: photo.pngPath,
        columnZones,
      };

      // 獨立欄位提取（以 FIELD_X_ZONES x 位置為準，不依賴 parser column semantics）
      const standardized = standardizeOcrWordsInput(ocrWords, stdOpts);
      const ruleResults = standardized.map((r) => verifyRecord(r));
      const stdSummary = summarizeStandardize(standardized);
      const ruleSummary = summarizeRules(ruleResults);

      // 輸出
      const standardizedOut = standardized.map((r) => ({
        research_only: true,
        academicYear: r.academicYear,
        schoolCode: r.schoolCode,
        departmentCode: r.departmentCode,
        departmentName: r.departmentName,
        groupName: r.groupName,
        programType: r.programType,
        identityKey: r.identityKey,
        quota: r.quota,
        genderRequirement: r.genderRequirement,
        checkStandards: r.checkStandards,
        multipliers: r.multipliers,
        screeningOrder: r.screeningOrder,
        eqFlag: r.eqFlag,
        needsReview: r.needsReview,
        reviewReasons: r.reviewReasons,
        parserVersion: r.parserVersion,
        provenance: r.provenance,
        rowLocation: r.rowLocation,
        raw: {
          code: r.raw.code, rowId: r.raw.rowId, y0: r.raw.y0, y1: r.raw.y1,
          fields: r.raw.fields.map((f) => ({
            semantic: f.semantic, columnId: f.columnId, text: f.text,
            kind: f.kind, tokenOrders: f.tokenOrders, confidence: f.confidence,
            evidence: f.evidence, needsReview: f.needsReview, reviewNote: f.reviewNote,
          })),
          rawRowText: r.raw.rawRowText,
        },
      }));

      fs.writeFileSync(path.join(runDir, "standardized.json"), JSON.stringify(standardizedOut, null, 1) + "\n");
      fs.writeFileSync(path.join(runDir, "rules.json"), JSON.stringify(ruleResults.map((rv, i) => ({
        code: rv.code, overall: rv.overall, violations: rv.violations,
        autoPass: rv.autoPass, needsHumanReview: rv.needsHumanReview, standardizedIndex: i,
      })), null, 1) + "\n");

      const reviewQueue = standardized
        .map((r, i) => ({
          ...r,
          ruleOverall: ruleResults[i]?.overall,
          ruleViolations: ruleResults[i]?.violations,
          needsHumanReview: ruleResults[i]?.needsHumanReview ?? true,
        }))
        .filter((r) => r.needsReview || r.needsHumanReview);
      fs.writeFileSync(path.join(runDir, "review-queue.json"), JSON.stringify({
        research_only: true, runId, school: photo.school, count: reviewQueue.length, items: reviewQueue,
      }, null, 1) + "\n");

      const quality = {
        research_only: true, runId, school: photo.school, academicYear: year,
        imageSha256: photo.sha256, sourceUrl: meta.sourceUrl,
        sourcePageUrl: meta.sourcePageUrl, capturedAt: meta.capturedAt,
        ocr: {
          engine: Array.isArray(ocrRaw) ? "legacy-unidentified" : ocrRaw.meta?.engine ?? "unidentified",
          language: Array.isArray(ocrRaw) ? null : ocrRaw.meta?.language ?? null,
          elapsedMs: Array.isArray(ocrRaw) ? null : ocrRaw.meta?.elapsed_ms ?? null,
          inputSha256: Array.isArray(ocrRaw) ? null : ocrRaw.meta?.input_sha256 ?? null,
          outputSha256: hashes[`report/${year}_${photo.school}.ocr.json`],
          provenanceStatus: Array.isArray(ocrRaw) || !ocrRaw.meta?.input_sha256
            ? "legacy_unverified"
            : "sha256_verified",
        },
        parserVersion: PHOTO_STANDARDIZE_VERSION,
        originVerified: meta.origin_verified ?? false,
        pipeline: {
          totalPhotos: 1, ocrWords: ocrLines.flat().length,
          imageWidth: imageDimensions.width, imageHeight: imageDimensions.height,
          pathARows: pathA.rows.length, pathBRows: pathB.rows.length,
          standardizedRows: stdSummary.totalRows, validCodeRows: stdSummary.validCodeRows,
          missingQuota: stdSummary.missingQuota,
        },
        verification: verifyResult.summary,
        standardization: stdSummary,
        rules: ruleSummary,
        autoPassRate: ruleSummary.autoPass / Math.max(1, ruleSummary.total),
        reviewRate: ruleSummary.needsHumanReview / Math.max(1, ruleSummary.total),
        generatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(path.join(runDir, "quality.json"), JSON.stringify(quality, null, 1) + "\n");

      const manifestLines = [
        `# P6.7-E Batch Photo Pipeline Run ${runId}`,
        `- batch_version: ${BATCH_VERSION}`,
        `- school: ${photo.school}`,
        `- academic_year: ${year}`,
        `- image: ${photo.pngPath}`,
        `- image_sha256: ${photo.sha256}`,
        `- ocr: ${photo.ocrPath}`,
        `- ocr_sha256: ${hashes[`report/${year}_${photo.school}.ocr.json`]}`,
        `- ocr_input_sha256: ${Array.isArray(ocrRaw) ? "legacy-unverified" : ocrRaw.meta?.input_sha256 ?? "not-recorded"}`,
        `- parser_version: ${PHOTO_STANDARDIZE_VERSION}`,
        `- research_only: true`,
        ...Object.entries(hashes).map(([k, v]) => `- ${k}: ${v}`),
      ];
      fs.writeFileSync(path.join(runDir, "run-manifest.md"), manifestLines.join("\n") + "\n");

      results.push({ ...photo, status: "processed", runId, runDir });
      processed++;
      console.log(`[p67-batch] 處理完成：${year}_${photo.school} -> run ${runId} ` +
        `(rows=${stdSummary.totalRows}, autoPass=${ruleSummary.autoPass}, review=${ruleSummary.needsHumanReview})`);
    } catch (e) {
      console.error(`[p67-batch] 處理失敗 ${year}_${photo.school}: ${String(e).slice(0, 300)}`);
      results.push({ ...photo, status: "failed", error: String(e).slice(0, 300) });
      failed++;
    }
  }

  // ---- 寫入 batch manifest ----
  const manifest: BatchManifest = {
    research_only: true,
    batchVersion: BATCH_VERSION,
    year,
    schools,
    totalPhotos: photos.length,
    processed,
    skipped,
    failed,
    photos: results,
    generatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(batchManifestPath, JSON.stringify(manifest, null, 1) + "\n", { flag: "wx" });

  // ---- 輸出 JSONL（機器可讀，所有標準化紀錄合併） ----
  const jsonlPath = path.join(outRoot, `standardized-${year}-${summaryId}.jsonl`);
  const jsonlLines: string[] = [];
  for (const r of results) {
    if (r.status !== "processed" || !r.runDir) continue;
    const stdPath = path.join(r.runDir, "standardized.json");
    if (!fs.existsSync(stdPath)) continue;
    const stdData = JSON.parse(fs.readFileSync(stdPath, "utf8"));
    for (const row of stdData) {
      jsonlLines.push(JSON.stringify(row));
    }
  }
  fs.writeFileSync(jsonlPath, jsonlLines.join("\n") + "\n", { flag: "wx" });

  // ---- 輸出 CSV（機器可讀，扁平化） ----
  const csvPath = path.join(outRoot, `standardized-${year}-${summaryId}.csv`);
  const csvHeader = "schoolCode,departmentCode,departmentName,groupName,quota,genderRequirement,screeningOrder,eqFlag,needsReview,reviewReasons,identityKey,parserVersion,sourceUrl,sha256";
  const csvRows: string[] = [csvHeader];
  for (const r of results) {
    if (r.status !== "processed" || !r.runDir) continue;
    const stdPath = path.join(r.runDir, "standardized.json");
    if (!fs.existsSync(stdPath)) continue;
    const stdData = JSON.parse(fs.readFileSync(stdPath, "utf8"));
    for (const row of stdData) {
      const esc = (v: any) => String(v ?? "").replace(/"/g, '""');
      csvRows.push([
        esc(row.schoolCode), esc(row.departmentCode), esc(row.departmentName),
        esc(row.groupName), esc(row.quota), esc(row.genderRequirement),
        esc(row.screeningOrder), esc(row.eqFlag), esc(row.needsReview),
        esc(row.reviewReasons.join("; ")), esc(row.identityKey),
        esc(row.parserVersion), esc(row.provenance.sourceUrl), esc(row.provenance.sha256),
      ].join(","));
    }
  }
  fs.writeFileSync(csvPath, csvRows.join("\n") + "\n", { flag: "wx" });

  console.log(`\n========================================`);
  console.log(`P6.7-E 批次處理完成`);
  console.log(`總數: ${manifest.totalPhotos}，處理: ${processed}，跳過: ${skipped}，失敗: ${failed}`);
  console.log(`JSONL: ${jsonlPath}`);
  console.log(`CSV: ${csvPath}`);
  console.log(`Manifest: ${batchManifestPath}`);
  console.log(`========================================`);
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p67-batch-pipeline.ts") ?? false;
if (isMain) {
  main().catch((e) => { console.error(String(e).slice(0, 500)); process.exit(1); });
}
