/**
 * P6.8-B3 University TW 招生資料查證 (research_only, uses web fetch).
 *
 * 從 University TW (university-tw.ldkrsi.men) 取得 114 年各校系的
 * 招生名額、學測檢定標準、篩選倍率、篩選結果（超額篩選）等資料，
 * 用於修正 OCR 錯誤。
 *
 * University TW URL 格式：
 *   https://university-tw.ldkrsi.men/caac/{schoolCode}/{deptCode}
 *
 * 輸出：
 *   data/research/p68-verify/university-tw-results.jsonl
 *   data/research/p68-verify/university-tw-corrections.json
 *
 * 用法：
 *   npx tsx scripts/p68-verify-university-tw.ts [--schools 001,002,008] [--limit N]
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "data", "research", "p68-verify");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function flag(name: string): boolean {
  return process.argv.includes(name);
}

function readJson(p: string): any | null {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; }
}

interface UtwResult {
  schoolCode: string;
  deptCode: string;
  year: number;
  quota: string | null;
  quotaLastYear: string | null;
  checkStandards: string[];
  multipliers: string[];
  screeningResult: string | null;
  sourceUrl: string;
  fetchedAt: string;
  research_only: true;
}

/** 從 University TW 頁面提取招生資料。 */
function parseUtwPage(html: string, schoolCode: string, deptCode: string): UtwResult | null {
  const result: UtwResult = {
    schoolCode, deptCode, year: 114,
    quota: null, quotaLastYear: null,
    checkStandards: [], multipliers: [],
    screeningResult: null,
    sourceUrl: `https://university-tw.ldkrsi.men/caac/${schoolCode}/${deptCode}`,
    fetchedAt: new Date().toISOString(),
    research_only: true,
  };

  // 招生名額：「招收人數 XX人 (去年：YY人)」
  const quotaMatch = html.match(/招收人數\s*(\d+)\s*人\s*\(去年：\s*(\d+)\s*人\)/);
  if (quotaMatch) {
    result.quota = quotaMatch[1];
    result.quotaLastYear = quotaMatch[2];
  } else {
    const quotaMatch2 = html.match(/招收人數\s*(\d+)\s*人/);
    if (quotaMatch2) result.quota = quotaMatch2[1];
  }

  // 114 年檢定標準：「114年----底標--------」
  // 格式：114年 [國文] [英文] [數A] [數B] [社會] [自然] [英聽]
  const checkMatch = html.match(/114年\s*([\s\S]*?)篩選倍率/);
  if (checkMatch) {
    const checkText = checkMatch[1].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    // 提取 7 個檢定標準值
    const checkTokens = checkText.match(/(頂標|前標|均標|後標|底標|--)/g);
    if (checkTokens) result.checkStandards = checkTokens;
  }

  // 114 年篩選倍率：「114年----3--------」
  const multMatch = html.match(/114年\s*([\s\S]*?)114年篩選結果/);
  if (multMatch) {
    const multText = multMatch[1].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    // 提取數字和 --
    const multTokens = multText.match(/(\d+\.?\d*|--)/g);
    if (multTokens) result.multipliers = multTokens;
  }

  // 114 年篩選結果：「114年篩選結果 篩選一 篩選二 篩選三 超額篩選 ...」
  const screeningMatch = html.match(/114年篩選結果([\s\S]*?)有詳細申請資訊/);
  if (screeningMatch) {
    const screenText = screeningMatch[1].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    result.screeningResult = screenText;
  }

  return result;
}

/** 提取 eq 旗標（超額篩選）從篩選結果文字。 */
function extractEqFromScreeningResult(screeningResult: string | null): string | null {
  if (!screeningResult) return null;
  if (/超額篩選/i.test(screeningResult)) return "*";
  if (/無超額/i.test(screeningResult)) return "--";
  return null;
}

async function fetchUtwPage(schoolCode: string, deptCode: string): Promise<string | null> {
  const url = `https://university-tw.ldkrsi.men/caac/${schoolCode}/${deptCode}`;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return await response.text();
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  const schoolsArg = arg("--schools") ?? "001,002,008";
  const schools = schoolsArg.split(",").map((s) => s.trim());
  const limit = Number(arg("--limit") ?? "0");
  const outDir = OUT;
  fs.mkdirSync(outDir, { recursive: true });

  // 讀取 p67 standardized 資料以取得需要查證的校系代碼
  const p67Root = path.join(ROOT, "data", "research", "p67");
  const allCodes = new Set<string>();
  const codeToSchool = new Map<string, string>();

  for (const d of fs.readdirSync(p67Root)) {
    const p = path.join(p67Root, d);
    if (!fs.statSync(p).isDirectory()) continue;
    const stdPath = path.join(p, "standardized.json");
    if (!fs.existsSync(stdPath)) continue;
    const std = JSON.parse(fs.readFileSync(stdPath, "utf8"));
    for (const r of std) {
      if (r.departmentCode) {
        allCodes.add(r.departmentCode);
        codeToSchool.set(r.departmentCode, r.schoolCode);
      }
    }
  }

  // 篩選指定學校的代碼
  const targetCodes = [...allCodes].filter((c) => schools.includes(c.slice(0, 3)));
  const codesToProcess = limit > 0 ? targetCodes.slice(0, limit) : targetCodes;

  console.log(`[p68-verify-utw] 目標學校：${schools.join(", ")}`);
  console.log(`[p68-verify-utw] 待查證代碼：${codesToProcess.length} 筆`);

  const results: UtwResult[] = [];
  const corrections: Array<{
    year: number; schoolCode: string; departmentCode: string;
    field: string; ocrValue: string | null; verifiedValue: string | null;
    sourceUrl: string; confidence: string; reason: string;
  }> = [];

  // 載入現有 standardized 資料以取得 OCR 值
  const ocrData = new Map<string, any>();
  for (const d of fs.readdirSync(p67Root)) {
    const p = path.join(p67Root, d);
    if (!fs.statSync(p).isDirectory()) continue;
    const stdPath = path.join(p, "standardized.json");
    if (!fs.existsSync(stdPath)) continue;
    const std = JSON.parse(fs.readFileSync(stdPath, "utf8"));
    for (const r of std) {
      if (r.departmentCode) ocrData.set(r.departmentCode, r);
    }
  }

  for (let i = 0; i < codesToProcess.length; i++) {
    const code = codesToProcess[i];
    const schoolCode = code.slice(0, 3);
    const ocrRecord = ocrData.get(code);

    console.log(`[${i + 1}/${codesToProcess.length}] 查證 ${code} (${schoolCode})...`);

    const html = await fetchUtwPage(schoolCode, code);
    if (!html) {
      console.log(`  ⚠ 無法存取 University TW 頁面`);
      continue;
    }

    const result = parseUtwPage(html, schoolCode, code);
    if (!result) {
      console.log(`  ⚠ 解析失敗`);
      continue;
    }

    // 提取 eq 旗標
    const eqVerified = extractEqFromScreeningResult(result.screeningResult);
    if (eqVerified) result.screeningResult = eqVerified;

    results.push(result);

    // 比對 OCR 值與查證值
    if (ocrRecord) {
      // quota 比對
      if (result.quota && ocrRecord.quota !== result.quota) {
        corrections.push({
          year: 114, schoolCode, departmentCode: code,
          field: "quota", ocrValue: ocrRecord.quota,
          verifiedValue: result.quota, sourceUrl: result.sourceUrl,
          confidence: "high",
          reason: `OCR 名額 ${ocrRecord.quota ?? "null"} → University TW 查證 ${result.quota}`,
        });
        console.log(`  quota: OCR=${ocrRecord.quota ?? "null"} → UTW=${result.quota} (修正)`);
      }
      // eq 比對
      if (result.screeningResult && ocrRecord.eqFlag !== result.screeningResult) {
        corrections.push({
          year: 114, schoolCode, departmentCode: code,
          field: "eq", ocrValue: ocrRecord.eqFlag,
          verifiedValue: result.screeningResult, sourceUrl: result.sourceUrl,
          confidence: "high",
          reason: `OCR eq ${ocrRecord.eqFlag ?? "null"} → University TW 查證 ${result.screeningResult}`,
        });
        console.log(`  eq: OCR=${ocrRecord.eqFlag ?? "null"} → UTW=${result.screeningResult} (修正)`);
      }
    }

    // 避免對伺服器造成壓力
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  // 輸出結果
  const resultsPath = path.join(outDir, "university-tw-results.jsonl");
  const logStream = fs.createWriteStream(resultsPath, { flags: "a" });
  for (const r of results) {
    logStream.write(JSON.stringify(r) + "\n");
  }
  logStream.end();

  const correctionsPath = path.join(outDir, "university-tw-corrections.json");
  fs.writeFileSync(correctionsPath, JSON.stringify({
    research_only: true,
    generatedAt: new Date().toISOString(),
    totalCorrections: corrections.length,
    corrections,
  }, null, 2) + "\n");

  // 統計
  const quotaMatches = results.filter((r) => r.quota).length;
  const eqMatches = results.filter((r) => r.screeningResult).length;
  const quotaCorrections = corrections.filter((c) => c.field === "quota").length;
  const eqCorrections = corrections.filter((c) => c.field === "eq").length;

  console.log(`\n========================================`);
  console.log(`P6.8-B3 University TW 查證完成`);
  console.log(`處理：${codesToProcess.length}，成功：${results.length}`);
  console.log(`名額查證成功：${quotaMatches}，eq 查證成功：${eqMatches}`);
  console.log(`名額修正：${quotaCorrections}，eq 修正：${eqCorrections}`);
  console.log(`結果：${resultsPath}`);
  console.log(`修正：${correctionsPath}`);
  console.log(`========================================`);
}

main().catch((e) => {
  console.error(String(e).slice(0, 500));
  process.exit(1);
});
