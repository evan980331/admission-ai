/**
 * P7.3 Workstream A1: OCR Data Inventory
 *
 * Rebuilds the true inventory of OCR historical data from actual files,
 * not from old reports. For each year (111-114):
 *   - Original photos count
 *   - Readable photos count (with .ocr.json)
 *   - Photo SHA-256 counts and duplicate hashes
 *   - OCR JSON count
 *   - OCR run metadata (engine, version)
 *   - Standardized candidate list count
 *   - Candidate->photo correspondence rate
 *   - Records missing source/year/school/department/row location
 *
 * Outputs JSON + Markdown reports to data/research/ocr-inventory/.
 * Read-only: never writes to formal admission tables, never modifies photos.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const YEARS = [111, 112, 113, 114];
const PHOTO_BASE = path.join(process.cwd(), "data", "raw", "official");
const TESSERACT_BASE = path.join(process.cwd(), "data", "research", "p610");
const CANDIDATE_FILE = path.join(
  process.cwd(),
  "data",
  "research",
  "p610",
  "candidate-dataset-2026-10-26T14-43-40-213Z.jsonl",
);

interface PhotoInfo {
  year: number;
  file: string;
  sha256: string | null;
  sizeBytes: number;
  hasOcrJson: boolean;
  ocrJsonPath: string | null;
  metaPath: string | null;
  meta: any | null;
}

interface InventoryResult {
  generatedAt: string;
  years: YearInventory[];
  totals: {
    photos: number;
    photosWithOcr: number;
    photosWithoutOcr: number;
    ocrJsons: number;
    uniqueShas: number;
    duplicateShas: number;
    candidates: number;
    candidatesMatchedToPhoto: number;
    candidatesMissingSource: number;
  };
  missingSource: Array<{
    year: number;
    schoolCode: string | null;
    departmentCode: string | null;
    candidateId: string;
    missing: string[];
  }>;
}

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

function tesseractDir(year: number): string {
  return path.join(TESSERACT_BASE, `tesseract-${year}`, "ocr");
}

function normalizedDir(year: number): string {
  return path.join(TESSERACT_BASE, `normalized-${year}`);
}

function inventoryYear(year: number): YearInventory {
  const photosDir = yearDir(year);
  const tessDir = tesseractDir(year);
  const normDir = normalizedDir(year);

  const photos: PhotoInfo[] = [];
  const shaToPhotos: Record<string, string[]> = {};

  if (fs.existsSync(photosDir)) {
    const files = fs.readdirSync(photosDir).filter((f) => f.endsWith(".png"));
    for (const f of files) {
      const fullPath = path.join(photosDir, f);
      const sha = sha256File(fullPath);
      const stat = fs.statSync(fullPath);
      const ocrJson = f.replace(".png", ".ocr.json");
      const metaJson = f.replace(".png", ".png.meta.json");
      const ocrPath = path.join(photosDir, ocrJson);
      const metaPath = path.join(photosDir, metaJson);
      const meta = readJson(metaPath);

      const info: PhotoInfo = {
        year,
        file: f,
        sha256: sha,
        sizeBytes: stat.size,
        hasOcrJson: fs.existsSync(ocrPath),
        ocrJsonPath: fs.existsSync(ocrPath) ? ocrPath : null,
        metaPath: fs.existsSync(metaPath) ? metaPath : null,
        meta,
      };
      photos.push(info);

      (shaToPhotos[sha] ??= []).push(f);
    }
  }

  // OCR JSONs in p610/tesseract-<year>/ocr
  const tessOcrJsons: string[] = [];
  if (fs.existsSync(tessDir)) {
    for (const f of fs.readdirSync(tessDir)) {
      if (f.endsWith(".ocr.json")) tessOcrJsons.push(f);
    }
  }

  // Normalized run directories count
  let normalizedRuns = 0;
  if (fs.existsSync(normDir)) {
    normalizedRuns = fs.readdirSync(normDir).filter((f) =>
      fs.statSync(path.join(normDir, f)).isDirectory()
    ).length;
  }

  // Duplicate SHAs
  const duplicateGroups = Object.entries(shaToPhotos).filter(([, files]) => files.length > 1);
  const duplicateCount = duplicateGroups.reduce((sum, [, files]) => sum + files.length - 1, 0);

  return {
    year,
    photoCount: photos.length,
    photosWithOcr: photos.filter((p) => p.hasOcrJson).length,
    photosWithoutOcr: photos.filter((p) => !p.hasOcrJson).length,
    ocrJsonsInRaw: photos.filter((p) => p.hasOcrJson).length,
    ocrJsonsInTesseract: tessOcrJsons.length,
    normalizedRuns,
    uniqueShas: Object.keys(shaToPhotos).length,
    duplicateShas: duplicateCount,
    photos,
  };
}

interface YearInventory {
  year: number;
  photoCount: number;
  photosWithOcr: number;
  photosWithoutOcr: number;
  ocrJsonsInRaw: number;
  ocrJsonsInTesseract: number;
  normalizedRuns: number;
  uniqueShas: number;
  duplicateShas: number;
  photos: PhotoInfo[];
}

async function main() {
  const outDir = path.join(process.cwd(), "data", "research", "ocr-inventory");
  fs.mkdirSync(outDir, { recursive: true });

  const yearInventories: YearInventory[] = YEARS.map((y) => inventoryYear(y));

  // Parse candidate dataset
  let candidates: any[] = [];
  let candidatesMissingSource = 0;
  let candidatesMatchedToPhoto = 0;
  const photoShas = new Set<string>();
  for (const yi of yearInventories) {
    for (const p of yi.photos) {
      if (p.sha256) photoShas.add(p.sha256);
    }
  }

  if (fs.existsSync(CANDIDATE_FILE)) {
    const content = fs.readFileSync(CANDIDATE_FILE, "utf8");
    candidates = content
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } })
      .filter((r) => r !== null);
  }

  const missingSourceDetails: InventoryResult["missingSource"] = [];

  for (const rec of candidates) {
    const prov = rec.provenance ?? {};
    const missing: string[] = [];
    if (!prov.sourceUrl) missing.push("sourceUrl");
    if (!prov.sourcePageUrl) missing.push("sourcePageUrl");
    if (!prov.sha256) missing.push("sha256");
    if (!prov.academicYear) missing.push("academicYear");
    if (!prov.schoolCode) missing.push("schoolCode");
    if (!rec.rowLocation?.imagePath) missing.push("rowLocation.imagePath");

    if (missing.length > 0) {
      candidatesMissingSource++;
      missingSourceDetails.push({
        year: rec.academicYear,
        schoolCode: rec.schoolCode ?? null,
        departmentCode: rec.departmentCode ?? null,
        candidateId: rec.identityKey ?? `${rec.academicYear}|${rec.schoolCode}|${rec.departmentCode}|${rec.programType}`,
        missing,
      });
    }

    // Match candidate to photo by SHA
    const candSha = prov.sha256;
    if (candSha && photoShas.has(candSha)) {
      candidatesMatchedToPhoto++;
    }
  }

  const totals = {
    photos: yearInventories.reduce((s, y) => s + y.photoCount, 0),
    photosWithOcr: yearInventories.reduce((s, y) => s + y.photosWithOcr, 0),
    photosWithoutOcr: yearInventories.reduce((s, y) => s + y.photosWithoutOcr, 0),
    ocrJsons: yearInventories.reduce((s, y) => s + y.ocrJsonsInTesseract, 0),
    uniqueShas: yearInventories.reduce((s, y) => s + y.uniqueShas, 0),
    duplicateShas: yearInventories.reduce((s, y) => s + y.duplicateShas, 0),
    candidates: candidates.length,
    candidatesMatchedToPhoto,
    candidatesMissingSource,
  };

  const result: InventoryResult = {
    generatedAt: new Date().toISOString(),
    years: yearInventories,
    totals,
    missingSource: missingSourceDetails,
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(outDir, `ocr-inventory-${stamp}.json`);
  const mdPath = path.join(outDir, `ocr-inventory-${stamp}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2));

  const lines = [
    "# OCR 資料庫存?�報? (P7.3 A1)",
    "",
    `?��??��?: ${result.generatedAt}`,
    "",
    "## 年度分布",
    "",
    "| 年度 | 原始照片 | 有OCR JSON | 無OCR JSON | tesseract OCR JSON | 正規化run | 唯一SHA | 重複SHA |",
    "|---|---|---|---|---|---|---|---|",
  ];
  for (const y of yearInventories) {
    lines.push(
      `| ${y.year} | ${y.photos} | ${y.photosWithOcr} | ${y.photosWithoutOcr} | ` +
      `${y.ocrJsonsInTesseract} | ${y.normalizedRuns} | ${y.uniqueShas} | ${y.duplicateShas} |`,
    );
  }
  lines.push("", "## 總計", "");
  lines.push(`| 項目 | 數量 |`);
  lines.push(`|---|---|`);
  lines.push(`| 原始照片總數 | ${totals.photos} |`);
  lines.push(`| 有OCR JSON 的照片 | ${totals.photosWithOcr} |`);
  lines.push(`| 無OCR JSON 的照片 | ${totals.photosWithoutOcr} |`);
  lines.push(`| tesseract OCR JSON 總數 | ${totals.ocrJsons} |`);
  lines.push(`| 唯一 SHA-256 | ${totals.uniqueShas} |`);
  lines.push(`| 重複 SHA-256 (多餘拷貝) | ${totals.duplicateShas} |`);
  lines.push(`| 候選資料列數 | ${totals.candidates} |`);
  lines.push(`| 候選列可對應到照片 SHA | ${totals.candidatesMatchedToPhoto} |`);
  lines.push(`| 候選列缺少來源資訊 | ${totals.candidatesMissingSource} |`);
  lines.push(
    `| 候選列與照片對應率 | ${totals.candidates > 0 ? ((totals.candidatesMatchedToPhoto / totals.candidates) * 100).toFixed(1) : 0}% |`,
  );
  lines.push("", "## 候選列缺少來源明細", "");
  if (missingSourceDetails.length === 0) {
    lines.push("無缺失來源的候選列。");
  } else {
    lines.push("| 年度 | 學校 | 校系 | 候選ID | 缺失欄位 |");
    lines.push("|---|---|---|---|---|");
    for (const m of missingSourceDetails.slice(0, 50)) {
      lines.push(
        `| ${m.year} | ${m.schoolCode ?? "—"} | ${m.departmentCode ?? "—"} | ${m.candidateId} | ${m.missing.join(",")} |`,
      );
    }
    if (missingSourceDetails.length > 50) {
      lines.push(`... 還有 ${missingSourceDetails.length - 50} 筆`);
    }
  }

  fs.writeFileSync(mdPath, lines.join("\n"));

  console.log(JSON.stringify(result, null, 2));
  console.log(`Report: ${jsonPath}`);
  console.log(`Markdown: ${mdPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
