// P9.7 Step 2b: Column-based table parser using OCR JSON word positions
// Uses x-position column mapping to extract all fields from OCR words
// Read-only: No DB writes, no modifications to original files.

import fs from "node:fs";
import path from "node:path";

const OCR_P85_DIR = path.join(process.cwd(), "data", "research", "p85-ocr", "ocr-results");
const RAW_BASE = path.join(process.cwd(), "data", "raw", "official");
const OUT_DIR = path.join(process.cwd(), "data", "research", "p97-photo-forensics", "output");

const YEARS = [111, 112, 113, 114];

interface OcrWord {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ParsedDept {
  admission_year: number;
  school_code: string;
  dept_code: string | null;
  gender: string | null;
  dept_name: string | null;
  quota: number | null;
  check_standards: Array<string | null>;
  multipliers: Array<string | null>;
  s1: string | null;
  eq: string | null;
  confidence: number;
  row_y: number;
  source_file: string;
  extraction_method: string;
}

function readJson<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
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

function extractWordsFromOcrJson(ocrData: any): OcrWord[] {
  const words: OcrWord[] = [];
  if (Array.isArray(ocrData)) {
    for (const line of ocrData) {
      if (line.words && Array.isArray(line.words)) {
        for (const w of line.words) {
          words.push({
            text: w.text || "",
            x: w.x || 0,
            y: w.y || 0,
            w: w.w || 0,
            h: w.h || 0,
          });
        }
      }
    }
  }
  // Also handle p85 format with attempts
  if (ocrData && ocrData.attempts && Array.isArray(ocrData.attempts)) {
    for (const attempt of ocrData.attempts) {
      if (attempt.words && Array.isArray(attempt.words)) {
        for (const w of attempt.words) {
          words.push({
            text: w.text || "",
            x: w.x || 0,
            y: w.y || 0,
            w: w.w || 0,
            h: w.h || 0,
          });
        }
      }
    }
  }
  return words;
}

function isDeptCode(text: string): boolean {
  const t = text.replace(/[\[\]|?]/g, "").trim();
  return /^\d{6}$/.test(t);
}

function isGender(text: string): boolean {
  const t = text.replace(/[\[\]|?]/g, "").trim();
  return t === "無" || t === "男" || t === "女";
}

const CHECK_MAP: Record<string, string> = {
  "前標": "前標", "前楷": "前標", "前機": "前標", "前柚": "前標", "前禁": "前標",
  "頂標": "頂標", "頂仔": "頂標", "頂機": "頂標",
  "均標": "均標", "均機": "均標", "均柚": "均標", "均楷": "均標", "均禁": "均標",
  "後標": "後標", "後楷": "後標", "後機": "後標",
  "底標": "底標", "底楷": "底標",
  "--": "--", "—": "--", "一": "--",
  "A": "A",
};

function normalizeCheck(text: string): string | null {
  const t = text.replace(/[\[\]|?]/g, "").trim();
  if (CHECK_MAP[t]) return CHECK_MAP[t];
  // Fuzzy matching
  if (/前[標楷機柚禁]/.test(t)) return "前標";
  if (/頂[標楷機]/.test(t)) return "頂標";
  if (/均[標楷機柚]/.test(t)) return "均標";
  if (/後[標楷機]/.test(t)) return "後標";
  if (/底[標楷機]/.test(t)) return "底標";
  if (t === "--" || t === "—" || t === "一") return "--";
  if (t === "A") return "A";
  return null;
}

function normalizeMult(text: string): string | null {
  const t = text.replace(/[\[\]|?]/g, "").trim();
  // Number
  const m = t.match(/^(\d+(?:\.\d+)?)$/);
  if (m) {
    const v = parseFloat(m[1]);
    if (v >= 1 && v <= 20) return m[1];
  }
  if (t === "--" || t === "—" || t === "一") return "--";
  return null;
}

function normalizeEq(text: string): string | null {
  const t = text.replace(/[\[\]|?]/g, "").trim();
  if (t === "*") return "*";
  if (t === "--" || t === "—" || t === "一") return "--";
  return null;
}

function normalizeS1(text: string): string | null {
  const t = text.replace(/[\[\]|?]/g, "").trim();
  const m = t.match(/^(國文|英文|數學A|數學B|社會|自然|英聽)(\d{1,2})$/);
  if (m) return m[1] + m[2];
  // Fallback with garbled OCR
  const m2 = t.match(/^([\u4e00-\u9fff]{1,4})(\d{1,2})$/);
  if (m2) return m2[1] + m2[2];
  return null;
}

// Column x-ranges based on header analysis from 114_001
// These are approximate and will be refined per-image
const COLUMN_RANGES = [
  { name: "code", start: 0, end: 80 },
  { name: "gender", start: 80, end: 150 },
  { name: "name", start: 150, end: 540 },
  { name: "quota", start: 540, end: 600 },
  { name: "check0", start: 600, end: 650 },
  { name: "check1", start: 650, end: 700 },
  { name: "check2", start: 700, end: 750 },
  { name: "check3", start: 750, end: 800 },
  { name: "check4", start: 800, end: 850 },
  { name: "check5", start: 850, end: 900 },
  { name: "check6", start: 900, end: 950 },
  { name: "mult0", start: 900, end: 950 },
  { name: "mult1", start: 950, end: 1000 },
  { name: "mult2", start: 1000, end: 1050 },
  { name: "mult3", start: 1050, end: 1100 },
  { name: "mult4", start: 1100, end: 1150 },
  { name: "mult5", start: 1150, end: 1200 },
  { name: "mult6", start: 1200, end: 1250 },
  { name: "s1", start: 1200, end: 1450 },
  { name: "eq", start: 1900, end: 2050 },
];

function assignToColumn(x: number): string | null {
  for (const col of COLUMN_RANGES) {
    if (x >= col.start && x < col.end) return col.name;
  }
  return null;
}

function parseImage(ocrWords: OcrWord[], year: number, schoolCode: string): ParsedDept[] {
  // Sort words by y then x
  const sorted = [...ocrWords].sort((a, b) => a.y - b.y || a.x - b.x);

  // Find code positions (6-digit numbers at left edge)
  const codePositions: { code: string; x: number; y: number }[] = [];
  for (const w of sorted) {
    if (isDeptCode(w.text) && w.x < 80) {
      codePositions.push({ code: w.text.replace(/[\[\]|?]/g, ""), x: w.x, y: w.y });
    }
  }

  const results: ParsedDept[] = [];

  for (const cp of codePositions) {
    // Define row window: y ± 18px around code y
    const yMin = cp.y - 18;
    const yMax = cp.y + 18;

    // Collect all words in this row window
    const rowWords = sorted.filter((w) => w.y >= yMin && w.y <= yMax);

    // Assign words to columns
    const colWords: Record<string, OcrWord[]> = {};
    for (const w of rowWords) {
      const col = assignToColumn(w.x);
      if (col) {
        if (!colWords[col]) colWords[col] = [];
        colWords[col].push(w);
      }
    }

    // Extract fields
    const deptCode = cp.code;

    // Gender
    let gender: string | null = null;
    if (colWords["gender"]) {
      const gText = colWords["gender"].map((w) => w.text).join("");
      if (isGender(gText)) gender = gText.replace(/[\[\]|?]/g, "").trim();
    }

    // Name
    let deptName: string | null = null;
    if (colWords["name"]) {
      const nameText = colWords["name"].map((w) => w.text).join("");
      deptName = nameText.replace(/[\[\]|?]/g, "").replace(/[。，、：；！？、]/g, "").trim();
      if (deptName.length < 2) deptName = null;
    }

    // Quota
    let quota: number | null = null;
    if (colWords["quota"]) {
      const qText = colWords["quota"].map((w) => w.text).join("");
      const qMatch = qText.replace(/[\[\]|?]/g, "").match(/^(\d{1,3})$/);
      if (qMatch) {
        const q = parseInt(qMatch[1], 10);
        if (q >= 1 && q <= 500) quota = q;
      }
    }

    // Check standards (7)
    const check: Array<string | null> = [null, null, null, null, null, null, null];
    for (let i = 0; i < 7; i++) {
      const colName = `check${i}`;
      if (colWords[colName]) {
        const ckText = colWords[colName].map((w) => w.text).join("");
        const ck = normalizeCheck(ckText);
        if (ck) check[i] = ck;
      }
    }

    // Multipliers (7)
    const mult: Array<string | null> = [null, null, null, null, null, null, null];
    for (let i = 0; i < 7; i++) {
      const colName = `mult${i}`;
      if (colWords[colName]) {
        const mtText = colWords[colName].map((w) => w.text).join("");
        const mt = normalizeMult(mtText);
        if (mt) mult[i] = mt;
      }
    }

    // S1
    let s1: string | null = null;
    if (colWords["s1"]) {
      const s1Text = colWords["s1"].map((w) => w.text).join("");
      s1 = normalizeS1(s1Text);
    }

    // EQ
    let eq: string | null = null;
    if (colWords["eq"]) {
      const eqText = colWords["eq"].map((w) => w.text).join("");
      eq = normalizeEq(eqText);
    }

    // Calculate confidence
    let score = 0;
    let max = 0;
    max += 20; if (deptCode) score += 20;
    max += 15; if (deptName) score += 15;
    max += 15; if (quota != null) score += 15;
    max += 35; for (const c of check) if (c) score += 5;
    max += 21; for (const m of mult) if (m) score += 3;
    max += 10; if (s1) score += 10;
    max += 7; if (eq) score += 7;
    max += 7; if (gender) score += 7;
    const confidence = max > 0 ? Math.round((score / max) * 100) : 0;

    results.push({
      admission_year: year,
      school_code: schoolCode,
      dept_code: deptCode,
      gender,
      dept_name: deptName,
      quota,
      check_standards: check,
      multipliers: mult,
      s1,
      eq,
      confidence,
      row_y: cp.y,
      source_file: `${year}_${schoolCode}`,
      extraction_method: "ocr_column_based",
    });
  }

  return results;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const allResults: ParsedDept[] = [];

  for (const year of YEARS) {
    for (let schoolNum = 1; schoolNum <= 64; schoolNum++) {
      const schoolCode = String(schoolNum).padStart(3, "0");
      const ocrPath = findOcrJsonPath(year, schoolCode);
      if (!ocrPath) continue;

      const ocrData = readJson(ocrPath);
      if (!ocrData) continue;

      const words = extractWordsFromOcrJson(ocrData);
      if (words.length === 0) continue;

      const parsed = parseImage(words, year, schoolCode);
      allResults.push(...parsed);
    }
  }

  // Summary
  const total = allResults.length;
  const withCode = allResults.filter((r) => r.dept_code).length;
  const withName = allResults.filter((r) => r.dept_name).length;
  const withQuota = allResults.filter((r) => r.quota != null).length;
  const withCheck = allResults.filter((r) => r.check_standards.some((c) => c != null)).length;
  const withMult = allResults.filter((r) => r.multipliers.some((m) => m != null)).length;
  const withS1 = allResults.filter((r) => r.s1).length;
  const withEq = allResults.filter((r) => r.eq).length;
  const withGender = allResults.filter((r) => r.gender).length;

  const summary = {
    generatedAt: new Date().toISOString(),
    version: "p97-column-parser-v1",
    totalParsed: total,
    withCode,
    withName,
    withQuota,
    withCheckStandards: withCheck,
    withMultipliers: withMult,
    withS1,
    withEq,
    withGender,
    avgConfidence: total > 0 ? Math.round((allResults.reduce((s, r) => s + r.confidence, 0) / total) * 100) / 100 : 0,
    results: allResults,
  };

  const outPath = path.join(OUT_DIR, "parsed-column-results.json");
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));

  console.log(`\n=== P9.7 Column Parser Complete ===`);
  console.log(`Total parsed: ${total}`);
  console.log(`With code: ${withCode}`);
  console.log(`With name: ${withName}`);
  console.log(`With quota: ${withQuota}`);
  console.log(`With check standards: ${withCheck}`);
  console.log(`With multipliers: ${withMult}`);
  console.log(`With S1: ${withS1}`);
  console.log(`With EQ: ${withEq}`);
  console.log(`With gender: ${withGender}`);
  console.log(`Average confidence: ${summary.avgConfidence}`);
  console.log(`Output: ${outPath}`);
}

main();
