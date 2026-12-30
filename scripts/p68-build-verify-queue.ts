/**
 * P6.8-B1 建立查證佇列 (research_only, offline).
 *
 * 從現有 p67 標準化結果中建立需要 Google 搜尋查證的佇列，優先處理：
 *   1. eqFlag 為 null 或非 * / -- （目前 eq 辨識率 0%）
 *   2. quota 為 null 或非數字
 *   3. 校系名稱與 inventory 不符（OCR 錯誤）
 *   4. 檢定標準 / 篩選倍率缺漏
 *
 * 輸出：data/research/p68-verify/verify-queue.json
 * 每筆包含：原始值、建議查詢關鍵字、優先級、原因。
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function readJson(p: string): any | null {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch { return null; }
}

interface VerifyItem {
  year: number;
  schoolCode: string;
  departmentCode: string | null;
  departmentName: string | null;
  groupName: string | null;
  // 原始 OCR 值
  quotaOcr: string | null;
  eqOcr: string | null;
  genderOcr: string | null;
  // 需要查證的欄位
  needsQuotaVerify: boolean;
  needsEqVerify: boolean;
  needsNameVerify: boolean;
  needsGenderVerify: boolean;
  // 優先級：1=最高（數值欄位錯誤），2=中（名稱錯誤），3=低（其他）
  priority: number;
  // 查詢關鍵字
  searchQueries: string[];
  // 原始 run 資訊
  sourceRunId: string;
  sourceFile: string;
  reasons: string[];
}

function buildVerifyQueue(runDirs: string[]): VerifyItem[] {
  const queue: VerifyItem[] = [];

  for (const runDir of runDirs) {
    const stdPath = path.join(runDir, "standardized.json");
    const std = readJson(stdPath) as any[] | null;
    if (!std) continue;

    const runId = path.basename(runDir);
    // 從路徑推斷年份和學校
    const m = runDir.match(/(\d{3})/);
    const year = m ? Number(m[1]) : 114;

    for (const r of std) {
      const reasons: string[] = [];
      let needsQuotaVerify = false;
      let needsEqVerify = false;
      let needsNameVerify = false;
      let needsGenderVerify = false;
      let priority = 3;

      // eq 欄位：null 或非 * / -- 都需要查證（目前辨識率 0%）
      if (r.eqFlag === null || (!["*", "--"].includes(r.eqFlag ?? ""))) {
        needsEqVerify = true;
        reasons.push(`eq異常:OCR=${JSON.stringify(r.eqFlag)}`);
        priority = 1;
      }

      // quota 欄位：null 或非純數字
      if (r.quota === null || !/^\d+$/.test(r.quota ?? "")) {
        needsQuotaVerify = true;
        reasons.push(`quota異常:OCR=${JSON.stringify(r.quota)}`);
        if (priority > 1) priority = 1;
      }

      // 名稱：與 inventory 不符
      if (r.reviewReasons?.some((rr: string) => rr.includes("name-mismatch"))) {
        needsNameVerify = true;
        reasons.push("名稱OCR錯誤");
        if (priority > 2) priority = 2;
      }

      // 性別：null 或非受控詞彙
      if (r.genderRequirement === null || !["無", "男", "女"].includes(r.genderRequirement ?? "")) {
        needsGenderVerify = true;
        reasons.push(`性別異常:OCR=${JSON.stringify(r.genderRequirement)}`);
        if (priority > 2) priority = 2;
      }

      if (reasons.length === 0) continue; // 不需要查證

      // 建立查詢關鍵字
      const schoolNameMap: Record<string, string> = {
        "001": "國立臺灣大學", "002": "國立臺灣師範大學", "008": "中原大學",
      };
      const schoolName = schoolNameMap[r.schoolCode] ?? r.schoolCode;
      const deptName = r.departmentName ?? "未知";

      const searchQueries: string[] = [];
      const qYear = r.academicYear;
      if (needsEqVerify || needsQuotaVerify) {
        searchQueries.push(`${qYear} ${schoolName} ${deptName} 個人申請 篩選標準`);
        searchQueries.push(`${qYear} ${schoolName} ${deptName} 招生名額`);
        searchQueries.push(`${qYear} ${r.schoolCode} ${r.departmentCode} 篩選標準 超額`);
      }
      if (needsNameVerify) {
        searchQueries.push(`${qYear} ${schoolName} ${r.departmentCode} 校系名稱`);
      }

      queue.push({
        year: r.academicYear,
        schoolCode: r.schoolCode,
        departmentCode: r.departmentCode,
        departmentName: r.departmentName,
        groupName: r.groupName,
        quotaOcr: r.quota,
        eqOcr: r.eqFlag,
        genderOcr: r.genderRequirement,
        needsQuotaVerify,
        needsEqVerify,
        needsNameVerify,
        needsGenderVerify,
        priority,
        searchQueries,
        sourceRunId: runId,
        sourceFile: path.relative(ROOT, runDir),
        reasons,
      });
    }
  }

  // 按優先級排序
  queue.sort((a, b) => a.priority - b.priority || (a.departmentCode ?? "").localeCompare(b.departmentCode ?? ""));
  return queue;
}

function main(): void {
  const outRoot = path.join(ROOT, arg("--out") ?? path.join("data", "research", "p68-verify"));
  fs.mkdirSync(outRoot, { recursive: true });

  // 尋找所有 p67 run 目錄
  const p67Root = path.join(ROOT, "data", "research", "p67");
  const runDirs: string[] = [];
  if (fs.existsSync(p67Root)) {
    for (const d of fs.readdirSync(p67Root)) {
      const p = path.join(p67Root, d);
      if (fs.statSync(p).isDirectory() && fs.existsSync(path.join(p, "standardized.json"))) {
        runDirs.push(p);
      }
    }
  }

  console.log(`[p68-build-verify-queue] 發現 ${runDirs.length} 個 p67 run 目錄`);

  const queue = buildVerifyQueue(runDirs);

  const needsEq = queue.filter((q) => q.needsEqVerify).length;
  const needsQuota = queue.filter((q) => q.needsQuotaVerify).length;
  const needsName = queue.filter((q) => q.needsNameVerify).length;

  console.log(`[p68-build-verify-queue] 佇列總數：${queue.length}`);
  console.log(`  需要 eq 查證：${needsEq}`);
  console.log(`  需要 quota 查證：${needsQuota}`);
  console.log(`  需要名稱查證：${needsName}`);

  const p1 = queue.filter((q) => q.priority === 1).length;
  const p2 = queue.filter((q) => q.priority === 2).length;
  const p3 = queue.filter((q) => q.priority === 3).length;
  console.log(`  優先級 1（數值）：${p1}，優先級 2（名稱）：${p2}，優先級 3（其他）：${p3}`);

  // 輸出佇列
  const queuePath = path.join(outRoot, "verify-queue.json");
  fs.writeFileSync(queuePath, JSON.stringify({
    research_only: true,
    generatedAt: new Date().toISOString(),
    total: queue.length,
    needsEqVerify: needsEq,
    needsQuotaVerify: needsQuota,
    needsNameVerify: needsName,
    priorityCounts: { p1, p2, p3 },
    items: queue,
  }, null, 2) + "\n");

  // 同時輸出 JSONL（方便逐筆處理）
  const jsonlPath = path.join(outRoot, "verify-queue.jsonl");
  const lines = queue.map((q) => JSON.stringify(q));
  fs.writeFileSync(jsonlPath, lines.join("\n") + "\n");

  console.log(`[p68-build-verify-queue] 輸出：${queuePath}`);
  console.log(`[p68-build-verify-queue] 輸出：${jsonlPath}`);
}

main();
