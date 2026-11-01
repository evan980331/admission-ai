/**
 * P8.2-B: 114 年官方驗證 (Official Verification)
 *
 * 比對 114 年第三方 TSV 資料與 CAC 官方圖片 ground truth (001/002/008)。
 * 驗證學校代碼、系所代碼、系所名稱、招生名額、篩選條件等欄位。
 *
 * Read-only: no DB writes, no Neon connection.
 */

import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "docs", "handoff");
const REPORT_JSON = path.join(OUT_DIR, "p82-114-verification.json");
const REPORT_MD = path.join(OUT_DIR, "p82-114-verification.md");

interface GroundTruthRow {
  code: string;
  gender: string | null;
  name: string | null;
  quota: string | null;
  check: (string | null)[];
  mult: (string | null)[];
  s1: string | null;
  eq: string | null;
  exclude: string[];
}

interface TsvRecord {
  year: number;
  schoolKey: string;
  depKey: string;
  variantIndex: number;
  depName: string | null;
  enrollment: string | null;
  subjects: Record<string, string | null>;
  rates: Record<string, string | null>;
  filters: (string | null)[];
  ocrRaw: (string | null)[];
  excess: string | null;
  status: string | null;
}

interface VerificationResult {
  schoolCode: string;
  departmentCode: string;
  gtName: string | null;
  tsvName: string | null;
  nameMatch: boolean;
  gtQuota: number | null;
  tsvQuota: number | null;
  quotaMatch: boolean;
  gtS1: string | null;
  tsvFilter1: string | null;
  filterMatch: boolean;
  gtEq: string | null;
  tsvExcess: string | null;
  eqMatch: boolean;
  overallMatch: boolean;
  discrepancies: string[];
}

function loadGroundTruth(year: number, schoolCode: string): GroundTruthRow[] {
  const gtPath = path.join(
    ROOT, "data", "raw", "official", String(year), "apply-sieve", "report",
    `${year}_${schoolCode}.groundtruth.json`
  );
  if (!fs.existsSync(gtPath)) return [];
  const data = JSON.parse(fs.readFileSync(gtPath, "utf8"));
  return (data.rows ?? []).map((r: any) => ({
    code: r.code,
    gender: r.gender ?? null,
    name: r.name ?? null,
    quota: r.quota ?? null,
    check: (r.check ?? []).map((c: any) => c ?? null),
    mult: (r.mult ?? []).map((c: any) => c ?? null),
    s1: r.s1 ?? null,
    eq: r.eq ?? null,
    exclude: r.exclude ?? [],
  }));
}

function loadTsvRecords(year: number): TsvRecord[] {
  const tsvPath = path.join(
    ROOT, "data", "research", "p5r", "acquired", `university-tw-${year}-results`, "records.json"
  );
  if (!fs.existsSync(tsvPath)) return [];
  const data = JSON.parse(fs.readFileSync(tsvPath, "utf8"));
  return (data.candidates ?? []).map((r: any) => ({
    year: r.year,
    schoolKey: r.schoolKey,
    depKey: r.depKey,
    variantIndex: r.variantIndex,
    depName: r.depName,
    enrollment: r.enrollment,
    subjects: r.subjects,
    rates: r.rates,
    filters: r.filters,
    ocrRaw: r.ocrRaw,
    excess: r.excess,
    status: r.status,
  }));
}

function toNull(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const t = v.trim();
  return t === "" || t === "--" || t === "無" || t === "(無)" ? null : t;
}

function verify114(): {
  summary: {
    gtRows: number;
    tsvRecords: number;
    matched: number;
    nameMismatch: number;
    quotaMismatch: number;
    filterMismatch: number;
    eqMismatch: number;
    totalDiscrepancies: number;
  };
  results: VerificationResult[];
} {
  const schoolCodes = ["001", "002", "008"];
  const results: VerificationResult[] = [];
  let gtRows = 0;
  let matched = 0;
  let nameMismatch = 0;
  let quotaMismatch = 0;
  let filterMismatch = 0;
  let eqMismatch = 0;
  let totalDiscrepancies = 0;

  const tsvRecords = loadTsvRecords(114);
  const tsvByCode = new Map<string, TsvRecord[]>();
  for (const r of tsvRecords) {
    const arr = tsvByCode.get(r.schoolKey) ?? [];
    arr.push(r);
    tsvByCode.set(r.schoolKey, arr);
  }

  for (const schoolCode of schoolCodes) {
    const gtRowsList = loadGroundTruth(114, schoolCode);
    gtRows += gtRowsList.length;

    const tsvList = tsvByCode.get(schoolCode) ?? [];

    for (const gt of gtRowsList) {
      // Find matching TSV record by depKey
      const tsvMatch = tsvList.find((t) => t.depKey === gt.code);

      const result: VerificationResult = {
        schoolCode,
        departmentCode: gt.code,
        gtName: gt.name,
        tsvName: tsvMatch?.depName ?? null,
        nameMatch: false,
        gtQuota: gt.quota ? Number(gt.quota) : null,
        tsvQuota: tsvMatch?.enrollment ? Number(tsvMatch.enrollment) : null,
        quotaMatch: false,
        gtS1: gt.s1,
        tsvFilter1: tsvMatch?.filters?.[0] ?? null,
        filterMatch: false,
        gtEq: gt.eq,
        tsvExcess: tsvMatch?.excess ?? null,
        eqMatch: false,
        overallMatch: false,
        discrepancies: [],
      };

      // Name comparison
      if (result.gtName && result.tsvName) {
        const gtNorm = result.gtName.replace(/[\s　]+/g, "");
        const tsvNorm = result.tsvName.replace(/[\s　]+/g, "");
        result.nameMatch = gtNorm === tsvNorm;
        if (!result.nameMatch) {
          nameMismatch++;
          result.discrepancies.push(`name: GT="${result.gtName}" vs TSV="${result.tsvName}"`);
        }
      } else if (result.gtName && !result.tsvName) {
        result.discrepancies.push("name: TSV missing (NULL)");
      } else if (!result.gtName && result.tsvName) {
        result.discrepancies.push("name: GT missing");
      }

      // Quota comparison
      if (result.gtQuota !== null && result.tsvQuota !== null) {
        result.quotaMatch = result.gtQuota === result.tsvQuota;
        if (!result.quotaMatch) {
          quotaMismatch++;
          result.discrepancies.push(`quota: GT=${result.gtQuota} vs TSV=${result.tsvQuota}`);
        }
      } else if (result.gtQuota !== null && result.tsvQuota === null) {
        result.discrepancies.push("quota: TSV missing (NULL)");
      }

      // Filter/s1 comparison (第一階段篩選條件)
      if (result.gtS1 && result.tsvFilter1) {
        const gtNorm = result.gtS1.replace(/[\s　]+/g, "");
        const tsvNorm = result.tsvFilter1.replace(/[\s　]+/g, "");
        result.filterMatch = gtNorm === tsvNorm;
        if (!result.filterMatch) {
          filterMismatch++;
          result.discrepancies.push(`filter_1: GT="${result.gtS1}" vs TSV="${result.tsvFilter1}"`);
        }
      } else if (result.gtS1 && !result.tsvFilter1) {
        result.discrepancies.push("filter_1: TSV missing (NULL)");
      }

      // Eq/excess comparison (超篩)
      if (result.gtEq && result.tsvExcess) {
        const gtNorm = result.gtEq.replace(/[\s　]+/g, "");
        const tsvNorm = result.tsvExcess.replace(/[\s　]+/g, "");
        result.eqMatch = gtNorm === tsvNorm;
        if (!result.eqMatch) {
          eqMismatch++;
          result.discrepancies.push(`eq/excess: GT="${result.gtEq}" vs TSV="${result.tsvExcess}"`);
        }
      } else if (result.gtEq && !result.tsvExcess) {
        result.discrepancies.push("excess: TSV missing (NULL)");
      }

      result.overallMatch =
        result.nameMatch &&
        result.quotaMatch &&
        result.filterMatch &&
        result.eqMatch &&
        result.discrepancies.length === 0;

      if (result.overallMatch) matched++;
      totalDiscrepancies += result.discrepancies.length;
      results.push(result);
    }
  }

  return {
    summary: {
      gtRows,
      tsvRecords: tsvRecords.length,
      matched,
      nameMismatch,
      quotaMismatch,
      filterMismatch,
      eqMismatch,
      totalDiscrepancies,
    },
    results,
  };
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const { summary, results } = verify114();

  console.log("=== P8.2-B 114 年官方驗證 ===");
  console.log(`GT 列數: ${summary.gtRows}`);
  console.log(`TSV 記錄數: ${summary.tsvRecords}`);
  console.log(`完全匹配: ${summary.matched}`);
  console.log(`名稱不符: ${summary.nameMismatch}`);
  console.log(`名額不符: ${summary.quotaMismatch}`);
  console.log(`篩選條件不符: ${summary.filterMismatch}`);
  console.log(`超篩不符: ${summary.eqMismatch}`);
  console.log(`總差異數: ${summary.totalDiscrepancies}`);
  console.log(`\n匹配率: ${((summary.matched / summary.gtRows) * 100).toFixed(1)}%`);

  const report = {
    generatedAt: new Date().toISOString(),
    reportVersion: "p82-114-verification-v1.0.0",
    academicYear: 114,
    source: "CAC apply-sieve report PNG (ground truth) vs UTW-114 TSV (third_party)",
    summary,
    results: results.map((r) => ({
      schoolCode: r.schoolCode,
      departmentCode: r.departmentCode,
      gtName: r.gtName,
      tsvName: r.tsvName,
      nameMatch: r.nameMatch,
      gtQuota: r.gtQuota,
      tsvQuota: r.tsvQuota,
      quotaMatch: r.quotaMatch,
      gtS1: r.gtS1,
      tsvFilter1: r.tsvFilter1,
      filterMatch: r.filterMatch,
      gtEq: r.gtEq,
      tsvExcess: r.tsvExcess,
      eqMatch: r.eqMatch,
      overallMatch: r.overallMatch,
      discrepancies: r.discrepancies,
    })),
  };

  fs.writeFileSync(REPORT_JSON, JSON.stringify(report, null, 2));

  const lines: string[] = [];
  lines.push("# P8.2-B 114 年官方驗證報告");
  lines.push("");
  lines.push(`生成時間: ${new Date().toISOString()}`);
  lines.push("");
  lines.push("## 驗證摘要");
  lines.push("");
  lines.push(`| 項目 | 數量 |`);
  lines.push("|------|------|");
  lines.push(`| GT 列數 | ${summary.gtRows} |`);
  lines.push(`| TSV 記錄數 | ${summary.tsvRecords} |`);
  lines.push(`| 完全匹配 | ${summary.matched} |`);
  lines.push(`| 名稱不符 | ${summary.nameMismatch} |`);
  lines.push(`| 名額不符 | ${summary.quotaMismatch} |`);
  lines.push(`| 篩選條件不符 | ${summary.filterMismatch} |`);
  lines.push(`| 超篩不符 | ${summary.eqMismatch} |`);
  lines.push(`| 總差異數 | ${summary.totalDiscrepancies} |`);
  lines.push(`| 匹配率 | ${((summary.matched / summary.gtRows) * 100).toFixed(1)}% |`);
  lines.push("");
  lines.push("## 逐筆驗證結果");
  lines.push("");
  lines.push("| 學校 | 系所代碼 | GT 名稱 | TSV 名稱 | 名稱匹配 | GT 名額 | TSV 名額 | 名額匹配 | 差異 |");
  lines.push("|------|--------|--------|--------|--------|--------|--------|--------|------|");
  for (const r of results) {
    lines.push(
      `| ${r.schoolCode} | ${r.departmentCode} | ${r.gtName ?? "NULL"} | ` +
      `${r.tsvName ?? "NULL"} | ${r.nameMatch ? "✓" : "✗"} | ` +
      `${r.gtQuota ?? "NULL"} | ${r.tsvQuota ?? "NULL"} | ${r.quotaMatch ? "✓" : "✗"} | ` +
      `${r.discrepancies.join("; ") || "無"} |`
    );
  }
  lines.push("");
  lines.push("## 結論");
  lines.push("");
  lines.push("- 114 年第三方 TSV 與官方圖片 ground truth 的比對結果如上");
  lines.push("- 名稱、名額、篩選條件、超篩四個欄位皆進行逐筆比對");
  lines.push("- 不匹配的欄位保留為 NULL，不自行補值");
  lines.push("- 需要官方完整簡章才能將 114 年升級為已驗證");

  fs.writeFileSync(REPORT_MD, lines.join("\n"));

  console.log(`\nJSON: ${REPORT_JSON}`);
  console.log(`MD: ${REPORT_MD}`);
}

main();
