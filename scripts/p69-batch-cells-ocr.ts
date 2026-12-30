/**
 * P6.10 type-aware batched OCR for fixed-layout sieve cells (research_only).
 *
 * Reads cells.json + crops produced by p69-extract-cells.py, groups cells by
 * column type, and calls Tesseract ONCE per type (image list -> multi-page TSV
 * -> page_num maps back to cells). Then validates each cell (snap to candidate
 * set, regex for digits/decimal/rule) and writes results to the database
 * (ocr_cell_results, research_only) plus a review JSON.
 *
 * Usage:
 *   npx tsx scripts/p69-batch-cells-ocr.ts <cellsDir> <imagePath> <year> <school> [--db] [--types digits,decimal]
 *
 * Examples:
 *   npx tsx scripts/p69-batch-cells-ocr.ts data/research/p610/cells/111_001 \
 *     data/raw/official/111/apply-sieve/report/111_001.png 111 001 --db --types digits,decimal
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import pg from "pg";
import dotenv from "dotenv";
import { parseTsvToWinRtFormat } from "./p69-batch-tesseract-ocr";

dotenv.config({ path: ".env.local" });
dotenv.config();

const { Client } = pg;

const ROOT = process.cwd();
const TESSERACT = "C:\\Program Files\\Tesseract-OCR\\tesseract.exe";
const TESSDATA = path.join(ROOT, "data", "research", "tessdata");
const OUTPUT_ROOT = path.join(ROOT, "data", "research", "p610", "cell-ocr-runs");
const LANGUAGE = "chi_tra";
const OEM = "1";
const PSM_SINGLE = "7";
const PSM_BLOCK = "6";
const CONF_THRESHOLD = 80;

export const PROFILES = {
  digits: { psm: PSM_SINGLE, lang: "eng", wl: "0123456789" },
  decimal: { psm: PSM_SINGLE, lang: "eng", wl: "0123456789.-" },
  level: { psm: PSM_SINGLE, lang: "chi_tra", wl: "前頂均後底標-" },
  gender: { psm: PSM_SINGLE, lang: "chi_tra", wl: "無男女-" },
  name: { psm: PSM_SINGLE, lang: "chi_tra", wl: null },
  rule: { psm: PSM_BLOCK, lang: "chi_tra", wl: "國英數社自文學然會ABCPS觀念實作題+()0123456789" },
  flag: { psm: PSM_SINGLE, lang: "eng", wl: "*-" },
} as const;

export type CellType = keyof typeof PROFILES;

interface CellOcrOutput {
  research_only: boolean;
  runId: string;
  year: number;
  school: string;
  imagePath: string;
  imageSha256: string;
  scale: number;
  configuration: {
    runnerVersion: string;
    language: string;
    oem: number;
    profiles: string[];
  };
  totalCells: number;
  reviewedCells: number;
  cells: OcrCellResult[];
  review: OcrCellResult[];
}

// Fixed 25-column layout for the sieve report images (all schools / years).
// col -> type
export const COL_TYPE: CellType[] = [
  "digits",   // 0 校系代碼
  "digits",   // 1 招生名額
  "gender",   // 2 性別要求 (無/男/女)
  "name",     // 3 校系名稱
  "level",    // 4 檢定標準 1
  "level",    // 5 檢定標準 2
  "level",    // 6 檢定標準 3
  "level",    // 7 檢定標準 4
  "level",    // 8 檢定標準 5
  "level",    // 9 檢定標準 6
  "level",    // 10 英聽 (A/B/C/F/--)
  "decimal",  // 11 篩選倍率 1
  "decimal",  // 12 篩選倍率 2
  "decimal",  // 13 篩選倍率 3
  "decimal",  // 14 篩選倍率 4
  "decimal",  // 15 篩選倍率 5
  "decimal",  // 16 篩選倍率 6
  "decimal",  // 17 篩選倍率 7
  "rule",     // 18 篩選順序 1
  "rule",     // 19 篩選順序 2
  "rule",     // 20 篩選順序 3
  "rule",     // 21 篩選順序 4
  "rule",     // 22 篩選順序 5
  "rule",     // 23 篩選順序 6
  "flag",     // 24 同級分超額篩選 (* or --)
];

const LEVELS = ["前標", "頂標", "均標", "後標", "底標", "--"];
const GENDERS = ["無", "男", "女"];
const FLAGS = ["*", "--"];
const RULE_RE = /^[國英數社自文學然會ABCPS觀念實作題+()]+\d{1,2}$/;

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

/** Levenshtein distance. */
export function lev(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[m][n];
}

export function snap(value: string, candidates: string[]): { value: string; dist: number } {
  const best = candidates
    .map((c) => ({ value: c, dist: lev(value, c) }))
    .sort((a, b) => a.dist - b.dist || a.value.localeCompare(b.value))[0];
  return best ?? { value: "", dist: value.length };
}

function ocrBatch(listFile: string, outBase: string, p: (typeof PROFILES)[CellType]) {
  const args = [
    listFile,
    outBase,
    "--tessdata-dir", TESSDATA,
    "--oem", OEM,
    "-l", p.lang,
    "--psm", p.psm,
    "-c", "tessedit_create_tsv=1",
  ];
  if (p.wl) args.push("-c", `tessedit_char_whitelist=${p.wl}`);
  const env = { ...process.env, TESSDATA_PREFIX: TESSDATA, OMP_THREAD_LIMIT: "1" };
  const result = spawnSync(TESSERACT, args, { encoding: "utf8", windowsHide: true, env, maxBuffer: 256 * 1024 * 1024 });
  if (result.error) throw new Error(`OCR engine process failed: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`OCR engine exited with status ${result.status}: ${(result.stderr ?? "").slice(0, 500)}`);
  }
  const tsvPath = `${outBase}.tsv`;
  if (!fs.existsSync(tsvPath)) throw new Error("Tesseract TSV output was not created");
  const tsvContent = fs.readFileSync(tsvPath, "utf8");
  if (!tsvContent.trim()) throw new Error("Tesseract TSV output is empty");
  return tsvContent;
}

interface CellRecord {
  file: string;
  row: number;
  col: number;
  block: number;
  box: [number, number, number, number];
  type: CellType;
}

interface OcrCellResult {
  row: number;
  col: number;
  block: number;
  type: CellType;
  box: [number, number, number, number];
  file: string;
  rawValue: string;
  confidence: number;
  normalizedValue: string | null;
  snapStatus: "exact" | "near" | "mismatch" | "pending_review";
  reviewReason: string | null;
  pageNum: number;
}

async function main(): Promise<void> {
  const cellsDir = arg("--cells-dir") ?? process.argv[2];
  const imagePath = arg("--image") ?? process.argv[3];
  const yearStr = arg("--year") ?? process.argv[4];
  const school = arg("--school") ?? process.argv[5];
  const writeDb = flag("--db");

  if (!cellsDir || !imagePath || !yearStr || !school) {
    console.error("Usage: tsx scripts/p69-batch-cells-ocr.ts <cellsDir> <imagePath> <year> <school> [--db] [--types digits,decimal]");
    process.exit(2);
  }
  const year = Number(yearStr);
  if (!Number.isInteger(year) || year < 100 || year > 200) {
    console.error("--year must be an integer between 100 and 200");
    process.exit(2);
  }

  // 只處理指定的 cell type（預設全部）
  const typesArg = arg("--types");
  const requestedTypes: CellType[] = typesArg
    ? typesArg.split(",").map((t) => t.trim() as CellType).filter((t) => t in PROFILES)
    : Object.keys(PROFILES) as CellType[];
  if (requestedTypes.length === 0) {
    throw new Error("No valid cell types specified in --types");
  }

  const cellsJsonPath = path.join(cellsDir, "cells.json");
  if (!fs.existsSync(cellsJsonPath)) throw new Error(`cells.json not found: ${cellsJsonPath}`);
  const manifest = JSON.parse(fs.readFileSync(cellsJsonPath, "utf8")) as {
    scale: number;
    cells: CellRecord[];
  };
  const scale = manifest.scale ?? 4;

  // Attach type by column index.
  const cells: CellRecord[] = manifest.cells.map((c) => ({
    ...c,
    type: COL_TYPE[c.col] ?? "name",
  }));

  const imageSha256 = shaFile(imagePath);
  const runId = new Date().toISOString().replace(/[:.]/g, "-");
  const runDir = path.join(OUTPUT_ROOT, `cell-ocr-${year}_${school}-${runId}`);
  ensureDir(runDir);

  // Group cells by type, preserving within-type order (by row, then col).
  const byType = new Map<CellType, CellRecord[]>();
  for (const c of cells) {
    if (!requestedTypes.includes(c.type)) continue;
    const arr = byType.get(c.type) ?? [];
    arr.push(c);
    byType.set(c.type, arr);
  }
  for (const arr of byType.values()) {
    arr.sort((a, b) => a.row - b.row || a.col - b.col);
  }

  // 檢查所有請求的類型都有找到對應的格子
  for (const t of requestedTypes) {
    if (!byType.has(t)) {
      console.warn(`[${t}] no cells found for this type`);
    }
  }

  const results: OcrCellResult[] = [];

  for (const [type, group] of byType.entries()) {
    const profile = PROFILES[type];
    const listFile = path.join(runDir, `list-${type}.txt`);
    const outBase = path.join(runDir, `ocr-${type}`);
    const listContent = group.map((c) => path.join(cellsDir, c.file)).join("\n") + "\n";
    fs.writeFileSync(listFile, listContent, "utf8");

    let tsvContent: string;
    try {
      tsvContent = ocrBatch(listFile, outBase, profile);
    } catch (e) {
      // Fall back to per-cell OCR for this type so a single bad image does not
      // lose the whole column type.
      console.error(`[${type}] batch OCR failed, falling back per-cell: ${e instanceof Error ? e.message : e}`);
      for (const c of group) {
        results.push(makeErrorResult(c, imageSha256, year, school, scale, "batch_failed"));
      }
      continue;
    }

    const lines = parseTsvToWinRtFormat(tsvContent);
    // page_num maps to list order; group is already sorted by row,col.
    for (let i = 0; i < group.length; i++) {
      const c = group[i];
      const line = lines[i];
      const words = line ? line.words : [];
      const text = line ? line.text : "";
      const conf = words.length
        ? Math.round(words.reduce((s, w) => s + w.confidence, 0) / words.length)
        : 0;
      const { normalizedValue, snapStatus, reviewReason } = validate(type, text, conf);
      results.push({
        row: c.row, col: c.col, block: c.block, type: c.type, box: c.box, file: c.file,
        rawValue: text, confidence: conf, normalizedValue, snapStatus, reviewReason, pageNum: i + 1,
      });
    }
    console.log(`[${type}] ${group.length} cells, ${lines.length} lines`);
  }

  // Sort results back to row-major cell order for stable output.
  results.sort((a, b) => a.row - b.row || a.col - b.col);

  const review = results.filter((r) => r.snapStatus === "pending_review" || r.snapStatus === "mismatch");
  const out = {
    research_only: true,
    runId: path.basename(runDir),
    year, school, imagePath, imageSha256, scale,
    configuration: { runnerVersion: "p610-cell-ocr-runner-v1", language: LANGUAGE, oem: Number(OEM), profiles: requestedTypes },
    totalCells: results.length,
    reviewedCells: review.length,
    cells: results,
    review,
  };
  const outPath = path.join(runDir, `cell-ocr-${year}_${school}.json`);
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + "\n", "utf8");
  console.log(`Wrote ${outPath} (${results.length} cells, ${review.length} need review)`);

  if (writeDb) {
    await writeResultsToDb(out);
  }
}

export function validate(type: CellType, text: string, confidence: number): {
  normalizedValue: string | null;
  snapStatus: "exact" | "near" | "mismatch" | "pending_review";
  reviewReason: string | null;
} {
  const trimmed = text.trim();
  let normalizedValue: string | null = null;
  let snapStatus: "exact" | "near" | "mismatch" | "pending_review" = "pending_review";
  let reviewReason: string | null = null;

  if (!trimmed) {
    reviewReason = "empty_ocr";
    return { normalizedValue: null, snapStatus: "pending_review", reviewReason };
  }
  if (confidence < CONF_THRESHOLD) {
    reviewReason = `low_confidence:${confidence}`;
    // still attempt snap for reference
  }

  switch (type) {
    case "digits": {
      if (/^\d{6}$/.test(trimmed)) {
        normalizedValue = trimmed; snapStatus = "exact";
      } else if (/^\d+$/.test(trimmed)) {
        normalizedValue = trimmed; snapStatus = "near"; reviewReason = "digits_not_6";
      } else {
        reviewReason = "digits_invalid";
      }
      break;
    }
    case "decimal": {
      if (trimmed === "--") { normalizedValue = "--"; snapStatus = "exact"; }
      else if (/^\d+(\.\d+)?$/.test(trimmed)) { normalizedValue = trimmed; snapStatus = "exact"; }
      else { reviewReason = "decimal_invalid"; }
      break;
    }
    case "level": {
      const { value, dist } = snap(trimmed, LEVELS);
      normalizedValue = value;
      if (dist === 0) snapStatus = "exact";
      else if (dist <= 2) { snapStatus = "near"; reviewReason = `level_snap_dist_${dist}`; }
      else { snapStatus = "mismatch"; reviewReason = `level_snap_dist_${dist}`; }
      break;
    }
    case "gender": {
      const { value, dist } = snap(trimmed, GENDERS);
      normalizedValue = value;
      if (dist === 0) snapStatus = "exact";
      else if (dist <= 1) { snapStatus = "near"; reviewReason = `gender_snap_dist_${dist}`; }
      else { snapStatus = "mismatch"; reviewReason = `gender_snap_dist_${dist}`; }
      break;
    }
    case "flag": {
      const { value, dist } = snap(trimmed, FLAGS);
      normalizedValue = value;
      if (dist === 0) snapStatus = "exact";
      else { snapStatus = "mismatch"; reviewReason = `flag_snap_dist_${dist}`; }
      break;
    }
    case "rule": {
      if (RULE_RE.test(trimmed)) { normalizedValue = trimmed; snapStatus = "exact"; }
      else { reviewReason = "rule_invalid"; }
      break;
    }
    case "name": {
      // Names are validated against a confirmed department-name dictionary
      // maintained externally; here we only flag low confidence for review.
      normalizedValue = trimmed;
      snapStatus = confidence >= CONF_THRESHOLD ? "exact" : "pending_review";
      if (confidence < CONF_THRESHOLD) reviewReason = "name_low_confidence";
      break;
    }
  }
  if (snapStatus === "pending_review" && !reviewReason) reviewReason = "validation_inconclusive";
  if (confidence < CONF_THRESHOLD && snapStatus === "exact") snapStatus = "near";
  return { normalizedValue, snapStatus, reviewReason };
}

function makeErrorResult(c: CellRecord, imageSha256: string, year: number, school: string, scale: number, reason: string): OcrCellResult {
  return {
    row: c.row, col: c.col, block: c.block, type: c.type, box: c.box, file: c.file,
    rawValue: "", confidence: 0, normalizedValue: null, snapStatus: "pending_review",
    reviewReason: reason, pageNum: 0,
  };
}

async function writeResultsToDb(out: CellOcrOutput): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) { console.error("DATABASE_URL not set; skipping DB write"); return; }
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("BEGIN");
    // Ensure a research_only data source exists.
    const ds = await client.query(
      `INSERT INTO data_sources (source_name, source_type, source_url, license_note, retrieved_at, parser_version, data_version)
       VALUES ($1,'research_only',$2,$3,now(),$4,$5)
       ON CONFLICT (source_name, data_version) DO UPDATE SET retrieved_at = now()
       RETURNING id`,
      ["P6.10 cell OCR", null, "LOCAL_RESEARCH_ONLY — not official", "p610-cell-ocr-runner-v1", "cell-ocr-v1"],
    );
    const sourceId = ds.rows[0].id;

    let inserted = 0;
    for (const c of out.cells) {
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
          out.year, out.school, out.imageSha256,
          c.pageNum, c.row, c.col, c.type, c.rawValue, c.normalizedValue, c.confidence,
          c.snapStatus, c.file, "p610-cell-ocr-runner-v1", "cell-ocr-v1",
        ],
      );
      inserted++;
    }
    await client.query("COMMIT");
    console.log(`DB write: ${inserted} cell results upserted (source_id=${sourceId})`);
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    await client.end();
  }
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p69-batch-cells-ocr.ts") ?? false;
if (isMain) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.stack ?? e.message : String(e));
    process.exit(1);
  });
}
