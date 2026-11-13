/**
 * P6.3: Fix manifest and errors files after 004332 encoding repair.
 * 004332 was re-parsed successfully but the manifest/errors files still show old data.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const MANIFEST_PATH = path.join(process.cwd(), "data", "processed", "official", "116", "application", "116-detail-parse-manifest.json");
const ERRORS_PATH = path.join(process.cwd(), "data", "processed", "official", "116", "application", "116-detail-parse-errors.json");
const REPAIRED_HTML = path.join(process.cwd(), "data", "processed", "official", "116", "application", "encoding-repair", "116_004332.double-utf8-fixed.htm");
const DETAIL_OUT = path.join(process.cwd(), "data", "processed", "official", "116", "application", "detail", "116_004332.json");

import { parseDetailHtml } from "@/data/importers/official/application115/detail/parser";
import { validateDetail } from "@/data/importers/official/application115/detail/validator";

function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) as any;
  const errors = JSON.parse(fs.readFileSync(ERRORS_PATH, "utf8")) as any;

  // Re-parse 004332 using repaired HTML
  const repairedHtml = fs.readFileSync(REPAIRED_HTML, "utf8");
  const parsed = parseDetailHtml(repairedHtml, {
    sourceUrl: "https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html/116_004332.htm?v=1.0",
    retrievedAt: new Date().toISOString(),
    dataVersion: "p6.3-reparse-20261113",
    academicYear: 116,
  });

  if (parsed.record) {
    // Run validator
    const validationIssues = validateDetail(parsed.record);
    parsed.issues.push(...validationIssues);

    // Write updated detail JSON
    parsed.record.parserVersion = "official-detail-parser-v0.2.0";
    parsed.record.dataVersion = "p6.3-reparse-20261113";
    fs.writeFileSync(DETAIL_OUT, JSON.stringify(parsed.record, null, 2));
    console.log("Updated 116_004332.json with repaired parse result");
  }

  // Update manifest entry for 004332
  for (const entry of manifest.entries) {
    if (entry.departmentCode === "004332") {
      entry.parseStatus = "success";
      entry.layoutVersion = "layout-A";
      entry.outputFile = "116_004332.json";
      if (parsed.record) {
        entry.sourceHtmlSha256 = crypto.createHash("sha256").update(fs.readFileSync(REPAIRED_HTML)).digest("hex");
      }
      console.log("Updated manifest entry for 004332");
      break;
    }
  }

  // Update manifest counts
  manifest.successCount = manifest.entries.filter((e: any) => e.parseStatus === "success").length;
  manifest.parseErrorCount = manifest.entries.filter((e: any) => e.parseStatus === "error").length;
  manifest.warningCount = manifest.entries.reduce((acc: number, e: any) => acc + (e.warningCount ?? 0), 0);
  manifest.generatedAt = new Date().toISOString();

  // Update errors file - remove 004332 from error entries
  errors.entries = errors.entries.filter((e: any) => e.departmentCode !== "004332");
  errors.totalErrors = errors.entries.length;
  errors.notFoundCount = errors.entries.filter((e: any) => e.parseStatus === "not_found").length;
  errors.parseErrorCount = errors.entries.filter((e: any) => e.parseStatus === "error").length;

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  fs.writeFileSync(ERRORS_PATH, JSON.stringify(errors, null, 2));

  console.log(`\nManifest: successCount=${manifest.successCount}, parseErrorCount=${manifest.parseErrorCount}`);
  console.log(`Errors: totalErrors=${errors.totalErrors}, notFoundCount=${errors.notFoundCount}, parseErrorCount=${errors.parseErrorCount}`);
  console.log("Manifest and errors files updated.");
}

main();
