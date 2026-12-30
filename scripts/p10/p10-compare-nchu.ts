import * as fs from "node:fs";
import * as path from "node:path";

// Load P9.7 results
const p97Files = fs.readdirSync("D:/落點/data/research/p97-photo-forensics/output").filter(f => f.startsWith("parsed-improved-results") && f.endsWith(".json"));
const p97Latest = p97Files.sort().pop();
const p97Data = JSON.parse(fs.readFileSync("D:/落點/data/research/p97-photo-forensics/output/" + p97Latest, "utf8"));

// Load P8.6 data
const p86Files = fs.readdirSync("D:/落點/data/research/p86-pipeline-v2").filter(f => f.endsWith(".json"));
const p86Latest = p86Files.sort().pop();
const p86Data = JSON.parse(fs.readFileSync("D:/落點/data/research/p86-pipeline-v2/" + p86Latest, "utf8"));

// Load NCHU XLSX parsed data
const nchuData: Record<number, any[]> = {};
for (const y of [111, 112, 113, 114]) {
  try {
    nchuData[y] = JSON.parse(fs.readFileSync(`D:/落點/data/research/p10-field-completeness/output/nchu_${y}_parsed.json`, "utf8")).records;
  } catch (e) {
    console.log("No NCHU data for year " + y);
  }
}

// Build P9.7 lookup
const p97ByKey = new Map();
for (const rec of p97Data.results) {
  const key = rec.admission_year + "|" + rec.school_code + "|" + rec.dept_code;
  p97ByKey.set(key, rec);
}

// Build P8.6 lookup
const p86ByKey = new Map();
for (const rec of p86Data.records) {
  for (const d of rec.departments) {
    const key = rec.year + "|" + rec.schoolCode + "|" + d.code;
    p86ByKey.set(key, { ...d, year: rec.year, schoolCode: rec.schoolCode });
  }
}

// Build NCHU lookup by year|school_code(003)|dept_name
const nchuByKey = new Map();
for (const y of [111, 112, 113, 114]) {
  if (!nchuData[y]) continue;
  for (const rec of nchuData[y]) {
    if (rec.dept_name === "合計") continue;
    const key = y + "|003|" + rec.dept_name.trim();
    nchuByKey.set(key, rec);
  }
}

// Compare NCHU XLSX vs P9.7 vs P8.6 for school 003 (NCHU)
console.log("=== NCHU (school 003) Comparison: XLSX vs P9.7 vs P8.6 ===\n");

const years = [111, 112, 113, 114];
let totalNCHU = 0;
let totalMatchP97 = 0;
let totalMatchP86 = 0;
let totalQuotaMatchP97 = 0;
let totalQuotaMatchP86 = 0;

for (const y of years) {
  if (!nchuData[y]) continue;
  
  const nchuRecs = nchuData[y].filter(r => r.dept_name !== "合計");
  totalNCHU += nchuRecs.length;
  
  let yearMatchP97 = 0;
  let yearMatchP86 = 0;
  let yearQuotaMatchP97 = 0;
  let yearQuotaMatchP86 = 0;
  
  for (const nchu of nchuRecs) {
    const key = y + "|003|" + nchu.dept_name.trim();
    
    const p97 = p97ByKey.get(key);
    const p86 = p86ByKey.get(key);
    
    const p97Match = p97 ? "YES" : "NO";
    const p86Match = p86 ? "YES" : "NO";
    
    if (p97) yearMatchP97++;
    if (p86) yearMatchP86++;
    
    // Quota comparison
    let p97QuotaMatch = "N/A";
    let p86QuotaMatch = "N/A";
    if (p97 && p97.quota != null) {
      if (p97.quota === nchu.quota) {
        p97QuotaMatch = "MATCH";
        yearQuotaMatchP97++;
        totalQuotaMatchP97++;
      } else {
        p97QuotaMatch = "DIFF(" + p97.quota + " vs " + nchu.quota + ")";
      }
    }
    if (p86 && p86.quota != null) {
      if (p86.quota === nchu.quota) {
        p86QuotaMatch = "MATCH";
        yearQuotaMatchP86++;
        totalQuotaMatchP86++;
      } else {
        p86QuotaMatch = "DIFF(" + p86.quota + " vs " + nchu.quota + ")";
      }
    }
    
    // Show first 5 mismatches per year for detail
    if ((p97QuotaMatch !== "MATCH" || p86QuotaMatch !== "MATCH") && (p97QuotaMatch !== "N/A" || p86QuotaMatch !== "N/A")) {
      if (yearMatchP97 + yearMatchP86 <= 10) {
        console.log(`  ${y}年 ${nchu.dept_name}: XLSX quota=${nchu.quota}, P9.7 quota=${p97 ? p97.quota : "N/A"}(${p97QuotaMatch}), P8.6 quota=${p86 ? p86.quota : "N/A"}(${p86QuotaMatch})`);
      }
    }
  }
  
  console.log(`\n${y}年 NCHU: ${nchuRecs.length} depts, P9.7 matched: ${yearMatchP97}, P8.6 matched: ${yearMatchP86}`);
  console.log(`  Quota match: P9.7=${yearQuotaMatchP97}/${yearMatchP97}, P8.6=${yearQuotaMatchP86}/${yearMatchP86}`);
}

console.log("\n=== OVERALL SUMMARY ===");
console.log(`Total NCHU depts (111-114): ${totalNCHU}`);
console.log(`P9.7 matched dept names: ${totalMatchP97} (${((totalMatchP97/totalNCHU)*100).toFixed(1)}%)`);
console.log(`P8.6 matched dept names: ${totalMatchP86} (${((totalMatchP86/totalNCHU)*100).toFixed(1)}%)`);
console.log(`P9.7 quota matches: ${totalQuotaMatchP97}`);
console.log(`P8.6 quota matches: ${totalQuotaMatchP86}`);