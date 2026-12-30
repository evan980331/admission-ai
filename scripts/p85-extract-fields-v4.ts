/**
 * P8.5 第三階段：從 OCR/TSV 結果提取歷史招生欄位（v5 - 修正版）
 *
 * 修正：
 * 1. 配額提取不再將 6 碼代碼的前 3 碼誤認為名額
 * 2. 學校名稱提取嘗試多種模式
 * 3. 部門代碼驗證：首 3 碼應與學校代碼一致
 * 4. 過濾明顯的假陽性代碼
 */

import fs from "node:fs";
import path from "node:path";

const MANIFEST_DIR = path.join(process.cwd(), "data", "research", "p85-manifest");
const TSV_BASE = path.join(process.cwd(), "data", "research", "p610");
const OCR_P85_DIR = path.join(process.cwd(), "data", "research", "p85-ocr", "ocr-results");
const OUT_DIR = path.join(process.cwd(), "data", "research", "p85-extracted-v4");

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

function getOcrText(ocrData: any): string {
  if (ocrData.meta && Array.isArray(ocrData.lines)) {
    return ocrData.lines.map((l: any) => l.text || "").join("\n");
  }
  if (Array.isArray(ocrData)) {
    return ocrData.map((i: any) => i.text || "").join("\n");
  }
  if (ocrData.attempts) {
    for (const a of ocrData.attempts) {
      if (a.success && a.text) return a.text;
    }
  }
  return "";
}

function normalizeText(text: string): string {
  return text
    .replace(/([\u4e00-\u9fff])\s+([\u4e00-\u9fff])/g, "$1$2")
    .replace(/\s{2,}/g, " ")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .join("\n");
}

function extractSchoolName(text: string): string | null {
  const lines = text.split("\n");
  for (const line of lines) {
    const normalized = line.replace(/\s+/g, "");
    const m1 = normalized.match(/^校名[:：](.+)$/);
    if (m1) return m1[1].trim();
    const m2 = normalized.match(/^校名(.{2,30})$/);
    if (m2) return m2[1].trim();
    // 也嘗試找「國立...大學」模式
    const m3 = normalized.match(/(國立[\u4e00-\u9fff]{2,10}大學)/);
    if (m3) return m3[1];
  }
  return null;
}

/**
 * 驗證部門代碼是否有效：首 3 碼應與學校代碼匹配
 */
function isValidDeptCode(code: string, schoolCode: string): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const prefix = code.substring(0, 3);
  return prefix === schoolCode;
}

/**
 * 從上下文中提取配額 - 避免提取代碼的一部分
 */
function extractQuotaFromContext(context: string, code: string): number | null {
  // 移除代碼本身，避免將代碼的一部分當作名額
  const contextWithoutCode = context.replace(code, " ");
  
  // 在代碼後尋找 1-3 位數字（後面跟非數字或結尾）
  const patterns = [
    /(\d{1,3})\s*[^\d]/,    // 數字後跟非數字
    /(\d{1,3})$/,           // 數字在結尾
  ];
  
  for (const pat of patterns) {
    const m = contextWithoutCode.match(pat);
    if (m) {
      const q = parseInt(m[1], 10);
      if (q >= 1 && q <= 500) return q;
    }
  }
  return null;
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

  const mappingLookup = new Map<string, any>();
  if (mapping?.identities) {
    for (const ident of mapping.identities) {
      const key = `${ident.schoolCode}|${ident.departmentCode}`;
      mappingLookup.set(key, ident);
    }
  }

  const gtRows: Record<string, any> = {};
  if (groundTruth?.rows) {
    for (const row of groundTruth.rows) {
      if (row.code && row.code !== "?") {
        gtRows[row.code] = row;
      }
    }
  }

  const records = manifest.records as any[];
  const extractedRecords: any[] = [];

  let tsvUsed = 0;
  let ocrUsed = 0;

  for (const record of records) {
    const { year, schoolCode, fileName, sha256 } = record;

    let ocrText = "";
    let dataSource: "tsv" | "ocr_text" | "none" = "none";

    // 優先 TSV
    const rawDir = path.join(TSV_BASE, `tesseract-${year}`, "raw");
    const imageId = `${year}_${schoolCode}`;
    const imgDir = path.join(rawDir, imageId);
    let tsvPath: string | null = null;

    if (fs.existsSync(imgDir)) {
      const subDirs = fs.readdirSync(imgDir);
      for (const sub of subDirs) {
        const fullPath = path.join(imgDir, sub);
        try {
          const stat = fs.statSync(fullPath);
          if (stat.isDirectory()) {
            const files = fs.readdirSync(fullPath);
            const tsv = files.find((f) => f.endsWith(".tsv"));
            if (tsv) {
              tsvPath = path.join(fullPath, tsv);
              break;
            }
          }
        } catch {}
      }
    }

    if (tsvPath) {
      const tsvContent = readText(tsvPath);
      if (tsvContent) {
        const tsvLines = tsvContent.split("\n");
        const lineMap = new Map<number, Array<{ text: string; left: number }>>();
        for (const line of tsvLines) {
          const cols = line.split("\t");
          if (cols.length < 12) continue;
          const level = parseInt(cols[0], 10);
          if (level !== 5) continue;
          const lineNum = parseInt(cols[5], 10);
          const left = parseInt(cols[6], 10);
          const text = cols[11] || "";
          if (!lineMap.has(lineNum)) lineMap.set(lineNum, []);
          lineMap.get(lineNum)!.push({ text, left });
        }
        const sortedLines = Array.from(lineMap.entries()).sort((a, b) => a[0] - b[0]);
        const reconstructedLines = sortedLines.map(([, words]) => {
          words.sort((a, b) => a.left - b.left);
          return words.map((w) => w.text).join("");
        });
        ocrText = reconstructedLines.join("\n");
        dataSource = "tsv";
        tsvUsed++;
      }
    }

    if (dataSource === "none") {
      const p85Path = path.join(OCR_P85_DIR, `${fileName.replace(".png", "")}.ocr.json`);
      if (fs.existsSync(p85Path)) {
        const p85Data = readJson(p85Path);
        if (p85Data) {
          ocrText = getOcrText(p85Data);
          dataSource = "ocr_text";
          ocrUsed++;
        }
      }
    }

    if (dataSource === "none") {
      for (const y of [111, 112, 113, 114]) {
        const candidatePath = path.join(
          process.cwd(), "data", "raw", "official", String(y),
          "apply-sieve", "report", `${fileName.replace(".png", "")}.ocr.json`
        );
        if (fs.existsSync(candidatePath)) {
          const existing = readJson(candidatePath);
          if (existing) {
            ocrText = getOcrText(existing);
            dataSource = "ocr_text";
            ocrUsed++;
            break;
          }
        }
      }
    }

    const normalizedText = normalizeText(ocrText);
    const schoolName = extractSchoolName(normalizedText);

    // 提取部門代碼 - 只保留與學校代碼匹配的
    const codePattern = /(\d{6})/g;
    let match: RegExpExecArray | null;
    const validCodes: Array<{ code: string; position: number }> = [];
    const seenCodes = new Set<string>();

    while ((match = codePattern.exec(normalizedText)) !== null) {
      const code = match[1];
      if (isValidDeptCode(code, schoolCode) && !seenCodes.has(code)) {
        seenCodes.add(code);
        validCodes.push({ code, position: match.index });
      }
    }

    // 建立部門記錄
    const departments: any[] = [];

    for (const dc of validCodes) {
      const code = dc.code;
      const mapKey = `${schoolCode}|${code}`;
      const mapInfo = mappingLookup.get(mapKey);
      const gtInfo = gtRows[code];

      let deptName: string | null = null;
      let nameSource: "mapping" | "ground_truth" | "none" = "none";

      if (gtInfo) {
        deptName = gtInfo.name;
        nameSource = "ground_truth";
      } else if (mapInfo) {
        deptName = mapInfo.departmentName;
        nameSource = "mapping";
      }

      let quota: number | null = null;
      if (gtInfo?.quota) {
        quota = parseInt(gtInfo.quota, 10);
      } else {
        // 從代碼位置附近的上下文提取名額
        const start = Math.max(0, dc.position - 10);
        const end = Math.min(normalizedText.length, dc.position + 30);
        const localContext = normalizedText.substring(start, end);
        quota = extractQuotaFromContext(localContext, code);
      }

      let gender: string | null = null;
      if (gtInfo?.gender) {
        gender = gtInfo.gender;
      }

      departments.push({
        code,
        name: deptName,
        nameSource,
        quota,
        gender,
        mappingStatus: mapInfo?.mappingStatus ?? "unresolved",
        mappingBasis: mapInfo?.mappingBasis ?? [],
        hasMapping: !!mapInfo,
        hasGroundTruth: !!gtInfo,
      });
    }

    const hasDept = departments.length > 0;
    extractedRecords.push({
      year,
      schoolCode,
      schoolName,
      fileName,
      sha256,
      dataSource,
      extractionStatus: hasDept ? "success" : "partial",
      departmentCount: departments.length,
      departments,
      issues: hasDept ? [] : ["no_valid_departments"],
    });
  }

  // 統計
  const successCount = extractedRecords.filter((r) => r.extractionStatus === "success").length;
  const partialCount = extractedRecords.filter((r) => r.extractionStatus === "partial").length;
  const totalDeptCount = extractedRecords.reduce((sum, r) => sum + r.departmentCount, 0);
  const mappedDeptCount = extractedRecords.reduce(
    (sum, r) => sum + r.departments.filter((d: any) => d.hasMapping).length,
    0
  );
  const gtDeptCount = extractedRecords.reduce(
    (sum, r) => sum + r.departments.filter((d: any) => d.hasGroundTruth).length,
    0
  );
  const withQuota = extractedRecords.reduce(
    (sum, r) => sum + r.departments.filter((d: any) => d.quota != null).length,
    0
  );
  const withName = extractedRecords.reduce(
    (sum, r) => sum + r.departments.filter((d: any) => d.name != null).length,
    0
  );
  const withSchoolName = extractedRecords.filter((r) => r.schoolName != null).length;

  const yearStats: Record<string, any> = {};
  for (const rec of extractedRecords) {
    const y = String(rec.year);
    if (!yearStats[y]) {
      yearStats[y] = { total: 0, success: 0, partial: 0, departments: 0, mapped: 0, gt: 0, quota: 0, tsv: 0, ocr: 0 };
    }
    yearStats[y].total++;
    if (rec.extractionStatus === "success") yearStats[y].success++;
    if (rec.extractionStatus === "partial") yearStats[y].partial++;
    yearStats[y].departments += rec.departmentCount;
    yearStats[y].mapped += rec.departments.filter((d: any) => d.hasMapping).length;
    yearStats[y].gt += rec.departments.filter((d: any) => d.hasGroundTruth).length;
    yearStats[y].quota += rec.departments.filter((d: any) => d.quota != null).length;
    if (rec.dataSource === "tsv") yearStats[y].tsv++;
    if (rec.dataSource === "ocr_text") yearStats[y].ocr++;
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    version: "p8.5-extraction-v5",
    totalImages: extractedRecords.length,
    tsvUsed,
    ocrUsed,
    extractionSuccess: successCount,
    extractionPartial: partialCount,
    totalDepartments: totalDeptCount,
    mappedDepartments: mappedDeptCount,
    groundTruthDepartments: gtDeptCount,
    departmentsWithQuota: withQuota,
    departmentsWithName: withName,
    imagesWithSchoolName: withSchoolName,
    mappingCoverage: totalDeptCount > 0 ? ((mappedDeptCount / totalDeptCount) * 100).toFixed(1) + "%" : "0%",
    gtCoverage: totalDeptCount > 0 ? ((gtDeptCount / totalDeptCount) * 100).toFixed(1) + "%" : "0%",
    quotaCoverage: totalDeptCount > 0 ? ((withQuota / totalDeptCount) * 100).toFixed(1) + "%" : "0%",
    nameCoverage: totalDeptCount > 0 ? ((withName / totalDeptCount) * 100).toFixed(1) + "%" : "0%",
    schoolNameCoverage: ((withSchoolName / extractedRecords.length) * 100).toFixed(1) + "%",
    yearStats,
    records: extractedRecords,
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(OUT_DIR, `historical_extracted-${stamp}.json`);
  fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2));

  const csvLines = [
    "year,school_code,school_name,file_name,data_source,dept_code,dept_name,name_source,quota,gender,mapping_status,has_ground_truth",
  ];
  for (const rec of extractedRecords) {
    for (const dept of rec.departments) {
      csvLines.push(
        `${rec.year},${rec.schoolCode},"${rec.schoolName ?? ""}","${rec.fileName}",${rec.dataSource},${dept.code},"${dept.name ?? ""}",${dept.nameSource},${dept.quota ?? ""},${dept.gender ?? ""},${dept.mappingStatus},${dept.hasGroundTruth}`
      );
    }
  }
  const csvPath = path.join(OUT_DIR, `historical_extracted-${stamp}.csv`);
  fs.writeFileSync(csvPath, csvLines.join("\n"));

  console.log(`\n=== 欄位提取完成 (v5) ===`);
  console.log(`總圖片: ${summary.totalImages}`);
  console.log(`TSV: ${tsvUsed}, OCR 文本: ${ocrUsed}`);
  console.log(`提取成功: ${successCount}, 部分: ${partialCount}`);
  console.log(`總系所: ${totalDeptCount}`);
  console.log(`有學校名稱: ${withSchoolName} (${summary.schoolNameCoverage})`);
  console.log(`有 mapping 名稱: ${mappedDeptCount} (${summary.mappingCoverage})`);
  console.log(`有 GT: ${gtDeptCount} (${summary.gtCoverage})`);
  console.log(`有名額: ${withQuota} (${summary.quotaCoverage})`);
  console.log(`有名稱: ${withName} (${summary.nameCoverage})`);
  console.log(`\n年度統計:`);
  for (const [y, s] of Object.entries(yearStats)) {
    console.log(`  ${y}年: 圖片=${s.total}, 成功=${s.success}, 部分=${s.partial}, 系所=${s.departments}, 映射=${s.mapped}, GT=${s.gt}, 名額=${s.quota}, TSV=${s.tsv}`);
  }
  console.log(`輸出: ${jsonPath}`);
  console.log(`CSV: ${csvPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
