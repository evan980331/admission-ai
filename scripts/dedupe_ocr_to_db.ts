/**
 * dedupe_ocr_to_db.ts <ocr_runs_root> [--year YYYY] [--school SSS] [--limit N]
 *
 * 將 p69-batch-cells-ocr.ts 產生的 cell-ocr-*.json 批次寫入 Neon database
 * 的 ocr_cell_results 表（research_only）。
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const { Client } = pg;

const LEVELS = ["前標", "頂標", "均標", "後標", "底標", "--"];
const GENDERS = ["無", "男", "女"];
const FLAGS = ["*", "--"];
const RULE_RE = /^[國英數社自文學然會ABCPS觀念實作題+()]+\d{1,2}$/;

const COL_TYPE = [
  "digits", "digits", "gender", "name",
  "level", "level", "level", "level", "level", "level", "level",
  "decimal", "decimal", "decimal", "decimal", "decimal", "decimal", "decimal",
  "rule", "rule", "rule", "rule", "rule", "rule",
  "flag",
];

function validate(cellType: string, value: string): { valid: boolean; reason: string | null } {
  if (!value) return { valid: false, reason: "empty" };
  if (cellType === "digits") {
    if (value === "--") return { valid: false, reason: "digits_should_not_be_dash" };
    if (!/^\d+$/.test(value)) return { valid: false, reason: "digits_not_numeric" };
    if (value.length !== 6) return { valid: false, reason: "digits_not_6" };
    return { valid: true, reason: null };
  }
  if (cellType === "decimal") {
    if (value === "--") return { valid: true, reason: null };
    if (!/^\d+(\.\d+)?$/.test(value)) return { valid: false, reason: "decimal_not_numeric" };
    return { valid: true, reason: null };
  }
  if (cellType === "level") {
    return LEVELS.includes(value) ? { valid: true, reason: null } : { valid: false, reason: "level_not_in_candidates" };
  }
  if (cellType === "gender") {
    return GENDERS.includes(value) ? { valid: true, reason: null } : { valid: false, reason: "gender_not_in_candidates" };
  }
  if (cellType === "flag") {
    return FLAGS.includes(value) ? { valid: true, reason: null } : { valid: false, reason: "flag_not_in_candidates" };
  }
  if (cellType === "rule") {
    return RULE_RE.test(value) ? { valid: true, reason: null } : { valid: false, reason: "rule_format_invalid" };
  }
  if (cellType === "name") return { valid: true, reason: null };
  return { valid: true, reason: null };
}

function mapSnapStatus(ocrStatus: string, cellType: string, value: string): { status: string; reason: string | null } {
  if (["exact", "near", "mismatch", "pending_review"].includes(ocrStatus)) {
    const { valid, reason } = validate(cellType, value);
    if (!valid && value) return { status: "review", reason };
    return { status: ocrStatus, reason: null };
  }
  return { status: "pending_review", reason: null };
}

async function main(): Promise<void> {
  const ocrRunsRoot = process.argv[2];
  const yearArg = process.argv.find((a) => a.startsWith("--year="))?.split("=")[1] ?? process.argv[process.argv.indexOf("--year") + 1];
  const schoolArg = process.argv.find((a) => a.startsWith("--school="))?.split("=")[1] ?? process.argv[process.argv.indexOf("--school") + 1];
  const limitArg = Number(process.argv.find((a) => a.startsWith("--limit="))?.split("=")[1] ?? "0");
  const writeDb = process.argv.includes("--db");

  if (!ocrRunsRoot) {
    console.error("Usage: tsx scripts/dedupe_ocr_to_db.ts <ocr_runs_root> [--year YYYY] [--school SSS] [--limit N] [--db]");
    process.exit(2);
  }

  const root = path.resolve(ocrRunsRoot);
  const jsonFiles: string[] = [];
  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.startsWith("cell-ocr-") && entry.name.endsWith(".json")) {
        jsonFiles.push(full);
      }
    }
  }
  walk(root);
  jsonFiles.sort();
  if (limitArg > 0) jsonFiles.splice(limitArg);
  console.log(`Found ${jsonFiles.length} OCR result JSON files`);

  const dbRows: Array<{
    academicYear: number; schoolCode: string; imageSha256: string; pageNum: number;
    row: number; col: number; cellType: string; rawValue: string;
    normalizedValue: string | null; confidence: number; snapStatus: string;
    snapshotPath: string; parserVersion: string; dataVersion: string;
  }> = [];
  let totalCells = 0;
  const statusCount: Record<string, number> = {};

  for (const jf of jsonFiles) {
    const data = JSON.parse(fs.readFileSync(jf, "utf8"));
    const year = data.year ?? Number(yearArg) ?? 0;
    const school = data.school ?? schoolArg ?? "000";
    const imageSha256 = data.imageSha256 ?? "";
    const scale = data.scale ?? 4;

    for (const cell of data.cells ?? []) {
      const row = cell.row;
      const col = cell.col;
      const cellType = cell.type ?? "unknown";
      const rawValue = cell.rawValue ?? "";
      const normalizedValue = cell.normalizedValue ?? null;
      const confidence = cell.confidence ?? 0;
      const ocrStatus = cell.snapStatus ?? "pending_review";
      const pageNum = cell.pageNum ?? 1;
      const fileName = cell.file ?? "";

      const { status: snapStatus, reason } = mapSnapStatus(ocrStatus, cellType, rawValue);
      statusCount[snapStatus] = (statusCount[snapStatus] ?? 0) + 1;

      dbRows.push({
        academicYear: year, schoolCode: school, imageSha256, pageNum,
        row, col, cellType, rawValue, normalizedValue, confidence, snapStatus,
        snapshotPath: fileName, parserVersion: "p610-cell-ocr-runner-v1", dataVersion: "cell-ocr-v1",
      });
      totalCells++;
    }
  }

  console.log("\n=== Statistics ===");
  console.log(`Total cells: ${totalCells.toLocaleString()}`);
  for (const [s, c] of Object.entries(statusCount).sort()) {
    console.log(`  ${s}: ${c.toLocaleString()}`);
  }

  if (writeDb && dbRows.length > 0) {
    const url = process.env.DATABASE_URL;
    if (!url) { console.error("DATABASE_URL not set"); process.exit(1); }
    const client = new Client({ connectionString: url });
    await client.connect();
    try {
      const ds = await client.query(
        `INSERT INTO data_sources (source_name, source_type, source_url, license_note,
          retrieved_at, parser_version, data_version)
         VALUES ($1,'research_only',$2,$3,now(),$4,$5)
         ON CONFLICT (source_name, data_version) DO UPDATE SET retrieved_at = now()
         RETURNING id`,
        ["P6.10 cell OCR batch", null, "LOCAL_RESEARCH_ONLY — not official",
         "p610-cell-ocr-runner-v1", "cell-ocr-v1"],
      );
      const sourceId = ds.rows[0].id;
      console.log(`data_source id=${sourceId}`);

      let inserted = 0;
      for (const row of dbRows) {
        await client.query(
          `INSERT INTO ocr_cell_results
             (academic_year, school_code, image_sha256, page_num, row, col, cell_type,
              raw_value, normalized_value, confidence, snap_status, snapshot_path,
              parser_version, data_version, research_only)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,TRUE)
           ON CONFLICT (image_sha256, page_num, row, col) DO UPDATE SET
             cell_type = EXCLUDED.cell_type,
             raw_value = EXCLUDED.raw_value,
             normalized_value = EXCLUDED.normalized_value,
             confidence = EXCLUDED.confidence,
             snap_status = EXCLUDED.snap_status,
             snapshot_path = EXCLUDED.snapshot_path,
             updated_at = now()`,
          [
            row.academicYear, row.schoolCode, row.imageSha256, row.pageNum,
            row.row, row.col, row.cellType, row.rawValue, row.normalizedValue,
            row.confidence, row.snapStatus, row.snapshotPath,
            row.parserVersion, row.dataVersion,
          ],
        );
        inserted++;
      }
      console.log(`\nInserted ${inserted.toLocaleString()} rows into database (source_id=${sourceId})`);
      await client.end();
    } catch (e) {
      console.error(e);
      process.exit(1);
    }
  } else if (!writeDb) {
    console.log("\n(--db not specified, preview only, not written to database)");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
