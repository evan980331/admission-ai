/**
 * P7.3 Workstream E1/E2: Neon Query Performance Measurement
 *
 * Measures actual query performance against the formal Neon database
 * using read-only queries. Records execution plans (EXPLAIN ANALYZE
 * where safe), execution times, index usage, and potential bottlenecks.
 *
 * Read-only: never modifies formal data. EXPLAIN ANALYZE on SELECT
 * queries has no side effects.
 *
 * Outputs JSON + Markdown to data/research/ocr-inventory/ (shared research output dir).
 */

import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const { Client } = pg;
const OUT_DIR = path.join(process.cwd(), "data", "research", "ocr-inventory");

interface QueryMeasurement {
  name: string;
  sql: string;
  params: unknown[];
  executionTimeMs: number | null;
  rowCount: number | null;
  explainPlan: string | null;
  error: string | null;
  indexUsage: string[];
  seqScan: boolean;
}

interface PerformanceReport {
  generatedAt: string;
  environment: string;
  measurements: QueryMeasurement[];
  summary: {
    totalQueries: number;
    successful: number;
    failed: number;
    avgExecutionTimeMs: number | null;
    maxExecutionTimeMs: number | null;
    queriesWithSeqScan: number;
    queriesMissingIndexes: string[];
  };
  recommendations: string[];
}

const MEASUREMENTS: Array<{
  name: string;
  sql: string;
  params: unknown[];
  explain: boolean;
}> = [
  {
    name: "schools-search",
    sql: "SELECT school_code, name, short_name, school_type, location FROM schools WHERE school_code ILIKE $1 OR name ILIKE $1 ORDER BY school_code LIMIT 50",
    params: ["%台%"],
    explain: true,
  },
  {
    name: "departments-by-school",
    sql: "SELECT d.department_code, d.name, d.group_name, d.is_active, s.school_code, s.name AS school_name FROM departments d JOIN schools s ON s.id = d.school_id WHERE s.school_code = $1 ORDER BY d.department_code LIMIT 50",
    params: ["001"],
    explain: true,
  },
  {
    name: "admissions-by-year-program",
    sql: "SELECT a.id, a.year, ap.program_type, a.quota, s.school_code, s.name AS school_name, d.department_code, d.name AS department_name FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs ap ON ap.id = a.program_id WHERE a.year = $1 AND ap.program_type = $2 ORDER BY s.school_code, d.department_code LIMIT 100",
    params: [115, "application"],
    explain: true,
  },
  {
    name: "admission-detail",
    sql: "SELECT a.id, a.year, ap.program_type, a.quota, a.final_quota, a.first_stage_weight, a.second_stage_weight, a.source_url, s.school_code, s.name AS school_name, d.department_code, d.name AS department_name, d.group_name, ds.source_name, ds.source_type, ds.data_version FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs ap ON ap.id = a.program_id LEFT JOIN data_sources ds ON ds.id = a.source_id WHERE a.id = $1",
    params: ["00000000-0000-0000-0000-000000000000"],
    explain: true,
  },
  {
    name: "screening-rules-by-department",
    sql: "SELECT x.position, x.subject, x.requirement, x.multiplier, x.score_method, x.status, x.source_text FROM screening_subject_rules x JOIN department_admissions a ON a.id = x.admission_id JOIN departments d ON d.id = a.department_id WHERE a.year = $1 AND d.department_code = $2 ORDER BY x.position",
    params: [115, "001032"],
    explain: true,
  },
  {
    name: "second-stage-items",
    sql: "SELECT ssi.position, ssi.name, ssi.requirement, ssi.weight, ssi.item_type, ssi.description FROM second_stage_items ssi JOIN department_admissions a ON a.id = ssi.admission_id WHERE a.id = $1 ORDER BY ssi.position",
    params: ["00000000-0000-0000-0000-000000000000"],
    explain: true,
  },
  {
    name: "fit-check-batch-query",
    sql: "SELECT s.school_code, d.department_code, d.name AS dept_name, a.source_url, ds.data_version FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs ap ON ap.id = a.program_id LEFT JOIN data_sources ds ON ds.id = a.source_id WHERE a.year = $1 AND ap.program_type = $2 ORDER BY s.school_code, d.department_code LIMIT 200",
    params: [115, "application"],
    explain: true,
  },
];

function formatPlan(rows: any[]): string {
  return rows.map((r) => r["QUERY PLAN"] || r["QUERY PLAN:"] || JSON.stringify(r)).join("\n");
}

function extractIndexUsage(planText: string): string[] {
  const indexes: string[] = [];
  const idxMatches = planText.match(/Index (Scan|Only Scan|Cond) using ([^\s]+)/g);
  if (idxMatches) {
    for (const m of idxMatches) {
      const match = m.match(/using ([^\s]+)/);
      if (match) indexes.push(match[1]);
    }
  }
  return [...new Set(indexes)];
}

function hasSeqScan(planText: string): boolean {
  return /Seq Scan/.test(planText);
}

async function main() {
  const outDir = path.join(process.cwd(), "data", "research", "ocr-inventory");
  fs.mkdirSync(outDir, { recursive: true });

  const url = process.env.DATABASE_URL;
  const measurements: QueryMeasurement[] = [];

  if (!url) {
    const report: PerformanceReport = {
      generatedAt: new Date().toISOString(),
      environment: "no-connection",
      measurements: [],
      summary: {
        totalQueries: MEASUREMENTS.length,
        successful: 0,
        failed: 0,
        avgExecutionTimeMs: null,
        maxExecutionTimeMs: null,
        queriesWithSeqScan: 0,
        queriesMissingIndexes: [],
      },
      recommendations: ["DATABASE_URL not set; cannot measure formal Neon performance. BLOCKED."],
    };
    writeReport(report);
    return;
  }

  const client = new pg.Client({ connectionString: url });
  await client.connect();

  try {
    for (const m of MEASUREMENTS) {
      const meas: QueryMeasurement = {
        name: m.name,
        sql: m.sql,
        params: m.params,
        executionTimeMs: null,
        rowCount: null,
        explainPlan: null,
        error: null,
        indexUsage: [],
        seqScan: false,
      };

      // Execute EXPLAIN ANALYZE (read-only, safe for SELECT)
      if (m.explain) {
        try {
          const explainSql = `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) ${m.sql}`;
          const start = Date.now();
          const er = await client.query(explainSql, m.params);
          meas.executionTimeMs = Date.now() - start;
          meas.explainPlan = formatPlan(er.rows);
          meas.indexUsage = extractIndexUsage(meas.explainPlan);
          meas.seqScan = hasSeqScan(meas.explainPlan);
        } catch (e) {
          meas.error = String(e).slice(0, 300);
        }
      }

      // Execute actual query for row count
      try {
        const start = Date.now();
        const r = await client.query(m.sql, m.params);
        meas.executionTimeMs = Date.now() - start;
        meas.rowCount = r.rowCount;
      } catch (e) {
        if (!meas.error) meas.error = String(e).slice(0, 300);
      }

      measurements.push(meas);
    }
  } finally {
    await client.end();
  }

  const successful = measurements.filter((m) => !m.error && m.executionTimeMs != null).length;
  const failed = measurements.filter((m) => !!m.error).length;
  const times = measurements.filter((m) => m.executionTimeMs != null).map((m) => m.executionTimeMs!);
  const avgTime = times.length > 0 ? times.reduce((a, b) => a + b, 0) / times.length : null;
  const maxTime = times.length > 0 ? Math.max(...times) : null;
  const seqScanQueries = measurements.filter((m) => m.seqScan).length;
  const missingIndexes = measurements.filter((m) => m.seqScan && !m.error).map((m) => m.name);

  const recommendations: string[] = [];
  if (seqScanQueries > 0) {
    recommendations.push(`${seqScanQueries} 個查詢使用 Seq Scan，考慮為 WHERE/JOIN 欄位加索引`);
  }
  if (missingIndexes.length > 0) {
    recommendations.push(`缺少索引的查詢: ${missingIndexes.join(", ")}`);
  }
  if (avgTime != null && avgTime > 100) {
    recommendations.push(`平均查詢時間 ${avgTime.toFixed(1)}ms 超過 100ms，建議優化熱門查詢`);
  }
  if (recommendations.length === 0) {
    recommendations.push("查詢效能正常，無明顯索引缺失。");
  }

  const report: PerformanceReport = {
    generatedAt: new Date().toISOString(),
    environment: "formal-neon",
    measurements,
    summary: {
      totalQueries: measurements.length,
      successful,
      failed,
      avgExecutionTimeMs: avgTime,
      maxExecutionTimeMs: maxTime,
      queriesWithSeqScan: seqScanQueries,
      queriesMissingIndexes: missingIndexes,
    },
    recommendations,
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(outDir, `db-performance-${stamp}.json`);
  const mdPath = path.join(outDir, `db-performance-${stamp}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));

  const lines = [
    "# 正式 Neon 查詢效能量測?�報? (P7.3 E1/E2)",
    "",
    `?��??��?: ${report.generatedAt}`,
    `環境: ${report.environment}`,
    "",
    "## 摘要",
    "",
    `| 項目 | 結果 |`,
    `|---|---|`,
    `| 查詢總數 | ${report.summary.totalQueries} |`,
    `| 成功 | ${report.summary.successful} |`,
    `| 失敗 | ${report.summary.failed} |`,
    `| 平均執行時間 | ${report.summary.avgExecutionTimeMs != null ? report.summary.avgExecutionTimeMs.toFixed(2) + "ms" : "N/A"} |`,
    `| 最大執行時間 | ${report.summary.maxExecutionTimeMs != null ? report.summary.maxExecutionTimeMs.toFixed(2) + "ms" : "N/A"} |`,
    `| 使用 Seq Scan 的查詢 | ${report.summary.queriesWithSeqScan} |`,
    "",
    "## 查詢明細",
    "",
    "| 查詢名稱 | 執行時間(ms) | 回傳筆數 | 索引使用 | Seq Scan | 錯誤 |",
    "|---|---|---|---|---|---|",
  ];

  for (const m of report.measurements) {
    lines.push(
      `| ${m.name} | ${m.executionTimeMs != null ? m.executionTimeMs.toFixed(2) : "N/A"} | ` +
      `${m.rowCount ?? "N/A"} | ${m.indexUsage.join(",") || "—"} | ${m.seqScan ? "是" : "否"} | ${m.error ?? "—"} |`,
    );
  }

  lines.push("", "## 執行計畫 (EXPLAIN ANALYZE)", "");
  for (const m of report.measurements) {
    if (m.explainPlan) {
      lines.push(`### ${m.name}`);
      lines.push("```");
      lines.push(m.explainPlan);
      lines.push("```");
      lines.push("");
    }
  }

  lines.push("## 建議", "");
  for (const r of report.recommendations) {
    lines.push(`- ${r}`);
  }

  lines.push("", "## 限制說明", "");
  lines.push("- 所有查詢為唯讀，EXPLAIN ANALYZE 僅針對 SELECT，無副作用。");
  lines.push("- 未正式取得 Neon 執行計畫權限的項目標記為 BLOCKED。");

  fs.writeFileSync(mdPath, lines.join("\n"));

  console.log(JSON.stringify(report, null, 2));
  console.log(`Report: ${jsonPath}`);
  console.log(`Markdown: ${mdPath}`);
}

function writeReport(report: PerformanceReport) {
  const outDir = path.join(process.cwd(), "data", "research", "ocr-inventory");
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(outDir, `db-performance-${stamp}.json`);
  const mdPath = path.join(outDir, `db-performance-${stamp}.md`);
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));
  const lines = ["# 正式 Neon 查詢效能量測?�報? (P7.3 E1)", "", `?��??��?: ${report.generatedAt}`, "", "| 項目 | 結果 |", "|---|---|", `| 環境 | ${report.environment} |`, `| 查詢總數 | ${report.summary.totalQueries} |`, `| 成功 | ${report.summary.successful} |`, `| 失敗 | ${report.summary.failed} |`, "|", "## 建議", ""];
  for (const r of report.recommendations) lines.push(`- ${r}`);
  fs.writeFileSync(mdPath, lines.join("\n"));
  console.log(JSON.stringify(report, null, 2));
  console.log(`Report: ${jsonPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
