/**
 * P6.1: 004332 編碼異常診斷與修復
 *
 * 診斷結果：
 * - 原始 HTML 宣告 charset=utf-8，但實際內容為「重複 UTF-8 編碼」（double UTF-8 encoding）
 * - 發生機制：原始 UTF-8 位元組被誤當作 Latin1 解讀，再重新編碼為 UTF-8
 * - UTF-8 直接解碼：0 個中文字符，無法找到「校系代碼」
 * - 雙重解碼（UTF-8 → Latin1 → UTF-8）：739 個中文字符，可正確解析
 *
 * 修復策略：
 * 1. 絕不修改原始 HTML 檔案
 * 2. 讀取原始 bytes，以 UTF-8 解碼得到 mojibake 字串
 * 3. 將 mojibake 字串以 Latin1 重新解讀為位元組（還原原始 UTF-8）
 * 4. 將位元組以 UTF-8 解碼得到正確文字
 * 5. 另存修復副本，保存原始 SHA256 與修復後 SHA256
 * 6. 重新解析修復後的 HTML
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { parseDetailHtml } from "@/data/importers/official/application115/detail/parser";
import { validateDetail } from "@/data/importers/official/application115/detail/validator";

const ORIGINAL_HTML = path.join(process.cwd(), "data", "raw", "official", "116", "application", "departments", "116_004332.htm");
const ORIGINAL_META = path.join(process.cwd(), "data", "raw", "official", "116", "application", "departments", "116_004332.htm.meta.json");
const REPAIR_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application", "encoding-repair");
const REPAIRED_HTML = path.join(REPAIR_DIR, "116_004332.double-utf8-fixed.htm");
const REPAIR_REPORT = path.join(REPAIR_DIR, "116-004332-encoding-repair.json");

function main() {
  const report: any = {
    academicYear: 116,
    departmentCode: "004332",
    schoolCode: "004",
    generatedAt: new Date().toISOString(),
    originalFile: ORIGINAL_HTML,
    repairedFile: REPAIRED_HTML,
    issueType: "double-utf8-encoding",
    issueDescription:
      "原始 UTF-8 位元組被誤當作 Latin1 解讀並重新編碼為 UTF-8（雙重編碼）。" +
      "修復方式：讀取為 UTF-8 字串 → 以 Latin1 重新解讀為位元組 → 以 UTF-8 解碼。",
  };

  // 1. 讀取原始 HTML bytes
  const originalBuf = fs.readFileSync(ORIGINAL_HTML);
  const originalSha256 = crypto.createHash("sha256").update(originalBuf).digest("hex");
  report.originalSize = originalBuf.length;
  report.originalSha256 = originalSha256;

  const meta = JSON.parse(fs.readFileSync(ORIGINAL_META, "utf8"));
  report.originalMetaSha256 = meta.sha256;
  report.sha256Match = report.originalSha256 === report.originalMetaSha256;

  // 2. 檢查 BOM
  report.hasBOM = originalBuf[0] === 0xEF && originalBuf[1] === 0xBB && originalBuf[2] === 0xBF;
  report.first20BytesHex = originalBuf.slice(0, 20).toString("hex");

  // 3. 檢查 HTML charset 宣告
  const latin1 = originalBuf.toString("latin1");
  const charsetMatch = latin1.match(/charset[\s]*=[\s]*['"]([^'\"\s]+)/i);
  report.declaredCharset = charsetMatch ? charsetMatch[1] : "none";
  const metaMatch = latin1.match(/<meta[^>]*charset[^>]*>/i);
  report.metaCharsetTag = metaMatch ? metaMatch[0] : "none";

  // 4. UTF-8 直接解碼（錯誤方式 - 產生 mojibake）
  const utf8Text = originalBuf.toString("utf8");
  report.utf8DirectDecode = {
    chineseCharCount: (utf8Text.match(/[\u4e00-\u9fff]/g) || []).length,
    hasReplacementChar: utf8Text.includes("\uFFFD"),
    hasDeptCode: utf8Text.includes("校系代碼"),
    hasSchoolName: utf8Text.includes("國立成功大學"),
    conclusion: "直接 UTF-8 解碼失敗，0 個中文字符，確認雙重編碼",
  };

  // 5. 雙重解碼修復：UTF-8 字串 → Latin1 位元組 → UTF-8 解碼
  const recoveredBytes = Buffer.from(utf8Text, "latin1");
  const repairedText = recoveredBytes.toString("utf8");

  report.repairMethod = "double-utf8-decode";
  report.repairSteps = [
    "讀取原始 bytes 為 UTF-8 字串（產生 mojibake）",
    "將 mojibake 字串以 Latin1 編碼為位元組（還原原始 UTF-8 位元組）",
    "將位元組以 UTF-8 解碼為正確文字",
  ];

  // 6. 建立修復副本（不覆蓋原始檔）
  fs.mkdirSync(REPAIR_DIR, { recursive: true });
  const repairedBuf = Buffer.from(repairedText, "utf8");
  fs.writeFileSync(REPAIRED_HTML, repairedBuf);

  const repairedSha256 = crypto.createHash("sha256").update(repairedBuf).digest("hex");
  report.repairedSize = repairedBuf.length;
  report.repairedSha256 = repairedSha256;
  report.repairedTextCharset = "utf-8";

  // 7. 驗證修復後的 HTML
  report.repairedVerification = {
    chineseCharCount: (repairedText.match(/[\u4e00-\u9fff]/g) || []).length,
    hasDeptCode: repairedText.includes("校系代碼"),
    hasDeptCodeValue: repairedText.includes("004332"),
    hasSchoolName: repairedText.includes("國立成功大學"),
    hasDeptName: repairedText.includes("企業管理學系"),
    hasReplacementChar: repairedText.includes("\uFFFD"),
    hasBasicSection: repairedText.includes('id="BASIC"'),
    hasTitleCell: repairedText.includes('bgcolor="#1A4899"'),
  };

  // 8. 重新解析修復後的 HTML
  const parseResult = parseDetailHtml(repairedText, {
    sourceUrl: "https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html/116_004332.htm?v=1.0",
    retrievedAt: new Date().toISOString(),
    dataVersion: "p6.1-double-utf8-fix-20261113",
    academicYear: 116,
  });

  report.parserResult = {
    record: parseResult.record ? {
      departmentCode: parseResult.record.departmentCode,
      schoolCode: parseResult.record.schoolCode,
      schoolName: parseResult.record.schoolName,
      departmentName: parseResult.record.departmentName,
      quota: parseResult.record.quota,
      genderRequirement: parseResult.record.genderRequirement,
      subjectRequirementsCount: parseResult.record.subjectRequirements.length,
      secondStageItemsCount: parseResult.record.secondStageItems.length,
      extraQuotas: parseResult.record.extraQuotas,
    } : null,
    issues: parseResult.issues,
    parseSuccess: parseResult.record !== null,
  };

  // 9. 執行 validator
  if (parseResult.record) {
    const validationIssues = validateDetail(parseResult.record);
    report.validationIssues = validationIssues;
    report.validationErrorCount = validationIssues.filter((i) => i.level === "error").length;
    report.validationWarningCount = validationIssues.filter((i) => i.level === "warning").length;
  }

  // 10. 對照原始（錯誤編碼）解析結果
  report.comparison = {
    originalParseStatus: "error (departmentCode missing - no 校系代碼 in #BASIC)",
    repairedParseStatus: report.parserResult.parseSuccess ? "success" : "error",
    originalDepartmentCode: null,
    repairedDepartmentCode: report.parserResult.record?.departmentCode ?? null,
  };

  // 11. 確認不是亂碼轉成看似正常文字（sanity check）
  const sanityChecks = [
    { field: "departmentCode", expected: "004332", actual: report.parserResult.record?.departmentCode, pass: report.parserResult.record?.departmentCode === "004332" },
    { field: "schoolCode", expected: "004", actual: report.parserResult.record?.schoolCode, pass: report.parserResult.record?.schoolCode === "004" },
    { field: "schoolName", expected: "國立成功大學", actual: report.parserResult.record?.schoolName, pass: report.parserResult.record?.schoolName === "國立成功大學" },
    { field: "departmentName", expected: "企業管理學系", actual: report.parserResult.record?.departmentName, pass: report.parserResult.record?.departmentName === "企業管理學系" },
    { field: "quota", expected: 15, actual: report.parserResult.record?.quota, pass: report.parserResult.record?.quota === 15 },
  ];
  report.sanityCheck = sanityChecks;
  report.allSanityChecksPass = sanityChecks.every((s) => s.pass);
  report.isLikelyCorrect =
    report.parserResult.parseSuccess &&
    report.allSanityChecksPass &&
    report.repairedVerification.hasDeptCode &&
    report.repairedVerification.hasSchoolName;

  // 12. 輸出報告
  fs.writeFileSync(REPAIR_REPORT, JSON.stringify(report, null, 2));

  console.log("=== 004332 編碼修復報告 ===");
  console.log(`原始 SHA256: ${originalSha256}`);
  console.log(`修復後 SHA256: ${repairedSha256}`);
  console.log(`UTF-8 直接解碼中文字符: ${report.utf8DirectDecode.chineseCharCount} (有DeptCode: ${report.utf8DirectDecode.hasDeptCode})`);
  console.log(`雙重解碼後中文字符: ${report.repairedVerification.chineseCharCount}`);
  console.log(`修復後有校系代碼: ${report.repairedVerification.hasDeptCode}`);
  console.log(`修復後有校名: ${report.repairedVerification.hasSchoolName}`);
  console.log(`解析成功: ${report.parserResult.parseSuccess}`);
  if (report.parserResult.record) {
    console.log(`  校系代碼: ${report.parserResult.record.departmentCode}`);
    console.log(`  學校代碼: ${report.parserResult.record.schoolCode}`);
    console.log(`  學校名稱: ${report.parserResult.record.schoolName}`);
    console.log(`  系所名稱: ${report.parserResult.record.departmentName}`);
    console.log(`  招生名額: ${report.parserResult.record.quota}`);
  }
  console.log(`Parser issues: ${JSON.stringify(report.parserResult.issues)}`);
  console.log(`Validation: ${report.validationErrorCount} errors, ${report.validationWarningCount} warnings`);
  console.log(`所有 Sanity Check 通過: ${report.allSanityChecksPass}`);
  console.log(`修復可信: ${report.isLikelyCorrect}`);
  console.log(`\n報告輸出: ${REPAIR_REPORT}`);
  console.log(`修復 HTML: ${REPAIRED_HTML}`);
}

main();
