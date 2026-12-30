import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const FILE = "data/raw/official/116/application/departments/116_004332.htm";
const META = "data/raw/official/116/application/departments/116_004332.htm.meta.json";

const buf = fs.readFileSync(FILE);
const meta = JSON.parse(fs.readFileSync(META, "utf8"));

console.log("=== 004332 Encoding Diagnosis ===");
console.log("File size:", buf.length);
console.log("First 20 bytes hex:", buf.slice(0, 20).toString("hex"));
console.log("Has UTF-8 BOM (EF BB BF):", buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF);
console.log("Meta SHA256:", meta.sha256);
console.log("Actual SHA256:", crypto.createHash("sha256").update(buf).digest("hex"));
console.log("SHA256 match:", meta.sha256 === crypto.createHash("sha256").update(buf).digest("hex"));

const text = buf.toString("utf8");
const charsetMatch = text.match(/charset[\s]*=[\s]*['"]([^'\"\s]+)/i);
console.log("Charset declared (regex):", charsetMatch ? charsetMatch[1] : "none");
const metaMatch = text.match(/<meta[^>]*charset[^>]*>/i);
console.log("Meta charset tag:", metaMatch ? metaMatch[0].slice(0, 200) : "none");
console.log("Contains replacement char U+FFFD:", text.includes("\uFFFD"));
console.log("Contains typical mojibake (Ã, â€, etc.):", /Ã|â€|Ã©|Ã±/.test(text));

// Count non-ASCII bytes
let nonAsciiBytes = 0;
for (let i = 0; i < buf.length; i++) {
  if (buf[i] > 0x7F) nonAsciiBytes++;
}
console.log("Non-ASCII bytes:", nonAsciiBytes, "of", buf.length);

// Look for Chinese characters
const chineseMatches = text.match(/[\u4e00-\u9fff]/g);
console.log("Chinese characters found:", chineseMatches ? chineseMatches.length : 0);
console.log("Sample Chinese text:", chineseMatches ? chineseMatches.slice(0, 20).join("") : "none");

// Try to find 校系代碼
const hasDeptCode = text.includes("校系代碼");
console.log("Contains '校系代碼':", hasDeptCode);

// Look for the title cell pattern
const hasTitleCell = text.includes('bgcolor="#1A4899"');
console.log("Has title cell (bgcolor=#1A4899):", hasTitleCell);

// Look for #BASIC section
const hasBasic = text.includes('id="BASIC"');
console.log("Has #BASIC section:", hasBasic);

// Show first 3000 chars around the body
const bodyStart = text.indexOf("<BODY>");
if (bodyStart >= 0) {
  console.log("\n=== Body content (first 3000 chars) ===");
  console.log(text.slice(bodyStart, bodyStart + 3000));
} else {
  console.log("\n=== Full text (first 3000 chars) ===");
  console.log(text.slice(0, 3000));
}
