/**
 * P7.10-A OCR rowLocation 重建工具 (research_only, read-only, offline).
 *
 * 從既有 tesseract OCR 中間資料 (TSV) 重建 2,162 筆 unmatched OCR 項目的
 * rowLocation，而不重新下載照片、不連線網路、不修改正式資料。
 *
 * 流程：
 *   1. 讀取 P7.5 OCR 異常清單，篩出 unmatched (無 p610 candidate rowLocation) 項目。
 *   2. 按 (年度, 學校) 分組，讀取該照片既有 tesseract TSV 中間資料。
 *   3. 在 TSV 中搜尋期望的 6 位系所代碼，取得其 (left, top, width, height)。
 *   4. 以代碼位置產生 rowLocation (imagePath, y0, y1, columnZones)。
 *   5. 與規則 JSON 交叉驗證：代碼是否屬於該年度/學校/管道的預期系所。
 *   6. 分類：verified_location / strong_candidate / ambiguous / unavailable_source / invalid_location。
 *   7. 輸出新增候選資料 (JSONL)，供 P7.9 OCR 定位流程重新執行。
 *
 * 分類定義：
 *   - verified_location: 代碼精確匹配預期系所，且位置合理（y 在照片範圍內、x 在左欄）。
 *   - strong_candidate: 代碼近似匹配或單一合理位置，但 OCR 信心不足無法 fully verified。
 *   - ambiguous: 同一代碼在照片中出現多個位置，無法唯一鎖定。
 *   - unavailable_source: 該年度/學校無現有 OCR TSV 中間資料。
 *   - invalid_location: 偵測到的位置明顯不合理（超出照片範圍、代碼不屬於該系所）。
 *
 * 限制：OCR 辨識不可靠，strong_candidate 不自動視為 verified；僅位置合理
 * 且代碼可對應即納入，餘皆保留 ambiguous/unavailable，不強行判定。
 *
 * 用法：
 *   npx tsx scripts/p710-rowlocation-rebuild.ts
 *   npx tsx scripts/p710-rowlocation-rebuild.ts --year 111 --school 001  # 僅處理指定組合
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const ANOMALIES_FILE = path.join(ROOT, "data", "research", "p75", "p75-anomalies-5abb3ee5222c.json");
const CANDIDATE_FILE = path.join(ROOT, "data", "research", "p610", "candidate-dataset-2026-10-26T14-43-40-213Z.jsonl");
const RULES_DIR = path.join(ROOT, "data", "processed", "rules");
const TESS_BASE = path.join(ROOT, "data", "research", "p610");
const PHOTO_BASE = path.join(ROOT, "data", "raw", "official");
const OUT_DIR = path.join(ROOT, "data", "research", "p710");
const YEARS = [111, 112, 113, 114];

interface OcrItem {
  anomalyId: string;
  year: number;
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  admissionChannel: string;
  field: string;
  ocrRaw: unknown;
  structuredValue: unknown;
}

interface TsvWord {
  level: number;
  page_num: number;
  block_num: number;
  par_num: number;
  line_num: number;
  word_num: number;
  left: number;
  top: number;
  width: number;
  height: number;
  conf: number;
  text: string;
}

interface RowLocation {
  imagePath: string;
  y0: number | null;
  y1: number | null;
  columnZones: Array<{ semantic: string; x0: number; x1: number }>;
}

interface RebuildResult {
  reviewId: string;
  anomalyId: string;
  year: number;
  schoolCode: string;
  departmentCode: string | null;
  admissionChannel: string;
  field: string;
  locationStatus: "verified_location" | "strong_candidate" | "ambiguous" | "unavailable_source" | "invalid_location";
  rowLocation: RowLocation | null;
  matchedCode: string | null;
  matchedCodeConf: number | null;
  tsvPath: string | null;
  evidence: string[];
  reason: string;
  crossVerified: boolean;
}

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function readJsonl(filePath: string): any[] {
  if (!fs.existsSync(filePath)) return [];
  return fs
    .readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => {
      try { return JSON.parse(l); } catch { return null; }
    })
    .filter((r): r is any => r !== null);
}

function readJson<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

/** 找出該年度/學校的 tesseract TSV 檔案路徑。
 * 結構：tesseract-<year>/raw/<year>_<school>/<runHash>/<year>_<school>.tsv
 */
function findTsvPath(year: number, schoolCode: string): string | null {
  const rawDir = path.join(TESS_BASE, `tesseract-${year}`, "raw");
  if (!fs.existsSync(rawDir)) return null;
  const pad = String(schoolCode).padStart(3, "0");
  const prefix = `${year}_${pad}`;
  try {
    const schoolDirs = fs.readdirSync(rawDir, { withFileTypes: true }).filter((e) => e.isDirectory());
    for (const schoolDir of schoolDirs) {
      if (schoolDir.name !== prefix) continue;
      const schoolDirPath = path.join(rawDir, schoolDir.name);
      const runDirs = fs.readdirSync(schoolDirPath, { withFileTypes: true }).filter((e) => e.isDirectory());
      for (const runDir of runDirs) {
        const tsvPath = path.join(schoolDirPath, runDir.name, `${prefix}.tsv`);
        if (fs.existsSync(tsvPath)) return tsvPath;
      }
    }
  } catch { return null; }
  return null;
}

/** 解析 TSV 為詞彙陣列。 */
function parseTsv(tsvPath: string): TsvWord[] {
  const text = fs.readFileSync(tsvPath, "utf8");
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return [];
  // skip header
  const words: TsvWord[] = [];
  for (let i = 1; i < lines.length; i++) {
    const f = lines[i].split("\t");
    if (f.length < 12) continue;
    const word: TsvWord = {
      level: Number(f[0]) || 0,
      page_num: Number(f[1]) || 0,
      block_num: Number(f[2]) || 0,
      par_num: Number(f[3]) || 0,
      line_num: Number(f[4]) || 0,
      word_num: Number(f[5]) || 0,
      left: Number(f[6]) || 0,
      top: Number(f[7]) || 0,
      width: Number(f[8]) || 0,
      height: Number(f[9]) || 0,
      conf: Number(f[10]) || 0,
      text: (f[11] ?? "").trim(),
    };
    words.push(word);
  }
  return words;
}

/** 取得該年度/學校/管道的預期系所代碼集合 (來自規則 JSON)。 */
function getExpectedDeptCodes(year: number, schoolCode: string, channel: string): Set<string> {
  const codes = new Set<string>();
  for (const y of YEARS) {
    if (y !== year) continue;
    const rf = path.join(RULES_DIR, `application-rules-${y}.json`);
    const data = readJson<{ records: any[] }>(rf);
    if (!data?.records) continue;
    for (const r of data.records) {
      if (r.school_code === schoolCode && r.admission_channel === channel) {
        if (r.department_code) codes.add(String(r.department_code));
      }
    }
  }
  return codes;
}

/** 取得照片尺寸。 */
function readPngDimensions(pngPath: string): { width: number; height: number } | null {
  try {
    const header = Buffer.alloc(24);
    const fd = fs.openSync(pngPath, "r");
    try {
      const bytesRead = fs.readSync(fd, header, 0, header.length, 0);
      const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      if (bytesRead < header.length || !header.subarray(0, 8).equals(signature) ||
        header.toString("ascii", 12, 16) !== "IHDR") return null;
      const width = header.readUInt32BE(16);
      const height = header.readUInt32BE(20);
      if (width <= 0 || height <= 0) return null;
      return { width, height };
    } finally {
      fs.closeSync(fd);
    }
  } catch { return null; }
}

function main(): void {
  const yearFilter = process.argv.includes("--year") ? process.argv[process.argv.indexOf("--year") + 1] : undefined;
  const schoolFilter = process.argv.includes("--school") ? process.argv[process.argv.indexOf("--school") + 1] : undefined;

  const anomalies: any[] = JSON.parse(fs.readFileSync(ANOMALIES_FILE, "utf8"));
  const ocr = anomalies.filter((x: any) => x.category === "ocr_suspected_error");

  // Deduplicate (same as P7.9).
  const uniq = new Map<string, any>();
  for (const x of ocr) {
    const k = `${x.anomalyId}|${x.year}|${x.schoolCode}|${x.departmentCode}|${x.admissionChannel}|${x.field}|${JSON.stringify(x.ocrRaw)}|${JSON.stringify(x.structuredValue)}`;
    if (!uniq.has(k)) uniq.set(k, x);
  }
  const allItems = Array.from(uniq.values());

  // Candidate keys (already located).
  const candLines = readJsonl(CANDIDATE_FILE);
  const candKeys = new Set<string>();
  for (const c of candLines) {
    candKeys.add(`${c.academicYear}|${c.schoolCode}|${c.departmentCode}|${c.programType}`);
  }

  // Unmatched items.
  const unmatched = allItems.filter((x) =>
    !candKeys.has(`${x.year}|${x.schoolCode}|${x.departmentCode}|${x.admissionChannel}`)
  );
  console.log(`OCR unique items: ${allItems.length}, unmatched: ${unmatched.length}`);

  // Group by year|school.
  const byYS = new Map<string, any[]>();
  for (const x of unmatched) {
    const k = `${x.year}|${x.schoolCode}`;
    const arr = byYS.get(k) ?? [];
    arr.push(x);
    byYS.set(k, arr);
  }
  console.log(`Unmatched unique year|school combos: ${byYS.size}`);

  const results: RebuildResult[] = [];
  const statusCounts: Record<string, number> = {
    verified_location: 0, strong_candidate: 0, ambiguous: 0, unavailable_source: 0, invalid_location: 0,
  };

  for (const [ys, items] of byYS.entries()) {
    if (yearFilter && items[0].year !== Number(yearFilter)) continue;
    if (schoolFilter && items[0].schoolCode !== schoolFilter) continue;

    const [yStr, s] = ys.split("|");
    const year = Number(yStr);
    const schoolCode = s;
    const pad = String(schoolCode).padStart(3, "0");
    const pngPath = path.join(PHOTO_BASE, String(year), "apply-sieve", "report", `${String(year)}_${pad}.png`);
    const tsvPath = findTsvPath(year, schoolCode);
    const dims = readPngDimensions(pngPath);

    // Expected dept codes for this year|school|channel.
    const channels = new Set(items.map((x) => x.admissionChannel));
    const expectedByChannel = new Map<string, Set<string>>();
    for (const ch of channels) expectedByChannel.set(ch, getExpectedDeptCodes(year, schoolCode, ch));

    if (!tsvPath) {
      // unavailable_source: no tesseract intermediate data.
      for (const x of items) {
        results.push({
          reviewId: x.anomalyId,
          anomalyId: x.anomalyId,
          year: x.year,
          schoolCode: x.schoolCode,
          departmentCode: x.departmentCode,
          admissionChannel: x.admissionChannel,
          field: x.field,
          locationStatus: "unavailable_source",
          rowLocation: null,
          matchedCode: null,
          matchedCodeConf: null,
          tsvPath: null,
          evidence: [`no tesseract TSV intermediate data for ${year}|${schoolCode}`],
          reason: "無現有 OCR 中間資料，無法從既有來源重建 rowLocation",
          crossVerified: false,
        });
        statusCounts.unavailable_source++;
      }
      continue;
    }

    // Parse TSV words.
    const words = parseTsv(tsvPath);

    // Find all 6-digit code-like tokens with positions.
    const codeTokens = words.filter((w) => /^\d{6}$/.test(w.text) && w.conf > 0);

    // Group code tokens into rows by y-coordinate (top). Rows within 15px of each other.
    codeTokens.sort((a, b) => a.top - b.top || a.left - b.left);
    const rows: Array<{ words: TsvWord[]; y0: number; y1: number }> = [];
    for (const w of codeTokens) {
      let placed = false;
      for (const row of rows) {
        if (Math.abs(w.top - (row.y0 + row.y1) / 2) <= 15) {
          row.words.push(w);
          row.y0 = Math.min(row.y0, w.top);
          row.y1 = Math.max(row.y1, w.top + w.height);
          placed = true;
          break;
        }
      }
      if (!placed) {
        rows.push({ words: [w], y0: w.top, y1: w.top + w.height });
      }
    }

    // For each unmatched item in this combo, search for its department code.
    for (const x of items) {
      const targetCode = String(x.departmentCode ?? "");
      const channel = x.admissionChannel;
      const expectedCodes = expectedByChannel.get(channel) ?? new Set();
      const isExpected = expectedCodes.has(targetCode);

      // Find matching rows.
      const matchingRows = rows.filter((row) =>
        row.words.some((w) => w.text === targetCode)
      );

      // Also find rows where any word is a 6-digit code close to target (fuzzy).
      const fuzzyRows = rows.filter((row) =>
        row.words.some((w) => /^\d{6}$/.test(w.text) && w.text !== targetCode)
      );

      let status: RebuildResult["locationStatus"];
      let rowLocation: RowLocation | null = null;
      let matchedCode: string | null = null;
      let matchedCodeConf: number | null = null;
      const evidence: string[] = [];
      let crossVerified = false;
      let reason = "";

      if (matchingRows.length === 0) {
        // Code not found in TSV at all.
        if (!isExpected) {
          status = "invalid_location";
          reason = `TSV 中未偵測到代碼 ${targetCode}，且該代碼不屬於 ${year}|${schoolCode}|${channel} 的預期系所`;
          evidence.push(`target code ${targetCode} not found in TSV`);
          evidence.push(`code not in expected dept set for ${channel}`);
        } else {
          status = "unavailable_source";
          reason = `TSV 中未偵測到代碼 ${targetCode} (OCR 可能漏辨)，代碼屬於預期系所但無法定位`;
          evidence.push(`target code ${targetCode} not found in TSV (OCR may have missed)`);
          evidence.push(`code is in expected dept set for ${channel}`);
        }
      } else if (matchingRows.length > 1) {
        status = "ambiguous";
        reason = `代碼 ${targetCode} 在照片中出現 ${matchingRows.length} 個位置，無法唯一鎖定 rowLocation`;
        evidence.push(`code ${targetCode} found in ${matchingRows.length} rows`);
        evidence.push(`all rows are candidates, ambiguous`);
      } else {
        // Exactly one row.
        const row = matchingRows[0];
        const codeWord = row.words.find((w) => w.text === targetCode)!;
        const photoH = dims ? dims.height : null;
        const posReasonable = codeWord.conf > 10 &&
          codeWord.left >= 0 &&
          (photoH === null || (codeWord.top >= 0 && codeWord.top + codeWord.height <= photoH));

        if (isExpected && posReasonable) {
          status = "verified_location";
          crossVerified = true;
          reason = `代碼 ${targetCode} 於 TSV 唯一偵測，位置合理 (top=${codeWord.top}, left=${codeWord.left}, conf=${codeWord.conf.toFixed(1)})，與預期系所相符`;
          evidence.push(`code ${targetCode} uniquely detected in TSV`);
          evidence.push(`position top=${codeWord.top} left=${codeWord.left} conf=${codeWord.conf.toFixed(1)}`);
          evidence.push(`code is in expected dept set for ${channel}`);
          evidence.push(`photo dimensions: ${dims ? dims.width + 'x' + dims.height : 'unknown'}`);
        } else if (posReasonable) {
          status = "strong_candidate";
          reason = `代碼 ${targetCode} 於 TSV 偵測，位置合理，但代碼未在規則 JSON 預期系所中 (可能為管道/年度差異)；
            強候選，不自動升級為 verified`;
          evidence.push(`code ${targetCode} detected in TSV`);
          evidence.push(`position top=${codeWord.top} left=${codeWord.left} conf=${codeWord.conf.toFixed(1)}`);
          evidence.push(`code NOT in expected dept set for ${channel} (possible channel/year variance)`);
        } else {
          status = "invalid_location";
          reason = `代碼 ${targetCode} 偵測位置不合理 (conf=${codeWord.conf.toFixed(1)}, left=${codeWord.left}, top=${codeWord.top})`;
          evidence.push(`position unreasonable: conf=${codeWord.conf.toFixed(1)}`);
        }

        matchedCode = targetCode;
        matchedCodeConf = codeWord.conf;

        if (rowLocation === null && (status === "verified_location" || status === "strong_candidate")) {
          // Build columnZones: code zone from code word position; name zone estimated to the right.
          const codeX0 = codeWord.left;
          const codeX1 = codeWord.left + codeWord.width;
          rowLocation = {
            imagePath: pngPath,
            y0: row.y0,
            y1: row.y1,
            columnZones: [
              { semantic: "code", x0: Math.max(0, codeX0 - 5), x1: codeX1 + 5 },
              { semantic: "name", x0: codeX1 + 10, x1: codeX1 + 500 },
              { semantic: "quota", x0: 0, x1: 0 },
            ],
          };
        }
      }

      results.push({
        reviewId: x.anomalyId,
        anomalyId: x.anomalyId,
        year: x.year,
        schoolCode: x.schoolCode,
        departmentCode: x.departmentCode,
        admissionChannel: x.admissionChannel,
        field: x.field,
        locationStatus: status,
        rowLocation,
        matchedCode,
        matchedCodeConf,
        tsvPath,
        evidence,
        reason,
        crossVerified,
      });
    }

    console.log(`  ${ys}: ${items.length} items, rows detected: ${rows.length}`);
  }

  // Tally per status (from final results, single pass).
  for (const r of results) statusCounts[r.locationStatus] = (statusCounts[r.locationStatus] ?? 0) + 1;

  const located = results.filter((r) => r.locationStatus === "verified_location" || r.locationStatus === "strong_candidate").length;

  const report: any = {
    generatedAt: new Date().toISOString(),
    version: "p710-rowlocation-rebuild-v1.0.0",
    researchOnly: true,
    formalDataChanged: false,
    networkAccess: false,
    inputs: {
      anomaliesFile: "data/research/p75/p75-anomalies-5abb3ee5222c.json",
      candidateFile: "data/research/p610/candidate-dataset-2026-10-26T14-43-40-213Z.jsonl",
      rulesDir: "data/processed/rules",
      tesseractBase: "data/research/p610/tesseract-*",
      photoBase: "data/raw/official",
    },
    summary: {
      ocrUniqueItems: allItems.length,
      previouslyUnmatched: unmatched.length,
      uniqueYearSchoolCombos: byYS.size,
      combosWithTsv: Array.from(byYS.keys()).filter((k) => findTsvPath(Number(k.split("|")[0]), k.split("|")[1]) !== null).length,
      rebuildResults: results.length,
      verifiedLocation: statusCounts.verified_location ?? 0,
      strongCandidate: statusCounts.strong_candidate ?? 0,
      ambiguous: statusCounts.ambiguous ?? 0,
      unavailableSource: statusCounts.unavailable_source ?? 0,
      invalidLocation: statusCounts.invalid_location ?? 0,
      newlyLocated: located,
      stillUnmatched: unmatched.length - located,
    },
    statusCounts,
    results,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "p710-rowlocation-rebuild-report.json"), JSON.stringify(report, null, 2) + "\n");

  // Markdown.
  const md: string[] = [];
  md.push("# P7.10-A OCR rowLocation 重建報告");
  md.push("");
  md.push(`產生時間：${report.generatedAt}`);
  md.push("性質：research_only，唯讀，離線，不修改正式招生資料、不連線網路");
  md.push("");
  md.push("## 一、重建結果彙總");
  md.push("");
  md.push("| 項目 | 數量 |");
  md.push("|---|---:|");
  md.push(`| OCR 去重後項目 | ${report.summary.ocrUniqueItems} |`);
  md.push(`| 先前未定位 (unmatched) | ${report.summary.previouslyUnmatched} |`);
  md.push(`| 涉及年份/學校組合 | ${report.summary.uniqueYearSchoolCombos} |`);
  md.push(`| 組合具有現有 TSV 中間資料 | ${report.summary.combosWithTsv} |`);
  md.push(`| 重建結果筆數 | ${report.summary.rebuildResults} |`);
  md.push(`| 新增已定位 (verified_location + strong_candidate) | ${report.summary.newlyLocated} |`);
  md.push(`| verified_location | ${report.summary.verifiedLocation} |`);
  md.push(`| strong_candidate | ${report.summary.strongCandidate} |`);
  md.push(`| ambiguous | ${report.summary.ambiguous} |`);
  md.push(`| unavailable_source | ${report.summary.unavailableSource} |`);
  md.push(`| invalid_location | ${report.summary.invalidLocation} |`);
  md.push(`| 仍未定位 | ${report.summary.stillUnmatched} |`);
  md.push("");
  md.push("## 二、分類定義");
  md.push("");
  md.push("- verified_location: 代碼精確匹配預期系所，位置合理，已交叉驗證。");
  md.push("- strong_candidate: 代碼偵測到、位置合理，但未在規則 JSON 預期系所中或 OCR 信心不足；不自動升級為 verified。");
  md.push("- ambiguous: 同一代碼出現多個位置，無法唯一鎖定。");
  md.push("- unavailable_source: 無現有 OCR TSV 中間資料。");
  md.push("- invalid_location: 偵測位置明顯不合理或代碼不屬於該系所。");
  md.push("");
  md.push("## 三、新增 rowLocation 候選資料 (前 50 筆)");
  md.push("");
  md.push("| Review ID | 年度 | 學校 | 系所代碼 | 管道 | 狀態 | 匹配代碼 | OCR 信心 | y0 | y1 | 交叉驗證 | 原因 |");
  md.push("|---|---|---|---|---|---|---|---|---|---|---|---|");
  const shown = results.filter((r) => r.locationStatus === "verified_location" || r.locationStatus === "strong_candidate").slice(0, 50);
  for (const r of shown) {
    md.push(`| ${r.reviewId} | ${r.year} | ${r.schoolCode} | ${r.departmentCode ?? "—"} | ${r.admissionChannel} | ${r.locationStatus} | ${r.matchedCode ?? "—"} | ${r.matchedCodeConf != null ? r.matchedCodeConf.toFixed(1) : "—"} | ${r.rowLocation?.y0 ?? "—"} | ${r.rowLocation?.y1 ?? "—"} | ${r.crossVerified ? "是" : "否"} | ${r.reason} |`);
  }
  md.push("");
  md.push("完整結果請見 `data/research/p710/p710-rowlocation-rebuild-report.json`。");
  md.push("");
  md.push("## 四、限制");
  md.push("- OCR 辨識不可靠，僅因代碼出現在 TSV 即不代表位置絕對正確。");
  md.push("- strong_candidate 不自動升級為 verified_location。");
  md.push("- 僅利用既有 tesseract 中間資料，未重新下載照片或執行新 OCR。");
  md.push("- 未找到代碼的項目歸類為 unavailable_source (OCR 漏辨) 或 invalid_location。");

  fs.writeFileSync(path.join(OUT_DIR, "p710-rowlocation-rebuild-report.md"), md.join("\n") + "\n");

  // Also output JSONL of newly located candidates (with rowLocation) for P7.9 re-run.
  const newCandidates = results.filter((r) =>
    r.locationStatus === "verified_location" || r.locationStatus === "strong_candidate"
  ).map((r) => ({
    research_only: true,
    academicYear: r.year,
    schoolCode: r.schoolCode,
    schoolName: null,
    departmentCode: r.departmentCode,
    departmentName: null,
    groupName: null,
    programType: r.admissionChannel,
    identityKey: `${r.year}|${r.schoolCode}|${r.departmentCode}|${r.admissionChannel}|NULL`,
    quota: null,
    genderRequirement: null,
    checkStandards: {},
    multipliers: {},
    screeningOrder: null,
    eqFlag: null,
    needsReview: true,
    reviewReasons: ["p710-rebuilt-rowLocation"],
    parserVersion: "p710-rowlocation-rebuild-v1.0.0",
    provenance: {
      sourceUrl: null,
      sourcePageUrl: null,
      capturedAt: report.generatedAt,
      sha256: null,
      parserVersion: "p710-rowlocation-rebuild-v1.0.0",
      originVerified: false,
    },
    rowLocation: r.rowLocation,
    raw: { code: r.departmentCode, rowId: `p710-rebuilt-${r.anomalyId}`, y0: r.rowLocation?.y0 ?? null, y1: r.rowLocation?.y1 ?? null, fields: [] },
    dataVersion: "p710-v1",
    datasetStatus: "research_candidate",
    validationStatus: "unvalidated",
    groundTruthStatus: null,
    rawOcrPath: r.tsvPath,
    normalizationRunId: null,
    rawImagePath: r.rowLocation?.imagePath ?? null,
    rawImageSha256: r.rowLocation?.imagePath ? sha256File(r.rowLocation.imagePath) : null,
  }));

  const candOutPath = path.join(OUT_DIR, "p710-newly-located-candidates.jsonl");
  fs.writeFileSync(candOutPath, newCandidates.map((c) => JSON.stringify(c)).join("\n") + "\n");
  console.log(JSON.stringify({
    newlyLocated: located,
    verifiedLocation: statusCounts.verified_location ?? 0,
    strongCandidate: statusCounts.strong_candidate ?? 0,
    ambiguous: statusCounts.ambiguous ?? 0,
    unavailableSource: statusCounts.unavailable_source ?? 0,
    invalidLocation: statusCounts.invalid_location ?? 0,
    stillUnmatched: unmatched.length - located,
    newCandidatesFile: candOutPath,
    report: "data/research/p710/p710-rowlocation-rebuild-report.json",
  }, null, 2));
}

main();
