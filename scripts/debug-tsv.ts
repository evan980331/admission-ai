import fs from "node:fs";
import path from "node:path";

const TSV_BASE = path.join(process.cwd(), "data", "research", "p610", "tesseract");

function findTsvFile(year: number, schoolCode: string): string | null {
  const rawDir = path.join(TSV_BASE, `tesseract-${year}`, "raw");
  console.log("rawDir:", rawDir, "exists:", fs.existsSync(rawDir));
  if (!fs.existsSync(rawDir)) return null;

  const imageId = `${year}_${schoolCode}`;
  const imgDir = path.join(rawDir, imageId);
  console.log("imgDir:", imgDir, "exists:", fs.existsSync(imgDir));
  if (!fs.existsSync(imgDir)) return null;

  const subDirs = fs.readdirSync(imgDir);
  console.log("subDirs:", subDirs);
  for (const sub of subDirs) {
    const fullPath = path.join(imgDir, sub);
    try {
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        const files = fs.readdirSync(fullPath);
        const tsv = files.find((f) => f.endsWith(".tsv"));
        if (tsv) {
          console.log("Found TSV:", path.join(fullPath, tsv));
          return path.join(fullPath, tsv);
        }
      }
    } catch {}
  }
  return null;
}

findTsvFile(111, "001");
