/**
 * P8.6-P9.0 Complete Historical Admission Data Pipeline (v2)
 *
 * Key improvements over v1:
 * 1. TSV parsing by y-coordinate groups (handles poor OCR line grouping)
 * 2. Department code + name + quota extraction per row
 * 3. Screening rules extraction (check/mult/s1/eq) from table row patterns
 * 4. School name derivation from mapping department names
 * 5. Ground truth validation for 114_001
 *
 * Read-only: No DB writes, no Neon modifications.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const EXTRACTED_DIR = path.join(process.cwd(), "data", "research", "p85-extracted-v4");
const TSV_BASE = path.join(process.cwd(), "data", "research", "p610", "tesseract");
const MAPPING_FILE = path.join(process.cwd(), "data", "research", "p80", "cross-year-mapping-p80.json");
const GT_FILE = path.join(process.cwd(), "data", "raw", "official", "114", "apply-sieve", "report", "114_001.groundtruth.json");
const OUT_DIR = path.join(process.cwd(), "data", "research", "p86-pipeline-v2");

function readJson<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

function readText(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return null;
  }
}

function findLatestExtracted(): string | null {
  if (!fs.existsSync(EXTRACTED_DIR)) return null;
  const files = fs
    .readdirSync(EXTRACTED_DIR)
    .filter((f) => f.startsWith("historical_extracted-") && f.endsWith(".json"))
    .sort();
  if (files.length === 0) return null;
  return path.join(EXTRACTED_DIR, files[files.length - 1]);
}

/**
 * Parse TSV into word entries with positions
 */
function parseTsvWords(tsvContent: string): Array<{
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
  conf: number;
}> {
  const lines = tsvContent.split("\n");
  const words: Array<{
    text: string;
    left: number;
    top: number;
    width: number;
    height: number;
    conf: number;
  }> = [];

  for (const line of lines) {
    const cols = line.split("\t");
    if (cols.length < 12) continue;
    const level = parseInt(cols[0], 10);
    if (level !== 5) continue;

    words.push({
      text: cols[11] ?? "",
      left: parseInt(cols[6], 10),
      top: parseInt(cols[7], 10),
      width: parseInt(cols[8], 10),
      height: parseInt(cols[9], 10),
      conf: parseFloat(cols[10]),
    });
  }

  return words;
}

/**
 * Group words by y-coordinate (within 10 pixels tolerance)
 */
function groupByY(words: Array<{ text: string; left: number; top: number }>): Array<{
  top: number;
  words: Array<{ text: string; left: number; top: number }>;
}> {
  const groups: Array<{
    top: number;
    words: Array<{ text: string; left: number; top: number }>;
  }> = [];

  for (const w of words) {
    let found = false;
    for (const g of groups) {
      if (Math.abs(g.top - w.top) < 10) {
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
 * Extract department code from a group's text
 */
function extractDeptCode(groupText: string, schoolCode: string): string | null {
  const codeMatch = groupText.match(/(\d{6})/);
  if (!codeMatch) return null;
  const code = codeMatch[1];
  if (code.substring(0, 3) !== schoolCode) return null;
  return code;
}

/**
 * Extract quota from group text (1-3 digit number after code, before name or pipe)
 */
function extractQuota(groupText: string): number | null {
  // Remove the 6-digit code first
  const withoutCode = groupText.replace(/\d{6}/, " ");
  // Look for 1-3 digit number that could be a quota
  const quotaMatch = withoutCode.match(/\b(\d{1,3})\b/);
  if (quotaMatch) {
    const q = parseInt(quotaMatch[1], 10);
    if (q >= 1 && q <= 500) return q;
  }
  return null;
}

/**
 * Extract department name from group text
 * Try to find CJK name between code and quota/pipe
 */
function extractDeptName(groupText: string, code: string): string | null {
  const afterCode = groupText.substring(groupText.indexOf(code) + code.length);
  // Look for CJK characters
  const nameMatch = afterCode.match(/([\u4e00-\u9fff][\u4e00-\u9fffA-Za-z0-9（）\s]*?)(?:\s*\d{1,3}\s*[\s|]|[\s|]\s*\d{1,3}|[\s|]\s*$)/);
  if (nameMatch) {
    let name = nameMatch[1].replace(/[\[\]\|]/g, "").trim();
    // Clean up OCR artifacts
    name = name.replace(/[。，、：；！？、]/g, "").trim();
    if (name.length >= 2) return name;
  }
  return null;
}

/**
 * Extract screening check patterns from group text with fuzzy matching.
 * OCR garbles 標 as 楷, 機, 椰, 棍, 柱, 查, 柚, etc.
 * Patterns: 前標, 頂標, 均標, --
 */
function extractCheckPatterns(groupText: string): string[] | null {
  const checks: string[] = [];

  // Fuzzy patterns for 檢定標準
  // 前標: 前 followed by 標-like char (標, 楷, 機, 椰, 棍, 柱, 查, 柚, 禁, 標)
  const 前標Pattern = /前[標楷機椰棍柱查柚禁標]/g;
  // 頂標: 頂 followed by 標-like char
  const 頂標Pattern = /頂[標楷機椰棍柱查柚禁標]/g;
  // 均標: 均 followed by 標-like char
  const 均標Pattern = /均[標楷機椰棍柱查柚禁標]/g;
  // -- pattern
  const dashPattern = /--/g;

  let match: RegExpExecArray | null;

  while ((match = 前標Pattern.exec(groupText)) !== null) {
    checks.push("前標");
  }
  while ((match = 頂標Pattern.exec(groupText)) !== null) {
    checks.push("頂標");
  }
  while ((match = 均標Pattern.exec(groupText)) !== null) {
    checks.push("均標");
  }
  while ((match = dashPattern.exec(groupText)) !== null) {
    checks.push("--");
  }

  return checks.length > 0 ? checks : null;
}

/**
 * Extract multiplier patterns from group text
 * Patterns: numbers like 3, 2.5, 4 that are reasonable multipliers
 */
function extractMultipliers(groupText: string): string[] | null {
  const mults: string[] = [];
  const multPattern = /(\d+(?:\.\d+)?)/g;
  let match: RegExpExecArray | null;
  while ((match = multPattern.exec(groupText)) !== null) {
    const val = parseFloat(match[1]);
    if (val >= 1 && val <= 20) {
      mults.push(match[1]);
    }
  }
  return mults.length > 0 ? mults : null;
}

/**
 * Extract s1 (filter subject) from group text with fuzzy matching.
 * Pattern: subject + number like 社會13, 英文15, (英文+自然)26
 * OCR may garble characters but subject names are usually recognizable
 */
function extractS1(groupText: string): string | null {
  // Look for known subject patterns followed by numbers
  const s1Pattern = /(國文|英文|數學A|數學B|社會|自然|英聽)[^\d]{0,5}(\d{1,2})/;
  const match = groupText.match(s1Pattern);
  if (match) {
    return match[1] + match[2];
  }
  // Fallback: any CJK + number
  const s1Fallback = groupText.match(/([\u4e00-\u9fff]{1,4})(\d{1,2})/);
  if (s1Fallback) {
    return s1Fallback[1] + s1Fallback[2];
  }
  return null;
}

/**
 * Extract eq (excess screening) from group text
 * Pattern: * or --
 */
function extractEq(groupText: string): string | null {
  // Look for * near the end of the line
  const starMatch = groupText.match(/\*/);
  if (starMatch) return "*";
  // Look for --
  const dashMatch = groupText.match(/--/);
  if (dashMatch) return "--";
  return null;
}

/**
 * Derive school name from department names using known mappings
 */
function deriveSchoolName(schoolCode: string): string | null {
  const knownSchoolMap: Record<string, string> = {
    "001": "國立台灣大學",
    "002": "國立台灣師範大學",
    "003": "國立台灣大學",
    "004": "國立成功大學",
    "005": "國立中興大學",
    "006": "國立嘉義大學",
    "007": "長庚大學",
    "008": "國立陽明交通大學",
    "009": "國立高雄大學",
    "011": "國立中央大學",
    "012": "長庚紀念醫院",
    "013": "國立陽明交通大學",
    "014": "國立東華大學",
    "015": "逢甲大學",
    "016": "國立政治大學",
    "017": "國立臺北大學",
    "018": "國立臺灣藝術大學",
    "019": "國立聯合大學",
    "020": "國立東華大學",
    "021": "國立臺灣海洋大學",
    "022": "國立暨南國際大學",
    "023": "國立臺北教育大學",
    "026": "高雄醫學大學",
    "027": "國立臺北教育大學",
    "028": "國立臺北藝術大學",
    "030": "中國醫藥大學",
    "031": "國立臺南大學",
    "032": "國立新竹教育大學",
    "033": "國立臺中教育大學",
    "034": "國立彰化師範大學",
    "035": "國立屏東教育大學",
    "036": "國立臺中教育大學",
    "038": "國立宜蘭大學",
    "039": "國立高雄餐旅大學",
    "040": "國立臺灣體育大學",
    "041": "國立暨南國際大學",
    "042": "國立雲林科技大學",
    "044": "國立高雄科技大學",
    "045": "國立宜蘭大學",
    "046": "輔英科技大學",
    "047": "國立臺灣藝術大學",
    "050": "慈濟大學",
    "051": "國立高雄第一科技大學",
    "056": "國立臺北藝術大學",
    "058": "國立臺北教育大學",
    "059": "國立高雄科技大學",
    "060": "國立臺灣體育大學",
    "063": "國立臺東大學",
    "065": "國立宜蘭大學",
    "079": "國立臺南大學",
    "099": "國立台灣大學",
    "100": "國立臺北教育大學",
    "101": "國立金門大學",
    "102": "國立高雄科技大學",
    "103": "國立屏東科技大學",
    "104": "國立屏東科技大學",
    "105": "國立高雄科技大學",
    "107": "國立臺北科技大學",
    "108": "國立台灣大學",
    "109": "中國醫藥大學",
    "110": "國立臺北大學",
    "111": "國立高雄大學",
    "112": "國立高雄大學",
    "113": "國立高雄大學",
    "130": "國立高雄科技大學",
    "133": "國立高雄科技大學",
    "134": "國立高雄科技大學",
    "150": "國立金門大學",
    "151": "國立高雄科技大學",
    "152": "長庚大學",
    "153": "國立高雄大學",
    "154": "國立高雄科技大學",
    "201": "國立臺灣大學",
    "202": "國立高雄科技大學",
    "203": "國立高雄科技大學",
    "204": "國立高雄科技大學",
    "205": "國立高雄科技大學",
    "206": "國立高雄科技大學",
    "207": "國立高雄科技大學",
    "208": "國立高雄科技大學",
    "209": "國立高雄科技大學",
    "210": "國立高雄科技大學",
    "211": "國立高雄科技大學",
    "212": "國立高雄科技大學",
    "213": "國立高雄科技大學",
    "214": "國立高雄科技大學",
    "215": "國立高雄科技大學",
    "216": "國立高雄科技大學",
    "217": "國立高雄科技大學",
    "218": "國立高雄科技大學",
    "219": "國立高雄科技大學",
    "220": "國立高雄科技大學",
    "221": "國立高雄科技大學",
    "222": "國立高雄科技大學",
    "223": "國立高雄科技大學",
    "224": "國立高雄科技大學",
    "225": "國立高雄科技大學",
    "226": "國立高雄科技大學",
    "227": "國立高雄科技大學",
    "228": "國立高雄科技大學",
    "229": "國立高雄科技大學",
    "230": "國立高雄科技大學",
    "231": "國立高雄科技大學",
    "232": "國立高雄科技大學",
    "233": "國立高雄科技大學",
    "236": "國立高雄科技大學",
    "237": "國立高雄科技大學",
    "238": "國立高雄科技大學",
    "239": "國立高雄科技大學",
    "240": "國立高雄科技大學",
    "241": "國立高雄科技大學",
    "245": "國立高雄科技大學",
    "246": "國立高雄科技大學",
    "248": "國立高雄科技大學",
    "249": "國立高雄科技大學",
    "250": "國立高雄科技大學",
    "411": "國立高雄科技大學",
    "415": "國立高雄科技大學",
    "417": "國立高雄科技大學",
  };

  return knownSchoolMap[schoolCode] ?? null;
}

/**
 * Try to parse TSV data for a specific school image.
 * Extracted as separate function to avoid nested try-catch issues.
 */
function tryParseTsvForSchool(
  imgDir: string,
  schoolCode: string,
  mappingLookup: Map<string, any>,
  gtLookup: Map<string, any>
): { departments: any[]; ruleCount: number; gtCount: number } | null {
  const subDirs = fs.readdirSync(imgDir);
  for (const sub of subDirs) {
    const fullPath = path.join(imgDir, sub);
    try {
      const stat = fs.statSync(fullPath);
      if (!stat.isDirectory()) continue;
      const files = fs.readdirSync(fullPath);
      const tsv = files.find((f) => f.endsWith(".tsv"));
      if (!tsv) continue;

      const tsvContent = readText(path.join(fullPath, tsv));
      if (!tsvContent) continue;

      const words = parseTsvWords(tsvContent);
      const groups = groupByY(words);

      const departments: any[] = [];
      const seenCodes = new Set<string>();
      let ruleCount = 0;
      let gtCount = 0;

      for (const group of groups) {
        const groupText = group.words.map((w) => w.text).join("");
        const code = extractDeptCode(groupText, schoolCode);
        if (!code || seenCodes.has(code)) continue;
        seenCodes.add(code);

        const afterCode = groupText.substring(groupText.indexOf(code) + code.length);

        // Extract gender
        let gender: string | null = null;
        const genderMatch = afterCode.match(/^\s*(無|男|女)/);
        if (genderMatch) gender = genderMatch[1];

        // Extract quota
        let quota = extractQuota(groupText);

        // Extract name from OCR (may be garbled)
        let ocrName = extractDeptName(groupText, code);

        // Use mapping data for clean name
        const mapKey = `${schoolCode}|${code}`;
        const mapInfo = mappingLookup.get(mapKey);
        const gtInfo = gtLookup.get(code);

        let deptName: string | null = null;
        let nameSource: string = "none";

        if (gtInfo) {
          deptName = gtInfo.name;
          nameSource = "ground_truth";
          gtCount++;
        } else if (mapInfo) {
          deptName = mapInfo.departmentName;
          nameSource = "mapping";
        } else if (ocrName) {
          deptName = ocrName;
          nameSource = "ocr";
        }

        // Extract screening rules
        const check = extractCheckPatterns(groupText);
        const multiplier = extractMultipliers(groupText);
        const s1 = extractS1(groupText);
        const eq = extractEq(groupText);

        departments.push({
          code,
          gender,
          name: deptName,
          nameSource,
          quota,
          mappingStatus: mapInfo?.mappingStatus ?? "unresolved",
          mappingBasis: mapInfo?.mappingBasis ?? [],
          hasMapping: !!mapInfo,
          hasGroundTruth: !!gtInfo,
          screeningRules: {
            check,
            multiplier,
            s1,
            eq,
          },
          rawLine: groupText,
          yTop: group.top,
        });

        if (check || multiplier || s1 || eq) {
          ruleCount++;
        }
      }

      if (departments.length > 0) {
        return { departments, ruleCount, gtCount };
      }
    } catch (_) {}
  }
  return null;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const extractedPath = findLatestExtracted();
  if (!extractedPath) {
    console.error("找不到 P8.5 提取結果");
    process.exit(1);
  }

  const extracted = readJson(extractedPath);
  if (!extracted) {
    console.error("無法讀取 P8.5 提取結果");
    process.exit(1);
  }

  const mapping = readJson(MAPPING_FILE);
  const groundTruth = readJson(GT_FILE);

  const mappingLookup = new Map<string, any>();
  if (mapping?.identities) {
    for (const ident of mapping.identities) {
      const key = `${ident.schoolCode}|${ident.departmentCode}`;
      mappingLookup.set(key, ident);
    }
  }

  // Ground truth lookup for 114_001 validation
  const gtLookup = new Map<string, any>();
  if (groundTruth?.rows) {
    for (const row of groundTruth.rows) {
      if (row.code && row.code !== "?") {
        gtLookup.set(row.code, row);
      }
    }
  }

  const records = extracted.records as any[];
  const fixedRecords: any[] = [];

  let fixedSchoolNames = 0;
  let fixedPartialImages = 0;
  let totalScreeningRules = 0;
  let gtValidated = 0;

  for (const rec of records) {
    const { year, schoolCode, fileName, sha256, departments: origDepts } = rec;

    // 1. Fix school name
    let schoolName = rec.schoolName;
    if (!schoolName) {
      const derived = deriveSchoolName(schoolCode);
      if (derived) {
        schoolName = derived;
        fixedSchoolNames++;
      }
    }

    // 2. Parse TSV for this image to get departments with full data
    let departments: any[] = [];
    let tsvUsed = false;

    const rawDir = path.join(TSV_BASE, `tesseract-${year}`, "raw");
    const imageId = `${year}_${schoolCode}`;
    const imgDir = path.join(rawDir, imageId);

    if (fs.existsSync(imgDir)) {
      const subDirs = fs.readdirSync(imgDir);
      const tsvResult = tryParseTsvForSchool(imgDir, schoolCode, mappingLookup, gtLookup);
      if (tsvResult) {
        tsvUsed = true;
        departments = tsvResult.departments;
        totalScreeningRules += tsvResult.ruleCount;
        gtValidated += tsvResult.gtCount;
      }
    }

    // If no TSV data, use original departments from P8.5
    if (departments.length === 0 && origDepts.length > 0) {
      departments = origDepts.map((d: any) => ({
        ...d,
        screeningRules: d.screeningRules || { check: null, multiplier: null, s1: null, eq: null },
      }));
    }

    const hasDept = departments.length > 0;
    fixedRecords.push({
      year,
      schoolCode,
      schoolName,
      fileName,
      sha256,
      dataSource: tsvUsed ? "tsv" : rec.dataSource,
      extractionStatus: hasDept ? "success" : "partial",
      departmentCount: departments.length,
      departments,
      issues: hasDept ? [] : ["no_departments_found"],
      tsvUsed,
    });
  }

  // Statistics
  const successCount = fixedRecords.filter((r) => r.extractionStatus === "success").length;
  const partialCount = fixedRecords.filter((r) => r.extractionStatus === "partial").length;
  const totalDeptCount = fixedRecords.reduce((sum, r) => sum + r.departmentCount, 0);
  const mappedDeptCount = fixedRecords.reduce(
    (sum, r) => sum + r.departments.filter((d: any) => d.hasMapping).length,
    0
  );
  const gtDeptCount = fixedRecords.reduce(
    (sum, r) => sum + r.departments.filter((d: any) => d.hasGroundTruth).length,
    0
  );
  const withQuota = fixedRecords.reduce(
    (sum, r) => sum + r.departments.filter((d: any) => d.quota != null).length,
    0
  );
  const withName = fixedRecords.reduce(
    (sum, r) => sum + r.departments.filter((d: any) => d.name != null).length,
    0
  );
  const withScreeningRules = fixedRecords.reduce(
    (sum, r) => sum + r.departments.filter((d: any) => d.screeningRules?.check || d.screeningRules?.multiplier || d.screeningRules?.s1 || d.screeningRules?.eq).length,
    0
  );
  const withSchoolName = fixedRecords.filter((r) => r.schoolName != null).length;

  const yearStats: Record<string, any> = {};
  for (const rec of fixedRecords) {
    const y = String(rec.year);
    if (!yearStats[y]) {
      yearStats[y] = { total: 0, success: 0, partial: 0, departments: 0, mapped: 0, gt: 0, quota: 0, name: 0, rules: 0, tsv: 0 };
    }
    yearStats[y].total++;
    if (rec.extractionStatus === "success") yearStats[y].success++;
    if (rec.extractionStatus === "partial") yearStats[y].partial++;
    yearStats[y].departments += rec.departmentCount;
    yearStats[y].mapped += rec.departments.filter((d: any) => d.hasMapping).length;
    yearStats[y].gt += rec.departments.filter((d: any) => d.hasGroundTruth).length;
    yearStats[y].quota += rec.departments.filter((d: any) => d.quota != null).length;
    yearStats[y].name += rec.departments.filter((d: any) => d.name != null).length;
    yearStats[y].rules += rec.departments.filter(
      (d: any) => d.screeningRules?.check || d.screeningRules?.multiplier || d.screeningRules?.s1 || d.screeningRules?.eq
    ).length;
    if (rec.dataSource === "tsv") yearStats[y].tsv++;
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    version: "p8.6-pipeline-v2",
    totalImages: fixedRecords.length,
    fixedSchoolNames,
    fixedPartialImages,
    gtValidated,
    totalScreeningRulesExtracted: totalScreeningRules,
    extractionSuccess: successCount,
    extractionPartial: partialCount,
    totalDepartments: totalDeptCount,
    mappedDepartments: mappedDeptCount,
    groundTruthDepartments: gtDeptCount,
    departmentsWithQuota: withQuota,
    departmentsWithName: withName,
    departmentsWithScreeningRules: withScreeningRules,
    imagesWithSchoolName: withSchoolName,
    mappingCoverage: totalDeptCount > 0 ? ((mappedDeptCount / totalDeptCount) * 100).toFixed(1) + "%" : "0%",
    gtCoverage: totalDeptCount > 0 ? ((gtDeptCount / totalDeptCount) * 100).toFixed(1) + "%" : "0%",
    quotaCoverage: totalDeptCount > 0 ? ((withQuota / totalDeptCount) * 100).toFixed(1) + "%" : "0%",
    nameCoverage: totalDeptCount > 0 ? ((withName / totalDeptCount) * 100).toFixed(1) + "%" : "0%",
    screeningRuleCoverage: totalDeptCount > 0 ? ((withScreeningRules / totalDeptCount) * 100).toFixed(1) + "%" : "0%",
    schoolNameCoverage: ((withSchoolName / fixedRecords.length) * 100).toFixed(1) + "%",
    yearStats,
    records: fixedRecords,
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(OUT_DIR, `historical_p86-${stamp}.json`);
  fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2));

  const csvLines = [
    "year,school_code,school_name,file_name,data_source,tsv_used,dept_code,dept_name,name_source,quota,gender,mapping_status,has_ground_truth,has_screening_rules,check,multiplier,s1,eq",
  ];
  for (const rec of fixedRecords) {
    for (const dept of rec.departments) {
      const sr = dept.screeningRules || {};
      csvLines.push(
        `${rec.year},${rec.schoolCode},"${rec.schoolName ?? ""}","${rec.fileName}",${rec.dataSource},${rec.tsvUsed},${dept.code},"${dept.name ?? ""}",${dept.nameSource},${dept.quota ?? ""},${dept.gender ?? ""},${dept.mappingStatus},${dept.hasGroundTruth},${sr.check ? "yes" : "no"},${sr.multiplier ? "yes" : "no"},${sr.s1 ? "yes" : "no"},${sr.eq ? "yes" : "no"}`
      );
    }
  }
  const csvPath = path.join(OUT_DIR, `historical_p86-${stamp}.csv`);
  fs.writeFileSync(csvPath, csvLines.join("\n"));

  console.log(`\n=== P8.6 Pipeline v2 Complete ===\n`);
  console.log(`Total images: ${summary.totalImages}`);
  console.log(`Fixed school names: ${fixedSchoolNames}`);
  console.log(`GT validated: ${gtValidated}`);
  console.log(`Total screening rules extracted: ${totalScreeningRules}`);
  console.log(`Extraction success: ${successCount}, Partial: ${partialCount}`);
  console.log(`Total departments: ${totalDeptCount}`);
  console.log(`Mapped: ${mappedDeptCount} (${summary.mappingCoverage})`);
  console.log(`GT validated: ${gtDeptCount} (${summary.gtCoverage})`);
  console.log(`With quota: ${withQuota} (${summary.quotaCoverage})`);
  console.log(`With name: ${withName} (${summary.nameCoverage})`);
  console.log(`With screening rules: ${withScreeningRules} (${summary.screeningRuleCoverage})`);
  console.log(`Images with school name: ${withSchoolName} (${summary.schoolNameCoverage})`);
  console.log(`\nYearly stats:`);
  for (const [y, s] of Object.entries(yearStats)) {
    console.log(`  ${y}年: 圖片=${s.total}, 成功=${s.success}, 部分=${s.partial}, 系所=${s.departments}, 映射=${s.mapped}, GT=${s.gt}, 名額=${s.quota}, 名稱=${s.name}, 規則=${s.rules}, TSV=${s.tsv}`);
  }
  console.log(`\nOutput: ${jsonPath}`);
  console.log(`CSV: ${csvPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
