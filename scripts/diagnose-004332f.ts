import fs from "node:fs";
import crypto from "node:crypto";

const FILE = "data/raw/official/116/application/departments/116_004332.htm";
const buf = fs.readFileSync(FILE);

console.log("=== 004332 Deep Encoding Analysis ===\n");

// 1. Check if there are HTML entities for Chinese characters
const latin1 = buf.toString("latin1");
const entityMatches = latin1.match(/&#\d+;/g);
console.log("HTML numeric entities:", entityMatches ? entityMatches.length : 0);
if (entityMatches && entityMatches.length > 0) {
  console.log("Sample entities:", entityMatches.slice(0, 10));
  // Decode a few
  const decoded = entityMatches.slice(0, 5).map(e => {
    const n = parseInt(e.match(/\d+/)![0]);
    return `${e} = U+${n.toString(16)} (${String.fromCodePoint(n)})`;
  });
  console.log("Decoded:", decoded.join(", "));
}

const hexEntities = latin1.match(/&#x[0-9a-fA-F]+;/gi);
console.log("HTML hex entities:", hexEntities ? hexEntities.length : 0);

// 2. Check byte pattern distribution
let byteFreq: Record<number, number> = {};
for (let i = 0; i < buf.length; i++) {
  const b = buf[i];
  byteFreq[b] = (byteFreq[b] || 0) + 1;
}
// Top non-ASCII bytes
const nonAsciiFreq = Object.entries(byteFreq)
  .filter(([k]) => parseInt(k) > 0x7F)
  .sort(([,a],[,b]) => (b as number) - (a as number))
  .slice(0, 20);
console.log("\nTop 20 non-ASCII bytes:");
nonAsciiFreq.forEach(([k, v]) => {
  const b = parseInt(k);
  console.log(`  0x${b.toString(16).padStart(2,'0')} (${b}): ${v} occurrences`);
});

// 3. Check if high bytes appear in pairs (double-byte encoding)
let highBytePairs = 0;
let singleHighBytes = 0;
for (let i = 0; i < buf.length - 1; i++) {
  if (buf[i] > 0x7F && buf[i+1] > 0x7F) {
    highBytePairs++;
    i++; // skip next
  } else if (buf[i] > 0x7F) {
    singleHighBytes++;
  }
}
console.log(`\nHigh byte pairs: ${highBytePairs}, Single high bytes: ${singleHighBytes}`);

// 4. Look at specific known character positions
// Search for the pattern where 校系代碼 should be in the BASIC table
// Look for "代碼" in Big5: A5 C4 A5 B7
console.log("\n--- Searching for Big5 byte patterns ---");

// Try to find any occurrence of what could be 代 (A5 C4 in Big5)
for (let i = 0; i < buf.length - 1; i++) {
  if (buf[i] === 0xA5 && buf[i+1] === 0xC4) {
    console.log(`Found potential Big5 代 (A5 C4) at index ${i}`);
    const context = buf.slice(Math.max(0, i-5), i+10);
    console.log(`  Context hex:`, context.toString("hex"));
    console.log(`  Context Big5:`, new TextDecoder("big5").decode(context));
    break;
  }
}

// 5. Check what the raw text looks like when decoded as latin1 (byte-by-byte)
// and see if we can spot patterns
console.log("\n--- Raw bytes around first Chinese area ---");
let firstHigh = -1;
for (let i = 0; i < buf.length; i++) {
  if (buf[i] > 0x7F) { firstHigh = i; break; }
}
if (firstHigh >= 0) {
  console.log(`First high byte at ${firstHigh}: 0x${buf[firstHigh].toString(16)}`);
  const context = buf.slice(Math.max(0, firstHigh-10), Math.min(buf.length, firstHigh+50));
  console.log("Hex:", context.toString("hex"));
  console.log("Latin1:", context.toString("latin1"));
  console.log("Big5:", new TextDecoder("big5", {fatal: false}).decode(context));
  console.log("GB18030:", new TextDecoder("gb18030", {fatal: false}).decode(context));
}

// 6. Check if the file might be UTF-8 with a different BOM or no BOM but the bytes are valid UTF-8
// just not containing Chinese (all Chinese as entities)
const utf8Text = buf.toString("utf8");
console.log("\n--- UTF-8 decode analysis ---");
console.log("Length:", utf8Text.length);
console.log("Contains '台大':", utf8Text.includes("台大"));
console.log("Contains '成功':", utf8Text.includes("成功"));
console.log("Contains '大學':", utf8Text.includes("大學"));
console.log("Contains '招生':", utf8Text.includes("招生"));
console.log("Contains '校系':", utf8Text.includes("校系"));

// Find all CJK-like sequences in UTF-8 (3-byte sequences starting with E0-EF)
let utf8CJKCount = 0;
for (let i = 0; i < buf.length - 2; i++) {
  if (buf[i] >= 0xE0 && buf[i] <= 0xEF && buf[i+1] >= 0x80 && buf[i+1] <= 0xBF && buf[i+2] >= 0x80 && buf[i+2] <= 0xBF) {
    utf8CJKCount++;
    i += 2;
  }
}
console.log("UTF-8 3-byte CJK sequences:", utf8CJKCount);

// 7. Try decoding as Big5 and check if specific known words appear
console.log("\n--- Big5 decode word search ---");
const big5Text = new TextDecoder("big5", {fatal: false}).decode(buf);
const words = ["大學", "學系", "招生", "校系", "代碼", "名額", "國立", "成功", "台灣", "清華"];
for (const w of words) {
  const c = (big5Text.match(new RegExp(w, "g")) || []).length;
  if (c > 0) console.log(`  "${w}": ${c} occurrences`);
}

// Show the full decoded text around where content should be
console.log("\n=== Big5 decoded full text (looking for data content) ===");
// Find where the main content starts
const basicIdx = big5Text.indexOf("BASIC");
console.log("BASIC at:", basicIdx);
const tableIdx = big5Text.indexOf("<TABLE");
console.log("First TABLE at:", tableIdx);

// Show text after BODY
const bodyIdx = big5Text.indexOf("<BODY");
if (bodyIdx >= 0) {
  const bodyEnd = big5Text.indexOf(">", bodyIdx);
  if (bodyEnd >= 0) {
    const afterBody = big5Text.slice(bodyEnd + 1, bodyEnd + 5000);
    console.log("Text after BODY tag (first 5000 chars):");
    console.log(afterBody);
  }
}
