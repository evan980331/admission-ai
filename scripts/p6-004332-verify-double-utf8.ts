/**
 * P6.1: Verify double UTF-8 encoding theory for 004332.
 * 
 * Theory: Original UTF-8 bytes were interpreted as Latin1 and re-encoded as UTF-8.
 * Fix: Read as UTF-8 → interpret as Latin1 → decode as UTF-8.
 */
import fs from "node:fs";
import crypto from "node:crypto";
import { parseDetailHtml } from "@/data/importers/official/application115/detail/parser";
import { validateDetail } from "@/data/importers/official/application115/detail/validator";

const FILE = "data/raw/official/116/application/departments/116_004332.htm";
const FIXED_HTML = "data/processed/official/116/application/encoding-repair/116_004332.double-utf8-fixed.htm";

async function main() {
  const buf = fs.readFileSync(FILE);

  // Step 1: Read as UTF-8 (current approach - gives mojibake)
  const utf8Text = buf.toString("utf8");

  // Step 2: Interpret the mojibake as Latin1 to recover original UTF-8 bytes
  const recoveredBytes = Buffer.from(utf8Text, "latin1");

  // Step 3: Decode recovered bytes as UTF-8
  const fixedText = recoveredBytes.toString("utf8");

  console.log("=== Double UTF-8 Encoding Verification ===\n");
  console.log("Step 1 - File as UTF-8 (mojibake):");
  console.log("  Chinese chars:", (utf8Text.match(/[\u4e00-\u9fff]/g) || []).length);
  console.log("  Has 校系代碼:", utf8Text.includes("校系代碼"));
  console.log("  Has 國立成功大學:", utf8Text.includes("國立成功大學"));

  console.log("\nStep 2 - Recovered bytes from Latin1 interpretation:");
  console.log("  Recovered bytes length:", recoveredBytes.length);

  console.log("\nStep 3 - Fixed text (double-decode):");
  console.log("  Chinese chars:", (fixedText.match(/[\u4e00-\u9fff]/g) || []).length);
  console.log("  Has 校系代碼:", fixedText.includes("校系代碼"));
  console.log("  Has 國立成功大學:", fixedText.includes("國立成功大學"));
  console.log("  Has 招生名額:", fixedText.includes("招生名額"));

  // Show context around 校系代碼
  const idx = fixedText.indexOf("校系代碼");
  if (idx >= 0) {
    console.log(`\n  Context around 校系代碼 (index ${idx}):`);
    console.log("  ...", fixedText.slice(Math.max(0, idx - 50), idx + 100), "...");
  }

  // Show school name
  const schoolIdx = fixedText.indexOf("國立成功大學");
  if (schoolIdx >= 0) {
    console.log(`\n  Context around 國立成功大學 (index ${schoolIdx}):`);
    console.log("  ...", fixedText.slice(Math.max(0, schoolIdx - 50), schoolIdx + 100), "...");
  }

  // Show BASIC section
  const basicIdx = fixedText.indexOf('id="BASIC"');
  if (basicIdx >= 0) {
    console.log(`\n  #BASIC section found at index ${basicIdx}`);
    console.log("  BASIC section preview:");
    console.log("  ", fixedText.slice(basicIdx, basicIdx + 500));
  }

  // Parse the fixed text
  const parseResult = parseDetailHtml(fixedText, {
    sourceUrl: "https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html/116_004332.htm?v=1.0",
    retrievedAt: new Date().toISOString(),
    dataVersion: "p6.1-double-utf8-fix-20261113",
    academicYear: 116,
  });

  console.log("\n=== Parser Result ===");
  console.log("Parse success:", parseResult.record !== null);
  if (parseResult.record) {
    console.log("  Department code:", parseResult.record.departmentCode);
    console.log("  School code:", parseResult.record.schoolCode);
    console.log("  School name:", parseResult.record.schoolName);
    console.log("  Department name:", parseResult.record.departmentName);
    console.log("  Quota:", parseResult.record.quota);
    console.log("  Gender:", parseResult.record.genderRequirement);
    console.log("  Subjects:", parseResult.record.subjectRequirements.length);
    console.log("  Stage 2 items:", parseResult.record.secondStageItems.length);
  }

  console.log("\nParser issues:", JSON.stringify(parseResult.issues));

  if (parseResult.record) {
    const validationIssues = validateDetail(parseResult.record);
    console.log("\nValidation errors:", validationIssues.filter(i => i.level === "error").length);
    console.log("Validation warnings:", validationIssues.filter(i => i.level === "warning").length);
    for (const v of validationIssues) {
      console.log(`  ${v.level}: ${v.check} - ${v.detail.slice(0, 100)}`);
    }
  }

  // Save the fixed HTML
  fs.mkdirSync("data/processed/official/116/application/encoding-repair", { recursive: true });
  const fixedBuf = Buffer.from(fixedText, "utf8");
  fs.writeFileSync(FIXED_HTML, fixedBuf);
  console.log(`\nFixed HTML saved to: ${FIXED_HTML}`);
  console.log(`Fixed SHA256: ${crypto.createHash("sha256").update(fixedBuf).digest("hex")}`);
}

main();
