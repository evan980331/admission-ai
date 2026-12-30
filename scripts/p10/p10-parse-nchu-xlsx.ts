import * as XLSX from "xlsx";
import * as fs from "node:fs";
import * as path from "node:path";

const XLSX_DIR = "D:/落點/data/raw/university/nchu";
const OUT_DIR = "D:/落點/data/research/p10-field-completeness/output";

// Parse NCHU S4-B selection stats XLSX
function parseNCHUXlsx(filePath: string): any[] {
  const workbook = XLSX.readFile(filePath);
  const records: any[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const json: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false });
    
    // Find header row - look for "學系" or "系所名稱"
    let headerRowIdx = -1;
    for (let i = 0; i < Math.min(json.length, 10); i++) {
      const row = json[i];
      if (row && (row[0] === "學系(組)名稱" || row[0] === "學系名稱" || row[0] === "系所名稱")) {
        headerRowIdx = i;
        break;
      }
    }
    
    if (headerRowIdx === -1) continue;

    const headers = json[headerRowIdx];
    const dataRows = json.slice(headerRowIdx + 1);

    for (const row of dataRows) {
      if (!row || row.length === 0) continue;
      const deptName = row[0];
      if (!deptName || String(deptName).trim() === "") continue;

      const quota = row[1];
      const applicants = row[2];
      const admitted = row[3];

      records.push({
        sheet: sheetName,
        dept_name: String(deptName).trim(),
        quota: quota != null ? Number(quota) : null,
        applicants: applicants != null ? Number(applicants) : null,
        admitted: admitted != null ? Number(admitted) : null,
        raw_row: row,
      });
    }
  }

  return records;
}

// Main
async function main() {
  const xlsxFiles = fs.readdirSync(XLSX_DIR).filter(f => f.endsWith(".xlsx"));
  
  for (const xlsxFile of xlsxFiles) {
    const filePath = path.join(XLSX_DIR, xlsxFile);
    const yearMatch = xlsxFile.match(/S4-B(\d+)/);
    const year = yearMatch ? parseInt(yearMatch[1]) : null;
    
    if (!year || year < 111 || year > 114) continue;
    
    console.log(`\n=== Processing ${xlsxFile} (Year ${year}) ===`);
    const records = parseNCHUXlsx(filePath);
    console.log(`  Found ${records.length} department records`);
    
    for (const rec of records) {
      console.log(`  ${rec.dept_name}: quota=${rec.quota}, applicants=${rec.applicants}, admitted=${rec.admitted}`);
    }
    
    // Save to output
    const outPath = path.join(OUT_DIR, `nchu_${year}_parsed.json`);
    fs.writeFileSync(outPath, JSON.stringify({ year, source: xlsxFile, records }, null, 2));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
