import fs from "node:fs";
import crypto from "node:crypto";

const FILE = "data/raw/official/116/application/departments/116_004332.htm";
const buf = fs.readFileSync(FILE);

console.log("=== 004332 GB18030/GBK Decode Analysis ===\n");

// GB18030 decode - this produced the most Chinese chars with no replacement chars
const gb18030Decoder = new TextDecoder("gb18030");
const gbText = gb18030Decoder.decode(buf);
console.log("GB18030 decode:");
console.log("  校系代碼:", gbText.includes("校系代碼"));
console.log("  招生名額:", gbText.includes("招生名額"));
console.log("  國立成功大學:", gbText.includes("國立成功大學"));
console.log("  Chinese chars:", (gbText.match(/[\u4e00-\u9fff]/g) || []).length);
console.log("  U+FFFD:", gbText.includes("\uFFFD"));

// Show where 校系代碼 appears
const idx = gbText.indexOf("校系代碼");
if (idx >= 0) {
  console.log(`\n  Context around 校系代碼 (index ${idx}):`);
  console.log(`  ...${gbText.slice(Math.max(0, idx - 50), idx + 100)}...`);
}

// Show school name
const schoolIdx = gbText.indexOf("國立成功大學");
if (schoolIdx >= 0) {
  console.log(`\n  Context around 國立成功大學 (index ${schoolIdx}):`);
  console.log(`  ...${gbText.slice(Math.max(0, schoolIdx - 50), schoolIdx + 100)}...`);
}

// Show title cell content
console.log("\n--- GB18030 decoded full body text (first 5000 chars) ---");
console.log(gbText.slice(0, 5000));

// Check if GB18030 decode, then re-encode to UTF-8, preserves SHA256 relationship
const utf8FromGb = Buffer.from(gbText, "utf8");
console.log("\n--- GB18030 -> UTF-8 round trip ---");
console.log("Original size:", buf.length);
console.log("GB18030 text length:", gbText.length);
console.log("Re-encoded UTF-8 size:", utf8FromGb.length);
console.log("SHA256 of re-encoded UTF-8:", crypto.createHash("sha256").update(utf8FromGb).digest("hex"));

// Check if original file has any UTF-8 BOM or encoding declaration issues
console.log("\n--- Encoding declaration in original ---");
const utf8Text = buf.toString("latin1"); // raw bytes as latin1 to see declarations
const charsetMatch = utf8Text.match(/charset[^>]*>/i);
console.log("Charset declarations:", charsetMatch ? charsetMatch[0] : "none");

// Check bytes around where Chinese characters appear
// Find first non-ASCII byte
let firstNonAscii = -1;
for (let i = 0; i < buf.length; i++) {
  if (buf[i] > 0x7F) { firstNonAscii = i; break; }
}
console.log(`\n--- First non-ASCII byte at index ${firstNonAscii} ---`);
console.log("Hex:", buf.slice(Math.max(0, firstNonAscii - 5), firstNonAscii + 20).toString("hex"));
console.log("As latin1:", buf.slice(Math.max(0, firstNonAscii - 5), firstNonAscii + 20).toString("latin1"));
