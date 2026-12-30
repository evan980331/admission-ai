import fs from "node:fs";
import crypto from "node:crypto";

const FILE = "data/raw/official/116/application/departments/116_004332.htm";
const buf = fs.readFileSync(FILE);

console.log("=== 004332 TextDecoder Encoding Diagnosis ===\n");

// Try various encodings with TextDecoder
const encodings = ["utf-8", "big5", "cp950", "windows-950", "gb18030", "gbk", "euc-kr", "shift_jis"];

for (const enc of encodings) {
  try {
    const decoder = new TextDecoder(enc);
    const decoded = decoder.decode(buf);
    const hasDeptCode = decoded.includes("校系代碼");
    const hasQuota = decoded.includes("招生名額");
    const hasNTU = decoded.includes("國立成功大學");
    const chineseChars = (decoded.match(/[\u4e00-\u9fff]/g) || []).length;
    const hasReplacement = decoded.includes("\uFFFD");
    console.log(`${enc}:`);
    console.log(`  校系代碼=${hasDeptCode}, 招生名額=${hasQuota}, 國立成功大學=${hasNTU}`);
    console.log(`  Chinese chars=${chineseChars}, U+FFFD=${hasReplacement}`);
    if (hasDeptCode) {
      const idx = decoded.indexOf("校系代碼");
      console.log(`  Context: ...${decoded.slice(Math.max(0, idx - 30), idx + 80)}...`);
    }
    // Check if it's mojibake (contains typical UTF-8-as-latin1 patterns)
    const mojibake = /Ã|â€|ï¿½/.test(decoded);
    if (mojibake) console.log(`  MOJIBAKE DETECTED`);
  } catch (e: any) {
    console.log(`${enc}: NOT SUPPORTED - ${e.message}`);
  }
}

console.log("\n--- Comparing with a known good UTF-8 file (001012) ---");
const goodBuf = fs.readFileSync("data/raw/official/116/application/departments/116_001012.htm");
const goodText = goodBuf.toString("utf8");
console.log("001012 Contains 校系代碼:", goodText.includes("校系代碼"));
console.log("001012 Contains 招生名額:", goodText.includes("招生名額"));
console.log("001012 Chinese chars:", (goodText.match(/[\u4e00-\u9fff]/g) || []).length);
console.log("001012 first 300 chars:", goodText.slice(0, 300));

// Check if 004332 has BOM when decoded as Big5
const big5Decoder = new TextDecoder("big5");
const big5Text = big5Decoder.decode(buf);
console.log("\n--- Big5 decode first 500 chars ---");
console.log(big5Text.slice(0, 500));

// Check what bytes 校系代碼 would be in Big5
// 校=A470 系=B1B9 代=A5C4 碼=A5B7
console.log("\n--- Searching for Big5 校系代碼 bytes (A4 70 B1 B9 A5 C4 A5 B7) ---");
const target = Buffer.from([0xA4, 0x70, 0xB1, 0xB9, 0xA5, 0xC4, 0xA5, 0xB7]);
let foundAt = -1;
for (let i = 0; i <= buf.length - target.length; i++) {
  let match = true;
  for (let j = 0; j < target.length; j++) {
    if (buf[i + j] !== target[j]) { match = false; break; }
  }
  if (match) { foundAt = i; break; }
}
console.log("Found at index:", foundAt);
if (foundAt >= 0) {
  console.log("Context:", big5Text.slice(Math.max(0, foundAt - 30), foundAt + 80));
}

// Also search for partial patterns
console.log("\n--- Searching for Big5 校 (A4 70) ---");
let count = 0;
for (let i = 0; i <= buf.length - 2; i++) {
  if (buf[i] === 0xA4 && buf[i + 1] === 0x70) count++;
}
console.log("Occurrences of 校 (A4 70):", count);

console.log("\n--- Searching for Big5 系 (B1 B9) ---");
count = 0;
for (let i = 0; i <= buf.length - 2; i++) {
  if (buf[i] === 0xB1 && buf[i + 1] === 0xB9) count++;
}
console.log("Occurrences of 系 (B1 B9):", count);
