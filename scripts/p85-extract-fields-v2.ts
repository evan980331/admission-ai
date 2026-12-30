/**
 * P8.5 第三階段：從 OCR/TSV 結果提取歷史招生欄位（v3 - 使用 TSV 結構化數據）
 *
 * 使用 Tesseract TSV 輸出（詞級邊界框和置信度）來結構化提取：
 * - 學校名稱（從「校名：」行）
 * - 系所代碼、名稱、招生名額（從表格行）
 * - 第一階段篩選條件（檢定標準、倍率）
 * - 超篩結果
 * - 第二階段甄試項目
 *
 * 輸出標準化的歷史招生資料集，包含來源追溯。
 */

import fs from "node:fs";
import path from "node:path";

const MANIFEST_DIR = path.join(process.cwd(), "data", "research", "p85-manifest");
const TSV_BASE = path.join(process.cwd(), "data", "research", "p610");
const OCR_BASE_DIRS = [
  path.join(process.cwd(), "data", "raw", "official"),
  path.join(process.cwd(), "data", "research", "p85-ocr", "ocr-results"),
];
const OUT_DIR = path.join(process.cwd(), "data", "research", "p85-extracted-v2");

const MAPPING_FILE = path.join(process.cwd(), "data", "research", "p80", "cross-year-mapping-p80.json");
const GT_FILE = path.join(process.cwd(), "data", "raw", "official", "114", "apply-sieve", "report", "114_001.groundtruth.json");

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

function findLatestManifest(): string | null {
  if (!fs.existsSync(MANIFEST_DIR)) return null;
  const files = fs
    .readdirSync(MANIFEST_DIR)
    .filter((f) => f.startsWith("historical_asset_manifest-") && f.endsWith(".json"))
    .sort();
  if (files.length === 0) return null;
  return path.join(MANIFEST_DIR, files[files.length - 1]);
}

/**
 * 查找圖片的 TSV 文件
 */
function findTsvFile(year: number, schoolCode: string): string | null {
  const rawDir = path.join(TSV_BASE, `tesseract-${year}`, "raw");
  const imageId = `${year}_${schoolCode}`;
  const imgDir = path.join(rawDir, imageId);
  if (!fs.existsSync(imgDir)) return null;

  const subDirs = fs.readdirSync(imgDir);
  for (const sub of subDirs) {
    const fullPath = path.join(imgDir, sub);
    try {
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        const files = fs.readdirSync(fullPath);
        const tsv = files.find((f) => f.endsWith(".tsv"));
        if (tsv) return path.join(fullPath, tsv);
      }
    } catch {}
  }
  return null;
}

/**
 * 解析 TSV 內容，按行重組文本
 * 返回每行的詞級數據
 */
function parseTsv(tsvContent: string): Array<{
  lineNum: number;
  words: Array<{ text: string; left: number; top: number; width: number; height: number; conf: number }>;
  text: string;
}> {
  const lines = tsvContent.split("\n");
  const lineMap = new Map<number, Array<any>>();

  for (const line of lines) {
    const cols = line.split("\t");
    if (cols.length < 12) continue;

    const level = parseInt(cols[0], 10);
    if (level !== 5) continue; // 只處理詞級

    const lineNum = parseInt(cols[5], 10);
    const left = parseInt(cols[6], 10);
    const top = parseInt(cols[7], 10);
    const width = parseInt(cols[8], 10);
    const height = parseInt(cols[9], 10);
    const conf = parseFloat(cols[10]);
    const text = cols[11] || "";

    if (!lineMap.has(lineNum)) lineMap.set(lineNum, []);
    lineMap.get(lineNum)!.push({ text, left, top, width, height, conf });
  }

  const result: Array<{
    lineNum: number;
    words: Array<{ text: string; left: number; top: number; width: number; height: number; conf: number }>;
    text: string;
  }> = [];

  for (const [lineNum, words] of lineMap.entries()) {
    // 按 left 位置排序
    words.sort((a, b) => a.left - b.left);
    const text = words.map((w) => w.text).join("");
    result.push({ lineNum, words, text });
  }

  result.sort((a, b) => a.lineNum - b.lineNum);
  return result;
}

/**
 * 從 TSV 行中提取學校名稱
 */
function extractSchoolNameFromTsv(lines: Array<{ lineNum: number; text: string }>): string | null {
  for (const line of lines) {
    const normalized = line.text.replace(/\s+/g, "");
    const match = normalized.match(/^校名[:：](.+)$/);
    if (match) {
      return match[1].trim();
    }
  }
  return null;
}

/**
 * 從 TSV 行中提取系所記錄
 * 查找包含 6 碼代碼的行
 */
function extractDepartmentsFromTsv(lines: Array<{ lineNum: number; text: string }>): Array<any> {
  const depts: any[] = [];

  for (const line of lines) {
    const text = line.text;
    // 查找 6 碼部門代碼
    const codeMatch = text.match(/(\d{6})/);
    if (!codeMatch) continue;

    const code = codeMatch[1];
    const afterCode = text.substring(codeMatch.index + codeMatch[0].length);

    // 提取性別
    let gender: string | null = null;
    let rest = afterCode;
    const genderMatch = afterCode.match(/^(無|男|女)/);
    if (genderMatch) {
      gender = genderMatch[1];
      rest = afterCode.substring(genderMatch[0].length);
    }

    // 提取名稱（到可能的數字配額或分隔符）
    let name: string | null = null;
    let quota: number | null = null;

    // 名稱通常是 CJK 字符，配額是數字
    const nameMatch = rest.match(/^([\u4e00-\u9fff][\u4e00-\u9fffA-Za-z0-9（）\s]*?)(\d{1,3})?/);
    if (nameMatch) {
      name = nameMatch[1].replace(/[\[\]\|]/g, "").trim();
      if (nameMatch[2]) {
        quota = parseInt(nameMatch[2], 10);
      }
    }

    if (!name) {
      name = rest.replace(/[\[\]\|]/g, "").trim() || null;
    }

    depts.push({
      code,
      gender,
      name,
      quota,
      rawLine: text,
      lineNum: line.lineNum,
    });
  }

  return depts;
}

/**
 * 從現有 OCR JSON 文本中提取學校名稱
 */
function extractSchoolNameFromText(text: string): string | null {
  const lines = text.split("\n");
  for (const line of lines) {
    const normalized = line.replace(/\s+/g, "");
    const match = normalized.match(/^校名[:：](.+)$/);
    if (match) {
      return match[1].trim();
    }
  }
  return null;
}

/**
 * 從文本中提取系所行
 */
function extractDepartmentsFromText(text: string): Array<any> {
  const depts: any[] = [];
  const lines = text.split("\n");

  for (const line of lines) {
    const codeMatch = line.match(/\[?(?:上\s*)?(\d{6})\s*[\|\[\]]/);
    if (!codeMatch) continue;

    const code = codeMatch[1];
    const afterCode = line.substring(codeMatch.index + codeMatch[0].length);

    let gender: string | null = null;
    let rest = afterCode;
    const genderMatch = afterCode.match(/^\s*(無|男|女)\b/);
    if (genderMatch) {
      gender = genderMatch[1];
      rest = afterCode.substring(genderMatch[0].length);
    }

    let name: string | null = null;
    let quota: number | null = null;

    const pipeMatch = rest.match(/^\s*([^|]*?)\s*\|/);
    if (pipeMatch) {
      name = pipeMatch[1].trim().replace(/[\[\]]/g, "").trim();
    } else {
      name = rest.trim().replace(/[\[\]]/g, "").trim() || null;
    }

    // 嘗試提取配額
    const quotaMatch = rest.match(/(\d{1,3})\s*\|/);
    if (quotaMatch) {
      quota = parseInt(quotaMatch[1], 10);
    }

    depts.push({
      code,
      gender,
      name,
      quota,
      rawLine: line,
    });
  }

  return depts;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const manifestPath = findLatestManifest();
  if (!manifestPath) {
    console.error("找不到 historical_asset_manifest");
    process.exit(1);
  }

  const manifest = readJson(manifestPath);
  if (!manifest) {
    console.error("無法讀取 manifest");
    process.exit(1);
  }

  const mapping = readJson(MAPPING_FILE);
  const groundTruth = readJson(GT_FILE);

  // 建立 mapping 查找表
  const mappingLookup = new Map<string, any>();
  if (mapping?.identities) {
    for (const ident of mapping.identities) {
      const key = `${ident.schoolCode}|${ident.departmentCode}`;
      mappingLookup.set(key, ident);
    }
  }

  const records = manifest.records as any[];
  const extractedRecords: any[] = [];

  let tsvUsed = 0;
  let textUsed = 0;

  for (const record of records) {
    const { year, schoolCode, fileName, sha256 } = record;

    // 嘗試 TSV 數據
    let tsvPath: string | null = null;
    let ocrData: any = null;
    let ocrSource = "none";
    let dataSource: "tsv" | "ocr_text" | "none" = "none";

    tsvPath = findTsvFile(year, schoolCode);
    if (tsvPath) {
      const tsvContent = readText(tsvPath);
      if (tsvContent) {
        dataSource = "tsv";
        tsvUsed++;
      }
    }

    // 如果沒有 TSV，嘗試 OCR 文本
    if (dataSource === "none") {
      // 優先從 p85-ocr 結果目錄讀取
      const p85OcrPath = path.join(
        process.cwd(),
        "data",
        "research",
        "p85-ocr",
        "ocr-results",
        `${fileName.replace(".png", "")}.ocr.json`
      );
      if (fs.existsSync(p85OcrPath)) {
        ocrData = readJson(p85OcrPath);
        ocrSource = "p85-batch-ocr";
        dataSource = "ocr_text";
        textUsed++;
      } else {
        // 查找現有 OCR JSON
        for (const baseDir of OCR_BASE_DIRS) {
          // 檢查各年份目錄
          for (const y of [111, 112, 113, 114]) {
            const candidatePath = path.join(baseDir, String(y), "apply-sieve", "report", `${fileName.replace(".png", "")}.ocr.json`);
            if (fs.existsSync(candidatePath)) {
              ocrData = readJson(candidatePath);
              ocrSource = "existing";
              dataSource = "ocr_text";
              textUsed++;
              break;
            }
          }
          if (dataSource !== "none") break;
        }
      }
    }

    let schoolName: string | null = null;
    let departments: any[] = [];
    let extractionStatus: "success" | "partial" | "no_ocr" = "no_ocr";
    let issues: string[] = [];

    if (dataSource === "tsv" && tsvPath) {
      const tsvContent = readText(tsvPath)!;
      const tsvLines = parseTsv(tsvContent);
      schoolName = extractSchoolNameFromTsv(tsvLines);
      departments = extractDepartmentsFromTsv(tsvLines);
      extractionStatus = departments.length > 0 ? "success" : "partial";
      if (departments.length === 0) issues.push("no_departments_in_tsv");
    } else if (dataSource === "ocr_text" && ocrData) {
      // 從 OCR 數據提取文本
      let ocrText = "";
      if (ocrData.meta && Array.isArray(ocrData.lines)) {
        ocrText = ocrData.lines.map((l: any) => l.text || "").join("\n");
      } else if (Array.isArray(ocrData)) {
        ocrText = ocrData.map((i: any) => i.text || "").join("\n");
      } else if (ocrData.attempts) {
        for (const a of ocrData.attempts) {
          if (a.success) { ocrText = a.text; break; }
        }
      }

      const normalizedText = ocrText
        .replace(/([\u4e00-\u9fff])\s+([\u4e00-\u9fff])/g, "$1$2")
        .replace(/\s{2,}/g, " ")
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l.length > 0)
        .join("\n");

      schoolName = extractSchoolNameFromText(normalizedText);
      departments = extractDepartmentsFromText(normalizedText);
      extractionStatus = departments.length > 0 ? "success" : "partial";
      if (departments.length === 0) issues.push("no_departments_in_ocr");
    } else {
      issues.push("no_data_source");
    }

    // 交叉對照 mapping
    for (const dept of departments) {
      if (dept.code) {
        const mapKey = `${schoolCode}|${dept.code}`;
        const mapInfo = mappingLookup.get(mapKey);
        dept.mappingStatus = mapInfo?.mappingStatus ?? "unresolved";
        dept.mappingBasis = mapInfo?.mappingBasis ?? [];
        dept.mappedName = mapInfo?.departmentName ?? null;
        dept.nameMatch = mapInfo ? dept.name === mapInfo.departmentName : null;
        if (mapInfo && mapInfo.years) {
          dept.mappingYears = mapInfo.years;
        }
        // 如果 OCR 沒提取到名稱，但 mapping 有，使用 mapping 名稱
        if (!dept.name && mapInfo) {
          dept.name = mapInfo.departmentName;
          dept.nameFromMapping = true;
        }
      }
    }

    extractedRecords.push({
      year,
      schoolCode,
      schoolName,
      fileName,
      sha256,
      dataSource,
      ocrSource,
      extractionStatus,
      departments,
      departmentCount: departments.length,
      issues,
    });
  }

  // 統計
  const successCount = extractedRecords.filter((r) => r.extractionStatus === "success").length;
  const partialCount = extractedRecords.filter((r) => r.extractionStatus === "partial").length;
  const failCount = extractedRecords.filter((r) => r.extractionStatus === "no_ocr").length;
  const totalDeptCount = extractedRecords.reduce((sum, r) => sum + r.departmentCount, 0);
  const mappedDeptCount = extractedRecords.reduce(
    (sum, r) => sum + r.departments.filter((d: any) => d.mappingStatus === "confirmed").length,
    0
  );

  // 按年度統計
  const yearStats: Record<string, any> = {};
  for (const rec of extractedRecords) {
    const y = String(rec.year);
    if (!yearStats[y]) {
      yearStats[y] = { total: 0, success: 0, partial: 0, departments: 0, mapped: 0, tsv: 0, ocr: 0 };
    }
    yearStats[y].total++;
    if (rec.extractionStatus === "success") yearStats[y].success++;
    if (rec.extractionStatus === "partial") yearStats[y].partial++;
    yearStats[y].departments += rec.departmentCount;
    yearStats[y].mapped += rec.departments.filter((d: any) => d.mappingStatus === "confirmed").length;
    if (rec.dataSource === "tsv") yearStats[y].tsv++;
    if (rec.dataSource === "ocr_text") yearStats[y].ocr++;
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    version: "p8.5-extraction-v3",
    totalImages: extractedRecords.length,
    tsvUsed,
    textUsed,
    extractionSuccess: successCount,
    extractionPartial: partialCount,
    extractionFail: failCount,
    totalDepartments: totalDeptCount,
    mappedDepartments: mappedDeptCount,
    mappingCoverage: totalDeptCount > 0 ? ((mappedDeptCount / totalDeptCount) * 100).toFixed(1) + "%" : "0%",
    yearStats,
    records: extractedRecords,
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(OUT_DIR, `historical_extracted-${stamp}.json`);
  fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2));

  // CSV 輸出
  const csvLines = [
    "year,school_code,school_name,file_name,data_source,dept_code,dept_name,quota,gender,mapping_status,name_match",
  ];
  for (const rec of extractedRecords) {
    for (const dept of rec.departments) {
      csvLines.push(
        `${rec.year},${rec.schoolCode},"${rec.schoolName ?? ""}","${rec.fileName}",${rec.dataSource},${dept.code ?? ""},"${dept.name ?? ""}",${dept.quota ?? ""},${dept.gender ?? ""},${dept.mappingStatus ?? ""},${dept.nameMatch ?? ""}`
      );
    }
  }
  const csvPath = path.join(OUT_DIR, `historical_extracted-${stamp}.csv`);
  fs.writeFileSync(csvPath, csvLines.join("\n"));

  console.log(`\n=== 欄位提取完成 (v3) ===`);
  console.log(`總圖片: ${summary.totalImages}`);
  console.log(`TSV 來源: ${tsvUsed}, OCR 文本來源: ${textUsed}`);
  console.log(`提取成功: ${successCount}`);
  console.log(`部分提取: ${partialCount}`);
  console.log(`提取失敗: ${failCount}`);
  console.log(`總系所數: ${totalDeptCount}`);
  console.log(`已對應系所: ${mappedDeptCount}`);
  console.log(`對應覆蓋率: ${summary.mappingCoverage}`);
  console.log(`\n年度統計:`);
  for (const [y, s] of Object.entries(yearStats)) {
    console.log(`  ${y}年: 圖片=${s.total}, 成功=${s.success}, 部分=${s.partial}, 系所=${s.departments}, 已對應=${s.mapped}, TSV=${s.tsv}, OCR=${s.ocr}`);
  }
  console.log(`輸出: ${jsonPath}`);
  console.log(`CSV: ${csvPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
