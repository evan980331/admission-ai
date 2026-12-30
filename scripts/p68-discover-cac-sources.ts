/**
 * P6.8-A1 CAC 歷史照片來源發現 (research_only, offline, pure functions).
 *
 * 發現 CAC 官方歷年篩選標準報表頁面與圖片 URL：
 *   - 年度：111–114（及更早若可存取）
 *   - 頁面模式：https://www.cac.edu.tw/cacportal/apply_his_report/{YY}/{YY}_sieve_standard/report/{SSS}.htm
 *   - 圖片模式：https://www.cac.edu.tw/cacportal/apply_his_report/{YY}/{YY}_sieve_standard/report/pict/{SSS}.png
 *   - 學校清單：https://www.cac.edu.tw/cacportal/apply_his_report/{YY}/{YY}_sieve_standard/collegeList.htm
 *
 * 不進行實際下載，僅產現可嘗試的來源清單與 metadata。
 * 所有輸出標記 research_only，不冒充官方資料。
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "data", "research", "p68-discovery");

const YEARS = [111, 112, 113, 114] as const;
type Year = typeof YEARS[number];

// 已知 64 校代碼（來自 pdf-inventory.ts PDF_FILES，不產生連號）
const KNOWN_SCHOOL_CODES = [
  "001","002","003","004","005","006","007","008","009","011",
  "012","013","014","015","016","017","018","019","020","021",
  "022","023","026","027","028","030","031","032","033","034",
  "035","036","038","039","040","041","042","044","045","046",
  "047","050","051","056","058","059","060","063","065","079",
  "099","100","101","108","109","110","112","113","130","134",
  "150","151","152","153",
] as const;

interface SourceCandidate {
  year: number;
  schoolCode: string;
  reportPageUrl: string;
  imageUrl: string;
  expectedImagePath: string;
  sourceType: "cac_official";
}

function shaFile(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

/** 建立單一年度、學校的來源候選。 */
function buildCandidate(year: Year, schoolCode: string): SourceCandidate {
  const reportPageUrl = `https://www.cac.edu.tw/cacportal/apply_his_report/${year}/${year}_sieve_standard/report/${schoolCode}.htm`;
  const imageUrl = `https://www.cac.edu.tw/cacportal/apply_his_report/${year}/${year}_sieve_standard/report/pict/${schoolCode}.png`;
  const expectedImagePath = path.join(
    ROOT, "data", "raw", "official", String(year), "apply-sieve", "report", `${year}_${schoolCode}.png`
  );
  return { year, schoolCode, reportPageUrl, imageUrl, expectedImagePath, sourceType: "cac_official" };
}

/** 掃描所有年度 × 學校組合，產出候選清單。 */
function discoverAllCandidates(): SourceCandidate[] {
  const candidates: SourceCandidate[] = [];
  for (const year of YEARS) {
    for (const schoolCode of KNOWN_SCHOOL_CODES) {
      candidates.push(buildCandidate(year, schoolCode));
    }
  }
  return candidates;
}

/** 檢查本地是否已有該照片。 */
function checkLocalExistence(candidates: SourceCandidate[]): void {
  for (const c of candidates) {
    c.expectedImagePath; // 供下游使用
    const exists = fs.existsSync(c.expectedImagePath);
    (c as any).localExists = exists;
    if (exists) {
      try {
        (c as any).localSha256 = shaFile(c.expectedImagePath);
      } catch { /* ignore */ }
    }
  }
}

/** 寫出發現報告。 */
function writeReport(candidates: SourceCandidate[]): void {
  fs.mkdirSync(OUT, { recursive: true });
  const total = candidates.length;
  const byYear: Record<number, { total: number; local: number }> = {};
  for (const c of candidates) {
    if (!byYear[c.year]) byYear[c.year] = { total: 0, local: 0 };
    byYear[c.year]!.total++;
    if ((c as any).localExists) byYear[c.year]!.local++;
  }

  const report = {
    research_only: true,
    discoveredAt: new Date().toISOString(),
    years: YEARS,
    schoolCount: KNOWN_SCHOOL_CODES.length,
    totalCandidates: total,
    byYear,
    candidates: candidates.map((c) => ({
      year: c.year,
      schoolCode: c.schoolCode,
      reportPageUrl: c.reportPageUrl,
      imageUrl: c.imageUrl,
      expectedImagePath: path.relative(ROOT, c.expectedImagePath),
      localExists: (c as any).localExists ?? false,
      localSha256: (c as any).localSha256 ?? null,
      sourceType: c.sourceType,
    })),
  };
  fs.writeFileSync(path.join(OUT, "cac-sources-discovered.json"), JSON.stringify(report, null, 2) + "\n");

  // 寫出可下載清單（尚未本地存在的）
  const todo = candidates.filter((c) => !(c as any).localExists);
  fs.writeFileSync(path.join(OUT, "cac-sources-todo.json"), JSON.stringify({
    research_only: true,
    todoCount: todo.length,
    todo: todo.map((c) => ({
      year: c.year,
      schoolCode: c.schoolCode,
      imageUrl: c.imageUrl,
      reportPageUrl: c.reportPageUrl,
      targetPath: path.relative(ROOT, c.expectedImagePath),
    })),
  }, null, 2) + "\n");

  console.log(`[p68-discover] 共發現 ${total} 個來源候選（${YEARS.length} 年 × ${KNOWN_SCHOOL_CODES.length} 校）`);
  for (const [year, stats] of Object.entries(byYear)) {
    console.log(`  ${year}年：${stats.local}/${stats.total} 已有本地檔案`);
  }
  console.log(`[p68-discover] 待下載：${todo.length} 個`);
  console.log(`[p68-discover] 報告：data/research/p68-discovery/cac-sources-discovered.json`);
  console.log(`[p68-discover] 待下載清單：data/research/p68-discovery/cac-sources-todo.json`);
}

const candidates = discoverAllCandidates();
checkLocalExistence(candidates);
writeReport(candidates);
