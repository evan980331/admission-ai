/**
 * P5-C: Generate 116-detail-url-index.json entries from 115 PDF inventory.
 *
 * Uses the 115 PDF_NAMES department codes as candidates for 116.
 * Each code becomes a URL index entry with status "pending".
 * Existing captured entries are preserved.
 *
 * Usage: npx tsx scripts/p5c-gen-url-index.ts
 */

import fs from "node:fs";
import path from "node:path";

const INDEX_PATH =
  "data/raw/official/116/application/116-detail-url-index.json";
const BASE_URL =
  "https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html";

// Import the 115 PDF_NAMES to get all known department codes
// We extract keys from the PDF_NAMES constant in the inventory file
const pdfInventoryPath =
  "src/data/discovery/official/application115/pdf-inventory.ts";

function extractCodesFromTs(filePath: string): string[] {
  const content = fs.readFileSync(filePath, "utf8");
  // Find the PDF_NAMES object and extract all quoted 6-digit codes
  const codeRegex = /"(\d{6})"/g;
  const codes: string[] = [];
  let match;
  while ((match = codeRegex.exec(content)) !== null) {
    codes.push(match[1]);
  }
  // Deduplicate and sort
  const unique = [...new Set(codes)].sort();
  return unique;
}

function main() {
  // Load existing index to preserve captured entries
  let existingEntries: Array<{
    schoolCode: string;
    departmentCode: string;
    url: string;
    status: string;
    sha256?: string;
    htmlBytes?: number;
    capturedAt?: string;
    parseOk?: boolean;
    error?: string;
  }> = [];

  if (fs.existsSync(INDEX_PATH)) {
    const existing = JSON.parse(
      fs.readFileSync(INDEX_PATH, "utf8")
    ) as { entries: Array<any> };
    existingEntries = existing.entries.map((e) => ({
      schoolCode: e.schoolCode,
      departmentCode: e.departmentCode,
      url: e.url,
      status: e.status,
      sha256: e.sha256,
      htmlBytes: e.htmlBytes,
      capturedAt: e.capturedAt,
      parseOk: e.parseOk,
      error: e.error,
    }));
    console.log(`Existing entries: ${existingEntries.length}`);
  }

  // Extract all 6-digit codes from the PDF inventory
  const allCodes = extractCodesFromTs(pdfInventoryPath);
  console.log(`Total unique codes from 115 PDF inventory: ${allCodes.length}`);

  // Build a set of already-captured department codes
  const captured = new Set(
    existingEntries.filter((e) => e.status !== "pending").map((e) => e.departmentCode)
  );

  // Generate new entries for codes not yet captured
  const newEntries = allCodes
    .filter((code) => !captured.has(code))
    .map((code) => ({
      schoolCode: code.slice(0, 3),
      departmentCode: code,
      url: `${BASE_URL}/116_${code}.htm`,
      status: "pending" as const,
    }));

  console.log(`New pending entries: ${newEntries.length}`);
  console.log(`Total entries after merge: ${existingEntries.length + newEntries.length}`);

  // Combine: existing captured entries first, then new pending entries
  const allEntries = [...existingEntries, ...newEntries];

  const index = {
    academicYear: 116,
    source: "cac-cdp",
    generatedAt: new Date().toISOString(),
    totalExpected: 2240,
    robotsPolicy:
      "User-agent: * Disallow: / — automation policy risk; confirm terms before bulk collection",
    urlPattern: "desktop",
    baseUrl: BASE_URL,
    entries: allEntries,
  };

  fs.writeFileSync(INDEX_PATH, JSON.stringify(index, null, 2));
  console.log(`Written to ${INDEX_PATH}`);
  console.log(`Pending: ${newEntries.length}, Captured: ${captured.size}`);
}

main();
