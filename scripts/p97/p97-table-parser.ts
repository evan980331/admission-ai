// P9.7 Step 2: Table parser using TSV bounding boxes
// Reads TSV files, groups words by row and column, extracts all fields
// Read-only: No DB writes, no modifications to original files.

import fs from "node:fs";
import path from "node:path";

const TSV_BASE = path.join(process.cwd(), "data", "research", "p610");
const OUT_DIR = path.join(process.cwd(), "data", "research", "p97-photo-forensics", "output");

interface TsvWord {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
  conf: number;
  lineNum: number;
  wordNum: number;
}

interface ParsedRow {
  rowTop: number;
  code: string | null;
  gender: string | null;
  name: string | null;
  quota: number | null;
  check: Array<string | null>;
  mult: Array<string | null>;
  s1: string | null;
  eq: string | null;
  rawWords: TsvWord[];
}

function parseTsvWords(tsvContent: string): TsvWord[] {
  const lines = tsvContent.split("\n");
  const words: TsvWord[] = [];

  for (const line of lines) {
    const cols = line.split("\t");
    if (cols.length < 12) continue;
    const level = parseInt(cols[0], 10);
    if (level !== 5) continue; // word level only

    words.push({
      text: cols[11] ?? "",
      left: parseInt(cols[6], 10) || 0,
      top: parseInt(cols[7], 10) || 0,
      width: parseInt(cols[8], 10) || 0,
      height: parseInt(cols[9], 10) || 0,
      conf: parseFloat(cols[10]) || 0,
      lineNum: parseInt(cols[5], 10) || 0,
      wordNum: parseInt(cols[4], 10) || 0,
    });
  }

  return words;
}

/**
 * Group words into rows by y-coordinate (within 15px tolerance)
 */
function groupByRow(words: TsvWord[]): Array<{ top: number; words: TsvWord[] }> {
  const groups: Array<{ top: number; words: TsvWord[] }> = [];

  for (const w of words) {
    let found = false;
    for (const g of groups) {
      if (Math.abs(g.top - w.top) < 15) {
        g.words.push(w);
        found = true;
        break;
      }
    }
    if (!found) {
      groups.push({ top: w.top, words: [w] });
    }
  }

  groups.sort((a, b) => a.top - b.top);
  for (const g of groups) {
    g.words.sort((a, b) => a.left - b.left);
  }

  return groups;
}

/**
 * Check if a text looks like a 6-digit department code
 */
function isDeptCode(text: string): boolean {
  return /^\d{6}$/.test(text.replace(/[\[\]|?]/g, ""));
}

/**
 * Check if text looks like a gender value
 */
function isGender(text: string): boolean {
  const t = text.replace(/[\[\]|?]/g, "").trim();
  return t === "無" || t === "男" || t === "女";
}

/**
 * Extract quota from a group of words (1-3 digit number)
 */
function extractQuota(words: TsvWord[]): number | null {
  const candidates: number[] = [];
  for (const w of words) {
    const t = w.text.replace(/[\[\]|?]/g, "").trim();
    const m = t.match(/^(\d{1,3})$/);
    if (m) {
      const q = parseInt(m[1], 10);
      if (q >= 1 && q <= 500) candidates.push(q);
    }
  }
  if (candidates.length === 0) return null;
  // Return the most common or first valid quota
  return candidates[0];
}

/**
 * Known check standard values (with OCR error tolerance)
 */
const CHECK_MAP: Record<string, string> = {
  "前標": "前標", "前楷": "前標", "前機": "前標", "前柚": "前標",
  "頂標": "頂標", "頂仔": "頂標", "頂機": "頂標",
  "均標": "均標", "均機": "均標", "均柚": "均標", "均楷": "均標",
  "--": "--", "一": "--",
  "A": "A",
};

function normalizeCheck(text: string): string | null {
  const t = text.replace(/[\[\]|?]/g, "").trim();
  if (CHECK_MAP[t]) return CHECK_MAP[t];
  // Fuzzy: check if contains 後標/前標/頂標/均標
  if (/後[標楷機]/.test(t)) return "後標";
  if (/底[標楷機]/.test(t)) return "底標";
  if (/前[標楷機椰棍柱查柚禁]/.test(t)) return "前標";
  if (/頂[標楷機]/.test(t)) return "頂標";
  if (/均[標楷機椰棍柱]/.test(t)) return "均標";
  if (t === "--" || t === "一") return "--";
  return null;
}

/**
 * Parse a single row into structured fields
 * Uses x-position clustering to assign words to columns
 */
function parseRow(words: TsvWord[]): ParsedRow | null {
  if (words.length === 0) return null;

  // Sort by left position
  const sorted = [...words].sort((a, b) => a.left - b.left);

  // Find the department code (first word that matches 6-digit pattern)
  let codeIndex = -1;
  for (let i = 0; i < sorted.length; i++) {
    if (isDeptCode(sorted[i].text)) {
      codeIndex = i;
      break;
    }
  }

  if (codeIndex === -1) return null; // Not a data row

  const code = sorted[codeIndex].text.replace(/[\[\]|?]/g, "");

  // Cluster words into columns by x-position gaps
  // Columns: code, gender, name, quota, check[7], mult[7], s1, ..., eq
  const clusters: TsvWord[][] = [];
  let currentCluster: TsvWord[] = [];
  let lastLeft = -1;

  for (const w of sorted) {
    if (lastLeft === -1 || w.left - lastLeft > 40) {
      // New column cluster
      if (currentCluster.length > 0) clusters.push(currentCluster);
      currentCluster = [w];
    } else {
      currentCluster.push(w);
    }
    lastLeft = w.left + w.width;
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  // Find code cluster
  let codeClusterIdx = -1;
  for (let i = 0; i < clusters.length; i++) {
    if (clusters[i].some((w) => isDeptCode(w.text))) {
      codeClusterIdx = i;
      break;
    }
  }

  if (codeClusterIdx === -1) return null;

  // Parse fields from clusters after code
  // Cluster layout after code: gender, name, quota, check[7], mult[7], ..., eq
  let gender: string | null = null;
  let name: string | null = null;
  let quota: number | null = null;
  const check: Array<string | null> = [null, null, null, null, null, null, null];
  const mult: Array<string | null> = [null, null, null, null, null, null, null];
  let s1: string | null = null;
  let eq: string | null = null;

  let ci = codeClusterIdx + 1;

  // Gender: next cluster if it's a gender value
  if (ci < clusters.length) {
    const gText = clusters[ci].map((w) => w.text).join("");
    if (isGender(gText)) {
      gender = gText.replace(/[\[\]|?]/g, "").trim();
      ci++;
    }
  }

  // Name: cluster(s) with CJK text before quota
  const nameParts: string[] = [];
  while (ci < clusters.length) {
    const clusterText = clusters[ci].map((w) => w.text).join("");
    // Check if this looks like quota (just a number)
    const numMatch = clusterText.replace(/[\[\]|?]/g, "").match(/^(\d{1,3})$/);
    if (numMatch) {
      const q = parseInt(numMatch[1], 10);
      if (q >= 1 && q <= 500) {
        quota = q;
        ci++;
        break;
      }
    }
    // Check if this looks like a check standard (single CJK char + 標-like)
    const ck = normalizeCheck(clusterText);
    if (ck && clusterText.length <= 6) {
      // This is a check standard, stop name collection
      break;
    }
    // Otherwise it's part of the name
    nameParts.push(clusterText.replace(/[\[\]|?]/g, ""));
    ci++;
  }

  if (nameParts.length > 0) {
    name = nameParts.join("").replace(/[。，、：；！？、]/g, "").trim();
    if (name.length === 0) name = null;
  }

  // Check standards: next 7 clusters
  for (let i = 0; i < 7; i++) {
    if (ci < clusters.length) {
      const ck = normalizeCheck(clusters[ci].map((w) => w.text).join(""));
      if (ck) check[i] = ck;
      ci++;
    } else break;
  }

  // Multipliers: next 7 clusters
  for (let i = 0; i < 7; i++) {
    if (ci < clusters.length) {
      const clusterText = clusters[ci].map((w) => w.text).join("");
      const m = extractMult(clusterText);
      if (m) mult[i] = m;
      ci++;
    } else break;
  }

  // Skip intermediate columns to find s1 and eq
  // s1 is typically "科目+數字" like 社會13, 英文15
  // eq is typically "*" or "--" near the right edge
  while (ci < clusters.length) {
    const clusterText = clusters[ci].map((w) => w.text).join("");
    const t = clusterText.replace(/[\[\]|?]/g, "").trim();

    // Check for s1 pattern: subject + number
    if (!s1) {
      const s1Match = t.match(/^(國文|英文|數學A|數學B|社會|自然|英聽)(\d{1,2})$/);
      if (s1Match) {
        s1 = s1Match[1] + s1Match[2];
        ci++;
        continue;
      }
      // Fallback: any CJK + number
      const s1Fallback = t.match(/^([\u4e00-\u9fff]{1,4})(\d{1,2})$/);
      if (s1Fallback) {
        s1 = s1Fallback[1] + s1Fallback[2];
        ci++;
        continue;
      }
    }

    // Check for eq: * or --
    if (!eq && (t === "*" || t === "--" || t === "一")) {
      eq = t === "一" ? "--" : t;
      ci++;
      continue;
    }

    ci++;
  }

  return {
    rowTop: sorted[0].top,
    code,
    gender,
    name,
    quota,
    check,
    mult,
    s1,
    eq,
    rawWords: sorted,
  };
}

/**
 * Extract multiplier from text
 */
function extractMult(text: string): string | null {
  const t = text.replace(/[\[\]|?]/g, "").trim();
  // Match decimal or integer
  const m = t.match(/^(\d+(?:\.\d+)?)$/);
  if (m) {
    const v = parseFloat(m[1]);
    if (v >= 1 && v <= 20) return m[1];
  }
  if (t === "--" || t === "一") return "--";
  return null;
}

/**
 * Parse all rows from TSV content
 */
function parseTsv(tsvContent: string): ParsedRow[] {
  const words = parseTsvWords(tsvContent);
  const rows = groupByRow(words);
  const results: ParsedRow[] = [];

  for (const row of rows) {
    const parsed = parseRow(row.words);
    if (parsed) results.push(parsed);
  }

  return results;
}

/**
 * Calculate confidence score for a parsed row
 */
function calculateConfidence(parsed: ParsedRow): number {
  let score = 0;
  let max = 0;

  // Code is essential
  max += 20;
  if (parsed.code) score += 20;

  // Name
  max += 15;
  if (parsed.name) score += 15;

  // Quota
  max += 15;
  if (parsed.quota != null) score += 15;

  // Check standards (7 values)
  max += 7 * 5;
  for (const c of (parsed.check ?? [])) if (c) score += 5;

  // Multipliers (7 values)
  max += 7 * 3;
  for (const m of (parsed.mult ?? [])) if (m) score += 3;

  // S1
  max += 10;
  if (parsed.s1) score += 10;

  // EQ
  max += 7;
  if (parsed.eq) score += 7;

  return max > 0 ? Math.round((score / max) * 100) : 0;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const years = [111, 112, 113, 114];
  const allResults: any[] = [];

  for (const year of years) {
    const rawDir = path.join(TSV_BASE, `tesseract-${year}`, "raw");
    if (!fs.existsSync(rawDir)) {
      console.warn(`TSV directory not found: ${rawDir}`);
      continue;
    }

    const imageDirs = fs.readdirSync(rawDir);

    for (const imageId of imageDirs) {
      const imgDir = path.join(rawDir, imageId);
      try {
        const stat = fs.statSync(imgDir);
        if (!stat.isDirectory()) continue;
      } catch {
        continue;
      }

      // Find TSV file
      let tsvPath: string | null = null;
      try {
        const subDirs = fs.readdirSync(imgDir);
        for (const sub of subDirs) {
          const fullPath = path.join(imgDir, sub);
          try {
            const subStat = fs.statSync(fullPath);
            if (!subStat.isDirectory()) continue;
            const files = fs.readdirSync(fullPath);
            const tsv = files.find((f) => f.endsWith(".tsv"));
            if (tsv) {
              tsvPath = path.join(fullPath, tsv);
              break;
            }
          } catch {}
        }
      } catch {
        continue;
      }

      if (!tsvPath) continue;

      const tsvContent = fs.readFileSync(tsvPath, "utf8");
      const parsedRows = parseTsv(tsvContent);

      const schoolCode = imageId.split("_")[1] ?? "";

      for (const pr of parsedRows) {
        allResults.push({
          admission_year: year,
          school_code: schoolCode,
          dept_code: pr.code,
          gender: pr.gender,
          dept_name: pr.name,
          quota: pr.quota,
          check_standards: pr.check,
          multipliers: pr.mult,
          s1: pr.s1,
          eq: pr.eq,
          confidence: calculateConfidence(pr),
          row_top: pr.rowTop,
          source_tsv: tsvPath,
          extraction_method: "tsv_bounding_box",
        });
      }
    }
  }

  // Summary statistics
  const totalRows = allResults.length;
  const withCode = allResults.filter((r) => r.dept_code).length;
  const withQuota = allResults.filter((r) => r.quota != null).length;
  const withCheck = allResults.filter((r) => r.check && r.check.some((c) => c != null)).length;
  const withMult = allResults.filter((r) => r.multipliers && r.multipliers.some((m) => m != null)).length;
  const withS1 = allResults.filter((r) => r.s1).length;
  const withEq = allResults.filter((r) => r.eq).length;
  const withName = allResults.filter((r) => r.dept_name).length;

  const summary = {
    generatedAt: new Date().toISOString(),
    version: "p97-table-parser-v1",
    totalParsedRows: totalRows,
    withCode: withCode,
    withName: withName,
    withQuota: withQuota,
    withCheckStandards: withCheck,
    withMultipliers: withMult,
    withS1: withS1,
    withEq: withEq,
    avgConfidence:
      totalRows > 0
        ? Math.round((allResults.reduce((sum, r) => sum + r.confidence, 0) / totalRows) * 100) / 100
        : 0,
    results: allResults,
  };

  const outPath = path.join(OUT_DIR, "parsed-table-results.json");
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));

  console.log(`\n=== P9.7 Table Parser Complete ===`);
  console.log(`Total parsed rows: ${totalRows}`);
  console.log(`With code: ${withCode}`);
  console.log(`With name: ${withName}`);
  console.log(`With quota: ${withQuota}`);
  console.log(`With check standards: ${withCheck}`);
  console.log(`With multipliers: ${withMult}`);
  console.log(`With S1: ${withS1}`);
  console.log(`With EQ: ${withEq}`);
  console.log(`Average confidence: ${summary.avgConfidence}`);
  console.log(`Output: ${outPath}`);
}

main();
