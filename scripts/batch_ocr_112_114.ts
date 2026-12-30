/**
 * batch_ocr_112_114.ts
 * 對 112~114 年度的所有 PNG 圖片執行完整 OCR 流程：
 *   1. p69-extract-cells.py 切格
 *   2. p69-batch-cells-ocr.ts --db  OCR + 寫入 Neon database
 *
 * 用法：
 *   npx tsx scripts/batch_ocr_112_114.ts [--year 112|113|114] [--limit N]
 *
 * 不加 --year 則處理 112、113、114 三個年度全部。
 * 加 --db 會寫入 database（預設不寫，僅預覽）。
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const ROOT = process.cwd();
const PYTHON = process.env.PYTHON ?? "python";
const EXTRACT_CELLS = path.join(ROOT, "scripts", "p69-extract-cells.py");
const BATCH_CELLS_OCR = path.join(ROOT, "scripts", "p69-batch-cells-ocr.ts");
// 使用無中文路徑的臨時目錄，避免 PowerShell 傳遞中文路徑給 Python 時亂碼
const SRC_ROOT = "C:\\Temp\\ocrtest\\batch_src";
const TMP_ROOT = path.join(ROOT, "data", "research", "p610", "batch-ocr-tmp");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
function flag(name: string): boolean {
  return process.argv.includes(name);
}

function ensureDir(p: string): void {
  fs.mkdirSync(p, { recursive: true });
}

async function main(): Promise<void> {
  const yearArg = arg("--year");
  const limit = Number(arg("--limit") ?? "0");
  const writeDb = flag("--db");

  const years = yearArg ? [Number(yearArg)] : [111, 112, 113, 114];
  for (const y of years) {
    if (![111, 112, 113, 114].includes(y)) {
      throw new Error(`--year must be one of 111, 112, 113, 114, got ${y}`);
    }
  }

  ensureDir(TMP_ROOT);

  let totalProcessed = 0;
  let totalFailed = 0;

  for (const year of years) {
    const photoDir = path.join(SRC_ROOT, String(year));
    if (!fs.existsSync(photoDir)) {
      console.log(`[${year}] 目錄不存在，跳過: ${photoDir}`);
      continue;
    }

    const files = fs
      .readdirSync(photoDir)
      .filter((f) => f.match(/^\d{3}_\d{3}\.png$/i))
      .sort();
    if (limit > 0) files.splice(limit);

    console.log(`\n===== 年度 ${year}: ${files.length} 張圖片 =====`);

    for (const file of files) {
      const school = file.match(/^(\d{3})_\d{3}\.png$/i)?.[1]!;
      const imagePath = path.join(photoDir, file);
      const cellsDir = path.join(TMP_ROOT, String(year), school, "cells");

      console.log(`\n--- ${year}_${school} ---`);

      // Step 1: 切格
      try {
        execFileSync(PYTHON, [EXTRACT_CELLS, imagePath, cellsDir], {
          encoding: "utf8",
          timeout: 60000,
          windowsHide: true,
          stdio: "pipe",
        });
      } catch (e) {
        console.error(`  切格失敗: ${e instanceof Error ? e.message : e}`);
        totalFailed++;
        continue;
      }

      const cellsJson = path.join(cellsDir, "cells.json");
      if (!fs.existsSync(cellsJson)) {
        console.error(`  cells.json 未產生，跳過`);
        totalFailed++;
        continue;
      }

      // Step 2: OCR + 寫入 DB（只跑 digits 和 decimal 欄位，精準度最高）
      const ocrArgs = [
        "tsx", BATCH_CELLS_OCR,
        cellsDir, imagePath, String(year), school,
        "--types", "digits,decimal",
      ];
      if (writeDb) ocrArgs.push("--db");

      const tsxBin = path.join(ROOT, "node_modules", "tsx", "dist", "cli.mjs");
      const tsxExists = fs.existsSync(tsxBin);
      const tsxCmd = tsxExists ? process.execPath : "npx";
      const tsxArgs = tsxExists ? [tsxBin, BATCH_CELLS_OCR, ...ocrArgs.slice(2)] : ocrArgs;

      const result = spawnSync(tsxCmd, tsxArgs, {
        encoding: "utf8",
        windowsHide: true,
        stdio: "pipe",
        timeout: 120000, // 只有 2 種 type，每張圖預計 30-60 秒
        maxBuffer: 256 * 1024 * 1024,
      });

      if (result.error) {
        console.error(`  OCR 啟動失敗: ${result.error.message}`);
        totalFailed++;
        continue;
      }
      if (result.status !== 0) {
        console.error(`  OCR 失敗 (exit ${result.status}): ${result.stderr?.slice(0, 300)}`);
        totalFailed++;
        continue;
      }

      const output = result.stdout?.toString() ?? "";
      const match = output.match(/(\d+) cells/);
      if (match) {
        console.log(`  完成: ${match[1]} 個cell`);
      }
      totalProcessed++;
    }
  }

  console.log(`\n===== 全部完成 =====`);
  console.log(`成功: ${totalProcessed} 張`);
  console.log(`失敗: ${totalFailed} 張`);
  console.log(`臨時檔案: ${TMP_ROOT}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.stack ?? e.message : String(e));
  process.exit(1);
});
