/**
 * P8.5 第三階段：從 OCR 結果提取歷史招生欄位（重寫版）
 *
 * 處理三種 OCR 格式：
 * 1. 111 年現有 OCR：{ meta, lines: [{text, words[]}] }
 * 2. 114 年現有 OCR：[{text, words[]}, ...] (陣列直接)
 * 3. p85 新 OCR：{ attempts: [{source, text, confidence, words[]}] }
 *
 * 輸出標準化的歷史招生資料集。
 */

import fs from "node:fs";
import path from "node:path";

const MANIFEST_DIR = path.join(process.cwd(), "data", "research", "p85-manifest");
const OUT_DIR = path.join(process.cwd(), "data", "research", "p85-extracted");

const MAPPING_FILE = path.join(process.cwd(), "data", "research", "p80", "cross-year-mapping-p80.json");

function readJson<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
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
 * 從 OCR 數據中提取純文本（所有行連接）
 */
function extractOcrText(ocrData: any): { text: string; confidence: number; engine: string | null; hasWordData: boolean } {
  let text = "";
  let confidence = 0;
  let engine: string | null = null;
  let hasWordData = false;
  let totalConf = 0;
  let confCount = 0;

  // 格式 1: { meta, lines: [...] }
  if (ocrData.meta && Array.isArray(ocrData.lines)) {
    engine = ocrData.meta.engine ?? null;
    for (const line of ocrData.lines) {
      if (line.text) {
        text += line.text + "\n";
      }
      if (line.words && Array.isArray(line.words)) {
        hasWordData = true;
        for (const w of line.words) {
          if (w.confidence != null) {
            totalConf += w.confidence;
            confCount++;
          }
        }
      }
    }
    if (confCount > 0) confidence = totalConf / confCount;
    return { text, confidence, engine, hasWordData };
  }

  // 格式 2: [{text, words[]}, ...] (陣列直接)
  if (Array.isArray(ocrData)) {
    for (const item of ocrData) {
      if (item.text) {
        text += item.text + "\n";
      }
      if (item.words && Array.isArray(item.words)) {
        hasWordData = true;
      }
    }
    return { text, confidence: 0, engine: null, hasWordData };
  }

  // 格式 3: { attempts: [...] }
  if (ocrData.attempts && Array.isArray(ocrData.attempts)) {
    engine = ocrData.meta?.engine ?? null;
    let bestConf = -1;
    let bestText = "";
    for (const attempt of ocrData.attempts) {
      if (attempt.success && attempt.confidence > bestConf) {
        bestConf = attempt.confidence;
        bestText = attempt.text;
      }
    }
    text = bestText;
    confidence = bestConf >= 0 ? bestConf : 0;
    return { text, confidence, engine, hasWordData: false };
  }

  // 兜底
  if (typeof ocrData.text === "string") {
    text = ocrData.text;
    confidence = ocrData.confidence || 0;
  }

  return { text, confidence, engine, hasWordData };
}

/**
 * 正規化 OCR 文字：移除 CJK 字符之間的多餘空格
 */
function normalizeOcrText(text: string): string {
  let result = text
    // 移除兩個 CJK 字符之間的空格
    .replace(/([\u4e00-\u9fff])\s+([\u4e00-\u9fff])/g, "$1$2")
    // 移除 CJK 與英文/數字/符號之間的空格
    .replace(/([\u4e00-\u9fff])\s+([A-Za-z0-9\[\]{}()\[\]|:+*/=.,\-–—])/g, "$1$2")
    .replace(/([A-Za-z0-9\[\]{}()\[\]|:+*/=.,\-–—])\s+([\u4e00-\u9fff])/g, "$1$2")
    // 移除連續空格
    .replace(/\s{2,}/g, " ")
    // 分行處理
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .join("\n");

  return result;
}

/**
 * 提取學校名稱
 */
function extractSchoolName(text: string): string | null {
  const lines = text.split("\n");
  for (const line of lines) {
    const normalized = line.replace(/\s+/g, "");
    const match = normalized.match(/^校名[:：](.+)$/);
    if (match) {
      return match[1].trim();
    }
    // 也嘗試沒有冒號的情況
    const match2 = normalized.match(/^校名(.+)$/);
    if (match2 && match2[1].trim().length > 0) {
      return match2[1].trim();
    }
  }
  return null;
}

/**
 * 提取系所行 - 處理 OCR 文本中的部門記錄
 * 格式範例：
 * [001012 | 無 中國文學系 | 23 | 前標 | 均標 | ...
 * [上 001012 | 無 中國文學系 | 23 ...
 */
function extractDepartmentRows(text: string): Array<any> {
  const rows: any[] = [];
  const lines = text.split("\n");

  for (const line of lines) {
    // 嘗試匹配 6 碼部門代碼模式
    // 模式：[可選的"上 "]6碼代碼 | 性別 | 名稱 | ...
    const codeMatch = line.match(/\[(?:上\s+)?(\d{6})\s*\|/);
    if (!codeMatch) continue;

    const code = codeMatch[1];
    const afterCode = line.substring(codeMatch.index + codeMatch[0].length);

    // 提取性別（無、男、女）
    let gender: string | null = null;
    let rest = afterCode;
    const genderMatch = afterCode.match(/^\s*(無|男|女)\b/);
    if (genderMatch) {
      gender = genderMatch[1];
      rest = afterCode.substring(genderMatch[0].length);
    }

    // 提取名稱（到下一個 | 為止）
    let name: string | null = null;
    let quota: number | null = null;
    let afterName = rest;

    const pipeMatch = rest.match(/^\s*([^|]*?)\s*\|/);
    if (pipeMatch) {
      name = pipeMatch[1].trim().replace(/[\[\]]/g, "").trim();
      afterName = rest.substring(pipeMatch[0].length);
    } else {
      // 沒有後續的 |，可能名稱後面直接是數字
      name = rest.trim().replace(/[\[\]]/g, "").trim();
      afterName = "";
    }

    // 嘗試從名稱中提取配額（名稱後面緊跟數字）
    // 例如：醫學系51 或 資工系 57
    const quotaFromName = name?.match(/(\d{1,3})\s*$/);
    if (quotaFromName && !name!.endsWith("系") && !name!.endsWith("學")) {
      quota = parseInt(quotaFromName[1], 10);
      name = name!.substring(0, name!.length - quotaFromName[1].length).trim();
    }

    // 從 afterName 中提取配額
    if (!quota) {
      const quotaMatch = afterName.match(/^\s*(\d{1,3})\s*\|/);
      if (quotaMatch) {
        quota = parseInt(quotaMatch[1], 10);
        afterName = afterName.substring(quotaMatch[0].length);
      }
    }

    // 提取檢定標準 (check) - 模式：前標/頂標/均標/-- 分隔
    const checkPattern = /((?:前標|頂標|均標|--)\s*\|)+/;
    const checkMatch = afterName.match(checkPattern);
    let check: string[] = [];
    let afterCheck = afterName;
    if (checkMatch) {
      const checkStr = checkMatch[0];
      check = checkStr.split("|").map((s) => s.trim()).filter((s) => s.length > 0);
      afterCheck = afterName.substring(checkMatch[0].length);
    }

    // 提取倍率 (mult) - 數字模式
    const multPattern = /((?:\d+(?:\.\d+)?)\s*\|)+/;
    const multMatch = afterCheck.match(multPattern);
    let mult: string[] = [];
    let afterMult = afterCheck;
    if (multMatch) {
      const multStr = multMatch[0];
      mult = multStr.split("|").map((s) => s.trim()).filter((s) => s.length > 0);
      afterMult = afterCheck.substring(multMatch[0].length);
    }

    // 提取 s1（第一階段篩選科目）
    // 模式：科目名稱+數字，例如 社會13, 英文15, (英文+自然)26
    let s1: string | null = null;
    const s1Match = afterMult.match(/\(?[^\)\d]*\)?\d{1,2}/);
    if (s1Match) {
      s1 = s1Match[0].trim();
    }

    // 提取 eq（超篩結果）
    let eq: string | null = null;
    const eqMatch = afterMult.match(/\*|--/);
    if (eqMatch) {
      eq = eqMatch[0];
    }

    rows.push({
      rawLine: line,
      code,
      gender,
      name,
      quota,
      check,
      mult,
      s1,
      eq,
    });
  }

  return rows;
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

  for (const record of records) {
    const { year, schoolCode, fileName, sha256, needsOcr, hasOcrJson, ocrJsonPath, meta, manifest: recManifest } = record;

    // 找到 OCR 結果文件
    let ocrData: any = null;
    let ocrSource = "none";

    // 優先從 p85-ocr 結果目錄讀取（新生成的）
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
    } else if (hasOcrJson && ocrJsonPath && fs.existsSync(ocrJsonPath)) {
      // 現有的 OCR 結果（在 raw 目錄中）
      ocrData = readJson(ocrJsonPath);
      ocrSource = "existing";
    }

    if (!ocrData) {
      extractedRecords.push({
        year,
        schoolCode,
        fileName,
        sha256,
        ocrSource: "missing",
        extractionStatus: "no_ocr",
        schoolName: null,
        departments: [],
        issues: ["no_ocr_result"],
      });
      continue;
    }

    // 提取 OCR 文本
    const ocrResult = extractOcrText(ocrData);
    const normalizedText = normalizeOcrText(ocrResult.text);

    // 提取學校名稱
    const schoolName = extractSchoolName(normalizedText);

    // 提取系所行
    const departments = extractDepartmentRows(normalizedText);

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
      }
    }

    const hasDept = departments.length > 0;
    extractedRecords.push({
      year,
      schoolCode,
      schoolName,
      fileName,
      sha256,
      ocrSource,
      ocrConfidence: ocrResult.confidence,
      ocrEngine: ocrResult.engine,
      hasWordData: ocrResult.hasWordData,
      extractionStatus: hasDept ? "success" : "partial",
      rawTextLength: ocrResult.text.length,
      normalizedTextLength: normalizedText.length,
      departments,
      departmentCount: departments.length,
      issues: hasDept ? [] : ["no_departments_extracted"],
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
      yearStats[y] = { total: 0, success: 0, partial: 0, departments: 0, mapped: 0 };
    }
    yearStats[y].total++;
    if (rec.extractionStatus === "success") yearStats[y].success++;
    if (rec.extractionStatus === "partial") yearStats[y].partial++;
    yearStats[y].departments += rec.departmentCount;
    yearStats[y].mapped += rec.departments.filter((d: any) => d.mappingStatus === "confirmed").length;
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    version: "p8.5-extraction-v2",
    totalImages: extractedRecords.length,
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
    "year,school_code,school_name,file_name,dept_code,dept_name,quota,gender,s1,eq,mapping_status,name_match,ocr_confidence",
  ];
  for (const rec of extractedRecords) {
    for (const dept of rec.departments) {
      csvLines.push(
        `${rec.year},${rec.schoolCode},"${rec.schoolName ?? ""}","${rec.fileName}",${dept.code ?? ""},"${dept.name ?? ""}",${dept.quota ?? ""},${dept.gender ?? ""},"${dept.s1 ?? ""}",${dept.eq ?? ""},${dept.mappingStatus ?? ""},${dept.nameMatch ?? ""},${rec.ocrConfidence}`
      );
    }
  }
  const csvPath = path.join(OUT_DIR, `historical_extracted-${stamp}.csv`);
  fs.writeFileSync(csvPath, csvLines.join("\n"));

  console.log(`\n=== 欄位提取完成 ===`);
  console.log(`總圖片: ${summary.totalImages}`);
  console.log(`提取成功: ${successCount}`);
  console.log(`部分提取: ${partialCount}`);
  console.log(`提取失敗: ${failCount}`);
  console.log(`總系所數: ${totalDeptCount}`);
  console.log(`已對應系所: ${mappedDeptCount}`);
  console.log(`對應覆蓋率: ${summary.mappingCoverage}`);
  console.log(`\n年度統計:`);
  for (const [y, s] of Object.entries(yearStats)) {
    console.log(`  ${y}年: 圖片=${s.total}, 成功=${s.success}, 部分=${s.partial}, 系所=${s.departments}, 已對應=${s.mapped}`);
  }
  console.log(`輸出: ${jsonPath}`);
  console.log(`CSV: ${csvPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
