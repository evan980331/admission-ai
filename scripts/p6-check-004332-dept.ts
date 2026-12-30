/**
 * P6.1: Check what department 004332 is according to P5-A data.
 */
import fs from "node:fs";
import path from "node:path";

const SUMMARY_PATH = path.join(process.cwd(), "data", "processed", "official", "116", "application", "116-department-summary.json");

const summary = JSON.parse(fs.readFileSync(SUMMARY_PATH, "utf8")) as any;

const dept004332 = summary.departments.find((d: any) => d.解析結果?.departmentCode === "004332");
console.log("Department 004332 from P5-A:");
console.log(JSON.stringify(dept004332, null, 2));

// Also look at nearby departments from school 004
const school004 = summary.departments.filter((d: any) => d.schoolCode === "004" && d.解析結果?.departmentCode);
console.log("\nSchool 004 departments around 004332:");
const sorted = school004.sort((a: any, b: any) => (a.解析結果?.departmentCode || "").localeCompare(b.解析結果?.departmentCode || ""));
const idx = sorted.findIndex((d: any) => d.解析結果?.departmentCode === "004332");
if (idx >= 0) {
  for (let i = Math.max(0, idx - 3); i <= Math.min(sorted.length - 1, idx + 3); i++) {
    console.log(sorted[i].解析結果?.departmentCode, sorted[i].解析結果?.departmentName, "-", sorted[i].欄位?.招生名額);
  }
}

// Check the raw HTML around the title
const HTML_PATH = "data/raw/official/116/application/departments/116_004332.htm";
const buf = fs.readFileSync(HTML_PATH);
const latin1 = buf.toString("latin1");

// Find the title cell
const titleIdx = latin1.indexOf('bgcolor="#1A4899"');
if (titleIdx >= 0) {
  const afterTitle = latin1.slice(titleIdx, titleIdx + 500);
  console.log("\n=== Title cell area (latin1) ===");
  console.log(afterTitle);
  
  // Find the text between <b> and </b> in the title
  const bStart = afterTitle.indexOf("<b>");
  const bEnd = afterTitle.indexOf("</b>");
  if (bStart >= 0 && bEnd >= 0) {
    const titleText = afterTitle.slice(bStart + 3, bEnd);
    console.log("\n=== Title text (raw bytes between <b> tags) ===");
    const titleBuf = buf.slice(titleIdx + bStart + 3, titleIdx + bEnd);
    console.log("Hex:", titleBuf.toString("hex"));
    console.log("As Big5:", new TextDecoder("big5", { fatal: false }).decode(titleBuf));
    console.log("As UTF-8:", titleBuf.toString("utf8"));
    console.log("As latin1:", titleBuf.toString("latin1"));
  }
}
