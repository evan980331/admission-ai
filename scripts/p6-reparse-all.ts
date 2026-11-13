/**
 * P6.3: 重新解析所有 2,161 筆成功解析的 116 Detail HTML
 * 使用修復後的 Parser，重新產生 detail JSON 和警告
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { parseDetailHtml } from "@/data/importers/official/application115/detail/parser";
import { validateDetail } from "@/data/importers/official/application115/detail/validator";

const RAW_DIR = path.join(process.cwd(), "data", "raw", "official", "116", "application", "departments");
const OUT_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application", "detail");
const MANIFEST_PATH = path.join(process.cwd(), "data", "processed", "official", "116", "application", "116-detail-parse-manifest.json");

interface ManifestEntry {
  departmentCode: string;
  schoolCode: string;
  parseStatus: string;
  layoutVersion: string;
  sourceHtmlSha256: string;
  outputFile: string;
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) as {
    entries: ManifestEntry[];
  };

  const successEntries = manifest.entries.filter((e) => e.parseStatus === "success");
  console.log(`Re-parsing ${successEntries.length} entries...`);

  let reparseSuccess = 0;
  let reparseFail = 0;
  let totalWarnings = 0;
  let totalErrors = 0;
  const warningByCheck: Record<string, number> = {};
  const warningByLayout: Record<string, number> = {};
  const errors: any[] = [];

  for (const entry of successEntries) {
    const htmlFile = path.join(RAW_DIR, `116_${entry.departmentCode}.htm`);
    if (!fs.existsSync(htmlFile)) {
      reparseFail++;
      errors.push({ departmentCode: entry.departmentCode, reason: "HTML file not found" });
      continue;
    }

    const html = fs.readFileSync(htmlFile, "utf8");
    const parsed = parseDetailHtml(html, {
      sourceUrl: entry.outputFile ? `https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html/116_${entry.departmentCode}.htm?v=1.0` : "",
      retrievedAt: new Date().toISOString(),
      dataVersion: "p6.3-reparse-20261113",
      academicYear: 116,
    });

    if (!parsed.record) {
      reparseFail++;
      errors.push({ departmentCode: entry.departmentCode, reason: "Parse failed", issues: parsed.issues });
      continue;
    }

    // Run validator
    const validationIssues = validateDetail(parsed.record);
    parsed.issues.push(...validationIssues);

    // Count warnings and errors
    for (const issue of parsed.issues) {
      if (issue.level === "warning") {
        totalWarnings++;
        warningByCheck[issue.check] = (warningByCheck[issue.check] || 0) + 1;
        warningByLayout[entry.layoutVersion] = (warningByLayout[entry.layoutVersion] || 0) + 1;
      } else {
        totalErrors++;
      }
    }

    // Update the record with reparse info
    parsed.record.parserVersion = "official-detail-parser-v0.2.0";
    parsed.record.dataVersion = "p6.3-reparse-20261113";

    // Write updated detail JSON
    const outPath = path.join(OUT_DIR, entry.outputFile);
    fs.writeFileSync(outPath, JSON.stringify(parsed.record, null, 2));

    reparseSuccess++;
  }

  console.log(`\n=== Re-parse Results ===`);
  console.log(`Success: ${reparseSuccess}`);
  console.log(`Fail: ${reparseFail}`);
  console.log(`Total warnings: ${totalWarnings}`);
  console.log(`Total errors: ${totalErrors}`);
  console.log(`\nWarnings by check:`);
  for (const [check, count] of Object.entries(warningByCheck).sort(([,a],[,b]) => b - a)) {
    console.log(`  ${check}: ${count}`);
  }
  console.log(`\nWarnings by layout:`);
  for (const [layout, count] of Object.entries(warningByLayout)) {
    console.log(`  ${layout}: ${count}`);
  }

  if (errors.length > 0) {
    console.log(`\nErrors:`);
    for (const e of errors.slice(0, 10)) {
      console.log(`  ${e.departmentCode}: ${e.reason}`);
    }
  }

  // Write updated manifest
  const updatedManifest = {
    ...manifest,
    generatedAt: new Date().toISOString(),
    parserVersion: "official-detail-parser-v0.2.0",
    successCount: reparseSuccess,
    parseErrorCount: reparseFail,
    warningCount: totalWarnings,
    errorCount: totalErrors,
  };
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(updatedManifest, null, 2));
  console.log(`\nUpdated manifest: ${MANIFEST_PATH}`);
}

main();
