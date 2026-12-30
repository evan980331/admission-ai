import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { runQuery } from "@/lib/db";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

interface DryRunRecord {
  lineNo: number;
  raw: unknown;
  parsed: any | null;
  parseError: string | null;
}

interface Decision {
  lineNo: number;
  action: "new" | "update" | "skip" | "reject";
  reason: string | null;
  schoolCode: string | null;
  departmentCode: string | null;
  academicYear: number | null;
  fieldTransforms: Record<string, { before: unknown; after: unknown }>;
}

interface DryRunReport {
  runId: string;
  generatedAt: string;
  sourceFile: string;
  sourceSha256: string;
  dbAvailable: boolean;
  totals: { lines: number; parsed: number; new: number; update: number; skip: number; reject: number };
  decisions: Decision[];
  rejectedReasons: Record<string, number>;
  duplicates: Array<{ lineNo: number; year: number; departmentCode: string; programType: string }>;
}

const REQUIRED = ["academicYear", "schoolCode", "departmentCode"] as const;

function sha256File(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function normalizeValue(field: string, value: unknown): { after: unknown; changed: boolean; note: string | null } {
  // Preserve semantic distinctions: NULL, "", "--", "0", 0, "*" are never merged.
  if (value === null || value === undefined) return { after: null, changed: false, note: null };
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return { after: "", changed: trimmed !== value, note: "empty-string preserved" };
    if (trimmed === "--") return { after: "--", changed: trimmed !== value, note: "not-applicable marker preserved" };
    if (trimmed === "*") return { after: "*", changed: trimmed !== value, note: "wildcard marker preserved" };
    // numeric string -> keep as string if it represents a code-like value; numbers stay numeric
    return { after: trimmed, changed: trimmed !== value, note: null };
  }
  if (typeof value === "number") {
    return { after: value, changed: false, note: null };
  }
  return { after: value, changed: false, note: null };
}

async function main() {
  const args = process.argv.slice(2);
  const inputIdx = args.indexOf("--input");
  if (inputIdx < 0 || inputIdx + 1 >= args.length) {
    console.error("Usage: tsx scripts/import-dry-run.ts --input <file.jsonl>");
    process.exit(2);
  }
  const inputPath = args[inputIdx + 1];
  if (!fs.existsSync(inputPath)) {
    console.error(`input file not found: ${inputPath}`);
    process.exit(2);
  }

  const runId = `dryrun-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const sourceSha256 = sha256File(inputPath);
  const text = fs.readFileSync(inputPath, "utf8");
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);

  const decisions: Decision[] = [];
  const rejectedReasons: Record<string, number> = {};
  const duplicates: DryRunReport["duplicates"] = [];
  let dbAvailable = false;
  let parsedCount = 0;

  // Preload school/department mappings from DB (read-only) if available.
  const schoolByCode = new Map<string, string>();
  const deptByKey = new Map<string, string>(); // schoolCode|departmentCode -> department id
  const existingAdmission = new Set<string>(); // year|departmentCode|programType
  try {
    const schools = await runQuery<{ school_code: string; id: string }>("SELECT school_code, id FROM schools");
    for (const s of schools.rows) schoolByCode.set(s.school_code, s.id);
    const depts = await runQuery<{ school_code: string; department_code: string; id: string }>(
      `SELECT s.school_code, d.department_code, d.id FROM departments d JOIN schools s ON s.id = d.school_id`);
    for (const d of depts.rows) deptByKey.set(`${d.school_code}|${d.department_code}`, d.id);
    const adm = await runQuery<{ year: number; department_code: string; program_type: string }>(
      `SELECT a.year, d.department_code, ap.program_type
       FROM department_admissions a
       JOIN departments d ON d.id = a.department_id
       JOIN admission_programs ap ON ap.id = a.program_id`);
    for (const a of adm.rows) existingAdmission.add(`${a.year}|${a.department_code}|${a.program_type}`);
    dbAvailable = true;
  } catch {
    dbAvailable = false;
  }

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const line = lines[i];
    let parsed: any | null = null;
    let parseError: string | null = null;
    try { parsed = JSON.parse(line); parsedCount++; } catch (e) { parseError = String(e).slice(0, 120); }

    const fieldTransforms: Record<string, { before: unknown; after: unknown }> = {};

    if (parseError || !parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      const reason = parseError ?? "record is not a JSON object";
      rejectedReasons[reason] = (rejectedReasons[reason] ?? 0) + 1;
      decisions.push({ lineNo, action: "reject", reason, schoolCode: null, departmentCode: null, academicYear: null, fieldTransforms });
      continue;
    }

    // Validate required fields
    const missing = REQUIRED.filter((k) => parsed[k] === null || parsed[k] === undefined || parsed[k] === "");
    if (missing.length) {
      const reason = `missing required fields: ${missing.join(",")}`;
      rejectedReasons[reason] = (rejectedReasons[reason] ?? 0) + 1;
      decisions.push({ lineNo, action: "reject", reason, schoolCode: parsed.schoolCode ?? null, departmentCode: parsed.departmentCode ?? null, academicYear: parsed.academicYear ?? null, fieldTransforms });
      continue;
    }

    const academicYear = Number(parsed.academicYear);
    const schoolCode: string = String(parsed.schoolCode);
    const departmentCode: string = String(parsed.departmentCode);
    const programType: string = String(parsed.programType ?? "application");

    if (!Number.isInteger(academicYear) || academicYear < 100 || academicYear > 200) {
      const reason = `invalid academicYear: ${parsed.academicYear}`;
      rejectedReasons[reason] = (rejectedReasons[reason] ?? 0) + 1;
      decisions.push({ lineNo, action: "reject", reason, schoolCode, departmentCode, academicYear: null, fieldTransforms });
      continue;
    }

    // Normalize quota and special values (preserve distinctions)
    const quotaBefore = parsed.quota;
    const quotaNorm = normalizeValue("quota", quotaBefore);
    fieldTransforms.quota = { before: quotaBefore, after: quotaNorm.after };

    // Map school & department (read-only)
    const schoolId = schoolByCode.get(schoolCode);
    const deptKey = `${schoolCode}|${departmentCode}`;
    const departmentId = deptByKey.get(deptKey);

    if (!schoolId) {
      const reason = `school not found: ${schoolCode}`;
      rejectedReasons[reason] = (rejectedReasons[reason] ?? 0) + 1;
      decisions.push({ lineNo, action: "reject", reason, schoolCode, departmentCode, academicYear, fieldTransforms });
      continue;
    }
    if (!departmentId) {
      const reason = `department not found: ${schoolCode}|${departmentCode}`;
      rejectedReasons[reason] = (rejectedReasons[reason] ?? 0) + 1;
      decisions.push({ lineNo, action: "reject", reason, schoolCode, departmentCode, academicYear, fieldTransforms });
      continue;
    }

    // Duplicate detection (read-only)
    const dupKey = `${academicYear}|${departmentCode}|${programType}`;
    if (existingAdmission.has(dupKey)) {
      duplicates.push({ lineNo, year: academicYear, departmentCode, programType });
      decisions.push({ lineNo, action: "update", reason: "existing admission would be updated (idempotent dry-run)", schoolCode, departmentCode, academicYear, fieldTransforms });
      continue;
    }

    decisions.push({ lineNo, action: "new", reason: null, schoolCode, departmentCode, academicYear, fieldTransforms });
  }

  const totals = {
    lines: lines.length,
    parsed: parsedCount,
    new: decisions.filter((d) => d.action === "new").length,
    update: decisions.filter((d) => d.action === "update").length,
    skip: decisions.filter((d) => d.action === "skip").length,
    reject: decisions.filter((d) => d.action === "reject").length,
  };

  const report: DryRunReport = {
    runId,
    generatedAt: new Date().toISOString(),
    sourceFile: path.resolve(inputPath),
    sourceSha256,
    dbAvailable,
    totals,
    decisions,
    rejectedReasons,
    duplicates,
  };

  const outDir = path.join(process.cwd(), "data", "research", "import-dry-run");
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(outDir, `import-dry-run-${stamp}.json`);
  const mdPath = path.join(outDir, `import-dry-run-${stamp}.md`);
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));

  const linesMd = [
    "# Dry-run 匯入報告", "",
    `- 執行 ID: ${runId}`,
    `- 產生時間: ${report.generatedAt}`,
    `- 來源檔案: ${report.sourceFile}`,
    `- 來源 SHA-256: ${report.sourceSha256}`,
    `- 資料庫可用 (唯讀查核): ${report.dbAvailable}`,
    "",
    `| 項目 | 數量 |`,
    `|---|---|`,
    `| 總行數 | ${totals.lines} |`,
    `| 新增 (new) | ${totals.new} |`,
    `| 更新 (update) | ${totals.update} |`,
    `| 跳過 (skip) | ${totals.skip} |`,
    `| 拒絕 (reject) | ${totals.reject} |`,
    "",
    `## 拒絕原因`,
    "",
    Object.entries(rejectedReasons).map(([k, v]) => `- ${k}: ${v}`).join("\n") || "(無)",
    "",
    `## 重複 (將以 update 方式處理，冪等)`,
    "",
    duplicates.map((d) => `- 第 ${d.lineNo} 行: ${d.year} ${d.departmentCode} ${d.programType}`).join("\n") || "(無)",
    "",
    "> 這是唯讀 dry-run，未寫入正式招生資料表。正式匯入需另取得授權並執行完整 migration/驗收。",
  ];
  fs.writeFileSync(mdPath, linesMd.join("\n"));

  console.log(JSON.stringify(report, null, 2));
  console.log(`Report: ${jsonPath}`);
  console.log(`Markdown: ${mdPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
