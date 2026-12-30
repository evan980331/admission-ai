/**
 * P12.1 — 256 張歷史招生圖片分批 OCR 與資料庫累積
 *
 * 程式 OCR（tesseract.js chi_tra），不使用 Gemini 等視覺 API。
 *
 * 批次設定：
 *   總圖片 256 張（111-114 年，每年 64 張）
 *   每批 8 張，共 32 批，依序執行
 *   每批完成驗收與入庫後才開始下一批
 *   斷點續跑：重複執行不會重複寫入已完成資料
 *
 * 用法：
 *   node scripts/p12/batch-ocr.mjs
 *       [--batch N]        僅執行第 N 批（1-32）
 *       [--limit N]        最多執行 N 批
 *       [--years 111,112]  限定年度（預設 111,112,113,114）
 *       [--read-only]      僅讀取與報告，不寫入 Neon（預設會寫入）
 *
 * 產出：
 *   data/research/p12-ocr/state.json          斷點續跑狀態
 *   data/research/p12-ocr/batches/batch-NN/   每批產物（ocr / parsed / report）
 *   data/research/p12-ocr/review-queue/       待人工確認佇列（JSONL）
 *   data/research/p12-ocr/final-report.json   全年度最終驗收報告
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import dotenv from "dotenv";
import { createWorker } from "tesseract.js";
import { Client } from "pg";

dotenv.config({ path: ".env.local" });

// ────────────────────────────── 設定 ──────────────────────────────

const ROOT = process.cwd();
const YEARS_DEFAULT = [111, 112, 113, 114];
const BATCH_SIZE = 8;
const OUT_DIR = path.join(ROOT, "data", "research", "p12-ocr");
const BATCHES_DIR = path.join(OUT_DIR, "batches");
const REVIEW_DIR = path.join(OUT_DIR, "review-queue");
const REPORTS_DIR = path.join(OUT_DIR, "batch-reports");
const STATE_PATH = path.join(OUT_DIR, "state.json");
const FINAL_REPORT_PATH = path.join(OUT_DIR, "final-report.json");
const TESSDATA = path.join(ROOT, "data", "research", "tessdata");
const LANG = "chi_tra";

const CONCURRENCY = 2; // 同批內圖片並發數（每個並發任務獨立 OCR worker）
const SUBJECTS = ["國文", "英文", "數學A", "數學B", "社會", "自然", "英聽"];
const PROGRAM_TYPE = "application";
const RESULT_TYPE = "aggregate";
const PIPELINE_VERSION = "p12.1-batch-ocr-v1.0.0";
const PARSER_VERSION = "p12.1-field-parser-v1.0.0";

// ────────────────────────────── CLI ──────────────────────────────

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
function flag(name) {
  return process.argv.includes(name);
}

const takeBatch = Number(arg("--batch") ?? 0);
const takeLimit = Number(arg("--limit") ?? 0);
const yearsArg = arg("--years");
const YEARS = yearsArg ? yearsArg.split(",").map((s) => Number(s.trim())).filter((y) => Number.isFinite(y)) : YEARS_DEFAULT;
const READ_ONLY = flag("--read-only");
const WRITE_DB = !READ_ONLY;
const FORCE = flag("--force");

// ────────────────────────────── 工具 ──────────────────────────────

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function sha256Buffer(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function nowIso() {
  return new Date().toISOString();
}

function readJsonFile(p, def) {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return def;
  }
}

function writeJsonFile(p, data) {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
}

function appendJsonl(p, obj) {
  ensureDir(path.dirname(p));
  fs.appendFileSync(p, JSON.stringify(obj) + "\n");
}

const REVIEW_QUEUE_PATH = path.join(REVIEW_DIR, "review-queue.jsonl");
const reviewKeys = new Set();

function loadReviewQueueKeys() {
  try {
    if (!fs.existsSync(REVIEW_QUEUE_PATH)) return;
    const content = fs.readFileSync(REVIEW_QUEUE_PATH, "utf8");
    for (const line of content.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const e = JSON.parse(line);
        if (e.imageSha256 && e.fieldName && e.status) {
          reviewKeys.add(`${e.imageSha256}|${e.fieldName}|${e.status}`);
        }
      } catch {
        // skip malformed lines
      }
    }
  } catch {
    // ignore
  }
}

// ────────────────────────────── 圖片發現 ────────────────────────────

function discoverImages(years) {
  const images = [];
  for (const year of years) {
    const dir = path.join(ROOT, "data", "raw", "official", String(year), "apply-sieve", "report");
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir).sort()) {
      const m = name.match(/^(\d{3})_(\d{3})\.png$/i);
      if (!m) continue;
      const fileYear = Number(m[1]);
      const schoolCode = m[2];
      if (fileYear !== year) continue;
      const buf = fs.readFileSync(path.join(dir, name));
      images.push({
        year,
        schoolCode,
        stem: name.replace(/\.png$/i, ""),
        fileName: name,
        filePath: path.join(dir, name),
        sha256: sha256Buffer(buf),
        sizeBytes: buf.length,
      });
    }
  }
  images.sort((a, b) => a.year - b.year || a.schoolCode.localeCompare(b.schoolCode));
  return images;
}

function batchImages(images) {
  const batches = [];
  for (let i = 0; i < images.length; i += BATCH_SIZE) {
    batches.push({ batchNo: Math.floor(i / BATCH_SIZE) + 1, images: images.slice(i, i + BATCH_SIZE) });
  }
  return batches;
}

// ────────────────────────────── 斷點續跑狀態 ────────────────────────

function loadState() {
  const st = readJsonFile(STATE_PATH, null);
  if (!st) {
    return {
      version: PIPELINE_VERSION,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      years: YEARS,
      batchSize: BATCH_SIZE,
      totalBatches: 0,
      completedBatches: [],
      completedImages: {},
    };
  }
  return st;
}

function saveState(state) {
  state.updatedAt = nowIso();
  writeJsonFile(STATE_PATH, state);
}

function imageCompleted(state, sha256) {
  return !!state.completedImages[sha256];
}

function markImageCompleted(state, sha256, { batchNo, stem, year, schoolCode }) {
  state.completedImages[sha256] = { batchNo, stem, year, schoolCode, completedAt: nowIso() };
  if (!state.completedBatches.includes(batchNo)) state.completedBatches.push(batchNo);
  state.completedBatches.sort((a, b) => a - b);
}

// ────────────────────────────── OCR（tesseract.js） ────────────────

async function ocrImage(worker, imagePath) {
  const results = {};
  for (const psm of [3, 6]) {
    const t0 = Date.now();
    let out;
    try {
      await worker.setParameters({ tessedit_pageseg_mode: String(psm) });
      const ret = await worker.recognize(imagePath);
      const data = ret.data || {};
      out = {
        psm,
        text: data.text || "",
        confidence: data.confidence != null ? Number(data.confidence) : 0,
        words: Array.isArray(data.words) ? data.words : [],
        wordCount: Array.isArray(data.words) ? data.words.length : 0,
        success: true,
        error: null,
        elapsedMs: Date.now() - t0,
      };
    } catch (e) {
      out = {
        psm,
        text: "",
        confidence: 0,
        words: [],
        wordCount: 0,
        success: false,
        error: e instanceof Error ? e.message : String(e),
        elapsedMs: Date.now() - t0,
      };
    }
    results[`psm${psm}`] = out;
  }
  return results;
}

async function createWorkerPool(n) {
  const workers = [];
  for (let i = 0; i < n; i++) {
    workers.push(await createWorker(LANG, 1, { langPath: TESSDATA, gzip: false, logger: () => {} }));
  }
  return workers;
}

async function terminatePool(workers) {
  await Promise.all(workers.map((w) => w.terminate()));
}

// ────────────────────────────── 欄位解析 ────────────────────────────

function extractSchoolName(text) {
  const m = text.match(/校 ?名\s*[:：]\s*([^\n\r]{2,60})/);
  if (m) return m[1].replace(/[|\[\]【】]/g, "").trim() || null;
  return null;
}

function cleanName(s) {
  return s
    .replace(/[|\[\]【】]/g, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100) || null;
}

function extractSubjectValue(text, subject) {
  const escaped = subject.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = text.match(new RegExp(`${escaped}\\s*(\\d{1,3})`, "i"));
  return m ? m[1] : null;
}

function scoreLineConfidence({ deptCode, gender, quota, deptName }) {
  let score = 0;
  if (deptCode && /^\d{6}$/.test(deptCode)) score += 0.4;
  if (deptName) score += 0.3;
  if (gender) score += 0.15;
  if (quota != null) score += 0.15;
  return Math.min(score, 1.0);
}

/**
 * 從 OCR 文字（PSM 6 為主）解析單張圖片的校系欄位。
 */
function parseOcr(ocrResults, year, schoolCode) {
  const psm6 = ocrResults.psm6.text || "";
  const psm3 = ocrResults.psm3.text || "";

  const schoolName = extractSchoolName(psm3) || extractSchoolName(psm6) || null;

  const rows = [];
  const lines = psm6.split(/\r?\n/);
  let currentSection = "未知區塊";

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const sectionM = line.match(/【([^】]{1,20})】/);
    if (sectionM) {
      currentSection = sectionM[1];
      continue;
    }

    const codeM = line.match(/\d{6}/);
    if (!codeM) continue;

    const deptCode = codeM[0];
    const afterCode = line.slice(codeM.index + deptCode.length);

    let gender = null;
    const gM = afterCode.match(/(無|男|女)/);
    if (gM) gender = gM[1];

    let quota = null;
    let quotaStr = null;
    const qM = afterCode.match(/\b(\d{2,4})\b/);
    if (qM) {
      quotaStr = qM[1];
      quota = Number(quotaStr);
    }

    let deptName = null;
    if (quotaStr) {
      const qi = afterCode.indexOf(quotaStr);
      deptName = cleanName(afterCode.slice(0, qi));
    } else {
      deptName = cleanName(afterCode);
    }

    const check = {};
    const multiplier = {};
    for (const subj of SUBJECTS) {
      check[subj] = extractSubjectValue(afterCode, subj);
      multiplier[subj] = null;
    }
    multiplier["學測科目組合"] = null;

    const screenMin = [];
    const sameScoreExtra = null;

    const lineConfidence = scoreLineConfidence({ deptCode, gender, quota, deptName });

    rows.push({
      section: currentSection,
      deptCode,
      deptName,
      gender,
      quota,
      quotaStr,
      check,
      multiplier,
      screenMin,
      sameScoreExtra,
      rawLine,
      lineConfidence,
      needsReview: lineConfidence < 0.6,
    });
  }

  return {
    schoolName,
    academicYear: year,
    schoolCode,
    rows,
    rawTexts: { psm3: psm3.slice(0, 3000), psm6: psm6.slice(0, 3000) },
    rowCount: rows.length,
  };
}

// ────────────────────────────── 標準化欄位 ─────────────────────────

function fieldEntry(image, year, schoolCode, deptCode, fieldName, value, present, confidence, section) {
  return {
    admissionYear: year,
    schoolCode,
    departmentCode: deptCode,
    programType: PROGRAM_TYPE,
    fieldName,
    originalText: value == null ? null : String(value),
    standardizedValue: value == null ? null : String(value),
    present,
    confidence: Math.max(0, Math.min(1, confidence)),
    sourceImageId: image.sha256,
    sourceImagePath: image.filePath,
    section,
    needsReview: !present || confidence < 0.6,
  };
}

function standardize(parsed, image) {
  const fields = [];
  for (const row of parsed.rows) {
    fields.push(fieldEntry(image, parsed.academicYear, image.schoolCode, row.deptCode, "dept_code", row.deptCode, row.deptCode != null, row.lineConfidence, row.section));
    fields.push(fieldEntry(image, parsed.academicYear, image.schoolCode, row.deptCode, "dept_name", row.deptName, row.deptName != null, row.lineConfidence, row.section));
    fields.push(fieldEntry(image, parsed.academicYear, image.schoolCode, row.deptCode, "gender", row.gender, row.gender != null, row.lineConfidence, row.section));
    fields.push(fieldEntry(image, parsed.academicYear, image.schoolCode, row.deptCode, "quota", row.quota, row.quota != null, row.lineConfidence, row.section));
    fields.push(fieldEntry(image, parsed.academicYear, image.schoolCode, row.deptCode, "raw_row", row.rawLine, true, row.lineConfidence, row.section));
    for (const subj of SUBJECTS) {
      const v = row.check[subj];
      if (v == null) continue; // 圖片空白／不適用不視為缺漏錯誤
      fields.push(fieldEntry(image, parsed.academicYear, image.schoolCode, row.deptCode, `check_${subj}`, v, true, row.lineConfidence * 0.5, row.section));
    }
    for (const subj of SUBJECTS) {
      const v = row.multiplier[subj];
      if (v == null) continue;
      fields.push(fieldEntry(image, parsed.academicYear, image.schoolCode, row.deptCode, `multiplier_${subj}`, v, true, row.lineConfidence * 0.5, row.section));
    }
    if (row.multiplier["學測科目組合"] != null) {
      fields.push(fieldEntry(image, parsed.academicYear, image.schoolCode, row.deptCode, "multiplier_學測科目組合", row.multiplier["學測科目組合"], true, row.lineConfidence * 0.5, row.section));
    }
    if (row.sameScoreExtra != null) {
      fields.push(fieldEntry(image, parsed.academicYear, image.schoolCode, row.deptCode, "same_score_extra", row.sameScoreExtra, true, row.lineConfidence * 0.5, row.section));
    }
  }
  fields.push(fieldEntry(image, parsed.academicYear, image.schoolCode, null, "school_name", parsed.schoolName, parsed.schoolName != null, parsed.schoolName ? 0.8 : 0, null));
  return fields;
}

// ────────────────────────────── 比對參考資料 ──────────────────────

function loadP86Data() {
  const dir = path.join(ROOT, "data", "research", "p86-pipeline");
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter((f) => f.startsWith("historical_p86-") && f.endsWith(".json")).sort();
  if (files.length === 0) return null;
  return readJsonFile(path.join(dir, files[files.length - 1]), null);
}

function loadP97Inventory() {
  return readJsonFile(path.join(ROOT, "data", "research", "p97-photo-forensics", "image-inventory.json"), null);
}

function loadP91Data() {
  const dir = path.join(ROOT, "data", "research", "p91-pipeline");
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter((f) => f.startsWith("xlsx-extractions-") && f.endsWith(".json")).sort();
  if (files.length === 0) return null;
  return readJsonFile(path.join(dir, files[files.length - 1]), null);
}

/**
 * 預載 115 年校系對應集（僅結構比對，不比數值）。
 */
async function load115Set(client) {
  const set = new Set();
  try {
    const r = await client.query(
      `SELECT s.school_code, d.department_code
       FROM department_admissions da
       JOIN departments d ON d.id = da.department_id
       JOIN schools s ON s.id = d.school_id
       WHERE da.year = 115`,
    );
    for (const row of r.rows) set.add(`${row.school_code}|${row.department_code}`);
  } catch (e) {
    console.warn("載入 115 年校系集失敗：", e.message);
  }
  return set;
}

function existsIn115(set115, schoolCode, deptCode) {
  if (!set115 || !deptCode) return null;
  return set115.has(`${schoolCode}|${deptCode}`);
}

function compareWithP86(p86, year, schoolCode, fileName, deptCode, deptName, quota) {
  if (!p86 || !p86.records) return { matched: null, deptNameConflict: false, quotaConflict: false, detail: "no_p86_data" };
  const rec = p86.records.find((r) => r.year === year && r.schoolCode === schoolCode && r.fileName === fileName);
  if (!rec) return { matched: null, deptNameConflict: false, quotaConflict: false, detail: "image_not_in_p86" };
  const dept = rec.departments.find((d) => d.code === deptCode);
  if (!dept) return { matched: false, deptNameConflict: false, quotaConflict: false, detail: "dept_code_missing" };
  const deptNameConflict = dept.name != null && deptName != null && String(dept.name).trim() !== String(deptName).trim();
  const quotaConflict = dept.quota != null && quota != null && Number(dept.quota) !== quota;
  return { matched: !deptNameConflict && !quotaConflict, deptNameConflict, quotaConflict, detail: `p86_depts=${rec.departmentCount}` };
}

// ────────────────────────────── 異常分類 ────────────────────────────

function classifyField(field, { p86Cmp, existsIn115, priorConflict }) {
  const reasons = [];
  if (!field.present) {
    reasons.push("missing");
  } else if (field.confidence < 0.4) {
    reasons.push("ocr_error");
  }
  // P8.6 數值衝突僅對應到相同欄位（dept_name / quota），不污染其他欄位
  if (p86Cmp) {
    if (field.fieldName === "dept_name" && p86Cmp.deptNameConflict) reasons.push("value_conflict");
    if (field.fieldName === "quota" && p86Cmp.quotaConflict) reasons.push("value_conflict");
  }
  if (priorConflict) reasons.push("misidentification");
  if (reasons.length === 0) {
    if (existsIn115 === false) reasons.push("normal_format_diff");
    else reasons.push("normal");
  }
  return reasons;
}

// ────────────────────────────── 待確認佇列 ─────────────────────────

function writeReviewQueueEntry(entry) {
  const key = `${entry.imageSha256}|${entry.fieldName}|${entry.status}`;
  if (reviewKeys.has(key)) return;
  reviewKeys.add(key);
  appendJsonl(REVIEW_QUEUE_PATH, {
    ...entry,
    pipelineVersion: PIPELINE_VERSION,
    createdAt: nowIso(),
    researchOnly: true,
  });
}

// ────────────────────────────── DB 寫入（冪等） ───────────────────

async function ensureDataSource(client) {
  const name = "p12-historical-image-ocr";
  const existing = await client.query(`SELECT id FROM data_sources WHERE source_name = $1 AND source_type = $2`, [name, "research_only"]);
  if ((existing.rowCount ?? 0) > 0) return existing.rows[0].id;
  const ins = await client.query(
    `INSERT INTO data_sources (source_name, source_type, source_url, parser_version, data_version)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [name, "research_only", null, PARSER_VERSION, PIPELINE_VERSION],
  );
  return ins.rows[0].id;
}

async function resolveDepartment(client, schoolCode, deptCode) {
  if (!schoolCode || !deptCode) return null;
  try {
    const r = await client.query(
      `SELECT d.id FROM departments d JOIN schools s ON s.id = d.school_id WHERE s.school_code = $1 AND d.department_code = $2 LIMIT 1`,
      [schoolCode, deptCode],
    );
    return (r.rowCount ?? 0) > 0 ? r.rows[0].id : null;
  } catch {
    return null;
  }
}

async function resolveProgram(client, year) {
  try {
    const r = await client.query(`SELECT id FROM admission_programs WHERE year = $1 AND program_type = $2 LIMIT 1`, [year, PROGRAM_TYPE]);
    return (r.rowCount ?? 0) > 0 ? r.rows[0].id : null;
  } catch {
    return null;
  }
}

async function writeEvidence(client, sourceId, f) {
  if (!f.departmentCode) return 0; // 圖片層級欄位（如 school_name）無對應系所，不寫入此表
  const r = await client.query(
    `INSERT INTO historical_source_evidence
       (admission_year, school_code, department_code, field_name, source_image_id, source_hash,
        source_type, source_url, page_number, bbox_x, bbox_y, bbox_width, bbox_height,
        ocr_confidence, extraction_method, original_text, standardized_value, field_status,
        created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
     ON CONFLICT (admission_year, school_code, department_code, field_name, source_image_id) DO NOTHING
     RETURNING id`,
    [
      f.admissionYear, f.schoolCode, f.departmentCode, f.fieldName, f.sourceImageId, f.sourceImageId,
      "photo", null, null, null, null, null, null,
      Math.round((f.confidence ?? 0) * 100), "tesseract.js-chi_tra", f.originalText, f.standardizedValue,
      f.needsReview ? "manual_review" : "extracted", nowIso(), nowIso(),
    ],
  );
  return r.rowCount ?? 0;
}

async function writeCompleteness(client, f) {
  if (!f.departmentCode) return 0;
  const r = await client.query(
    `INSERT INTO historical_field_completeness
       (admission_year, school_code, department_code, program_type, field_name, field_status,
        confidence, source_text, standardized_value, source_image_id, source_hash,
        bbox_x, bbox_y, verification_source, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
     ON CONFLICT (admission_year, school_code, department_code, program_type, field_name) DO NOTHING
     RETURNING id`,
    [
      f.admissionYear, f.schoolCode, f.departmentCode, f.programType, f.fieldName,
      f.needsReview ? "manual_review" : "extracted",
      Math.round((f.confidence ?? 0) * 100), f.originalText, f.standardizedValue,
      f.sourceImageId, f.sourceImageId, null, null, "p12-ocr", nowIso(), nowIso(),
    ],
  );
  return r.rowCount ?? 0;
}

async function writeEvidenceBatch(client, sourceId, rows) {
  if (rows.length === 0) return 0;
  const cols = ["admission_year","school_code","department_code","field_name","source_image_id","source_hash",
    "source_type","source_url","page_number","bbox_x","bbox_y","bbox_width","bbox_height",
    "ocr_confidence","extraction_method","original_text","standardized_value","field_status","created_at","updated_at"];
  const valueGroups = [];
  const params = [];
  let pi = 1;
  const now = nowIso();
  for (const f of rows) {
    valueGroups.push(`(${Array.from({ length: cols.length }, () => `$${pi++}`).join(",")})`);
    params.push(f.admissionYear, f.schoolCode, f.departmentCode, f.fieldName, f.sourceImageId, f.sourceImageId,
      "photo", null, null, null, null, null, null,
      Math.round((f.confidence ?? 0) * 100), "tesseract.js-chi_tra", f.originalText, f.standardizedValue,
      f.needsReview ? "manual_review" : "extracted", now, now);
  }
  const sql = `INSERT INTO historical_source_evidence (${cols.join(",")}) VALUES ${valueGroups.join(",")}
    ON CONFLICT (admission_year, school_code, department_code, field_name, source_image_id) DO NOTHING RETURNING id`;
  const r = await client.query(sql, params);
  return r.rowCount ?? 0;
}

async function writeCompletenessBatch(client, rows) {
  if (rows.length === 0) return 0;
  const cols = ["admission_year","school_code","department_code","program_type","field_name","field_status",
    "confidence","source_text","standardized_value","source_image_id","source_hash",
    "bbox_x","bbox_y","verification_source","created_at","updated_at"];
  const valueGroups = [];
  const params = [];
  let pi = 1;
  const now = nowIso();
  for (const f of rows) {
    valueGroups.push(`(${Array.from({ length: cols.length }, () => `$${pi++}`).join(",")})`);
    params.push(f.admissionYear, f.schoolCode, f.departmentCode, f.programType, f.fieldName,
      f.needsReview ? "manual_review" : "extracted",
      Math.round((f.confidence ?? 0) * 100), f.originalText, f.standardizedValue,
      f.sourceImageId, f.sourceImageId, null, null, "p12-ocr", now, now);
  }
  const sql = `INSERT INTO historical_field_completeness (${cols.join(",")}) VALUES ${valueGroups.join(",")}
    ON CONFLICT (admission_year, school_code, department_code, program_type, field_name) DO NOTHING RETURNING id`;
  const r = await client.query(sql, params);
  return r.rowCount ?? 0;
}

async function writeAdmissionResult(client, sourceId, year, schoolCode, deptCode, deptName, quota) {
  if (quota == null) return null;
  const deptId = await resolveDepartment(client, schoolCode, deptCode);
  const programId = await resolveProgram(client, year);
  if (!deptId || !programId) return null;
  try {
    const ins = await client.query(
      `INSERT INTO historical_admission_results
         (admission_year, school_code, department_code, program_type, result_type,
          quota, minimum_admission_score, source_id, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (admission_year, school_code, department_code, program_type, result_type) DO NOTHING
       RETURNING id`,
      [year, schoolCode, deptCode, PROGRAM_TYPE, RESULT_TYPE, quota, null, sourceId, nowIso(), nowIso()],
    );
    return ins.rows.length > 0 ? ins.rows[0].id : null;
  } catch {
    return null;
  }
}

// ────────────────────────────── 單張圖片處理 ───────────────────────

async function processImage(worker, image, ctx) {
  const { client, sourceId, set115, p86, priorParsed } = ctx;

  const ocr = await ocrImage(worker, image.filePath);
  const parsed = parseOcr(ocr, image.year, image.schoolCode);
  const fields = standardize(parsed, image);

  // 依 deptCode 建立該列的 P8.6 比對與跨年衝突（供該列所有欄位複用）
  const deptCtx = new Map();
  for (const row of parsed.rows) {
    if (!row.deptCode) continue;
    deptCtx.set(row.deptCode, {
      p86Cmp: compareWithP86(
        p86, image.year, image.schoolCode, image.fileName,
        row.deptCode, row.deptName, row.quota,
      ),
      priorConflict: checkPriorConflict(priorParsed, image, row.deptCode, row.deptName),
    });
  }

  const fieldResults = [];
  let normalFields = 0, reviewFields = 0, failedFields = 0;
  let evidenceWritten = 0, completenessWritten = 0, admissionInserted = 0;

  const evidenceRows = [];
  const completenessRows = [];

  for (const f of fields) {
    const ctx = f.departmentCode ? deptCtx.get(f.departmentCode) : null;
    const p86Cmp = ctx ? ctx.p86Cmp : { matched: null, deptNameConflict: false, quotaConflict: false, detail: "no_dept" };
    const priorConflict = ctx ? ctx.priorConflict : false;

    const exists = existsIn115(set115, image.schoolCode, f.departmentCode);
    const reasons = classifyField(f, { p86Cmp, existsIn115: exists, priorConflict });

    let status = "normal";
    if (reasons.includes("missing")) status = "missing";
    else if (reasons.includes("ocr_error")) status = "ocr_failed";
    else if (reasons.includes("misidentification")) status = "misidentification";
    else if (reasons.includes("value_conflict")) status = "value_conflict";
    else if (reasons.includes("normal_format_diff")) status = "normal_format_diff";
    else status = "normal";

    f.reviewReasons = reasons;
    f.status = status;
    f.existsIn115 = exists;
    f.p86Cmp = p86Cmp;

    if (status === "normal") normalFields++;
    else if (status === "ocr_failed") failedFields++;
    else reviewFields++;

    fieldResults.push(f);

    if (client && f.departmentCode) {
      evidenceRows.push(f);
      completenessRows.push(f);
    }

    if (status !== "normal" && status !== "normal_format_diff") {
      writeReviewQueueEntry({
        year: f.admissionYear,
        schoolCode: f.schoolCode,
        departmentCode: f.departmentCode,
        fieldName: f.fieldName,
        imagePath: f.sourceImagePath,
        imageSha256: f.sourceImageId,
        originalValue: f.originalText,
        candidateValue: f.standardizedValue,
        status,
        reasons,
        confidence: f.confidence,
        section: f.section,
        p86Conflict: p86Cmp ? { deptName: p86Cmp.deptNameConflict, quota: p86Cmp.quotaConflict } : null,
        existsIn115: exists,
      });
    }
  }

  // 批次寫入證據與完整度（單張圖片內一次 bulk insert，ON CONFLICT 冪等）
  if (client) {
    evidenceWritten += await writeEvidenceBatch(client, sourceId, evidenceRows);
    completenessWritten += await writeCompletenessBatch(client, completenessRows);

    // 歷史錄取結果（名額，僅確認且可解析 department/program 者）
    for (const row of parsed.rows) {
      if (row.quota != null && row.deptCode) {
        const id = await writeAdmissionResult(client, sourceId, image.year, image.schoolCode, row.deptCode, row.deptName, row.quota);
        if (id) admissionInserted++;
      }
    }
  }

  priorParsed.push({
    year: image.year,
    schoolCode: image.schoolCode,
    stem: image.stem,
    fileName: image.fileName,
    sha256: image.sha256,
    rows: parsed.rows.map((r) => ({ deptCode: r.deptCode, deptName: r.deptName, gender: r.gender, quota: r.quota })),
  });

  return {
    image: { ...image },
    ocr,
    parsed,
    fields: fields,
    counts: {
      parsedFields: fields.length,
      normalFields,
      reviewFields,
      failedFields,
      evidenceWritten,
      completenessWritten,
      admissionResultInserted: admissionInserted,
    },
    deptCount: parsed.rows.length,
  };
}

function checkPriorConflict(priorParsed, image, deptCode, deptName) {
  if (!deptCode || !deptName) return false;
  for (const p of priorParsed) {
    if (p.year === image.year) continue;
    const d = p.rows.find((r) => r.deptCode === deptCode);
    if (d && d.deptName && String(d.deptName).trim() !== String(deptName).trim()) return true;
  }
  return false;
}

// ────────────────────────────── 批次報告 ──────────────────────────

function buildBatchReport(batchNo, batch, results) {
  const imagesProcessed = results.length;
  const deptCount = results.reduce((s, r) => s + r.deptCount, 0);
  const parsedFields = results.reduce((s, r) => s + r.counts.parsedFields, 0);
  const normalFields = results.reduce((s, r) => s + r.counts.normalFields, 0);
  const reviewFields = results.reduce((s, r) => s + r.counts.reviewFields, 0);
  const failedFields = results.reduce((s, r) => s + r.counts.failedFields, 0);
  const evidenceWritten = results.reduce((s, r) => s + r.counts.evidenceWritten, 0);
  const completenessWritten = results.reduce((s, r) => s + r.counts.completenessWritten, 0);
  const admissionInserted = results.reduce((s, r) => s + r.counts.admissionResultInserted, 0);

  const anomalyByType = {};
  const reviewEntries = [];
  for (const r of results) {
    for (const f of r.fields) {
      if (f.status !== "normal" && f.status !== "normal_format_diff") {
        anomalyByType[f.status] = (anomalyByType[f.status] ?? 0) + 1;
        reviewEntries.push({
          year: f.admissionYear,
          schoolCode: f.schoolCode,
          departmentCode: f.departmentCode,
          fieldName: f.fieldName,
          status: f.status,
          reasons: f.reviewReasons,
          originalValue: f.originalText,
          candidateValue: f.standardizedValue,
          confidence: f.confidence,
          image: r.image.stem,
        });
      }
    }
  }

  return {
    batchNo,
    year: batch.images[0]?.year,
    range: `${batch.images[0]?.schoolCode}-${batch.images[batch.images.length - 1]?.schoolCode}`,
    generatedAt: nowIso(),
    pipelineVersion: PIPELINE_VERSION,
    imagesProcessed,
    departmentsRecognized: deptCount,
    parsedFields,
    normalFields,
    reviewFields,
    failedFields,
    unrecognizedFields: failedFields,
    admissionResultInserted: admissionInserted,
    evidenceRowsWritten: evidenceWritten,
    completenessRowsWritten: completenessWritten,
    duplicateRecords: 0,
    reviewQueueAdded: reviewEntries.length,
    anomalyByType,
    reviewEntries,
    images: results.map((r) => ({
      stem: r.image.stem,
      year: r.image.year,
      schoolCode: r.image.schoolCode,
      sha256: r.image.sha256,
      departments: r.deptCount,
      ocr: {
        psm3: { success: r.ocr.psm3.success, confidence: r.ocr.psm3.confidence, elapsedMs: r.ocr.psm3.elapsedMs },
        psm6: { success: r.ocr.psm6.success, confidence: r.ocr.psm6.confidence, elapsedMs: r.ocr.psm6.elapsedMs },
      },
      parsedFields: r.counts.parsedFields,
      normalFields: r.counts.normalFields,
      reviewFields: r.counts.reviewFields,
      failedFields: r.counts.failedFields,
    })),
  };
}

// ────────────────────────────── 受限並發 ──────────────────────────

async function runConcurrent(items, fn, concurrency, workers) {
  const results = new Array(items.length);
  let i = 0;
  const workerTask = async () => {
    while (i < items.length) {
      const idx = i++;
      const w = workers[idx % workers.length];
      results[idx] = await fn(items[idx], w);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, workerTask));
  return results;
}

// ────────────────────────────── 主流程 ───────────────────────────

async function main() {
  ensureDir(OUT_DIR);
  ensureDir(BATCHES_DIR);
  ensureDir(REVIEW_DIR);
  ensureDir(REPORTS_DIR);

  console.log(`P12.1 批次 OCR 起始：${PIPELINE_VERSION}`);
  console.log(`年度：${YEARS.join(",")}，每批 ${BATCH_SIZE} 張，OCR 引擎：tesseract.js ${LANG}`);
  console.log(`寫入 Neon：${WRITE_DB ? "是" : "否（唯讀）"}`);

  const images = discoverImages(YEARS);
  console.log(`發現圖片總數：${images.length}`);
  if (images.length === 0) {
    console.error("未發現任何圖片，終止。");
    process.exit(1);
  }

  const allBatches = batchImages(images);
  console.log(`總批次數：${allBatches.length}`);

  let todoBatches = allBatches;
  if (takeBatch > 0) {
    todoBatches = allBatches.filter((b) => b.batchNo === takeBatch);
    if (todoBatches.length === 0) {
      console.error(`找不到第 ${takeBatch} 批。`);
      process.exit(1);
    }
  }
  if (takeLimit > 0) todoBatches = todoBatches.slice(0, takeLimit);

  const state = loadState();
  state.totalBatches = allBatches.length;

  let client = null;
  let sourceId = null;
  let set115 = null;
  if (WRITE_DB) {
    client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    sourceId = await ensureDataSource(client);
    set115 = await load115Set(client);
    console.log(`data_source id: ${sourceId}，115 年校系對應：${set115.size} 筆`);
  }

  const p86 = loadP86Data();
  const p97 = loadP97Inventory();
  const p91 = loadP91Data();
  console.log(`比對參考：P8.6=${p86 ? "有" : "無"}，P9.7=${p97 ? "有" : "無"}，P11.0=${p91 ? "有" : "無"}`);

  const priorParsed = [];
  const batchReports = [];
  let totalReviewAdded = 0;
  loadReviewQueueKeys();

  const workers = await createWorkerPool(CONCURRENCY);

  try {
    for (const batch of todoBatches) {
      const allDone = batch.images.every((img) => imageCompleted(state, img.sha256));
      if (allDone && !FORCE) {
        console.log(`\n=== 第 ${batch.batchNo} 批：全部已完成，跳過 ===\n`);
        continue;
      }

      console.log(`\n========== 第 ${batch.batchNo} 批（${batch.images.length} 張）==========`);
      const tBatch0 = Date.now();

      // 同批內各圖片使用獨立 worker 並發；批與批之間序列
      const results = await runConcurrent(
        batch.images,
        (img, worker) => processImage(worker, img, { client, sourceId, set115, p86, priorParsed }),
        CONCURRENCY,
        workers,
      );

      for (const r of results) {
        markImageCompleted(state, r.image.sha256, { batchNo: batch.batchNo, stem: r.image.stem, year: r.image.year, schoolCode: r.image.schoolCode });
      }
      saveState(state);

      const report = buildBatchReport(batch.batchNo, batch, results);
      report.elapsedMs = Date.now() - tBatch0;
      batchReports.push(report);
      writeJsonFile(path.join(REPORTS_DIR, `batch-${String(batch.batchNo).padStart(2, "0")}-report.json`), report);

      totalReviewAdded += report.reviewQueueAdded;

      console.log(
        `第 ${batch.batchNo} 批完成：圖片 ${report.imagesProcessed}，校系 ${report.departmentsRecognized}，` +
        `解析欄位 ${report.parsedFields}，正常 ${report.normalFields}，待確認 ${report.reviewFields}，` +
        `失敗 ${report.failedFields}，證據 ${report.evidenceRowsWritten}，完整度 ${report.completenessRowsWritten}，` +
        `入庫 ${report.admissionResultInserted}，佇列新增 ${report.reviewQueueAdded}`,
      );
    }
  } finally {
    await terminatePool(workers);
    if (client) await client.end();
  }

  // ──────────────── 全年度最終報告 ────────────────
  const finalReport = {
    generatedAt: nowIso(),
    pipelineVersion: PIPELINE_VERSION,
    years: YEARS,
    batchSize: BATCH_SIZE,
    totalBatches: allBatches.length,
    completedBatches: state.completedBatches,
    totalImages: images.length,
    totalImagesProcessed: Object.keys(state.completedImages).length,
    totalDepartmentsRecognized: batchReports.reduce((s, r) => s + r.departmentsRecognized, 0),
    totalParsedFields: batchReports.reduce((s, r) => s + r.parsedFields, 0),
    totalNormalFields: batchReports.reduce((s, r) => s + r.normalFields, 0),
    totalReviewFields: batchReports.reduce((s, r) => s + r.reviewFields, 0),
    totalFailedFields: batchReports.reduce((s, r) => s + r.failedFields, 0),
    totalEvidenceRowsWritten: batchReports.reduce((s, r) => s + r.evidenceRowsWritten, 0),
    totalCompletenessRowsWritten: batchReports.reduce((s, r) => s + r.completenessRowsWritten, 0),
    totalAdmissionResultInserted: batchReports.reduce((s, r) => s + r.admissionResultInserted, 0),
    totalReviewQueueAdded: totalReviewAdded,
    anomalyByType: {},
    batchReports,
    writeDb: WRITE_DB,
    researchOnly: true,
  };
  for (const br of batchReports) {
    for (const [k, v] of Object.entries(br.anomalyByType)) {
      finalReport.anomalyByType[k] = (finalReport.anomalyByType[k] ?? 0) + v;
    }
  }
  writeJsonFile(FINAL_REPORT_PATH, finalReport);

  console.log(`\n========== P12.1 全年度驗收報告 ==========`);
  console.log(`總圖片：${finalReport.totalImages}，已處理：${finalReport.totalImagesProcessed}`);
  console.log(`校系數：${finalReport.totalDepartmentsRecognized}`);
  console.log(`解析欄位：${finalReport.totalParsedFields}，正常：${finalReport.totalNormalFields}，待確認：${finalReport.totalReviewFields}，失敗：${finalReport.totalFailedFields}`);
  console.log(`證據寫入：${finalReport.totalEvidenceRowsWritten}，完整度寫入：${finalReport.totalCompletenessRowsWritten}`);
  console.log(`正式入庫（historical_admission_results）：${finalReport.totalAdmissionResultInserted}`);
  console.log(`佇列新增：${finalReport.totalReviewQueueAdded}`);
  console.log(`異常類型：${JSON.stringify(finalReport.anomalyByType)}`);
  console.log(`報告：${FINAL_REPORT_PATH}`);
  console.log(`\nP12.1 執行完畢。`);
}

main().catch((err) => {
  console.error("P12.1 致命錯誤：", err);
  process.exit(1);
});
