/**
 * P6.2 獨立證據驗證與回填候選評估 CLI (research_only, 唯讀 dry-run)
 *
 * 對目前所有待分類的 second_stage_items 執行批次獨立證據評估，
 * 產出 JSON 與 Markdown 報告，並評估回填候選（預設不執行正式回填）。
 *
 * 不寫入 second_stage_items；不修改 item_type；不匯入正式資料。
 * 重複執行不會產生重複證據紀錄（證據表採用 upsert，(item_id, rule_version) 唯一）。
 *
 * 用法：
 *   npx tsx scripts/p62-evidence-verification.ts [--year 115] [--out data/research/p62] [--dry-run]
 *
 * 範例：
 *   npx tsx scripts/p62-evidence-verification.ts --year 115 --out data/research/p62 --dry-run
 */

import dotenv from "dotenv";
import { Client } from "pg";

// 載入 .env.local（僅本地開發，不進 Git）
dotenv.config({ path: pathJoin(process.cwd(), ".env.local") });
import {
  inventoryEvidenceCandidates,
  generateEvidenceVerificationReport,
  writeEvidenceVerificationReport,
  EVIDENCE_VERIFICATION_POLICY_VERSION,
  CLASSIFIER_RULE_VERSION,
  type ItemEvidenceAssessment,
  type EvidenceVerificationOptions,
} from "../src/data/evidence/evidence-service";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function withTransaction<T>(fn: (client: any) => Promise<T>): Promise<T> {
  if (!url) {
    throw new Error("DATABASE_URL / DATABASE_URL_UNPOOLED not set");
  }
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();
  await c.query("BEGIN");
  try {
    const result = await fn(c);
    await c.query("ROLLBACK");
    return result;
  } catch (e) {
    try { await c.query("ROLLBACK"); } catch { /* ignore */ }
    throw e;
  } finally {
    await c.end();
  }
}

async function main(): Promise<void> {
  const year = Number(arg("--year") ?? "115");
  const outDir = arg("--out") ?? pathJoin("data", "research", "p62");
  const dryRun = arg("--dry-run") !== "false"; // 預設 dry-run

  if (!Number.isFinite(year) || year < 100 || year > 200) {
    console.error("--year 必須是 100–200 之間的整數");
    process.exit(2);
  }

  console.log(`P6.2 獨立證據驗證 CLI`);
  console.log(`  學年度：${year}`);
  console.log(`  輸出目錄：${outDir}`);
  console.log(`  執行模式：${dryRun ? "dry-run（唯讀，不寫入正式資料）" : "formal"}`);
  console.log(`  策略版本：${EVIDENCE_VERIFICATION_POLICY_VERSION}`);
  console.log(`  規則版本：${CLASSIFIER_RULE_VERSION}`);
  console.log("");

  let assessments: ItemEvidenceAssessment[] = [];
  let report: any;

  await withTransaction(async (c) => {
    assessments = await inventoryEvidenceCandidates(c, {
      academicYear: year,
      dryRun,
    });
    report = generateEvidenceVerificationReport(assessments, {
      academicYear: year,
      dryRun,
    });
  });

  const { jsonPath, mdPath } = await writeEvidenceVerificationReport(report, outDir);

  console.log("");
  console.log("=== P6.2 評估結果 ===");
  console.log(`候選項目總數：${report.totalItems}`);
  console.log(`已有獨立證據 (evidence_verified)：${report.independentlyVerifiedCount}`);
  console.log(`可安全回填候選：${report.backfillEligibleCount}`);
  console.log(`排除候選：${report.backfillExcludedCount}`);
  console.log(`已填 item_type：${report.alreadyTypedCount}`);
  console.log(`測試資料：${report.testDataCount}`);
  console.log(`原始文字受損：${report.corruptedTextCount}`);
  console.log(`映射不確定：${report.uncertainMappingCount}`);
  console.log("");
  console.log("排除原因：");
  for (const [reason, count] of Object.entries(report.exclusionReasons)) {
    console.log(`  ${reason}: ${count}`);
  }
  console.log("");
  console.log(`報告已輸出：`);
  console.log(`  JSON：${jsonPath}`);
  console.log(`  Markdown：${mdPath}`);
  console.log("");
  console.log("正式資料未變更（dry-run，ROLLBACK 已執行）。");
}

function pathJoin(...parts: string[]): string {
  const path = require("node:path");
  return path.join(...parts);
}

main().catch((e) => {
  console.error("P6.2 執行失敗:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
