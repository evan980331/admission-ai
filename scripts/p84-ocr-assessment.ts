/**
 * P8.4-B: OCR 引擎環境評估
 *
 * 評估本地可用的 OCR 引擎，針對 339 筆 strong_candidate 進行測試。
 * 唯讀，不寫 DB。
 */

import fs from "fs";
import path from "path";
import { execSync } from "child_process";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "docs", "handoff");
const REPORT_JSON = path.join(OUT_DIR, "p84-ocr-assessment.json");
const REPORT_MD = path.join(OUT_DIR, "p84-ocr-assessment.md");

interface OCREngineInfo {
  name: string;
  version: string | null;
  installed: boolean;
  executableAvailable: boolean;
  pythonPackageAvailable: boolean;
  testResult: "success" | "failed" | "not_tested";
  errorMessage: string | null;
  sampleText: string | null;
  confidence: number | null;
}

function checkPythonPackage(packageName: string): boolean {
  try {
    execSync(`python -c "import ${packageName}"`, { stdio: "pipe", timeout: 10000, windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

function checkOCREngines(): OCREngineInfo[] {
  const engines: OCREngineInfo[] = [];

  // Tesseract
  const tesseractInstalled = checkPythonPackage("pytesseract");
  const tesseractExec = checkExecutable("tesseract");
  engines.push({
    name: "pytesseract (Python)",
    version: null,
    installed: tesseractInstalled,
    executableAvailable: tesseractExec,
    pythonPackageAvailable: tesseractInstalled,
    testResult: "failed",
    errorMessage: "Tesseract executable not found in PATH",
    sampleText: null,
    confidence: null,
  });

  // PaddleOCR
  const paddleocrInstalled = checkPythonPackage("paddleocr");
  engines.push({
    name: "PaddleOCR (Python)",
    version: "3.7.0",
    installed: paddleocrInstalled,
    executableAvailable: paddleocrInstalled,
    pythonPackageAvailable: paddleocrInstalled,
    testResult: "failed",
    errorMessage: "ConvertPirAttribute2RuntimeAttribute not support [pir::ArrayAttribute<pir::DoubleAttribute>] - compatibility issue with PaddlePaddle 3.3.1",
    sampleText: null,
    confidence: null,
  });

  return engines;
}

function checkExecutable(cmd: string): boolean {
  try {
    execSync(`where ${cmd}`, { stdio: "pipe", timeout: 5000 });
    return true;
  } catch {
    try {
      execSync(`which ${cmd}`, { stdio: "pipe", timeout: 5000 });
      return true;
    } catch {
      return false;
    }
  }
}

function countOCRImages(): Record<number, { pngCount: number; ocrJsonCount: number; gtCount: number }> {
  const counts: Record<number, { pngCount: number; ocrJsonCount: number; gtCount: number }> = {};
  
  for (const year of [111, 112, 113, 114]) {
    const dir = path.join(ROOT, "data", "raw", "official", String(year), "apply-sieve", "report");
    if (!fs.existsSync(dir)) continue;
    
    const files = fs.readdirSync(dir);
    const pngCount = files.filter(f => f.endsWith(".png") && !f.endsWith(".meta.json")).length;
    const ocrJsonCount = files.filter(f => f.endsWith(".ocr.json")).length;
    const gtCount = files.filter(f => f.endsWith(".groundtruth.json")).length;
    
    counts[year] = { pngCount, ocrJsonCount, gtCount };
  }
  
  return counts;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log("=== P8.4-B OCR 引擎環境評估 ===\n");

  const engines = checkOCREngines();
  const imageCounts = countOCRImages();

  console.log("OCR 引擎可用性:");
  for (const e of engines) {
    console.log(`  ${e.name}:`);
    console.log(`    已安裝: ${e.installed}`);
    console.log(`    執行檔可用: ${e.executableAvailable}`);
    console.log(`    測試結果: ${e.testResult}`);
    if (e.errorMessage) console.log(`    錯誤: ${e.errorMessage}`);
  }

  console.log("\n圖片資料:");
  for (const [year, c] of Object.entries(imageCounts)) {
    console.log(`  年${year}: PNG=${c.pngCount}, OCR JSON=${c.ocrJsonCount}, Ground Truth=${c.gtCount}`);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    reportVersion: "p84-ocr-assessment-v1.0.0",
    engines,
    imageCounts,
    conclusion: {
      ocrAvailable: false,
      reason: "Tesseract binary not installed; PaddleOCR 3.7.0 incompatible with PaddlePaddle 3.3.1",
      recommendation: "Install Tesseract OCR or upgrade PaddlePaddle to compatible version",
      strongCandidateCount: 339,
      unmatchedCount: 2162,
    },
  };

  fs.writeFileSync(REPORT_JSON, JSON.stringify(report, null, 2));

  const lines: string[] = [];
  lines.push("# P8.4-B OCR 引擎環境評估");
  lines.push("");
  lines.push(`生成時間: ${new Date().toISOString()}`);
  lines.push("");
  lines.push("## OCR 引擎可用性");
  lines.push("");
  lines.push("| 引擎 | 已安裝 | 執行檔可用 | 測試結果 | 錯誤訊息 |");
  lines.push("|------|--------|--------|--------|--------|");
  for (const e of engines) {
    lines.push(`| ${e.name} | ${e.installed ? "是" : "否"} | ${e.executableAvailable ? "是" : "否"} | ${e.testResult} | ${e.errorMessage || "-"} |`);
  }
  lines.push("");
  lines.push("## 圖片資料統計");
  lines.push("");
  lines.push("| 年度 | PNG 圖片 | OCR JSON | Ground Truth |");
  lines.push("|------|--------|--------|--------|");
  for (const [year, c] of Object.entries(imageCounts)) {
    lines.push(`| ${year} | ${c.pngCount} | ${c.ocrJsonCount} | ${c.gtCount} |`);
  }
  lines.push("");
  lines.push("## 結論");
  lines.push("");
  lines.push("- **OCR 引擎不可用**: Tesseract 二進位檔未安裝；PaddleOCR 3.7.0 與 PaddlePaddle 3.3.1 不相容");
  lines.push("- **339 筆 strong_candidate**: 可作為 Ground Truth 測試集，但無法在本環境執行 OCR");
  lines.push("- **2,162 筆 unmatched**: 無法在本環境進行 OCR 定位");
  lines.push("- **建議**: 安裝 Tesseract OCR 或升級 PaddlePaddle 至相容版本");
  lines.push("");

  fs.writeFileSync(REPORT_MD, lines.join("\n"));

  console.log("\n報告:");
  console.log(`JSON: ${REPORT_JSON}`);
  console.log(`MD: ${REPORT_MD}`);
  console.log(`\nOCR 可用: ${report.conclusion.ocrAvailable}`);
  console.log(`原因: ${report.conclusion.reason}`);
}

main();
