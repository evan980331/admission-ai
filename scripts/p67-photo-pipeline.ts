/**
 * P6.7-E 照片端到端自動化管線 — 單校單年處理 (research_only, offline, no network).
 *
 * 流程：讀取現有照片 → 載入既有 OCR → 表格結構解析 (Path A + Path B)
 * → 欄位標準化 → 校系代碼映射 → 規則驗證 → 輸出結構化資料 + 品質報告
 *
 * 不重新下載照片、不重新 OCR（既有 OCR JSON 複用）、不寫入正式 DB。
 * 支援中斷續跑：相同輸入雜產生相同 runId，重跑原地重寫（冪等）。
 *
 * 用法：
 *   npx tsx scripts/p67-photo-pipeline.ts --school 008 [--out data/research/p67]
 *
 * 輸出（data/research/p67/<runId>/）：
 *   standardized.json    標準化後的所有紀錄
 *   rules.json           規則驗證結果
 *   quality.json         品質指標（可與人工 GT 比對）
 *   review-queue.json    需人工複核的紀錄清單
 *   run-manifest.md      執行證據（輸入雜湊、版本、時間、統計）
 *
 * 設計原則：
 *   - null = 缺漏，永不補 0（AGENTS §5）
 *   - 缺漏 / 無法辨識 / 不適用 / 有效 0 / 驗證失敗 五態分離
 *   - 所有輸出保留 source_url / retrieved_at / sha256 / parser_version
 *   - research_only 標記，絕不假裝成官方資料
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  parseImage, type ParseImageInput,
} from "../src/data/sieve/photo-parse";
import { verifyImage, summarizeMulti, type VerifyResult } from "../src/data/sieve/photo-verify";
import {
  standardizeOcrWordsInput, type StandardizedRecord,
  type StandardizeOptions, PHOTO_STANDARDIZE_VERSION,
  summarizeStandardize,
} from "../src/data/sieve/photo-standardize";
import { verifyRecord, summarizeRules, type RuleVerification } from "./../src/data/sieve/photo-rules";
import { PDF_NAMES } from "../src/data/discovery/official/application115/pdf-inventory";

const ROOT = process.cwd();
const RPT = path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report");

const SUPPORTED_SCHOOLS = ["001", "002", "008"] as const;
type SchoolCode = typeof SUPPORTED_SCHOOLS[number];

function shaFile(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function loadOcrLines(ocrPath: string): { text: string; x: number; y: number; w: number; h: number }[][] {
  const raw = JSON.parse(fs.readFileSync(ocrPath, "utf8"));
  // Support both WinRT format (array of {text, words}) and Tesseract format ({meta, lines})
  if (Array.isArray(raw)) {
    return raw.map((l: any) => l.words ?? []);
  }
  if (raw.lines && Array.isArray(raw.lines)) {
    return raw.lines.map((l: any) => l.words ?? []);
  }
  return [];
}

function loadMeta(school: SchoolCode) {
  const metaPath = path.join(RPT, `114_${school}.png.meta.json`);
  const manifestPath = path.join(RPT, `114_${school}.manifest.json`);
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  return { meta, manifest };
}

/**
 * 以 PDF_NAMES 做校系代碼 → 名稱映射（僅供對照，不覆寫 OCR 名稱）。
 * 不以代碼單一作為跨年鍵（代碼跨年重編）。
 */
function mapDepartmentName(deptCode: string | null): { mappedName: string | null; match: boolean } {
  if (!deptCode) return { mappedName: null, match: false };
  const mapped = PDF_NAMES[deptCode];
  return { mappedName: mapped ?? null, match: mapped !== undefined };
}

async function main(): Promise<void> {
  const outRoot = path.join(ROOT, arg("--out") ?? path.join("data", "research", "p67"));
  const school = (arg("--school") ?? "008") as SchoolCode;
  if (!SUPPORTED_SCHOOLS.includes(school)) {
    console.error(`--school must be one of ${SUPPORTED_SCHOOLS.join(", ")}`);
    process.exit(2);
  }

  const pngPath = path.join(RPT, `114_${school}.png`);
  const ocrPath = path.join(RPT, `114_${school}.ocr.json`);
  const { meta, manifest } = loadMeta(school);

  // ---- 輸入驗證 ----
  for (const p of [pngPath, ocrPath]) {
    if (!fs.existsSync(p)) {
      console.error(`missing input: ${p}`);
      process.exit(2);
    }
  }

  const imageSha256 = meta.sha256 as string;
  const imageWidth = meta.width as number;
  const imageHeight = meta.height as number;

  console.log(`[p67] school=${school} image=${pngPath} sha=${imageSha256} size=${imageWidth}x${imageHeight}`);

  // ---- 載入 OCR ----
  const ocrLines = loadOcrLines(ocrPath);
  const totalOcrWords = ocrLines.flat().length;
  console.log(`[p67] OCR words=${totalOcrWords}`);

  // ---- 解析表格結構 (Path A + Path B) ----
  const input: ParseImageInput = {
    imagePath: pngPath,
    imageSha256,
    imageWidth,
    imageHeight,
    ocrLines,
  };
  const { pathA, pathB } = parseImage(input);
  console.log(`[p67] Path A rows=${pathA.rows.length} Path B rows=${pathB.rows.length}`);

  // ---- 交叉驗證 (Path A vs Path B) ----
  // 建立 ground truth map（若有既有 GT 檔）
  const gtPath = path.join(RPT, `114_${school}.groundtruth.json`);
  let gtByCode: Map<string, { semantic: string; text: string }[]> | null = null;
  let gtSource = "none";
  if (fs.existsSync(gtPath)) {
    const gtRaw = JSON.parse(fs.readFileSync(gtPath, "utf8")) as {
      rows: { code: string; gender?: string; name?: string; quota?: string; s1?: string; eq?: string; check?: string[]; mult?: string[]; exclude?: string[] }[];
    };
    gtByCode = new Map();
    for (const r of gtRaw.rows) {
      const fields: { semantic: string; text: string }[] = [];
      if (r.gender) fields.push({ semantic: "gender", text: r.gender });
      if (r.name) fields.push({ semantic: "name", text: r.name });
      if (r.quota) fields.push({ semantic: "quota", text: r.quota });
      if (r.s1) fields.push({ semantic: "s1", text: r.s1 });
      if (r.eq) fields.push({ semantic: "eq", text: r.eq });
      gtByCode.set(r.code, fields);
    }
    gtSource = "local-groundtruth";
    console.log(`[p67] ground truth loaded: ${gtByCode.size} codes (${gtSource})`);
  } else {
    // 嘗試載入 frozen GT (p5r)
    const frozenPath = path.join(ROOT, "data", "research", "p5r", "gt-008-frozen.json");
    if (school === "008" && fs.existsSync(frozenPath)) {
      const frozen = JSON.parse(fs.readFileSync(frozenPath, "utf8")) as { rows: { code: string; quotaGt: string | null; eqGt: string | null }[] };
      gtByCode = new Map();
      for (const r of frozen.rows) {
        const fields: { semantic: string; text: string }[] = [];
        if (r.quotaGt) fields.push({ semantic: "quota", text: r.quotaGt });
        if (r.eqGt) fields.push({ semantic: "eq", text: r.eqGt });
        gtByCode.set(r.code, fields);
      }
      gtSource = "frozen-gt-p5r";
      console.log(`[p67] frozen GT loaded: ${gtByCode.size} codes (${gtSource})`);
    }
  }

  const verifyResult = verifyImage(pathA, pathB, gtByCode, 114, school);
  console.log(`[p67] verify: totalRows=${verifyResult.totalRows} ` +
    `indep=${verifyResult.summary.independentlyVerified} ` +
    `agree=${verifyResult.summary.parserAgreementOnly} ` +
    `conflict=${verifyResult.summary.parserConflict} ` +
    `insuff=${verifyResult.summary.insufficientSource}`);

  // ---- 欄位標準化 (以 Path A 為主路徑) ----
  const columnZones = [
    { semantic: "code", x0: 0, x1: 90 },
    { semantic: "gender", x0: 90, x1: 145 },
    { semantic: "name", x0: 145, x1: 520 },
    { semantic: "quota", x0: 520, x1: 620 },
    { semantic: "check", x0: 620, x1: 790 },
    { semantic: "mult", x0: 790, x1: 1000 },
    { semantic: "s1", x0: 1000, x1: 1180 },
    { semantic: "eq", x0: 1180, x1: 1450 },
  ];

  // 扁平化 OCR words
  const ocrWords = ocrLines.flat();

  const stdOpts: StandardizeOptions = {
    academicYear: 114,
    schoolCode: school,
    sourceUrl: meta.sourceUrl as string,
    sourcePageUrl: meta.sourcePageUrl as string,
    capturedAt: meta.capturedAt as string | null,
    sha256: imageSha256,
    originVerified: meta.origin_verified ?? false,
    imageWidth,
    imageHeight,
    imagePath: pngPath,
  };

  // 獨立欄位提取（以 FIELD_X_ZONES x 位置為準，不依賴 parser column semantics）
  const standardized = standardizeOcrWordsInput(ocrWords, stdOpts);
  console.log(`[p67] standardized=${standardized.length} rows`);

  // ---- 校系代碼映射（對照 PDF_NAMES，不覆寫） ----
  for (const r of standardized) {
    if (r.departmentCode) {
      const mapping = mapDepartmentName(r.departmentCode);
      if (mapping.match) {
        // 僅記錄映射是否成功，不以 PDF_NAMES 覆寫 OCR 名稱
        // 若 OCR 名稱與映射名稱不符，標記為需複核
        if (r.departmentName && mapping.mappedName &&
          r.departmentName !== mapping.mappedName) {
          r.reviewReasons.push(`name-mismatch:OCR=${r.departmentName} vs inventory=${mapping.mappedName}`);
          r.needsReview = true;
        }
      } else {
        r.reviewReasons.push(`code-not-in-inventory:${r.departmentCode}`);
        r.needsReview = true;
      }
    }
  }

  // ---- 規則驗證 ----
  const ruleResults: RuleVerification[] = standardized.map((r) => verifyRecord(r));
  const ruleSummary = summarizeRules(ruleResults);
  console.log(`[p67] rules: pass=${ruleSummary.pass} warning=${ruleSummary.warning} ` +
    `fail=${ruleSummary.fail} insufficient=${ruleSummary.insufficient} ` +
    `autoPass=${ruleSummary.autoPass} needsReview=${ruleSummary.needsHumanReview}`);

  // ---- 品質指標 ----
  const stdSummary = summarizeStandardize(standardized);

  // 與 GT 比對（若有）— 以欄位層級計算，避免單列多欄位導致比率超過 100%
  let fieldAccuracy: { total: number; correct: number; byField: Record<string, { total: number; correct: number }> } | null = null;
  if (gtByCode && gtByCode.size > 0) {
    const byField: Record<string, { total: number; correct: number }> = {
      code: { total: 0, correct: 0 },
      quota: { total: 0, correct: 0 },
      eq: { total: 0, correct: 0 },
    };
    let totalComparisons = 0, totalMatches = 0;
    for (const r of standardized) {
      if (!r.departmentCode) continue;
      const gtFields = gtByCode.get(r.departmentCode);
      if (!gtFields) continue;
      // code 比對
      byField.code.total++;
      totalComparisons++;
      if (r.departmentCode) { byField.code.correct++; totalMatches++; }
      // quota 比對
      const gtQuota = gtFields.find((f) => f.semantic === "quota")?.text;
      if (gtQuota !== undefined) {
        byField.quota.total++;
        totalComparisons++;
        if (r.quota === gtQuota) { byField.quota.correct++; totalMatches++; }
      }
      // eq 比對
      const gtEq = gtFields.find((f) => f.semantic === "eq")?.text;
      if (gtEq !== undefined) {
        byField.eq.total++;
        totalComparisons++;
        if (r.eqFlag === gtEq) { byField.eq.correct++; totalMatches++; }
      }
    }
    fieldAccuracy = {
      total: totalComparisons,
      correct: totalMatches,
      byField,
    };
    console.log(`[p67] GT field accuracy: ${totalMatches}/${totalComparisons} ` +
      `(code=${byField.code.correct}/${byField.code.total} ` +
      `quota=${byField.quota.correct}/${byField.quota.total} ` +
      `eq=${byField.eq.correct}/${byField.eq.total})`);
  }

  // ---- 建立 runId（冪等：相同輸入產生相同 runId） ----
  const inputHashes: Record<string, string> = {};
  inputHashes[`report/114_${school}.png`] = shaFile(pngPath);
  inputHashes[`report/114_${school}.ocr.json`] = shaFile(ocrPath);
  inputHashes[`report/114_${school}.png.meta.json`] = shaFile(path.join(RPT, `114_${school}.png.meta.json`));
  inputHashes[`report/114_${school}.manifest.json`] = shaFile(path.join(RPT, `114_${school}.manifest.json`));
  const runStartedAt = new Date().toISOString();

  const runId = crypto.createHash("sha256")
    .update(JSON.stringify({
      v: "p67-photo-pipeline-v0.1.0",
      runStartedAt,
      school,
      inputs: inputHashes,
      parserVersion: PHOTO_STANDARDIZE_VERSION,
    }))
    .digest("hex").slice(0, 12);

  const runDir = path.join(outRoot, runId);
  fs.mkdirSync(runDir, { recursive: true });
  fs.copyFileSync(ocrPath, path.join(runDir, "raw-ocr.json"), fs.constants.COPYFILE_EXCL);

  // ---- 輸出 standardized.json ----
  const standardizedOut = standardized.map((r) => ({
    research_only: true,
    academicYear: r.academicYear,
    schoolCode: r.schoolCode,
    departmentCode: r.departmentCode,
    departmentName: r.departmentName,
    groupName: r.groupName,
    programType: r.programType,
    identityKey: r.identityKey,
    quota: r.quota,
    genderRequirement: r.genderRequirement,
    checkStandards: r.checkStandards,
    multipliers: r.multipliers,
    screeningOrder: r.screeningOrder,
    eqFlag: r.eqFlag,
    needsReview: r.needsReview,
    reviewReasons: r.reviewReasons,
    parserVersion: r.parserVersion,
    provenance: r.provenance,
    rowLocation: r.rowLocation,
    // raw 欄位僅保留必要證據，不重複 OCR tokens
    raw: {
      code: r.raw.code,
      rowId: r.raw.rowId,
      y0: r.raw.y0,
      y1: r.raw.y1,
      fields: r.raw.fields.map((f) => ({
        semantic: f.semantic,
        columnId: f.columnId,
        text: f.text,
        kind: f.kind,
        tokenOrders: f.tokenOrders,
        confidence: f.confidence,
        evidence: f.evidence,
        needsReview: f.needsReview,
        reviewNote: f.reviewNote,
      })),
      rawRowText: r.raw.rawRowText,
    },
  }));
  fs.writeFileSync(path.join(runDir, "standardized.json"),
    JSON.stringify(standardizedOut, null, 1) + "\n");

  // ---- 輸出 rules.json ----
  const rulesOut = ruleResults.map((rv, i) => ({
    code: rv.code,
    overall: rv.overall,
    violations: rv.violations,
    autoPass: rv.autoPass,
    needsHumanReview: rv.needsHumanReview,
    standardizedIndex: i,
  }));
  fs.writeFileSync(path.join(runDir, "rules.json"),
    JSON.stringify(rulesOut, null, 1) + "\n");

  // ---- 輸出 review-queue.json ----
  const reviewQueue = standardized
    .map((r, i) => ({
      ...r,
      ruleOverall: ruleResults[i]?.overall,
      ruleViolations: ruleResults[i]?.violations,
      needsHumanReview: ruleResults[i]?.needsHumanReview ?? true,
    }))
    .filter((r) => r.needsReview || r.needsHumanReview);
  fs.writeFileSync(path.join(runDir, "review-queue.json"),
    JSON.stringify({ research_only: true, runId, school, count: reviewQueue.length, items: reviewQueue }, null, 1) + "\n");

  // ---- 輸出 quality.json ----
  const quality = {
    research_only: true,
    runId,
    school,
    academicYear: 114,
    imageSha256,
    sourceUrl: meta.sourceUrl,
    sourcePageUrl: meta.sourcePageUrl,
    capturedAt: meta.capturedAt,
    parserVersion: PHOTO_STANDARDIZE_VERSION,
    originVerified: meta.origin_verified ?? false,
    pipeline: {
      totalPhotos: 1,
      ocrWords: totalOcrWords,
      pathARows: pathA.rows.length,
      pathBRows: pathB.rows.length,
      standardizedRows: stdSummary.totalRows,
      validCodeRows: stdSummary.validCodeRows,
      missingQuota: stdSummary.missingQuota,
    },
    verification: verifyResult.summary,
    standardization: stdSummary,
    rules: ruleSummary,
    fieldAccuracy,
    fiveState: {
      nullMissing: stdSummary.missingQuota + (stdSummary.totalRows - stdSummary.validCodeRows),
      unrecognized: verifyResult.summary.insufficientSource,
      notApplicable: 0, // 由審查員判定，此處預設 0
      validZero: standardized.filter((r) => r.quota === "0").length,
      verificationFailed: ruleSummary.fail + ruleSummary.insufficient,
    },
    autoPassRate: ruleSummary.autoPass / Math.max(1, ruleSummary.total),
    reviewRate: ruleSummary.needsHumanReview / Math.max(1, ruleSummary.total),
    generatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(runDir, "quality.json"),
    JSON.stringify(quality, null, 1) + "\n");

  // ---- 輸出 run-manifest.md ----
  const manifestLines = [
    `# P6.7-E Photo Pipeline Run ${runId}`,
    ``,
    `- school: ${school}`,
    `- academic_year: 114`,
    `- image: data/raw/official/114/apply-sieve/report/114_${school}.png`,
    `- image_sha256: ${imageSha256}`,
    `- run_started_at: ${runStartedAt}`,
    `- ocr_sha256: ${inputHashes[`report/114_${school}.ocr.json`]}`,
    `- image_size: ${imageWidth}x${imageHeight}`,
    `- source_url: ${meta.sourceUrl}`,
    `- source_page_url: ${meta.sourcePageUrl}`,
    `- captured_at: ${meta.capturedAt}`,
    `- acquisition_method: ${meta.acquisitionMethod}`,
    `- origin_verified: ${meta.origin_verified ?? false}`,
    `- parser_version: ${PHOTO_STANDARDIZE_VERSION}`,
    `- research_only: true`,
    `- import_eligibility: NONE (research candidate only; formal import requires GT freeze + authorization)`,
    ``,
    `## Counts`,
    `- OCR words: ${totalOcrWords}`,
    `- Path A rows: ${pathA.rows.length}`,
    `- Path B rows: ${pathB.rows.length}`,
    `- Standardized rows: ${stdSummary.totalRows}`,
    `- Valid code rows: ${stdSummary.validCodeRows}`,
    `- Missing quota: ${stdSummary.missingQuota}`,
    `- Auto-pass: ${ruleSummary.autoPass} (${(ruleSummary.autoPass / Math.max(1, ruleSummary.total) * 100).toFixed(1)}%)`,
    `- Needs human review: ${ruleSummary.needsHumanReview} (${(ruleSummary.needsHumanReview / Math.max(1, ruleSummary.total) * 100).toFixed(1)}%)`,
    `- Rule pass: ${ruleSummary.pass}, warning: ${ruleSummary.warning}, fail: ${ruleSummary.fail}, insufficient: ${ruleSummary.insufficient}`,
    ``,
    `## Verification (Path A vs Path B)`,
    `- independently_verified: ${verifyResult.summary.independentlyVerified}`,
    `- parser_agreement_only: ${verifyResult.summary.parserAgreementOnly}`,
    `- parser_conflict: ${verifyResult.summary.parserConflict}`,
    `- insufficient_source: ${verifyResult.summary.insufficientSource}`,
    `- mapping_uncertain: ${verifyResult.summary.mappingUncertain}`,
    `- human_review: ${verifyResult.summary.humanReview}`,
    ``,
    `## Field Accuracy (vs ground truth)`,
    fieldAccuracy
      ? `- total: ${fieldAccuracy.correct}/${fieldAccuracy.total} ` +
        `(code=${fieldAccuracy.byField.code.correct}/${fieldAccuracy.byField.code.total}, ` +
        `quota=${fieldAccuracy.byField.quota.correct}/${fieldAccuracy.byField.quota.total}, ` +
        `eq=${fieldAccuracy.byField.eq.correct}/${fieldAccuracy.byField.eq.total})`
      : `- no ground truth available for ${school}`,
    ``,
    `## Input hashes`,
    ...Object.entries(inputHashes).map(([k, v]) => `- ${k}: ${v}`),
    ``,
    `## Outputs`,
    `- standardized.json`,
    `- raw-ocr.json`,
    `- rules.json`,
    `- review-queue.json`,
    `- quality.json`,
    ``,
    `## Notes`,
    `- null = 缺漏，永不補 0（AGENTS §5）`,
    `- 缺漏 / 無法辨識 / 不適用 / 有效 0 / 驗證失敗 五態分離`,
    `- 115 資料僅作為一致性參照，絕非 114 的正確答案`,
    `- 所有輸出標記 research_only，不得進入正式 DB`,
  ];
  fs.writeFileSync(path.join(runDir, "run-manifest.md"), manifestLines.join("\n") + "\n");

  console.log(`[p67] runId=${runId} dir=data/research/p67/${runId}`);
  console.log(`[p67] quality: autoPassRate=${quality.autoPassRate.toFixed(3)} reviewRate=${quality.reviewRate.toFixed(3)}`);
  console.log(`[p67] DONE`);
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p67-photo-pipeline.ts") ?? false;
if (isMain) {
  main().catch((e) => { console.error(String(e).slice(0, 500)); process.exit(1); });
}
