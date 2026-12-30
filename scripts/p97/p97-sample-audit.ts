// P9.7 Step 4: Sampling audit - stratified sample of 24 photos (6 per year)
// Produces human-readable audit report with OCR text, bounding boxes, and manual verification
// Read-only: No DB writes, no modifications to original files.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const RAW_BASE = path.join(ROOT, "data", "raw", "official");
const OUT_DIR = path.join(ROOT, "data", "research", "p97-photo-forensics", "sample");
const REPORT_DIR = path.join(ROOT, "data", "research", "p97-photo-forensics", "reports");

const YEARS = [111, 112, 113, 114];
const SAMPLES_PER_YEAR = 6;

function readJson<T>(filePath: string): T | null {
  try { return JSON.parse(fs.readFileSync(filePath, "utf8")) as T; } catch { return null; }
}

function readText(filePath: string): string | null {
  try { return fs.readFileSync(filePath, "utf8"); } catch { return null; }
}

function sha256File(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function getImageDimensions(filePath: string): { width: number; height: number } | null {
  try {
    const buf = fs.readFileSync(filePath);
    if (buf.length < 24) return null;
    if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4E || buf[3] !== 0x47) return null;
    const ihdrLen = buf.readUInt32BE(8);
    if (ihdrLen !== 13) return null;
    const ihdrType = buf.toString("ascii", 12, 16);
    if (ihdrType !== "IHDR") return null;
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  } catch { return null; }
}

function findOcrJsonPath(year: number, schoolCode: string): string | null {
  const rawPath = path.join(RAW_BASE, String(year), "apply-sieve", "report", `${year}_${schoolCode}.ocr.json`);
  if (fs.existsSync(rawPath)) return rawPath;
  const p85Path = path.join(ROOT, "data", "research", "p85-ocr", "ocr-results", `${year}_${schoolCode}.ocr.json`);
  if (fs.existsSync(p85Path)) return p85Path;
  return null;
}

function getOcrText(ocrData: any): string {
  if (ocrData?.lines && Array.isArray(ocrData.lines)) {
    return ocrData.lines.map((l: any) => l.text || "").join("\n");
  }
  if (Array.isArray(ocrData)) {
    return ocrData.map((i: any) => i.text || "").join("\n");
  }
  if (ocrData?.attempts) {
    for (const a of ocrData.attempts) {
      if (a.success && a.text) return a.text;
    }
  }
  return "";
}

// Key fields to check in OCR text
const FIELD_KEYWORDS = {
  倍率: ["倍率", "篩選倍率", "通過倍率"],
  檢定標準: ["檢定標準", "前標", "頂標", "均標", "後標", "底標"],
  超篩順序: ["超額篩選", "篩選順序", "同級分"],
  招生名額: ["招生名額", "名額"],
  錄取結果: ["正取", "備取", "錄取"],
};

function checkOcrTextForFields(text: string): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  for (const [field, keywords] of Object.entries(FIELD_KEYWORDS)) {
    result[field] = keywords.some((k) => text.includes(k));
  }
  return result;
}

// Stratified sampling: pick 6 schools per year, spread across school codes
function selectSamples(year: number): string[] {
  const yearDir = path.join(RAW_BASE, String(year), "apply-sieve", "report");
  const pngFiles = fs.readdirSync(yearDir).filter((f) => f.endsWith(".png"));
  const schoolCodes = pngFiles.map((f) => f.replace(".png", "").split("_")[1]).filter(Boolean);
  const uniqueCodes = [...new Set(schoolCodes)].sort();

  // Select 6 spread across the range
  const step = Math.ceil(uniqueCodes.length / SAMPLES_PER_YEAR);
  const selected: string[] = [];
  for (let i = 0; i < uniqueCodes.length && selected.length < SAMPLES_PER_YEAR; i += step) {
    selected.push(uniqueCodes[i]);
  }
  // Ensure we have exactly 6
  while (selected.length < SAMPLES_PER_YEAR && selected.length < uniqueCodes.length) {
    for (const code of uniqueCodes) {
      if (!selected.includes(code)) { selected.push(code); break; }
    }
  }
  return selected.slice(0, SAMPLES_PER_YEAR);
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(REPORT_DIR, { recursive: true });

  const sampleAudit: any[] = [];

  for (const year of YEARS) {
    const selectedCodes = selectSamples(year);
    console.log(`${year}年 sampled schools: ${selectedCodes.join(", ")}`);

    for (const schoolCode of selectedCodes) {
      const imageId = `${year}_${schoolCode}`;
      const imagePath = path.join(RAW_BASE, String(year), "apply-sieve", "report", `${imageId}.png`);
      const ocrPath = findOcrJsonPath(year, schoolCode);

      if (!fs.existsSync(imagePath)) {
        console.warn(`Image not found: ${imagePath}`);
        continue;
      }

      const sha256 = sha256File(imagePath);
      const dims = getImageDimensions(imagePath);
      const ocrData = ocrPath ? readJson(ocrPath) : null;
      const ocrText = ocrData ? getOcrText(ocrData) : "";
      const ocrFields = checkOcrTextForFields(ocrText);

      // Count words by field type from OCR
      const ocrWordCount = ocrText ? ocrText.split(/\s+/).length : 0;

      const entry: any = {
        admission_year: year,
        school_code: schoolCode,
        image_id: imageId,
        image_path: imagePath,
        image_filename: `${imageId}.png`,
        sha256,
        image_width: dims?.width ?? null,
        image_height: dims?.height ?? null,
        ocr_result_path: ocrPath ?? null,
        ocr_text_length: ocrText.length,
        ocr_word_count: ocrWordCount,
        ocr_field_detection: ocrFields,
        sample_order: sampleAudit.length + 1,
      };

      sampleAudit.push(entry);

      // Save individual OCR text for review
      const ocrOutPath = path.join(OUT_DIR, `${imageId}.ocr.txt`);
      fs.writeFileSync(ocrOutPath, ocrText);

      console.log(`  ${imageId}: OCR text len=${ocrText.length}, fields=${JSON.stringify(ocrFields)}`);
    }
  }

  // Write sample audit JSON
  const auditPath = path.join(REPORT_DIR, "sample-audit.json");
  fs.writeFileSync(auditPath, JSON.stringify(sampleAudit, null, 2));

  // Generate markdown report
  const mdLines: string[] = [];
  mdLines.push("# P9.7 照片鑑識抽樣報告 (Sample Audit)");
  mdLines.push("");
  mdLines.push(`生成時間：${new Date().toISOString()}`);
  mdLines.push(`抽樣策略：每年度 ${SAMPLES_PER_YEAR} 張，共 ${sampleAudit.length} 張`);
  mdLines.push("");
  mdLines.push("## 抽樣照片清單");
  mdLines.push("");
  mdLines.push("| 年度 | 學校代碼 | 圖片ID | SHA-256 | 尺寸 | OCR文字長度 | 倍率 | 檢定標準 | 超篩順序 | 招生名額 | 錄取結果 |");
  mdLines.push("|------|---------|--------|---------|------|-------------|------|----------|----------|----------|----------|");

  for (const s of sampleAudit) {
    const f = s.ocr_field_detection;
    mdLines.push(
      `| ${s.admission_year} | ${s.school_code} | ${s.image_id} | ${s.sha256.substring(0,16)}... | ${s.image_width}x${s.image_height} | ${s.ocr_text_length} | ${f.倍率 ? "✅" : "❌"} | ${f.檢定標準 ? "✅" : "❌"} | ${f.超篩順序 ? "✅" : "❌"} | ${f.招生名額 ? "✅" : "❌"} | ${f.錄取結果 ? "✅" : "❌"} |`
    );
  }

  mdLines.push("");
  mdLines.push("## OCR 欄位檢測統計");
  mdLines.push("");
  const fieldStats: Record<string, { yes: number; no: number }> = {};
  for (const field of Object.keys(FIELD_KEYWORDS)) {
    fieldStats[field] = { yes: 0, no: 0 };
  }
  for (const s of sampleAudit) {
    for (const [field, detected] of Object.entries(s.ocr_field_detection)) {
      if (detected) fieldStats[field].yes++;
      else fieldStats[field].no++;
    }
  }
  for (const [field, stats] of Object.entries(fieldStats)) {
    mdLines.push(`- ${field}: ${stats.yes} 是 / ${stats.no} 否`);
  }

  mdLines.push("");
  mdLines.push("## 個別照片 OCR 內容預覽");
  mdLines.push("");
  for (const s of sampleAudit) {
    mdLines.push(`### ${s.image_id} (${s.admission_year}年 ${s.school_code}校)`);
    mdLines.push("");
    mdLines.push(`- 圖片路徑: ${s.image_path}`);
    mdLines.push(`- SHA-256: ${s.sha256}`);
    mdLines.push(`- 尺寸: ${s.image_width} x ${s.image_height}`);
    mdLines.push(`- OCR 結果: ${s.ocr_result_path ?? "無"}`);
    mdLines.push(`- OCR 欄位檢測: ${JSON.stringify(s.ocr_field_detection)}`);
    mdLines.push(`- OCR 文字預覽:`);
    mdLines.push("```");
    mdLines.push(s.ocrText?.substring(0, 500) ?? "(無 OCR 文字)");
    mdLines.push("```");
    mdLines.push("");
  }

  const mdPath = path.join(REPORT_DIR, "sample-audit-report.md");
  fs.writeFileSync(mdPath, mdLines.join("\n"));

  console.log(`\n=== P9.7 Sample Audit Complete ===`);
  console.log(`Sampled: ${sampleAudit.length} photos`);
  for (const [field, stats] of Object.entries(fieldStats)) {
    console.log(`  ${field}: ${stats.yes}/${sampleAudit.length} detected`);
  }
  console.log(`Output: ${auditPath}`);
  console.log(`Report: ${mdPath}`);
}

main();
