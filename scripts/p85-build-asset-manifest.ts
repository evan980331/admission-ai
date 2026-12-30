/**
 * P8.5 第一階段：建立歷史資產清單 (historical_asset_manifest)
 *
 * 掃描 111-114 年所有原始 PNG 圖片，計算 SHA-256，檢查完整性，
 * 對應現有 OCR 結果，輸出完整的檔案清單。
 *
 * 讀取僅：不寫入 DB，不修改圖片，不修改既有資料。
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const YEARS = [111, 112, 113, 114];
const PHOTO_BASE = path.join(process.cwd(), "data", "raw", "official");
const OUT_DIR = path.join(process.cwd(), "data", "research", "p85-manifest");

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

function yearDir(year: number): string {
  return path.join(PHOTO_BASE, String(year), "apply-sieve", "report");
}

function isValidPng(buffer: Buffer): boolean {
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  const expected = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buffer.length < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (buffer[i] !== expected[i]) return false;
  }
  return true;
}

function hasIEND(buffer: Buffer): boolean {
  // 檢查是否有 IEND chunk (PNG 結束標記 "IEND" = 49 45 4E 44)
  for (let i = 0; i < buffer.length - 4; i++) {
    if (
      buffer[i] === 0x49 &&
      buffer[i + 1] === 0x45 &&
      buffer[i + 2] === 0x4e &&
      buffer[i + 3] === 0x44
    ) {
      return true;
    }
  }
  return false;
}

interface AssetRecord {
  year: number;
  schoolCode: string;
  fileName: string;
  filePath: string;
  sizeBytes: number;
  sha256: string;
  validPng: boolean;
  hasIEND: boolean;
  hasOcrJson: boolean;
  ocrJsonPath: string | null;
  ocrJsonExists: boolean;
  metaPath: string | null;
  meta: any | null;
  manifestPath: string | null;
  manifest: any | null;
  groundTruthPath: string | null;
  groundTruth: any | null;
  candidatesPath: string | null;
  candidates: any | null;
  pdfPath: string | null;
  ocrEngine: string | null;
  ocrLanguage: string | null;
  ocrInputSha256: string | null;
  needsOcr: boolean;
  issues: string[];
}

function buildAsset(year: number): AssetRecord[] {
  const dir = yearDir(year);
  if (!fs.existsSync(dir)) {
    console.warn(`目錄不存在：${dir}`);
    return [];
  }

  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".png"));
  const records: AssetRecord[] = [];

  for (const f of files.sort()) {
    const fullPath = path.join(dir, f);
    const stat = fs.statSync(fullPath);
    const buffer = fs.readFileSync(fullPath);
    const sha = sha256File(fullPath);

    // 從文件名提取學校代碼：格式如 111_001.png
    const match = f.match(/^(\d+)_(\d+)\.png$/);
    const schoolCode = match ? match[2] : null;

    const ocrJson = f.replace(".png", ".ocr.json");
    const metaJson = f.replace(".png", ".png.meta.json");
    const manifestJson = f.replace(".png", ".manifest.json");
    const gtJson = f.replace(".png", ".groundtruth.json");
    const candidatesJson = f.replace(".png", ".candidates.json");
    const candidatesCsv = f.replace(".png", ".candidates.csv");
    const pdfFile = f.replace(".png", ".imgonly.pdf");
    const pdfOcrFile = f.replace(".png", ".ocred.pdf");

    const ocrPath = path.join(dir, ocrJson);
    const metaPath = path.join(dir, metaJson);
    const manifestPath = path.join(dir, manifestJson);
    const gtPath = path.join(dir, gtJson);
    const candPath = path.join(dir, candidatesJson);
    const candCsvPath = path.join(dir, candidatesCsv);
    const pdfPath = path.join(dir, pdfFile);
    const pdfOcrPath = path.join(dir, pdfOcrFile);

    const meta = readJson(metaPath);
    const manifest = readJson(manifestPath);
    const groundTruth = readJson(gtPath);
    const candidates = readJson(candPath) || readJson(candCsvPath);

    const validPng = isValidPng(buffer);
    const hasIend = hasIEND(buffer);
    const hasOcrJson = fs.existsSync(ocrPath);
    const ocrMeta = hasOcrJson ? readJson(ocrPath) : null;

    const issues: string[] = [];
    if (!validPng) issues.push("invalid_png_signature");
    if (!hasIend) issues.push("missing_iend_chunk");
    if (!hasOcrJson) issues.push("missing_ocr_json");
    if (!meta) issues.push("missing_meta_json");
    if (!manifest) issues.push("missing_manifest_json");

    let ocrEngine: string | null = null;
    let ocrLanguage: string | null = null;
    let ocrInputSha: string | null = null;
    if (ocrMeta?.meta) {
      ocrEngine = ocrMeta.meta.engine ?? null;
      ocrLanguage = ocrMeta.meta.language ?? null;
      ocrInputSha = ocrMeta.meta.input_sha256 ?? null;
      if (ocrInputSha !== sha) {
        issues.push("ocr_sha_mismatch");
      }
    }

    records.push({
      year,
      schoolCode: schoolCode ?? "unknown",
      fileName: f,
      filePath: fullPath,
      sizeBytes: stat.size,
      sha256: sha,
      validPng,
      hasIEND: hasIend,
      hasOcrJson,
      ocrJsonPath: hasOcrJson ? ocrPath : null,
      ocrJsonExists: hasOcrJson,
      metaPath: fs.existsSync(metaPath) ? metaPath : null,
      meta,
      manifestPath: fs.existsSync(manifestPath) ? manifestPath : null,
      manifest,
      groundTruthPath: fs.existsSync(gtPath) ? gtPath : null,
      groundTruth,
      candidatesPath:
        fs.existsSync(candPath) ? candPath : fs.existsSync(candCsvPath) ? candCsvPath : null,
      candidates,
      pdfPath: fs.existsSync(pdfPath) ? pdfPath : null,
      ocrEngine,
      ocrLanguage,
      ocrInputSha: ocrInputSha,
      needsOcr: !hasOcrJson,
      issues,
    });
  }

  return records;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const allRecords: AssetRecord[] = [];
  const yearSummary: Array<{
    year: number;
    total: number;
    valid: number;
    invalid: number;
    withOcr: number;
    withoutOcr: number;
    withIssues: number;
    uniqueShas: number;
    duplicateShas: number;
  }> = [];

  const shaToRecords: Record<string, AssetRecord[]> = {};

  for (const year of YEARS) {
    const records = buildAsset(year);
    allRecords.push(...records);

    for (const r of records) {
      (shaToRecords[r.sha256] ??= []).push(r);
    }

    const valid = records.filter((r) => r.validPng && r.hasIEND).length;
    const invalid = records.length - valid;
    const withOcr = records.filter((r) => r.hasOcrJson).length;
    const withoutOcr = records.filter((r) => !r.hasOcrJson).length;
    const withIssues = records.filter((r) => r.issues.length > 0).length;
    const uniqueShas = new Set(records.map((r) => r.sha256)).size;
    const dupGroups = Object.entries(shaToRecords).filter(
      ([, rs]) => rs.length > 1 && rs.every((r) => r.year === year)
    );
    const duplicateShas = dupGroups.reduce((sum, [, rs]) => sum + rs.length - 1, 0);

    yearSummary.push({
      year,
      total: records.length,
      valid,
      invalid,
      withOcr,
      withoutOcr,
      withIssues,
      uniqueShas,
      duplicateShas,
    });
  }

  // 全局重複檢查
  const allDupGroups = Object.entries(shaToRecords).filter(([, rs]) => rs.length > 1);
  const totalDuplicateShas = allDupGroups.reduce((sum, [, rs]) => sum + rs.length - 1, 0);

  const manifest = {
    generatedAt: new Date().toISOString(),
    version: "p8.5-asset-manifest-v1",
    years: YEARS,
    totals: {
      totalPhotos: allRecords.length,
      validPng: allRecords.filter((r) => r.validPng && r.hasIEND).length,
      invalidPng: allRecords.filter((r) => !r.validPng || !r.hasIEND).length,
      withOcrJson: allRecords.filter((r) => r.hasOcrJson).length,
      withoutOcrJson: allRecords.filter((r) => !r.hasOcrJson).length,
      uniqueShas: new Set(allRecords.map((r) => r.sha256)).size,
      duplicateShas: totalDuplicateShas,
      recordsWithIssues: allRecords.filter((r) => r.issues.length > 0).length,
    },
    yearSummary,
    records: allRecords,
    duplicates: allDupGroups.map(([sha, rs]) => ({ sha, files: rs.map((r) => ({ year: r.year, file: r.fileName })) })),
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(OUT_DIR, `historical_asset_manifest-${stamp}.json`);
  const mdPath = path.join(OUT_DIR, `historical_asset_manifest-${stamp}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(manifest, null, 2));

  const mdLines = [
    "# 歷史招生資產清單 (historical_asset_manifest)",
    "",
    `生成時間：${manifest.generatedAt}`,
    `版本：${manifest.version}`,
    "",
    "## 總覽",
    "",
    `| 項目 | 數量 |`,
    `|---|---|`,
    `| 原始照片總數 | ${manifest.totals.totalPhotos} |`,
    `| 有效 PNG 圖片 | ${manifest.totals.validPng} |`,
    `| 損壞/無效 PNG | ${manifest.totals.invalidPng} |`,
    `| 已有 OCR JSON | ${manifest.totals.withOcrJson} |`,
    `| 未辨識（需 OCR） | ${manifest.totals.withoutOcrJson} |`,
    `| 唯一 SHA-256 | ${manifest.totals.uniqueShas} |`,
    `| 重複 SHA-256 | ${manifest.totals.duplicateShas} |`,
    `| 記錄有問題 | ${manifest.totals.recordsWithIssues} |`,
    "",
    "## 年度分布",
    "",
    `| 年度 | 總數 | 有效 | 無效 | 有OCR | 無OCR | 有問題 | 唯一SHA | 重複SHA |`,
    `|---|---|---|---|---|---|---|---|---|`,
  ];

  for (const y of yearSummary) {
    mdLines.push(
      `| ${y.year} | ${y.total} | ${y.valid} | ${y.invalid} | ${y.withOcr} | ${y.withoutOcr} | ${y.withIssues} | ${y.uniqueShas} | ${y.duplicateShas} |`
    );
  }

  mdLines.push("", "## 詳細記錄", "");
  for (const r of allRecords) {
    mdLines.push(
      `| ${r.year} | ${r.schoolCode} | ${r.fileName} | ${r.sizeBytes} | ${r.sha256.substring(0, 16)}... | ${r.validPng ? "OK" : "INVALID"} | ${r.hasOcrJson ? "YES" : "NO"} | ${r.issues.join(";") || "—"} |`
    );
  }

  fs.writeFileSync(mdPath, mdLines.join("\n"));

  console.log(JSON.stringify(manifest.totals, null, 2));
  console.log(`Manifest JSON: ${jsonPath}`);
  console.log(`Manifest Markdown: ${mdPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
