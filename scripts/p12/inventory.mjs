/**
 * P12.0 — verified image inventory for 111-114 CAC sieve report pages.
 *
 * For every PNG it records: path, year, school code, size, PNG dimensions,
 * SHA-256 recomputed from disk, SHA-256 claimed in the download .meta.json,
 * whether they match, the original source URL, and which derived artifacts
 * exist (legacy tesseract .ocr.json, P12 vision JSON).
 *
 * Read-only. Writes data/research/p12-vision/inventory.{json,csv}.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const YEARS = [111, 112, 113, 114];
const OUT_DIR = "data/research/p12-vision";
const VISION_DIR = path.join(OUT_DIR, "raw");

function pngSize(buf) {
  // IHDR: width/height are big-endian uint32 at offsets 16 and 20
  if (buf.length < 24 || buf.toString("ascii", 12, 16) !== "IHDR") return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

const records = [];
for (const year of YEARS) {
  const dir = path.join("data/raw/official", String(year), "apply-sieve", "report");
  if (!fs.existsSync(dir)) continue;
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith(".png")) continue;
    const file = path.join(dir, name);
    const stem = name.replace(/\.png$/i, "");
    const buf = fs.readFileSync(file);
    const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
    const size = pngSize(buf);

    let meta = null;
    try {
      meta = JSON.parse(fs.readFileSync(`${file}.meta.json`, "utf8"));
    } catch {
      meta = null;
    }

    let legacyOcr = null;
    const ocrPath = path.join(dir, `${stem}.ocr.json`);
    if (fs.existsSync(ocrPath)) {
      try {
        const j = JSON.parse(fs.readFileSync(ocrPath, "utf8"));
        legacyOcr = {
          engine: j.meta?.engine ?? null,
          inputSha256: j.meta?.input_sha256 ?? null,
          shaMatchesImage: j.meta?.input_sha256 ? j.meta.input_sha256 === sha256 : null,
          lines: Array.isArray(j.lines) ? j.lines.length : null,
          width: j.meta?.width ?? null,
          height: j.meta?.height ?? null,
        };
      } catch {
        legacyOcr = { error: "unreadable" };
      }
    }

    const visionPath = path.join(VISION_DIR, `${stem}.vision.json`);
    let vision = null;
    if (fs.existsSync(visionPath)) {
      try {
        const j = JSON.parse(fs.readFileSync(visionPath, "utf8"));
        vision = {
          model: j.meta?.model ?? null,
          rows: Array.isArray(j.data?.rows) ? j.data.rows.length : 0,
          shaMatchesImage: j.meta?.sha256 ? j.meta.sha256 === sha256 : null,
          extractedAt: j.meta?.extractedAt ?? null,
        };
      } catch {
        vision = { error: "unreadable" };
      }
    }

    records.push({
      year,
      schoolCode: stem.split("_")[1] ?? null,
      stem,
      imagePath: file,
      filename: name,
      sizeBytes: buf.length,
      width: size?.width ?? null,
      height: size?.height ?? null,
      sha256,
      metaSha256: meta?.sha256 ?? null,
      shaMatchesMeta: meta?.sha256 ? meta.sha256 === sha256 : null,
      sourceUrl: meta?.sourceUrl ?? null,
      sourcePageUrl: meta?.sourcePageUrl ?? null,
      capturedAt: meta?.capturedAt ?? null,
      acquisitionMethod: meta?.acquisitionMethod ?? null,
      legacyOcr,
      vision,
      processingStatus: vision
        ? "vision_extracted"
        : legacyOcr
          ? "legacy_ocr_only_unusable"
          : "image_only_not_processed",
    });
  }
}

const summary = {
  generatedAt: new Date().toISOString(),
  total: records.length,
  byYear: YEARS.map((y) => {
    const rows = records.filter((r) => r.year === y);
    return {
      year: y,
      images: rows.length,
      shaMatchesMeta: rows.filter((r) => r.shaMatchesMeta === true).length,
      shaMismatch: rows.filter((r) => r.shaMatchesMeta === false).length,
      shaUnknown: rows.filter((r) => r.shaMatchesMeta === null).length,
      legacyOcr: rows.filter((r) => r.legacyOcr && !r.legacyOcr.error).length,
      legacyOcrShaMismatch: rows.filter((r) => r.legacyOcr?.shaMatchesImage === false).length,
      visionExtracted: rows.filter((r) => r.vision && !r.vision.error).length,
    };
  }),
  distinctSha256: new Set(records.map((r) => r.sha256)).size,
  duplicateImages: records.length - new Set(records.map((r) => r.sha256)).size,
  statusCounts: records.reduce((acc, r) => {
    acc[r.processingStatus] = (acc[r.processingStatus] ?? 0) + 1;
    return acc;
  }, {}),
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(
  path.join(OUT_DIR, "inventory.json"),
  JSON.stringify({ summary, records }, null, 2) + "\n",
);

const header = [
  "year",
  "school_code",
  "stem",
  "width",
  "height",
  "size_bytes",
  "sha256",
  "sha_matches_meta",
  "legacy_ocr",
  "legacy_ocr_sha_match",
  "vision_rows",
  "processing_status",
  "source_url",
];
const esc = (v) => (v === null || v === undefined ? "" : String(v).replace(/"/g, '""'));
const lines = [header.join(",")];
for (const r of records) {
  lines.push(
    [
      r.year,
      r.schoolCode,
      r.stem,
      r.width,
      r.height,
      r.sizeBytes,
      r.sha256,
      r.shaMatchesMeta,
      r.legacyOcr ? "yes" : "no",
      r.legacyOcr?.shaMatchesImage ?? "",
      r.vision?.rows ?? "",
      r.processingStatus,
      r.sourceUrl,
    ]
      .map((v) => `"${esc(v)}"`)
      .join(","),
  );
}
fs.writeFileSync(path.join(OUT_DIR, "inventory.csv"), lines.join("\n") + "\n");

console.log(JSON.stringify(summary, null, 1));
