import fs from "node:fs";
import crypto from "node:crypto";

const FILE = "data/raw/official/116/application/departments/116_004332.htm";
const buf = fs.readFileSync(FILE);

console.log("=== 004332 Multi-Encoding Diagnosis ===\n");

// 1. Read as UTF-8 (current)
const utf8Text = buf.toString("utf8");
console.log("--- UTF-8 decode ---");
console.log("Contains '校系代碼':", utf8Text.includes("校系代碼"));
console.log("Contains '招生名額':", utf8Text.includes("招生名額"));
console.log("Contains '國立成功大學':", utf8Text.includes("國立成功大學"));
console.log("Chinese chars (\\u4e00-\\u9fff):", (utf8Text.match(/[\u4e00-\u9fff]/g) || []).length);
console.log("Replacement char U+FFFD:", utf8Text.includes("\uFFFD"));
console.log("Mojibake pattern (Ã|â€):", /Ã|â€/.test(utf8Text));
console.log("First 200 chars:", utf8Text.slice(0, 200));

// 2. Try to decode as Big5 using manual approach
// Big5 is a double-byte encoding; let's check if the byte pattern looks like Big5
let big5Like = 0;
let utf8Like = 0;
for (let i = 0; i < buf.length - 1; i++) {
  const b1 = buf[i];
  const b2 = buf[i + 1];
  // Big5 lead byte: 0x81-0xFE, trail byte: 0x40-0x7E or 0xA1-0xFE
  if ((b1 >= 0x81 && b1 <= 0xFE) && ((b2 >= 0x40 && b2 <= 0x7E) || (b2 >= 0xA1 && b2 <= 0xFE))) {
    big5Like++;
  }
  // UTF-8 2-byte sequence: 0xC0-0xDF followed by 0x80-0xBF
  if ((b1 >= 0xC0 && b1 <= 0xDF) && (b2 >= 0x80 && b2 <= 0xBF)) {
    utf8Like++;
  }
}
console.log("\n--- Byte pattern analysis ---");
console.log("Big5-like byte pairs:", big5Like);
console.log("UTF-8 2-byte-like pairs:", utf8Like);

// 3. Try iconv-lite for Big5/CP950
let iconv: any;
try {
  iconv = require("iconv-lite");
  console.log("\n--- iconv-lite available ---");
  for (const enc of ["big5", "cp950", "windows-950", "utf8"]) {
    try {
      const decoded = iconv.decode(buf, enc);
      const hasDeptCode = decoded.includes("校系代碼");
      const hasQuota = decoded.includes("招生名額");
      const hasNTU = decoded.includes("國立成功大學");
      const chineseChars = (decoded.match(/[\u4e00-\u9fff]/g) || []).length;
      const hasReplacement = decoded.includes("\uFFFD");
      console.log(`${enc}: 校系代碼=${hasDeptCode}, 招生名額=${hasQuota}, 國立成功大學=${hasNTU}, Chinese=${chineseChars}, U+FFFD=${hasReplacement}`);
      if (hasDeptCode) {
        console.log(`  Sample around 校系代碼: ...${decoded.slice(decoded.indexOf("校系代碼") - 50, decoded.indexOf("校系代碼") + 100)}...`);
      }
    } catch (e) {
      console.log(`${enc}: error - ${e.message}`);
    }
  }
} catch (e) {
  console.log("\n--- iconv-lite not available ---");
}

// 4. Look at the raw bytes around where 校系代碼 should be
// Search for the pattern in Big5: 校=0xA4 0x70, 系=0xB1 0xB9, 代=0xA5 0xC4, 碼=0xA5 0xB7
const big5DeptCode = Buffer.from([0xA4, 0x70, 0xB1, 0xB9, 0xA5, 0xC4, 0xA5, 0xB7]);
const idx = buf.indexOf(big5DeptCode);
console.log("\n--- Big5 '校系代碼' byte search ---");
console.log("Found at index:", idx);
if (idx >= 0) {
  console.log("Context hex:", buf.slice(Math.max(0, idx - 20), idx + 50).toString("hex"));
  // Try decoding this region as Big5
  if (iconv) {
    console.log("Decoded as Big5:", iconv.decode(buf.slice(Math.max(0, idx - 20), idx + 50), "big5"));
  }
}

// 5. Check what happens when we interpret as Big5 and re-encode as UTF-8
if (iconv) {
  const big5Text = iconv.decode(buf, "big5");
  const reEncoded = Buffer.from(big5Text, "utf8");
  console.log("\n--- Big5 -> UTF-8 round trip ---");
  console.log("Sizes: original=", buf.length, "big5-decoded-text-length=", big5Text.length, "re-encoded=", reEncoded.length);
  console.log("Contains 校系代碼 after Big5 decode:", big5Text.includes("校系代碼"));
  console.log("Contains 招生名額 after Big5 decode:", big5Text.includes("招生名額"));
  console.log("SHA256 of Big5-decoded-as-UTF8:", crypto.createHash("sha256").update(reEncoded).digest("hex"));
}
