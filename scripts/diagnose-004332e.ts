import fs from "node:fs";
import crypto from "node:crypto";

const FILE = "data/raw/official/116/application/departments/116_004332.htm";
const buf = fs.readFileSync(FILE);

// Try Big5 decode and check readability
const big5Decoder = new TextDecoder("big5");
const big5Text = big5Decoder.decode(buf);

console.log("=== Big5 decode readability check ===");
console.log("Chinese chars (\\u4e00-\\u9fff):", (big5Text.match(/[\u4e00-\u9fff]/g) || []).length);
console.log("U+FFFD count:", (big5Text.match(/\uFFFD/g) || []).length);

// Find where 校系代碼 would be - search for it in Big5 text
const idx = big5Text.indexOf("校系代碼");
console.log("\n校系代碼 found at:", idx);
if (idx >= 0) {
  console.log("Context:", big5Text.slice(Math.max(0, idx - 80), idx + 120));
}

// Find school name
for (const pattern of ["國立成功大學", "成功大學", "004332", "招生名額", "術科"]) {
  const p = big5Text.indexOf(pattern);
  console.log(`${pattern} found at:`, p);
  if (p >= 0) console.log(`  Context: ...${big5Text.slice(Math.max(0, p - 30), p + 80)}...`);
}

// Show body text area
console.log("\n=== Big5 decoded body (looking for table content) ===");
const bodyStart = big5Text.indexOf("<BODY>");
if (bodyStart >= 0) {
  const bodyText = big5Text.slice(bodyStart);
  // Find the first occurrence of what looks like Chinese table content
  const tableIdx = bodyText.indexOf("<TABLE");
  console.log("First TABLE tag at:", tableIdx);
  if (tableIdx >= 0) {
    console.log("Content around TABLE:");
    console.log(bodyText.slice(tableIdx, Math.min(tableIdx + 3000, bodyText.length)));
  }
}

// Check if the Big5 decoded text can be re-encoded to UTF-8 and gives valid Chinese
console.log("\n=== Big5 -> UTF-8 round trip ===");
const utf8FromBig5 = Buffer.from(big5Text, "utf8");
console.log("Re-encoded UTF-8 size:", utf8FromBig5.length);
console.log("SHA256:", crypto.createHash("sha256").update(utf8FromBig5).digest("hex"));

// Check if re-encoded UTF-8 contains readable Chinese
const roundTrip = utf8FromBig5.toString("utf8");
console.log("Round trip contains 校系代碼:", roundTrip.includes("校系代碼"));
console.log("Round trip Chinese chars:", (roundTrip.match(/[\u4e00-\u9fff]/g) || []).length);

// Now check - maybe the file is Big5-encoded but mislabeled as UTF-8
// The fix would be to re-interpret the bytes as Big5 and produce correct UTF-8
console.log("\n=== Conclusion ===");
console.log("Meta declares: charset=utf-8");
console.log("UTF-8 decode: 0 Chinese chars (not valid UTF-8 for Chinese)");
console.log("Big5 decode: ~1585 Chinese chars, some U+FFFD");
console.log("GB18030 decode: ~2556 Chinese chars, 0 U+FFFD but garbled");

// Let's check what the actual bytes are around the title cell
// Look for bgcolor=#1A4899 in the raw bytes
const rawLatin1 = buf.toString("latin1");
const titleIdx = rawLatin1.indexOf('bgcolor="#1A4899"');
console.log(`\nTitle cell at raw index: ${titleIdx}`);
if (titleIdx >= 0) {
  const afterTitle = rawLatin1.slice(titleIdx, titleIdx + 200);
  console.log("After title cell:", afterTitle.slice(0, 200));
  // Show the hex of Chinese chars after the title
  const titleEnd = rawLatin1.indexOf(">", titleIdx);
  if (titleEnd >= 0) {
    const contentStart = titleEnd + 1;
    const contentBytes = buf.slice(contentStart, contentStart + 100);
    console.log("Content bytes hex:", contentBytes.toString("hex"));
    console.log("Content as Big5:", new TextDecoder("big5").decode(contentBytes));
    console.log("Content as GB18030:", new TextDecoder("gb18030").decode(contentBytes));
  }
}
