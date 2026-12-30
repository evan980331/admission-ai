// P9.7 Step 1: Build image inventory for all 256 photos (111-114 年)
// Read-only: No DB writes, no modifications to original files.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const RAW_BASE = path.join(ROOT, "data", "raw", "official");
const MANIFEST_DIR = path.join(ROOT, "data", "research", "p85-manifest");
const OCR_P85_DIR = path.join(ROOT, "data", "research", "p85-ocr", "ocr-results");
const TSV_BASE = path.join(ROOT, "data", "research", "p610", "tesseract");
const OUT_DIR = path.join(ROOT, "data", "research", "p97-photo-forensics");

const YEARS = [111, 112, 113, 114];

function readJson<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

function sha256File(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function getImageDimensions(filePath: string): { width: number; height: number } | null {
  try {
    // Read PNG signature and IHDR chunk
    const buf = fs.readFileSync(filePath);
    if (buf.length < 24) return null;
    // PNG signature: 89 50 4E 47 0D 0A 1A 0A
    if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4E || buf[3] !== 0x47) return null;
    // IHDR chunk: length (4 bytes) + "IHDR" (4 bytes) + width (4) + height (4)
    const ihdrLen = buf.readUInt32BE(8);
    if (ihdrLen !== 13) return null;
    const ihdrType = buf.toString("ascii", 12, 16);
    if (ihdrType !== "IHDR") return null;
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    return { width, height };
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

function findTsvPath(year: number, schoolCode: string): string | null {
  const rawDir = path.join(TSV_BASE, `tesseract-${year}`, "raw");
  const imageId = `${year}_${schoolCode}`;
  const imgDir = path.join(rawDir, imageId);
  if (!fs.existsSync(imgDir)) return null;
  try {
    const subDirs = fs.readdirSync(imgDir);
    for (const sub of subDirs) {
      const fullPath = path.join(imgDir, sub);
      try {
        const stat = fs.statSync(fullPath);
        if (!stat.isDirectory()) continue;
        const files = fs.readdirSync(fullPath);
        const tsv = files.find((f) => f.endsWith(".tsv"));
        if (tsv) return path.join(fullPath, tsv);
      } catch {}
    }
  } catch {}
  return null;
}

function findOcrJsonPath(year: number, schoolCode: string): string | null {
  // Check p85-ocr first
  const p85Path = path.join(OCR_P85_DIR, `${year}_${schoolCode}.ocr.json`);
  if (fs.existsSync(p85Path)) return p85Path;
  // Check raw official dir
  for (const y of YEARS) {
    const candidate = path.join(RAW_BASE, String(y), "apply-sieve", "report", `${year}_${schoolCode}.ocr.json`);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function findMetaPath(year: number, schoolCode: string): string | null {
  const metaPath = path.join(RAW_BASE, String(year), "apply-sieve", "report", `${year}_${schoolCode}.png.meta.json`);
  if (fs.existsSync(metaPath)) return metaPath;
  return null;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // Load manifest for source URLs
  const manifestPath = findLatestManifest();
  const manifest = manifestPath ? readJson(manifestPath) : null;
  const manifestBySha = new Map<string, any>();
  if (manifest?.records) {
    for (const rec of manifest.records) {
      manifestBySha.set(rec.sha256, rec);
    }
  }

  const inventory: any[] = [];

  for (const year of YEARS) {
    const yearDir = path.join(RAW_BASE, String(year), "apply-sieve", "report");
    if (!fs.existsSync(yearDir)) {
      console.warn(`Directory not found: ${yearDir}`);
      continue;
    }

    const pngFiles = fs.readdirSync(yearDir).filter((f) => f.endsWith(".png"));
    pngFiles.sort();

    for (const pngFile of pngFiles) {
      const filePath = path.join(yearDir, pngFile);
      const baseName = pngFile.replace(".png", "");
      const schoolCode = baseName.split("_")[1] ?? "";

      const sha256 = sha256File(filePath);
      const dims = getImageDimensions(filePath);
      const tsvPath = findTsvPath(year, schoolCode);
      const ocrJsonPath = findOcrJsonPath(year, schoolCode);
      const metaPath = findMetaPath(year, schoolCode);

      const meta = metaPath ? readJson(metaPath) : null;
      const manifestRec = manifestBySha.get(sha256);

      let ocrStatus: "has_json" | "has_tsv_only" | "none" = "none";
      if (ocrJsonPath) ocrStatus = "has_json";
      else if (tsvPath) ocrStatus = "has_tsv_only";

      const rec: any = {
        admission_year: year,
        school_code: schoolCode,
        image_id: baseName,
        image_path: filePath,
        image_filename: pngFile,
        sha256,
        image_width: dims?.width ?? null,
        image_height: dims?.height ?? null,
        page_number: null,
        ocr_result_path: ocrJsonPath ?? null,
        tsv_path: tsvPath ?? null,
        meta_path: metaPath ?? null,
        ocr_status: ocrStatus,
        size_bytes: fs.statSync(filePath).size,
        source_url: manifestRec?.sourceUrl ?? null,
        source_title: manifestRec?.sourceTitle ?? null,
        captured_at: meta?.capturedAt ?? manifestRec?.capturedAt ?? null,
        acquisition_note: meta?.acquisitionNote ?? null,
        origin_verified: meta?.originVerified ?? manifestRec?.originVerified ?? null,
      };

      inventory.push(rec);
    }
  }

  inventory.sort((a, b) => a.admission_year - b.admission_year || a.image_id.localeCompare(b.image_id));

  const summary = {
    generatedAt: new Date().toISOString(),
    version: "p97-image-inventory-v1",
    totalPhotos: inventory.length,
    years: YEARS,
    yearSummary: YEARS.map((y) => {
      const ys = inventory.filter((r) => r.admission_year === y);
      return {
        year: y,
        total: ys.length,
        withOcrJson: ys.filter((r) => r.ocr_status === "has_json").length,
        withTsvOnly: ys.filter((r) => r.ocr_status === "has_tsv_only").length,
        withoutOcr: ys.filter((r) => r.ocr_status === "none").length,
        uniqueShas: new Set(ys.map((r) => r.sha256)).size,
      };
    }),
    ocrStatusCounts: {
      has_json: inventory.filter((r) => r.ocr_status === "has_json").length,
      has_tsv_only: inventory.filter((r) => r.ocr_status === "has_tsv_only").length,
      none: inventory.filter((r) => r.ocr_status === "none").length,
    },
    records: inventory,
  };

  const outPath = path.join(OUT_DIR, "image-inventory.json");
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));

  console.log(`\n=== P9.7 Image Inventory Complete ===`);
  console.log(`Total photos: ${summary.totalPhotos}`);
  console.log(`OCR JSON: ${summary.ocrStatusCounts.has_json}`);
  console.log(`TSV only: ${summary.ocrStatusCounts.has_tsv_only}`);
  console.log(`None: ${summary.ocrStatusCounts.none}`);
  for (const ys of summary.yearSummary) {
    console.log(`  ${ys.year}年: 總計=${ys.total}, OCR JSON=${ys.withOcrJson}, TSV only=${ys.withTsvOnly}, 無=${ys.withoutOcr}`);
  }
  console.log(`Output: ${outPath}`);
}

main();
