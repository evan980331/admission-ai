// P9.7 Step 3: Improved unified table parser with better column detection
// Dynamically adjusts column ranges based on image content
// Read-only: No DB writes, no modifications to original files.

import fs from "node:fs";
import path from "node:path";

const OCR_P85_DIR = path.join(process.cwd(), "data", "research", "p85-ocr", "ocr-results");
const RAW_BASE = path.join(process.cwd(), "data", "raw", "official");
const TSV_BASE = path.join(process.cwd(), "data", "research", "p610");
const OUT_DIR = path.join(process.cwd(), "data", "research", "p97-photo-forensics", "output");

const YEARS = [111, 112, 113, 114];

interface WordPos {
  text: string;
  x: number;
  y: number;
}

interface ParsedDept {
  admission_year: number;
  school_code: string;
  image_id: string;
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
  source_type: "ocr_json" | "tsv";
}

function readJson<T>(filePath: string): T | null {
  try { return JSON.parse(fs.readFileSync(filePath, "utf8")) as T; } catch { return null; }
}

function readText(filePath: string): string | null {
  try { return fs.readFileSync(filePath, "utf8"); } catch { return null; }
}

function findOcrJsonPath(year: number, schoolCode: string): string | null {
  const rawPath = path.join(RAW_BASE, String(year), "apply-sieve", "report", `${year}_${schoolCode}.ocr.json`);
  if (fs.existsSync(rawPath)) return rawPath;
  const p85Path = path.join(OCR_P85_DIR, `${year}_${schoolCode}.ocr.json`);
  if (fs.existsSync(p85Path)) return p85Path;
  return null;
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
      try { if (!fs.statSync(fullPath).isDirectory()) continue; } catch { continue; }
      const files = fs.readdirSync(fullPath);
      const tsv = files.find((f) => f.endsWith(".tsv"));
      if (tsv) return path.join(fullPath, tsv);
    }
  } catch {}
  return null;
}

function extractWordsFromRawOcrJson(ocrData: any): WordPos[] {
  const words: WordPos[] = [];
  if (ocrData?.lines && Array.isArray(ocrData.lines)) {
    for (const line of ocrData.lines) {
      if (line.words && Array.isArray(line.words)) {
        for (const w of line.words) words.push({ text: w.text || "", x: w.x || 0, y: w.y || 0 });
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
  "均標": "均標", "均機": "均標", "均柚": "均標", "均楷": "均標",
  "後標": "後標", "後楷": "後標", "後機": "後標",
  "底標": "底標", "底楷": "底標",
  "--": "--", "—": "--", "一": "--", "A": "A",
};

function normalizeCheck(text: string): string | null {
  const t = text.replace(/[\[\]|?]/g, "").trim();
  if (CHECK_MAP[t]) return CHECK_MAP[t];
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
  const m = t.match(/^(\d+(?:\.\d+)?)$/);
  if (m) { const v = parseFloat(m[1]); if (v >= 1 && v <= 20) return m[1]; }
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
  const m2 = t.match(/^([\u4e00-\u9fff]{1,4})(\d{1,2})$/);
  if (m2) return m2[1] + m2[2];
  return null;
}

// Dynamically determine column ranges based on word distribution
function determineColumnRanges(words: WordPos[]): { [key: string]: [number, number] } {
  const xs = words.map(w => w.x).sort((a, b) => a - b);
  if (xs.length === 0) return {};

  // Find code column (leftmost 6-digit numbers)
  // Find name column (CJK text cluster)
  // Find quota column (numbers after name)
  // Find check/mult columns (middle-right)
  // Find s1/eq columns (far right)

  // Simple approach: use fixed ranges based on analysis of 114_001
  // But adjust based on actual word distribution
  const minX = xs[0];
  const maxX = xs[xs.length - 1];

  return {
    code: [0, 80],
    gender: [80, 150],
    name: [150, Math.min(540, maxX * 0.35)],
    quota: [Math.min(540, maxX * 0.38), Math.min(600, maxX * 0.45)],
    check0: [600, 650],
    check1: [650, 700],
    check2: [700, 750],
    check3: [750, 800],
    check4: [800, 850],
    check5: [850, 900],
    check6: [900, 950],
    mult0: [900, 950],
    mult1: [950, 1000],
    mult2: [1000, 1050],
    mult3: [1050, 1100],
    mult4: [1100, 1150],
    mult5: [1150, 1200],
    mult6: [1200, 1250],
    s1: [1200, 1450],
    eq: [1900, 2050],
  };
}

function assignToColumn(x: number, ranges: { [key: string]: [number, number] }): string | null {
  // Check specific columns first
  const orderedCols = [
    "code", "gender", "name", "quota",
    "check0", "check1", "check2", "check3", "check4", "check5", "check6",
    "mult0", "mult1", "mult2", "mult3", "mult4", "mult5", "mult6",
    "s1", "eq",
  ];
  for (const col of orderedCols) {
    const [start, end] = ranges[col];
    if (start != null && x >= start && x < end) return col;
  }
  return null;
}

function parseWords(words: WordPos[], year: number, schoolCode: string, sourceType: "ocr_json" | "tsv"): ParsedDept[] {
  const sorted = [...words].sort((a, b) => a.y - b.y || a.x - b.x);
  const ranges = determineColumnRanges(words);

  // Find code positions
  const codePositions: { code: string; x: number; y: number }[] = [];
  for (const w of sorted) {
    if (isDeptCode(w.text) && w.x < 80) {
      codePositions.push({ code: w.text.replace(/[\[\]|?]/g, ""), x: w.x, y: w.y });
    }
  }

  const results: ParsedDept[] = [];

  for (const cp of codePositions) {
    const yMin = cp.y - 20;
    const yMax = cp.y + 20;
    const rowWords = sorted.filter((w) => w.y >= yMin && w.y <= yMax);

    const colWords: Record<string, WordPos[]> = {};
    for (const w of rowWords) {
      const col = assignToColumn(w.x, ranges);
      if (col) {
        if (!colWords[col]) colWords[col] = [];
        colWords[col].push(w);
      }
    }

    const deptCode = cp.code;
    // Validate: code should start with school code
    if (deptCode.substring(0, 3) !== schoolCode) continue;

    let gender: string | null = null;
    if (colWords["gender"]) {
      const gText = colWords["gender"].map((w) => w.text).join("");
      if (isGender(gText)) gender = gText.replace(/[\[\]|?]/g, "").trim();
    }

    let deptName: string | null = null;
    if (colWords["name"]) {
      const nameText = colWords["name"].map((w) => w.text).join("");
      deptName = nameText.replace(/[\[\]|?]/g, "").replace(/[。，、：；！？、]/g, "").trim();
      if (deptName.length < 2) deptName = null;
    }

    // Quota: search broader area
    let quota: number | null = null;
    const quotaCandidates: number[] = [];
    // Check quota column
    if (colWords["quota"]) {
      const qText = colWords["quota"].map((w) => w.text).join("");
      const qMatches = qText.replace(/[\[\]|?]/g, "").match(/\b(\d{1,3})\b/g);
      if (qMatches) {
        for (const m of qMatches) {
          const q = parseInt(m, 10);
          if (q >= 1 && q <= 500) quotaCandidates.push(q);
        }
      }
    }
    // Also check name column for trailing numbers
    if (colWords["name"] && quotaCandidates.length === 0) {
      const nameText = colWords["name"].map((w) => w.text).join("");
      const qMatches = nameText.replace(/[\[\]|?]/g, "").match(/\b(\d{1,3})\b/g);
      if (qMatches) {
        for (const m of qMatches) {
          const q = parseInt(m, 10);
          if (q >= 1 && q <= 500) quotaCandidates.push(q);
        }
      }
    }
    if (quotaCandidates.length > 0) quota = quotaCandidates[0];

    const check: Array<string | null> = [null, null, null, null, null, null, null];
    for (let i = 0; i < 7; i++) {
      const colName = `check${i}`;
      if (colWords[colName]) {
        const ckText = colWords[colName].map((w) => w.text).join("");
        const ck = normalizeCheck(ckText);
        if (ck) check[i] = ck;
      }
    }

    const mult: Array<string | null> = [null, null, null, null, null, null, null];
    for (let i = 0; i < 7; i++) {
      const colName = `mult${i}`;
      if (colWords[colName]) {
        const mtText = colWords[colName].map((w) => w.text).join("");
        const mt = normalizeMult(mtText);
        if (mt) mult[i] = mt;
      }
    }

    let s1: string | null = null;
    if (colWords["s1"]) {
      const s1Text = colWords["s1"].map((w) => w.text).join("");
      s1 = normalizeS1(s1Text);
    }

    let eq: string | null = null;
    if (colWords["eq"]) {
      const eqText = colWords["eq"].map((w) => w.text).join("");
      eq = normalizeEq(eqText);
    }

    // Confidence
    let score = 0, max = 0;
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
      admission_year: year, school_code: schoolCode, image_id: `${year}_${schoolCode}`,
      dept_code: deptCode, gender, dept_name: deptName, quota,
      check_standards: check, multipliers: mult, s1, eq,
      confidence, row_y: cp.y, source_file: `${year}_${schoolCode}`,
      extraction_method: sourceType === "ocr_json" ? "ocr_column_based" : "tsv_column_based",
      source_type: sourceType,
    });
  }

  return results;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const allResults: ParsedDept[] = [];
  let imagesWithOcrJson = 0, imagesWithTsvOnly = 0, imagesWithNeither = 0;

  for (const year of YEARS) {
    for (let schoolNum = 1; schoolNum <= 64; schoolNum++) {
      const schoolCode = String(schoolNum).padStart(3, "0");
      const ocrPath = findOcrJsonPath(year, schoolCode);
      let words: WordPos[] = [];
      let sourceType: "ocr_json" | "tsv" = "tsv";

      if (ocrPath) {
        const ocrData = readJson(ocrPath);
        if (ocrData) words = extractWordsFromRawOcrJson(ocrData);
      }

      if (words.length > 0) {
        sourceType = "ocr_json";
        imagesWithOcrJson++;
      } else {
        const tsvPath = findTsvPath(year, schoolCode);
        if (tsvPath) {
          const tsvContent = readText(tsvPath);
          if (tsvContent) {
            const lines = tsvContent.split("\n");
            for (const line of lines) {
              const cols = line.split("\t");
              if (cols.length < 12) continue;
              if (parseInt(cols[0], 10) !== 5) continue;
              words.push({ text: cols[11] || "", x: parseInt(cols[6], 10) || 0, y: parseInt(cols[7], 10) || 0 });
            }
            sourceType = "tsv";
            imagesWithTsvOnly++;
          }
        }
      }

      if (words.length === 0) { imagesWithNeither++; continue; }
      allResults.push(...parseWords(words, year, schoolCode, sourceType));
    }
  }

  // Deduplicate: same year|school|code - keep highest confidence
  const dedupMap = new Map<string, ParsedDept>();
  for (const r of allResults) {
    const key = `${r.admission_year}|${r.school_code}|${r.dept_code}`;
    const existing = dedupMap.get(key);
    if (!existing || r.confidence > existing.confidence) dedupMap.set(key, r);
  }
  const deduped = Array.from(dedupMap.values());

  const total = deduped.length;
  const withCode = deduped.filter((r) => r.dept_code).length;
  const withName = deduped.filter((r) => r.dept_name).length;
  const withQuota = deduped.filter((r) => r.quota != null).length;
  const withCheck = deduped.filter((r) => r.check_standards.some((c) => c != null)).length;
  const withMult = deduped.filter((r) => r.multipliers.some((m) => m != null)).length;
  const withS1 = deduped.filter((r) => r.s1).length;
  const withEq = deduped.filter((r) => r.eq).length;
  const withGender = deduped.filter((r) => r.gender).length;

  const byYear: Record<string, any> = {};
  for (const y of YEARS) {
    const ys = deduped.filter((r) => r.admission_year === y);
    byYear[y] = {
      total: ys.length,
      withQuota: ys.filter((r) => r.quota != null).length,
      withCheck: ys.filter((r) => r.check_standards.some((c) => c != null)).length,
      withMult: ys.filter((r) => r.multipliers.some((m) => m != null)).length,
      withS1: ys.filter((r) => r.s1).length,
      withEq: ys.filter((r) => r.eq).length,
    };
  }

  const summary = {
    generatedAt: new Date().toISOString(), version: "p97-improved-parser-v1",
    totalParsed: total, imagesWithOcrJson, imagesWithTsvOnly, imagesWithNeither,
    withCode, withName, withQuota, withCheckStandards: withCheck, withMultipliers: withMult,
    withS1, withEq, withGender,
    avgConfidence: total > 0 ? Math.round((deduped.reduce((s, r) => s + r.confidence, 0) / total) * 100) / 100 : 0,
    byYear,
    results: deduped,
  };

  const outPath = path.join(OUT_DIR, "parsed-improved-results.json");
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));

  console.log(`\n=== P9.7 Improved Parser Complete ===`);
  console.log(`Total parsed (deduped): ${total}`);
  console.log(`Images with OCR JSON: ${imagesWithOcrJson}, TSV only: ${imagesWithTsvOnly}, Neither: ${imagesWithNeither}`);
  console.log(`With code: ${withCode}, name: ${withName}, quota: ${withQuota}`);
  console.log(`With check: ${withCheck}, mult: ${withMult}, s1: ${withS1}, eq: ${withEq}, gender: ${withGender}`);
  console.log(`Average confidence: ${summary.avgConfidence}`);
  for (const y of YEARS) console.log(`  ${y}年: total=${byYear[y].total}, quota=${byYear[y].withQuota}, check=${byYear[y].withCheck}, mult=${byYear[y].withMult}, s1=${byYear[y].withS1}, eq=${byYear[y].withEq}`);
  console.log(`Output: ${outPath}`);
}

main();
