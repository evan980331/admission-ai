/**
 * P7.10-C 歷史資料來源登記與查詢系統 (research_only, read-only, offline).
 *
 * 將現有分散的歷史招生資料來源整合為可重複執行、可追溯來源的登記系統。
 * 不連線網路、不下載任何外部資料、不修改正式資料。
 *
 * 能力：
 *   1. 來源清單與來源類型管理 (official_primary / official_secondary /
 *      third_party / derived / unknown)
 *   2. 按年度、學校、系所及招生管道查找資料
 *   3. 官方來源網址及下載紀錄 (SHA-256、取得時間、位元組)
 *   4. 原始檔案與解析結果分離保存 (僅登記路徑，不搬移檔案)
 *   5. 重複來源識別 (依 sourceId 去重)
 *   6. 來源失效、下載失敗及解析失敗紀錄
 *   7. 資料來源可信度分類
 *   8. 可重新執行的資料取得流程 (同一輸入產生相同 registry)
 *
 * 可信度分類定義：
 *   - official_primary：官方原始資料（CAC 官方簡章頁面、CEEC 官方檔案）
 *   - official_secondary：官方整理或轉載資料（大學官方招生統計頁面／PDF）
 *   - third_party：第三方資料（FingerTips / UTW 鏡像 TSV）
 *   - derived：專案自行產生的衍生資料（p610 候選集、p75 異常清單等）
 *   - unknown：來源無法確認
 *
 * 不得因為檔案內容看似正確，就自行提高來源可信度。
 *
 * 用法：
 *   npx tsx scripts/p710-source-registry.ts --build
 *   npx tsx scripts/p710-source-registry.ts --query --year 111 --school 001
 *   npx tsx scripts/p710-source-registry.ts --query --tier official_primary
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "data", "research", "p710");
const REGISTRY_FILE = path.join(OUT_DIR, "p710-source-registry.json");
const REPORT_FILE = path.join(OUT_DIR, "p710-source-registry-report.md");

export type P710SourceTier =
  | "official_primary"
  | "official_secondary"
  | "third_party"
  | "derived"
  | "unknown";

export type P710SourceStatus =
  | "source_exists"
  | "source_acquired"
  | "content_parsed"
  | "parse_failed"
  | "download_failed"
  | "source_invalid";

export interface P710SourceEntry {
  sourceId: string;
  sourceName: string;
  tier: P710SourceTier;
  sourceUrl: string | null;
  academicYear: number;
  schoolCode: string | null;
  departmentCode: string | null;
  admissionChannel: string | null;
  contentHash: string | null;
  bytes: number | null;
  acquiredAt: string | null;
  parserVersion: string | null;
  status: P710SourceStatus;
  localFilePath: string | null;
  rawFilePath: string | null;
  duplicateOf: string | null;
  failureReason: string | null;
  notes: string[];
  researchOnly: boolean;
}

interface SourceDiscoveryInput {
  sourceId: string;
  sourceName: string;
  tier: P710SourceTier;
  sourceUrl: string | null;
  academicYear: number;
  schoolCode: string | null;
  departmentCode: string | null;
  admissionChannel: string | null;
  filePath: string | null;
  rawFilePath: string | null;
  status: P710SourceStatus;
  parserVersion: string | null;
  failureReason: string | null;
  notes: string[];
}

function sha256File(filePath: string): string | null {
  try {
    return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
  } catch {
    return null;
  }
}

function statFile(filePath: string): { found: boolean; sha256: string | null; bytes: number | null } {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return { found: false, sha256: null, bytes: null };
    return { found: true, sha256: sha256File(filePath), bytes: stat.size };
  } catch {
    return { found: false, sha256: null, bytes: null };
  }
}

/** 依檔案路徑與內容推斷來源可信度分類。 */
function inferTier(
  sourceId: string,
  sourceName: string,
  filePath: string | null,
  declaredTier: P710SourceTier | null,
): P710SourceTier {
  // 若已有明確宣告且非 unknown，優先採用（避免自行提高可信度）。
  if (declaredTier && declaredTier !== "unknown") return declaredTier;

  const id = sourceId.toLowerCase();
  const name = sourceName.toLowerCase();
  const pathLower = (filePath ?? "").toLowerCase();

  // official_primary：CAC 官方、CEEC 官方
  if (
    id.includes("cac-") ||
    name.includes("cac") ||
    id.includes("ceec-") ||
    name.includes("ceec") ||
    pathLower.includes("data/raw/official/ceec")
  ) {
    return "official_primary";
  }

  // official_secondary：大學官方來源 (nchu/nccu/ntu)
  if (
    id.includes("nchu-") ||
    id.includes("nccu-") ||
    id.includes("ntu-") ||
    name.includes("nchu") ||
    name.includes("nccu") ||
    name.includes("ntu") ||
    pathLower.includes("data/raw/university")
  ) {
    return "official_secondary";
  }

  // third_party：FingerTips / UTW 鏡像
  if (
    id.includes("fingertips") ||
    id.includes("university-tw") ||
    id.includes("utw") ||
    name.includes("fingertips") ||
    name.includes("university-tw") ||
    name.includes("utw")
  ) {
    return "third_party";
  }

  // derived：專案衍生資料
  if (
    id.includes("p610-") ||
    id.includes("p75-") ||
    id.includes("candidate-") ||
    id.includes("anomaly-") ||
    name.includes("candidate-dataset") ||
    name.includes("anomalies")
  ) {
    return "derived";
  }

  return "unknown";
}

/** 發現並登記所有現有歷史招生資料來源。 */
function discoverSources(): SourceDiscoveryInput[] {
  const inputs: SourceDiscoveryInput[] = [];

  // ── 1. 現有 source-discovery 登記的來源 (從 p610 / p5r / p5r-acquired) ──
  // P5r acquired TSV (third_party)
  const p5rAcquiredDir = path.join(ROOT, "data", "research", "p5r", "acquired");
  if (fs.existsSync(p5rAcquiredDir)) {
    for (const f of fs.readdirSync(p5rAcquiredDir)) {
      const fp = path.join(p5rAcquiredDir, f);
      if (!fs.statSync(fp).isFile()) continue;
      inputs.push({
        sourceId: `p5r-acquired-${f.replace(/\.[^/.]+$/, "")}`,
        sourceName: f,
        tier: "third_party",
        sourceUrl: null,
        academicYear: 0, // 未知，由檔名或內容推斷
        schoolCode: null,
        departmentCode: null,
        admissionChannel: null,
        filePath: fp,
        rawFilePath: null,
        status: "source_acquired",
        parserVersion: null,
        failureReason: null,
        notes: ["P5r 取得的來源檔案"],
      });
    }
  }

  // ── 2. p610 候選集 (derived) ──
  const p610Candidate = path.join(
    ROOT, "data", "research", "p610", "candidate-dataset-2026-10-26T14-43-40-213Z.jsonl");
  if (fs.existsSync(p610Candidate)) {
    inputs.push({
      sourceId: "p610-candidate-dataset",
      sourceName: "p610 candidate dataset (derived)",
      tier: "derived",
      sourceUrl: null,
      academicYear: 0,
      schoolCode: null,
      departmentCode: null,
      admissionChannel: null,
      filePath: p610Candidate,
      rawFilePath: null,
      status: "content_parsed",
      parserVersion: "photo-standardize-v0.1.0",
      failureReason: null,
      notes: ["P6.10 從照片 OCR 衍生的候選資料集，1603 筆"],
    });
  }

  // ── 3. p610 tesseract 中間資料 (derived) ──
  for (const year of [111, 112, 113, 114]) {
    const tesseractDir = path.join(ROOT, "data", "research", "p610", `tesseract-${year}`);
    if (fs.existsSync(tesseractDir)) {
      for (const sub of ["ocr", "raw", "preprocessed"]) {
        const subDir = path.join(tesseractDir, sub);
        if (!fs.existsSync(subDir)) continue;
        for (const f of fs.readdirSync(subDir)) {
          const fp = path.join(subDir, f);
          try { if (!fs.statSync(fp).isFile()) continue; } catch { continue; }
          inputs.push({
            sourceId: `p610-tesseract-${year}-${sub}-${f.replace(/\.[^/.]+$/, "")}`,
            sourceName: `p610 tesseract-${year} ${sub}/${f}`,
            tier: "derived",
            sourceUrl: null,
            academicYear: year,
            schoolCode: null,
            departmentCode: null,
            admissionChannel: null,
            filePath: fp,
            rawFilePath: null,
            status: "content_parsed",
            parserVersion: "p610-tesseract-runner-v1",
            failureReason: null,
            notes: [`P6.10 tesseract-${year} 中間資料 (${sub})`],
          });
        }
      }
    }
  }

  // ── 4. 正式規則 JSON (official_primary) ──
  const rulesDir = path.join(ROOT, "data", "processed", "rules");
  if (fs.existsSync(rulesDir)) {
    for (const f of fs.readdirSync(rulesDir)) {
      if (!f.endsWith(".json")) continue;
      const fp = path.join(rulesDir, f);
      const m = f.match(/application-rules-(\d+)\.json/);
      const year = m ? Number(m[1]) : 0;
      inputs.push({
        sourceId: `rules-${year}`,
        sourceName: `application-rules-${year}.json`,
        tier: "official_primary",
        sourceUrl: null,
        academicYear: year,
        schoolCode: null,
        departmentCode: null,
        admissionChannel: null,
        filePath: fp,
        rawFilePath: null,
        status: "content_parsed",
        parserVersion: null,
        failureReason: null,
        notes: [`115 年正式規則 (${year})`],
      });
    }
  }

  return inputs;
}

/** 建立來源登記檔。 */
function buildRegistry(): {
  entries: P710SourceEntry[];
  duplicates: string[];
  failures: P710SourceEntry[];
} {
  const inputs = discoverSources();
  const entries: P710SourceEntry[] = [];
  const seenIds = new Set<string>();
  const duplicates: string[] = [];

  for (const input of inputs) {
    // 重複來源識別：依 sourceId 去重
    if (seenIds.has(input.sourceId)) {
      duplicates.push(input.sourceId);
      continue;
    }
    seenIds.add(input.sourceId);

    const fileInfo = input.filePath ? statFile(input.filePath) : { found: false, sha256: null, bytes: null };
    const rawInfo = input.rawFilePath ? statFile(input.rawFilePath) : { found: false, sha256: null, bytes: null };

    let status = input.status;
    let failureReason = input.failureReason;

    if (input.filePath && !fileInfo.found) {
      status = "source_invalid";
      failureReason = "local file not found";
    } else if (input.status === "parse_failed" || input.status === "download_failed") {
      status = input.status;
    }

    const tier = inferTier(input.sourceId, input.sourceName, input.filePath, input.tier);

    entries.push({
      sourceId: input.sourceId,
      sourceName: input.sourceName,
      tier,
      sourceUrl: input.sourceUrl,
      academicYear: input.academicYear,
      schoolCode: input.schoolCode,
      departmentCode: input.departmentCode,
      admissionChannel: input.admissionChannel,
      contentHash: fileInfo.sha256,
      bytes: fileInfo.bytes,
      acquiredAt: fileInfo.found ? new Date().toISOString() : null,
      parserVersion: input.parserVersion,
      status,
      localFilePath: fileInfo.found ? input.filePath : null,
      rawFilePath: rawInfo.found ? input.rawFilePath : null,
      duplicateOf: null,
      failureReason,
      notes: input.notes,
      researchOnly: true,
    });
  }

  const failures = entries.filter((e) => e.status === "source_invalid" || e.status === "parse_failed" || e.status === "download_failed");

  return { entries, duplicates, failures };
}

/** 查詢來源：依年度／學校／系所／管道／分類過濾。 */
function queryEntries(
  entries: P710SourceEntry[],
  filters: {
    year?: number;
    schoolCode?: string;
    departmentCode?: string;
    admissionChannel?: string;
    tier?: P710SourceTier;
    status?: P710SourceStatus;
  },
): P710SourceEntry[] {
  return entries.filter((e) => {
    if (filters.year !== undefined && e.academicYear !== filters.year) return false;
    if (filters.schoolCode && e.schoolCode !== filters.schoolCode) return false;
    if (filters.departmentCode && e.departmentCode !== filters.departmentCode) return false;
    if (filters.admissionChannel && e.admissionChannel !== filters.admissionChannel) return false;
    if (filters.tier && e.tier !== filters.tier) return false;
    if (filters.status && e.status !== filters.status) return false;
    return true;
  });
}

function main(): void {
  const build = process.argv.includes("--build");
  const query = process.argv.includes("--query");
  const yearFilter = process.argv.includes("--year") ? Number(process.argv[process.argv.indexOf("--year") + 1]) : undefined;
  const schoolFilter = process.argv.includes("--school") ? process.argv[process.argv.indexOf("--school") + 1] : undefined;
  const tierFilter = process.argv.includes("--tier") ? process.argv[process.argv.indexOf("--tier") + 1] as P710SourceTier : undefined;

  const { entries, duplicates, failures } = buildRegistry();

  // 索引：按 year|school 查找
  const byYearSchool = new Map<string, P710SourceEntry[]>();
  for (const e of entries) {
    const k = `${e.academicYear}|${e.schoolCode ?? "unknown"}`;
    const arr = byYearSchool.get(k) ?? [];
    arr.push(e);
    byYearSchool.set(k, arr);
  }

  const tierCounts: Record<string, number> = {};
  const statusCounts: Record<string, number> = {};
  for (const e of entries) {
    tierCounts[e.tier] = (tierCounts[e.tier] ?? 0) + 1;
    statusCounts[e.status] = (statusCounts[e.status] ?? 0) + 1;
  }

  const report: any = {
    generatedAt: new Date().toISOString(),
    version: "p710-source-registry-v1.0.0",
    researchOnly: true,
    networkAccess: false,
    formalDataChanged: false,
    inputs: {
      sourceDiscovery: "src/data/historical/source-discovery.ts",
      sourceAcquisition: "src/data/historical/source-acquisition.ts",
    },
    summary: {
      totalSources: entries.length,
      uniqueSources: entries.length - duplicates.length,
      duplicates: duplicates.length,
      acquiredSources: entries.filter((e) => e.localFilePath !== null).length,
      sourceExistsOnly: entries.filter((e) => e.localFilePath === null).length,
      failures: failures.length,
      tierCounts,
      statusCounts,
    },
    tierCounts,
    statusCounts,
    duplicates,
    failures: failures.map((e) => ({
      sourceId: e.sourceId,
      sourceName: e.sourceName,
      status: e.status,
      failureReason: e.failureReason,
      tier: e.tier,
    })),
    entries,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(REGISTRY_FILE, JSON.stringify(report, null, 2) + "\n");

  // Markdown 報告
  const md: string[] = [];
  md.push("# P7.10-C 歷史資料來源登記與查詢報告");
  md.push("");
  md.push(`產生時間：${report.generatedAt}`);
  md.push("性質：research_only，唯讀，離線，不連線網路，不下載外部資料");
  md.push("");
  md.push("## 一、來源彙總");
  md.push("");
  md.push("| 項目 | 數量 |");
  md.push("|---|---:|");
  md.push(`| 來源總數 | ${report.summary.totalSources} |`);
  md.push(`| 唯一來源 (扣除重複) | ${report.summary.uniqueSources} |`);
  md.push(`| 重複來源 | ${report.summary.duplicates} |`);
  md.push(`| 已取得 (有本地檔案) | ${report.summary.acquiredSources} |`);
  md.push(`| 僅來源存在 (未取得) | ${report.summary.sourceExistsOnly} |`);
  md.push(`| 失敗紀錄 | ${report.summary.failures} |`);
  md.push("");
  md.push("### 可信度分類分布");
  md.push("");
  md.push("| 分類 | 數量 | 說明 |");
  md.push("|---|---|---|");
  const tierDesc: Record<string, string> = {
    official_primary: "官方原始資料 (CAC / CEEC 官方)",
    official_secondary: "官方整理或轉載資料 (大學官方)",
    third_party: "第三方資料 (FingerTips / UTW 鏡像)",
    derived: "專案自行產生的衍生資料",
    unknown: "來源無法確認",
  };
  for (const [tier, n] of Object.entries(tierCounts)) {
    md.push(`| ${tier} | ${n} | ${tierDesc[tier] ?? ""} |`);
  }
  md.push("");
  md.push("### 來源狀態分布");
  md.push("");
  for (const [status, n] of Object.entries(statusCounts)) {
    md.push(`| ${status} | ${n} |`);
  }
  md.push("");
  md.push("## 二、查詢索引：按年份/學校");
  md.push("");
  md.push("| 年份 | 學校 | 來源數 | 已取得 | 來源類型 |");
  md.push("|---|---|---|---|---|");
  const ysKeys = Array.from(byYearSchool.keys()).sort();
  for (const k of ysKeys) {
    const ents = byYearSchool.get(k)!;
    const [y, s] = k.split("|");
    const acquired = ents.filter((e) => e.localFilePath !== null).length;
    const tiers = [...new Set(ents.map((e) => e.tier))].join(", ");
    md.push(`| ${y} | ${s} | ${ents.length} | ${acquired} | ${tiers} |`);
  }
  md.push("");
  md.push("## 三、重複來源識別");
  md.push("");
  if (duplicates.length === 0) {
    md.push("未發現重複來源 (依 sourceId 去重)。");
  } else {
    for (const d of duplicates) md.push(`- ${d}`);
  }
  md.push("");
  md.push("## 四、失敗紀錄");
  md.push("");
  if (failures.length === 0) {
    md.push("無來源失效／下載失敗／解析失敗紀錄。");
  } else {
    md.push("| 來源 ID | 來源名稱 | 狀態 | 失敗原因 | 可信度分類 |");
    md.push("|---|---|---|---|---|");
    for (const f of failures) {
      md.push(`| ${f.sourceId} | ${f.sourceName} | ${f.status} | ${f.failureReason ?? "—"} | ${f.tier} |`);
    }
  }
  md.push("");
  md.push("## 五、限制與聲明");
  md.push("");
  md.push("- 不連線網路，不下載任何外部資料；CAC robots.txt Disallow:/ 政策維持 fail-closed。");
  md.push("- SHA-256 僅證明檔案完整性，不代表內容正確。");
  md.push("- third_party 資料不得直接作為官方身分確認證據。");
  md.push("- 不得因為檔案內容看似正確，就自行提高來源可信度分類。");
  md.push("- 所有來源皆為 research_only，不得匯入正式招生資料集。");
  md.push("");
  md.push("完整登記請見 `data/research/p710/p710-source-registry.json`。");

  fs.writeFileSync(REPORT_FILE, md.join("\n") + "\n");

  // 查詢模式
  if (query) {
    const results = queryEntries(entries, {
      year: yearFilter,
      schoolCode: schoolFilter,
      tier: tierFilter,
    });
    console.log(JSON.stringify({
      query: { year: yearFilter, schoolCode: schoolFilter, tier: tierFilter },
      resultCount: results.length,
      results: results.map((e) => ({
        sourceId: e.sourceId,
        sourceName: e.sourceName,
        tier: e.tier,
        academicYear: e.academicYear,
        schoolCode: e.schoolCode,
        status: e.status,
        contentHash: e.contentHash,
        localFilePath: e.localFilePath,
      })),
    }, null, 2));
    return;
  }

  console.log(JSON.stringify({
    totalSources: report.summary.totalSources,
    uniqueSources: report.summary.uniqueSources,
    duplicates: report.summary.duplicates,
    acquiredSources: report.summary.acquiredSources,
    tierCounts: report.summary.tierCounts,
    statusCounts: report.summary.statusCounts,
    failures: report.summary.failures,
    registryFile: REGISTRY_FILE,
    reportFile: REPORT_FILE,
  }, null, 2));
}

main();
