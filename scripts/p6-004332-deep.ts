/**
 * P6.1: Deep encoding analysis for 004332.
 */
import fs from "node:fs";

const FILE = "data/raw/official/116/application/departments/116_004332.htm";
const buf = fs.readFileSync(FILE);

function isBig5Lead(b: number): boolean { return b >= 0x81 && b <= 0xFE; }
function isBig5Trail(b: number): boolean { return (b >= 0x40 && b <= 0x7E) || (b >= 0xA1 && b <= 0xFE); }

const invalidSequences: Array<{ pos: number; b1: number; b2: number }> = [];
let validBig5Pairs = 0;
let invalidBig5Pairs = 0;

for (let i = 0; i < buf.length - 1; i++) {
  const b1 = buf[i];
  const b2 = buf[i + 1];
  if (b1 <= 0x7F) continue;
  if (isBig5Lead(b1) && isBig5Trail(b2)) {
    validBig5Pairs++;
    i++;
  } else {
    invalidBig5Pairs++;
    invalidSequences.push({ pos: i, b1, b2 });
  }
}

console.log("Valid Big5 pairs:", validBig5Pairs);
console.log("Invalid Big5 pairs:", invalidBig5Pairs);

// Frequency of invalid pairs
const pairFreq: Record<string, number> = {};
for (const seq of invalidSequences) {
  const key = "0x" + seq.b1.toString(16).padStart(2, "0") + " 0x" + seq.b2.toString(16).padStart(2, "0");
  pairFreq[key] = (pairFreq[key] || 0) + 1;
}
console.log("\nTop invalid pairs:");
const sorted = Object.entries(pairFreq).sort(([, a], [, b]) => b - a).slice(0, 15);
for (const [pair, count] of sorted) {
  console.log("  " + pair + ": " + count);
}

// Check if invalid pairs are valid UTF-8
let utf8ValidCount = 0;
for (const seq of invalidSequences) {
  if (seq.b1 >= 0xC0 && seq.b1 <= 0xDF && seq.b2 >= 0x80 && seq.b2 <= 0xBF) utf8ValidCount++;
}
console.log("\nInvalid Big5 pairs that are valid UTF-8:", utf8ValidCount, "/", invalidSequences.length);

// Check if trail bytes are in Big5 gap (0x80-0xA0)
let trailInGap = 0;
for (const seq of invalidSequences) {
  if (isBig5Lead(seq.b1) && seq.b2 >= 0x80 && seq.b2 <= 0xA0) trailInGap++;
}
console.log("Trail byte in Big5 gap (0x80-0xA0):", trailInGap, "/", invalidSequences.length);

// Show contexts for first 10 invalid pairs
console.log("\nFirst 10 invalid pair contexts:");
for (const seq of invalidSequences.slice(0, 10)) {
  const start = Math.max(0, seq.pos - 8);
  const end = Math.min(buf.length, seq.pos + 8);
  console.log("  Pos " + seq.pos + ": " + buf.slice(start, end).toString("hex"));
}

// Find "004332" in raw bytes
const deptCodePos = buf.indexOf(Buffer.from("004332"));
console.log("\n\"004332\" at byte position:", deptCodePos);
if (deptCodePos >= 0) {
  const context = buf.slice(Math.max(0, deptCodePos - 30), deptCodePos + 20);
  console.log("Context hex:", context.toString("hex"));
  console.log("Context as Big5:", new TextDecoder("big5", { fatal: false }).decode(context));
  console.log("Context as UTF-8:", context.toString("utf8"));
}

// Check Big5 decode for "校系代碼"
const big5Text = new TextDecoder("big5", { fatal: false }).decode(buf);
console.log("\n\"校系代碼\" in Big5 decode at:", big5Text.indexOf("校系代碼"));
console.log("Big5 decode has replacement chars:", big5Text.includes("\uFFFD"));

// Try CP950-like approach: treat all lead bytes 0x81-0xFE with trail 0x40-0xFE as valid
let cp950Valid = 0;
let cp950Invalid = 0;
for (let i = 0; i < buf.length - 1; i++) {
  const b1 = buf[i];
  const b2 = buf[i + 1];
  if (b1 <= 0x7F) continue;
  if (b1 >= 0x81 && b1 <= 0xFE && b2 >= 0x40 && b2 <= 0xFE) {
    cp950Valid++;
    i++;
  } else {
    cp950Invalid++;
  }
}
console.log("\nCP950-relaxed valid pairs:", cp950Valid, "invalid:", cp950Invalid);

// Decode with CP950-relaxed: all high byte pairs are treated as double-byte
function decodeRelaxed(buf: Buffer): string {
  let result = "";
  for (let i = 0; i < buf.length; i++) {
    const b1 = buf[i];
    if (b1 <= 0x7F) {
      result += String.fromCharCode(b1);
    } else if (i + 1 < buf.length) {
      const b2 = buf[i + 1];
      if (b1 >= 0x81 && b1 <= 0xFE && b2 >= 0x40 && b2 <= 0xFE) {
        // Try Big5 decode of this pair
        const pair = Buffer.from([b1, b2]);
        result += new TextDecoder("big5", { fatal: false }).decode(pair);
        i++;
      } else {
        result += String.fromCharCode(b1);
      }
    } else {
      result += String.fromCharCode(b1);
    }
  }
  return result;
}

const relaxedText = decodeRelaxed(buf);
console.log("\nRelaxed decode contains 校系代碼:", relaxedText.includes("校系代碼"));
console.log("Relaxed decode contains 國立成功大學:", relaxedText.includes("國立成功大學"));
console.log("Relaxed decode Chinese chars:", (relaxedText.match(/[\u4e00-\u9fff]/g) || []).length);
console.log("Relaxed decode replacement chars:", (relaxedText.match(/\uFFFD/g) || []).length);

const idx = relaxedText.indexOf("校系代碼");
if (idx >= 0) {
  console.log("Context around 校系代碼:", relaxedText.slice(Math.max(0, idx - 30), idx + 50));
}
