/**
 * P6.1: Look at context around "004332" in the raw bytes to find the label cell.
 */
import fs from "node:fs";

const FILE = "data/raw/official/116/application/departments/116_004332.htm";
const buf = fs.readFileSync(FILE);

const deptCodePos = buf.indexOf(Buffer.from("004332"));
console.log("\"004332\" at byte position:", deptCodePos);

// Show 200 bytes before 004332
const before = buf.slice(Math.max(0, deptCodePos - 200), deptCodePos);
console.log("\n=== 200 bytes before 004332 ===");
console.log("Hex:", before.toString("hex"));
console.log("\nAs latin1:", before.toString("latin1"));
console.log("\nAs Big5:", new TextDecoder("big5", { fatal: false }).decode(before));
console.log("\nAs UTF-8:", before.toString("utf8"));

// Also show what's in the label cell - look for the <td> before 004332
const tdStart = before.lastIndexOf(Buffer.from("<td"));
if (tdStart >= 0) {
  const tdContent = before.slice(tdStart);
  console.log("\n=== <td> cell before 004332 ===");
  console.log("As latin1:", tdContent.toString("latin1"));
  console.log("As Big5:", new TextDecoder("big5", { fatal: false }).decode(tdContent));
}

// Look at the row containing 004332 - find the <tr> before it
const after = buf.slice(deptCodePos, deptCodePos + 200);
console.log("\n=== 200 bytes after 004332 ===");
console.log("Hex:", after.toString("hex"));
console.log("As latin1:", after.toString("latin1"));

// Now let's check: maybe the label is in a different encoding
// Let's look at all occurrences of byte patterns that could be "代碼" in various encodings
// Big5: 代 = A5 C4, 碼 = A5 B7
console.log("\n=== Searching for Big5 代碼 pattern (A5 C4 A5 B7) ===");
let found = false;
for (let i = 0; i < buf.length - 3; i++) {
  if (buf[i] === 0xA5 && buf[i+1] === 0xC4 && buf[i+2] === 0xA5 && buf[i+3] === 0xB7) {
    console.log("Found at", i);
    found = true;
    break;
  }
}
if (!found) console.log("Not found");

// Search for Big5 校系 (A4 70 B1 B9)
console.log("\n=== Searching for Big5 校系 pattern (A4 70 B1 B9) ===");
found = false;
for (let i = 0; i < buf.length - 3; i++) {
  if (buf[i] === 0xA4 && buf[i+1] === 0x70 && buf[i+2] === 0xB1 && buf[i+3] === 0xB9) {
    console.log("Found at", i);
    found = true;
    break;
  }
}
if (!found) console.log("Not found");

// What if the encoding is not Big5 at all? Let's check if the file might be using
// HTML character references or some other encoding for Chinese
const latin1 = buf.toString("latin1");
// Check for &# patterns
const entityCount = (latin1.match(/&#/g) || []).length;
console.log("\nHTML entity count:", entityCount);

// Check if the file could be UTF-16
const hasUTF16LEBOM = buf[0] === 0xFF && buf[1] === 0xFE;
const hasUTF16BEBOM = buf[0] === 0xFE && buf[1] === 0xFF;
console.log("UTF-16 LE BOM:", hasUTF16LEBOM, "UTF-16 BE BOM:", hasUTF16BEBOM);

// Let's try: maybe the file is Big5 but with some bytes being UTF-8 encoded
// i.e., a "mixed encoding" where some Chinese chars are Big5 and some are UTF-8
// This would explain why some Chinese chars decode correctly and some don't

// Let's check what the first Chinese-looking area contains
const firstHigh = buf.findIndex(b => b > 0x7F);
console.log("\nFirst high byte at:", firstHigh);
if (firstHigh >= 0) {
  const context = buf.slice(Math.max(0, firstHigh - 5), Math.min(buf.length, firstHigh + 30));
  console.log("Context hex:", context.toString("hex"));
  
  // Try all reasonable decodings
  console.log("As Big5:", new TextDecoder("big5", { fatal: false }).decode(context));
  console.log("As GB18030:", new TextDecoder("gb18030", { fatal: false }).decode(context));
  console.log("As UTF-8:", context.toString("utf8"));
  
  // Check if the bytes form valid UTF-8
  let isValidUTF8 = true;
  for (let i = firstHigh; i < Math.min(buf.length, firstHigh + 30); i++) {
    // Simple check
  }
}

// Let's try a different approach: look at the bytes as UTF-8 and see if any 3-byte sequences form CJK
let utf8CJK = 0;
for (let i = 0; i < buf.length - 2; i++) {
  if (buf[i] >= 0xE0 && buf[i] <= 0xEF && buf[i+1] >= 0x80 && buf[i+1] <= 0xBF && buf[i+2] >= 0x80 && buf[i+2] <= 0xBF) {
    utf8CJK++;
    i += 2;
  }
}
console.log("\nUTF-8 3-byte CJK sequences in file:", utf8CJK);

// Conclusion so far:
// - File has 569 invalid Big5 pairs (trail byte in 0x80-0xA0 range)
// - These are valid CP950 pairs but not Big5
// - CP950-relaxed decode still doesn't produce readable "校系代碼"
// - The file may have a more complex encoding issue

// Let's try: decode as Big5, then see if replacing invalid pairs with their CP950 equivalents helps
// CP950 extends Big5: lead 0x81-0xFE, trail 0x40-0xFE (wider range)
// The invalid pairs have trail in 0x80-0xA0 which CP950 accepts but Big5 doesn't

// Let's try decoding each high-byte pair as CP950 by using a different approach:
// Since TextDecoder doesn't support cp950, let's try to map the invalid pairs
// by treating them as Big5 lead + CP950-extended trail

// Actually, let's try something simpler: what if we just read the file as-is
// and the issue is that the meta tag says charset=utf-8 but the actual bytes
// are Big5 + some other encoding?

// Let's check: what if the file is actually Big5-encoded but was downloaded
// by a browser that re-encoded it? The meta tag still says utf-8 but the bytes
// might have been transformed.

// Let's look at what bytes make up common characters
// "國" in Big5 = A4 D4, "立" = A4 B4, "成" = A4 D2, "功" = A4 AE, "大" = A4 D0, "學" = B1 B1
// Search for A4 D4 (國 in Big5)
console.log("\n=== Searching for Big5 國 (A4 D4) ===");
found = false;
for (let i = 0; i < buf.length - 1; i++) {
  if (buf[i] === 0xA4 && buf[i+1] === 0xD4) {
    console.log("Found at", i);
    found = true;
    break;
  }
}
if (!found) console.log("Not found - file does not contain Big5-encoded 國");

// If "國" is not in Big5, then maybe it's encoded differently
// UTF-8 for 國 = E5 9C 8B
console.log("=== Searching for UTF-8 國 (E5 9C 8B) ===");
found = false;
for (let i = 0; i < buf.length - 2; i++) {
  if (buf[i] === 0xE5 && buf[i+1] === 0x9C && buf[i+2] === 0x8B) {
    console.log("Found at", i);
    found = true;
    break;
  }
}
if (!found) console.log("Not found - file does not contain UTF-8-encoded 國");

// GBK for 國 = D6 D0
console.log("=== Searching for GBK 國 (D6 D0) ===");
found = false;
for (let i = 0; i < buf.length - 1; i++) {
  if (buf[i] === 0xD6 && buf[i+1] === 0xD0) {
    console.log("Found at", i);
    found = true;
    break;
  }
}
if (!found) console.log("Not found - file does not contain GBK-encoded 國");

// Hmm, if none of these encodings contain "國", then maybe the school name isn't
// 國立成功大學? Or the encoding is something we haven't tried?

// Let's check what Chinese characters DO appear in the Big5 decode
const big5Decoder = new TextDecoder("big5", { fatal: false });
const big5Text = big5Decoder.decode(buf);
const chineseChars = big5Text.match(/[\u4e00-\u9fff]/g);
console.log("\nBig5 decode Chinese char count:", chineseChars ? chineseChars.length : 0);
if (chineseChars) {
  const unique = [...new Set(chineseChars)].sort();
  console.log("Unique Chinese chars (first 50):", unique.slice(0, 50).join(""));
}

// Check if these characters make sense as Traditional Chinese
// Common Traditional Chinese characters in school pages:
// 國立大學校系招生名額等
const commonTC = "國立大學校系招生名額要求成績";
let matchCount = 0;
for (const c of commonTC) {
  if (big5Text.includes(c)) matchCount++;
}
console.log("\nCommon TC chars found in Big5 decode:", matchCount, "/", commonTC.length);
