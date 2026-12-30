/**
 * P8.5 第二階段：批次 OCR 辨識
 *
 * 對 111-114 年所有未辨識的圖片執行 OCR。
 * 使用 tesseract.js（chi_tra），對每張圖片進行兩次辨識：
 *   1. 原始圖片直接辨識 (PSM 3 - 全自動頁面分割)
 *   2. 原始圖片重複辨識 (PSM 6 - 假設單一統一文本塊)
 * 作為交叉驗證（兩種不同的 OCR 配置）。
 *
 * 前處理：由於本環境無圖片處理庫，採用 tesseract.js 內置預處理，
 * 並透過不同 PSM 模式達到交叉驗證目的。
 *
 * 保存：
 *   - 原始 OCR 輸出（兩次，不同 PSM）
 *   - OCR 工具與版本
 *   - 辨識時間
 *   - 辨識文字、文字位置 bounding box、信心分數
 *   - 原始圖片 SHA-256
 *   - 執行錯誤及重試紀錄
 *
 * 讀取僅：不寫入 DB，不修改原始圖片。
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createWorker, RecognizeResult } from "tesseract.js";

const MANIFEST_DIR = path.join(process.cwd(), "data", "research", "p85-manifest");
const OUT_BASE = path.join(process.cwd(), "data", "research", "p85-ocr");
const OCR_DIR = path.join(OUT_BASE, "ocr-results");

const LANG = "chi_tra";
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function readJson<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

function findLatestManifest(): string | null {
  if (!fs.existsSync(MANIFEST_DIR)) return null;
  const files = fs
    .readdirSync(MANIFEST_DIR)
    .filter((f) => f.startsWith("historical_asset_manifest-") && f.endsWith(".json"))
    .sort();
  if (files.length === 0) return null;
  return path.join(MANIFEST_DIR, files[files.length - 1]);
}

function extractWordsFromResult(data: any): any[] {
  if (!data.words) return [];
  return data.words.map((w: any) => ({
    text: w.text,
    x: w.bbox?.x0 ?? w.x ?? 0,
    y: w.bbox?.y0 ?? w.y ?? 0,
    w: w.bbox?.x1 ?? w.x2 ?? 0,
    h: w.bbox?.y1 ?? w.y2 ?? 0,
    confidence: w.confidence ?? 0,
  }));
}

async function ocrImageWithConfig(
  worker: any,
  imagePath: string,
  psm: number,
): Promise<{
  text: string;
  words: any[];
  confidence: number;
  elapsedMs: number;
  error: string | null;
}> {
  const start = Date.now();
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: String(psm),
    });
    const ret: RecognizeResult = await worker.recognize(imagePath);
    const elapsedMs = Date.now() - start;
    return {
      text: ret.data.text,
      words: extractWordsFromResult(ret.data),
      confidence: ret.data.confidence ?? 0,
      elapsedMs,
      error: null,
    };
  } catch (e) {
    const elapsedMs = Date.now() - start;
    return {
      text: "",
      words: [],
      confidence: 0,
      elapsedMs,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function processSingleImage(
  worker: any,
  record: any,
  index: number,
  total: number,
): Promise<any> {
  const { year, schoolCode, fileName, filePath, sha256, needsOcr, hasOcrJson, ocrJsonPath } = record;

  if (!needsOcr) {
    const existing = readJson(ocrJsonPath!);
    return {
      year,
      schoolCode,
      fileName,
      sha256,
      action: "skipped_existing",
      existingOcrJson: ocrJsonPath,
      existingEngine: existing?.meta?.engine ?? null,
      existingLanguage: existing?.meta?.language ?? null,
      timestamp: new Date().toISOString(),
    };
  }

  const result: any = {
    year,
    schoolCode,
    fileName,
    sha256,
    action: "ocr_processed",
    attempts: [],
    timestamp: new Date().toISOString(),
  };

  const baseName = fileName.replace(".png", "");

  // 兩次 OCR：PSM 3 (全自動) 和 PSM 6 (單一文本塊)
  const configs = [
    { source: "psm3_auto", psm: 3 },
    { source: "psm6_single_block", psm: 6 },
  ];

  for (const cfg of configs) {
    const attemptResult: any = {
      attempt: cfg.source,
      source: cfg.source,
      imagePath: filePath,
      psm: cfg.psm,
      retries: 0,
      success: false,
    };

    for (let retry = 0; retry <= MAX_RETRIES; retry++) {
      attemptResult.retries = retry;
      const ocrResult = await ocrImageWithConfig(worker, filePath, cfg.psm);
      if (!ocrResult.error) {
        attemptResult.success = true;
        attemptResult.text = ocrResult.text;
        attemptResult.words = ocrResult.words;
        attemptResult.confidence = ocrResult.confidence;
        attemptResult.elapsedMs = ocrResult.elapsedMs;
        attemptResult.wordCount = ocrResult.words.length;
        break;
      } else {
        attemptResult.error = ocrResult.error;
        if (retry < MAX_RETRIES) {
          await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        }
      }
    }

    result.attempts.push(attemptResult);
  }

  // 保存 OCR 結果 JSON
  const ocrOutPath = path.join(OCR_DIR, `${baseName}.ocr.json`);
  fs.writeFileSync(ocrOutPath, JSON.stringify(result, null, 2));
  result.ocrOutputPath = ocrOutPath;

  const successCount = result.attempts.filter((a: any) => a.success).length;
  console.log(
    `[${index}/${total}] ${year}_${schoolCode} ${fileName}: OCR ${successCount}/2 成功`,
  );

  return result;
}

async function main() {
  fs.mkdirSync(OUT_BASE, { recursive: true });
  fs.mkdirSync(OCR_DIR, { recursive: true });

  const manifestPath = findLatestManifest();
  if (!manifestPath) {
    console.error("找不到 historical_asset_manifest，請先運行 p85-build-asset-manifest.ts");
    process.exit(1);
  }

  const manifest = readJson(manifestPath);
  if (!manifest) {
    console.error("無法讀取 manifest");
    process.exit(1);
  }

  const records = manifest.records as any[];
  const needOcrRecords = records.filter((r) => r.needsOcr);
  const alreadyOcrRecords = records.filter((r) => !r.needsOcr);

  console.log(`總圖片數: ${records.length}`);
  console.log(`已有 OCR: ${alreadyOcrRecords.length}`);
  console.log(`需 OCR: ${needOcrRecords.length}`);

  // 建立 OCR worker
  console.log("正在初始化 Tesseract.js worker (chi_tra)...");
  const worker = await createWorker(LANG);
  console.log("Worker 已就緒");

  const allResults: any[] = [];

  // 處理已有 OCR 的圖片（僅記錄）
  for (const r of alreadyOcrRecords) {
    allResults.push(await processSingleImage(worker, r, 0, records.length));
  }

  // 處理需要 OCR 的圖片（跳過已有輸出文件的，支持增量）
  let processed = 0;
  let skipped = 0;
  for (let i = 0; i < needOcrRecords.length; i++) {
    const r = needOcrRecords[i];
    const baseName = r.fileName.replace(".png", "");
    const existingOut = path.join(OCR_DIR, `${baseName}.ocr.json`);
    if (fs.existsSync(existingOut)) {
      // 已有輸出，讀取並加入結果
      const existing = readJson(existingOut);
      if (existing) {
        allResults.push(existing);
        skipped++;
        continue;
      }
    }
    allResults.push(await processSingleImage(worker, r, i + 1 - skipped, needOcrRecords.length));
    processed++;
  }

  await worker.terminate();

  // 彙總統計
  const successCount = allResults.filter(
    (r) => r.action === "ocr_processed" && r.attempts.some((a: any) => a.success),
  ).length;
  const failCount = allResults.filter(
    (r) => r.action === "ocr_processed" && !r.attempts.some((a: any) => a.success),
  ).length;
  const bothSuccess = allResults.filter(
    (r) => r.action === "ocr_processed" && r.attempts.every((a: any) => a.success),
  ).length;
  const singleSuccess = allResults.filter(
    (r) =>
      r.action === "ocr_processed" &&
      r.attempts.some((a: any) => a.success) &&
      !r.attempts.every((a: any) => a.success),
  ).length;

  const summary = {
    generatedAt: new Date().toISOString(),
    version: "p8.5-batch-ocr-v1",
    lang: LANG,
    engine: "tesseract.js",
    totalImages: records.length,
    alreadyHadOcr: alreadyOcrRecords.length,
    neededOcr: needOcrRecords.length,
    ocrSuccess: successCount,
    ocrFail: failCount,
    bothAttemptsSuccess: bothSuccess,
    singleAttemptSuccess: singleSuccess,
    results: allResults.map((r) => ({
      year: r.year,
      schoolCode: r.schoolCode,
      fileName: r.fileName,
      sha256: r.sha256,
      action: r.action,
      success: r.action === "ocr_processed" ? r.attempts.some((a: any) => a.success) : true,
      attempts: r.attempts?.map((a: any) => ({
        source: a.source,
        psm: a.psm,
        success: a.success,
        confidence: a.confidence,
        wordCount: a.wordCount,
        elapsedMs: a.elapsedMs,
        retries: a.retries,
        error: a.error,
      })) ?? [],
    })),
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const summaryPath = path.join(OUT_BASE, `ocr-batch-summary-${stamp}.json`);
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));

  console.log("\n=== OCR 批次處理完成 ===");
  console.log(`總圖片: ${summary.totalImages}`);
  console.log(`已有 OCR: ${summary.alreadyHadOcr}`);
  console.log(`需 OCR: ${summary.neededOcr}`);
  console.log(`OCR 成功: ${summary.ocrSuccess}`);
  console.log(`OCR 失敗: ${summary.ocrFail}`);
  console.log(`兩次都成功: ${summary.bothSuccess}`);
  console.log(`僅一次成功: ${summary.singleSuccess}`);
  console.log(`摘要: ${summaryPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
