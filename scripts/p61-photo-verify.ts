/**
 * P6.1 一階照片解析品質驗證 CLI (research_only, 讀取本地檔案，不寫 DB)
 *
 * 讀取 data/raw/official/114/apply-sieve/report/ 下的 114_{001,002,008}.ocr.json，
 * 跑雙路徑解析 (Path A 行頻帶，Path B 欄位優先)，交叉驗證並分級。
 *
 * 輸出：
 *   data/research/p61/photo-verify-<runId>.json   (機器可讀完整報告)
 *   data/research/p61/photo-verify-<runId>.md     (人類可讀摘要)
 *
 * 用法：
 *   npx tsx scripts/p61-photo-verify.ts [--out data/research/p61] [--school 001|002|008|all]
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { parseImage, type ParseImageInput } from "../src/data/sieve/photo-parse";
import { verifyImage, summarizeMulti, type VerifyResult } from "../src/data/sieve/photo-verify";

const ROOT = process.cwd();
const RPT_DIR = path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report");
const GT_PATH = path.join(ROOT, "tests", "fixtures", "sieve", "groundtruth-114-001.json");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function shaFile(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

function loadOcrLines(imagePath: string): { text: string; x: number; y: number; w: number; h: number }[][] {
  const raw = JSON.parse(fs.readFileSync(imagePath, "utf8")) as {
    text: string;
    words: { text: string; x: number; y: number; w: number; h: number }[];
  }[];
  // OCR JSON 是陣列 of line objects，每個有 text 與 words；直接回傳 words 陣列
  return raw.map((l) => l.words);
}

function loadGroundTruth(): Map<string, { semantic: string; text: string }[]> {
  const gt = JSON.parse(fs.readFileSync(GT_PATH, "utf8")) as {
    rows: { code: string; gender?: string; name?: string; quota?: string; s1?: string; eq?: string; check?: string[]; mult?: string[] }[];
  };
  const map = new Map<string, { semantic: string; text: string }[]>();
  for (const r of gt.rows) {
    const fields: { semantic: string; text: string }[] = [];
    if (r.gender) fields.push({ semantic: "gender", text: r.gender });
    if (r.name) fields.push({ semantic: "name", text: r.name });
    if (r.quota) fields.push({ semantic: "quota", text: r.quota });
    if (r.s1) fields.push({ semantic: "s1", text: r.s1 });
    if (r.eq) fields.push({ semantic: "eq", text: r.eq });
    map.set(r.code, fields);
  }
  return map;
}

async function main(): Promise<void> {
  const outRoot = path.join(ROOT, arg("--out") ?? path.join("data", "research", "p61"));
  const school = arg("--school") ?? "all";
  if (!["001", "002", "008", "all"].includes(school)) {
    console.error("--school must be one of 001, 002, 008, all");
    process.exit(2);
  }

  fs.mkdirSync(outRoot, { recursive: true });

  const gtMap = loadGroundTruth();

  const results: VerifyResult[] = [];
  const schools = school === "all" ? ["001", "002", "008"] : [school];

  for (const s of schools) {
    const imgPath = path.join(RPT_DIR, `114_${s}.png`);
    const ocrPath = path.join(RPT_DIR, `114_${s}.ocr.json`);
    const metaPath = path.join(RPT_DIR, `114_${s}.png.meta.json`);
    const manifestPath = path.join(RPT_DIR, `114_${s}.manifest.json`);

    if (!fs.existsSync(imgPath)) {
      console.warn(`skip ${s}: image not found at ${imgPath}`);
      continue;
    }
    if (!fs.existsSync(ocrPath)) {
      console.warn(`skip ${s}: OCR not found at ${ocrPath}`);
      continue;
    }

    const metaRaw = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, "utf8")) : {};
    const manifestRaw = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : {};

    const imageSha256 = shaFile(imgPath);
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
      academicYear?: number; schoolCode?: string; width?: number; height?: number;
    };

    const input: ParseImageInput = {
      imagePath: imgPath,
      imageSha256,
      imageWidth: meta.width ?? manifestRaw?.width ?? 0,
      imageHeight: meta.height ?? manifestRaw?.height ?? 0,
      ocrLines: loadOcrLines(ocrPath),
    };

    const { pathA, pathB } = parseImage(input);

    // 建立 GT map: code -> ParsedField[]
    const gtByCode = new Map<string, { semantic: string; text: string }[]>();
    for (const [code, fields] of gtMap) {
      gtByCode.set(code, fields);
    }

    const result = verifyImage(
      pathA,
      pathB,
      gtByCode,
      meta.academicYear ?? 114,
      meta.schoolCode ?? s,
    );
    results.push(result);
  }

  const summary = summarizeMulti(results);

  const runId = crypto.createHash("sha256").update(JSON.stringify(results) + Date.now().toString()).digest("hex").slice(0, 12);
  const now = new Date().toISOString();

  const jsonReport = {
    generatedAt: now,
    runId,
    researchOnly: true,
    scope: "114 sieve report photos (CAC apply_his_report)",
    parserPathA: "row-band→column→cell (sieve pipeline v0.1.0)",
    parserPathB: "column-first independent extraction (v0.1.0)",
    summary: summary.grandTotals,
    images: summary.images.map((r) => ({
      imagePath: r.imagePath,
      imageSha256: r.imageSha256,
      academicYear: r.academicYear,
      schoolCode: r.schoolCode,
      totalRows: r.totalRows,
      summary: r.summary,
      unmatchedGtCodes: r.unmatchedGtCodes,
      unmatchedParsedCodes: r.unmatchedParsedCodes,
    })),
  };

  const jsonPath = path.join(outRoot, `photo-verify-${runId}.json`);
  fs.writeFileSync(jsonPath, JSON.stringify(jsonReport, null, 2) + "\n");

  // Markdown summary
  const mdLines: string[] = [];
  mdLines.push("# P6.1 一階照片解析品質驗證報告");
  mdLines.push("");
  mdLines.push(`產生時間：${now}`);
  mdLines.push(`Run ID: ${runId}`);
  mdLines.push(`研究性質：research_only，不寫入正式資料庫，不宣稱準確率`);
  mdLines.push("");
  mdLines.push("## 解析路徑");
  mdLines.push("- Path A：行頻帶 → 欄位 → 儲存格 (既有 sieve pipeline)");
  mdLines.push("- Path B：欄位優先獨立提取 → y 接近度合併列");
  mdLines.push("");
  mdLines.push("## 欄位驗證分級定義");
  mdLines.push("- independently_verified：A 與 B 一致，且與 GT 一致");
  mdLines.push("- parser_agreement_only：A 與 B 一致，但無獨立 GT 對照");
  mdLines.push("- parser_conflict：A 與 B 不一致");
  mdLines.push("- insufficient_source：兩路徑皆無 token");
  mdLines.push("- mapping_uncertain：校系代碼/學年度/招生管道無法確認");
  mdLines.push("");
  mdLines.push("## 彙總");
  mdLines.push(`| 指標 | 數量 |`);
  mdLines.push(`|------|------|`);
  mdLines.push(`| 圖片數 | ${summary.totalImages} |`);
  mdLines.push(`| 總列數 | ${summary.totalRows} |`);
  mdLines.push(`| independently_verified | ${summary.grandTotals.independentlyVerified} |`);
  mdLines.push(`| parser_agreement_only | ${summary.grandTotals.parserAgreementOnly} |`);
  mdLines.push(`| parser_conflict | ${summary.grandTotals.parserConflict} |`);
  mdLines.push(`| insufficient_source | ${summary.grandTotals.insufficientSource} |`);
  mdLines.push(`| mapping_uncertain | ${summary.grandTotals.mappingUncertain} |`);
  mdLines.push(`| 需人工複核 | ${summary.grandTotals.humanReview} |`);
  mdLines.push("");
  mdLines.push("## 各圖片詳情");
  for (const img of summary.images) {
    mdLines.push(`### ${path.basename(img.imagePath)}`);
    mdLines.push(`- 學年度：${img.academicYear ?? "未知"}`);
    mdLines.push(`- 學校代碼：${img.schoolCode ?? "未知"}`);
    mdLines.push(`- SHA-256：${img.imageSha256}`);
    mdLines.push(`- 列數：${img.totalRows}`);
    mdLines.push(`| 欄位狀態 | 數量 |`);
    mdLines.push(`|------|------|`);
    mdLines.push(`| independently_verified | ${img.summary.independentlyVerified} |`);
    mdLines.push(`| parser_agreement_only | ${img.summary.parserAgreementOnly} |`);
    mdLines.push(`| parser_conflict | ${img.summary.parserConflict} |`);
    mdLines.push(`| insufficient_source | ${img.summary.insufficientSource} |`);
    mdLines.push(`| mapping_uncertain | ${summary.grandTotals.mappingUncertain} |`);
    mdLines.push("");
    if (img.unmatchedGtCodes.length > 0) {
      mdLines.push(`- GT 未配對 code：${img.unmatchedGtCodes.join(", ")}`);
    }
    if (img.unmatchedParsedCodes.length > 0) {
      mdLines.push(`- 解析獨有 code：${img.unmatchedParsedCodes.join(", ")}`);
    }
    mdLines.push("");
  }
  mdLines.push("## 限制");
  mdLines.push("- 114 年僅 001 有 human ground truth；002/008 僅能 A/B 互驗，無獨立真值");
  mdLines.push("- 111–113 年本地圖片為 0，無法執行此驗證");
  mdLines.push("- CJK 字元損傷 (顯示為 ?) 不視為解析錯誤，歸為 insufficient_source 或 parser_agreement_only");
  mdLines.push("- source 為 canvas-readback 重編碼，origin_verified=false，不視為正式證據");

  const mdPath = path.join(outRoot, `photo-verify-${runId}.md`);
  fs.writeFileSync(mdPath, mdLines.join("\n") + "\n");

  console.log(JSON.stringify({
    runId,
    totalImages: summary.totalImages,
    totalRows: summary.totalRows,
    grandTotals: summary.grandTotals,
    jsonPath,
    mdPath,
  }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });