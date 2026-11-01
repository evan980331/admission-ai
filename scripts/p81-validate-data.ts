/**
 * P8.1-B — 115 學年度資料完整驗證
 *
 * 對全部 2,206 筆 ready 資料執行完整驗證：
 *  - 學校代碼與名稱
 *  - 科系代碼與名稱
 *  - 招生管道
 *  - 招生名額
 *  - 第一階段檢定標準、篩選倍率、採計科目
 *  - 第二階段項目（面試、書審、筆試、術科）
 *  - 技術型高中相關資料
 *  - 資料來源與原始 HTML SHA256
 *  - 校系及招生資料關聯
 *  - 特殊值語意（NULL / 空字串 / "--" / "0" / "*" / 不適用 / 未知 / 解析失敗）
 *
 * 唯讀、不寫 DB、不修改正式資料。輸出至 data/processed/official/115/application/
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { parseDetailHtml } from "../src/data/importers/official/application115/detail/parser";
import { validateDetail } from "../src/data/importers/official/application115/detail/validator";
import type { DetailRecord } from "../src/data/importers/official/application115/detail/types";

const ROOT = process.cwd();
const HTML_DIR = path.join(ROOT, "data", "raw", "official", "115", "application", "departments");
const OUT_DIR = path.join(ROOT, "data", "processed", "official", "115", "application");
const REPORT_PATH = path.join(OUT_DIR, "p81-validation-report.json");

const PARSER_VERSION = "official-detail-parser-v0.1.0";
const DATA_VERSION = "p81-validation-115";

interface ValidationResult {
  departmentCode: string;
  schoolCode: string;
  schoolName: string | null;
  departmentName: string | null;
  quota: number | null;
  recordOk: boolean;
  parseErrors: string[];
  parseWarnings: string[];
  fieldChecks: FieldCheck[];
  secondStageItems: SecondStageCheck[];
  techScreening: TechScreeningCheck | null;
  specialRequirements: SpecialRequirementCheck[];
  sourceHtml: string;
  sha256: string | null;
}

interface FieldCheck {
  field: string;
  value: string | number | null;
  present: boolean;
  semantic: "value" | "null" | "empty" | "dash" | "zero" | "asterisk" | "unknown" | "parse_failed";
}

interface SecondStageCheck {
  position: number;
  name: string;
  requirement: string | null;
  weight: string | null;
  classifiedType: string | null;
}

interface TechScreeningCheck {
  weight: string | null;
  weightStatus: string;
  itemCount: number;
  items: Array<{ name: string; multiplier: number | null }>;
}

interface SpecialRequirementCheck {
  kind: string;
  value: string | null;
}

function sha256File(filePath: string): string | null {
  try {
    const buf = fs.readFileSync(filePath);
    return crypto.createHash("sha256").update(buf).digest("hex");
  } catch {
    return null;
  }
}

function classifySemantic(value: string | null | undefined): FieldCheck["semantic"] {
  if (value === null || value === undefined) return "null";
  const t = value.trim();
  if (t === "") return "empty";
  if (t === "--") return "dash";
  if (t === "0") return "zero";
  if (t === "*") return "asterisk";
  if (/^(\?|unknown|不適用|無)$/i.test(t)) return "unknown";
  return "value";
}

function classifyItemType(name: string): string | null {
  const n = name.toLowerCase();
  if (n.includes("術科") || n.includes("彩繪") || n.includes("創意表現")) return "術科";
  if (n.includes("面試")) return "面試";
  if (n.includes("審查") || n.includes("資料")) return "書面審查";
  if (n.includes("筆試") || n.includes("考試")) return "筆試";
  if (n.includes("實作")) return "實作";
  return null;
}

function discoverHtmlFiles(): string[] {
  if (!fs.existsSync(HTML_DIR)) return [];
  return fs
    .readdirSync(HTML_DIR)
    .filter((f) => f.endsWith(".htm") && !f.endsWith(".meta.json"))
    .sort();
}

function validateAll(): {
  records: ValidationResult[];
  summary: {
    total: number;
    valid: number;
    invalid: number;
    warnings: number;
    errors: number;
    fieldSemantics: Record<string, number>;
    secondStageTotal: number;
    techScreeningTotal: number;
    bySchool: Record<string, { total: number; valid: number; invalid: number }>;
  };
} {
  const files = discoverHtmlFiles();
  const results: ValidationResult[] = [];
  const bySchool: Record<string, { total: number; valid: number; invalid: number }> = {};
  let valid = 0;
  let invalid = 0;
  let warnings = 0;
  let errors = 0;
  const fieldSemantics: Record<string, number> = {};
  let secondStageTotal = 0;
  let techScreeningTotal = 0;

  for (const f of files) {
    const htmlPath = path.join(HTML_DIR, f);
    const m = f.match(/^115_(\d{6})\.htm$/);
    if (!m) continue;
    const departmentCode = m[1];
    const schoolCode = departmentCode.slice(0, 3);

    if (!bySchool[schoolCode]) bySchool[schoolCode] = { total: 0, valid: 0, invalid: 0 };
    bySchool[schoolCode].total++;

    const html = fs.readFileSync(htmlPath, "utf8");
    const sha = sha256File(htmlPath);

    const parsed = parseDetailHtml(html, {
      sourceUrl: `https://www.cac.edu.tw/apply115/system/ColQry_115xappLyfOrStu_Azd5gP29/html/115_${departmentCode}.htm`,
      dataVersion: DATA_VERSION,
    });
    if (parsed.record) {
      parsed.issues.push(...validateDetail(parsed.record));
    }

    const recordErrs: string[] = [];
    const recordWarns: string[] = [];
    for (const issue of parsed.issues) {
      if (issue.level === "error") recordErrs.push(`${issue.check}: ${issue.detail}`);
      else recordWarns.push(`${issue.check}: ${issue.detail}`);
    }

    errors += recordErrs.length;
    warnings += recordWarns.length;

    let recordOk = parsed.record !== null && recordErrs.length === 0;
    if (recordOk) valid++;
    else invalid++;

    if (!bySchool[schoolCode]) bySchool[schoolCode] = { total: 0, valid: 0, invalid: 0 };
    if (recordOk) bySchool[schoolCode].valid++;
    else bySchool[schoolCode].invalid++;

    const d = parsed.record;
    const fieldChecks: FieldCheck[] = [];

    // Basic fields
    fieldChecks.push({
      field: "schoolCode",
      value: d?.schoolCode ?? null,
      present: !!d?.schoolCode,
      semantic: classifySemantic(d?.schoolCode ?? null),
    });
    fieldChecks.push({
      field: "departmentCode",
      value: d?.departmentCode ?? null,
      present: !!d?.departmentCode,
      semantic: classifySemantic(d?.departmentCode ?? null),
    });
    fieldChecks.push({
      field: "schoolName",
      value: d?.schoolName ?? null,
      present: !!d?.schoolName,
      semantic: classifySemantic(d?.schoolName ?? null),
    });
    fieldChecks.push({
      field: "departmentName",
      value: d?.departmentName ?? null,
      present: !!d?.departmentName,
      semantic: classifySemantic(d?.departmentName ?? null),
    });
    fieldChecks.push({
      field: "quota",
      value: d?.quota ?? null,
      present: d?.quota !== null,
      semantic: classifySemantic(d?.quota != null ? String(d.quota) : null),
    });

    // Subject requirements
    let subjPos = 1;
    for (const sr of (d?.subjectRequirements ?? [])) {
      fieldChecks.push({
        field: `subject_${subjPos}`,
        value: `${sr.subject} (${sr.requirement ?? "NULL"})`,
        present: true,
        semantic: classifySemantic(sr.requirement ?? null),
      });
      fieldChecks.push({
        field: `subject_${subjPos}_multiplier`,
        value: sr.multiplier ?? null,
        present: sr.multiplier !== null,
        semantic: classifySemantic(sr.multiplier != null ? String(sr.multiplier) : null),
      });
      subjPos++;
    }

    // Overall weight
    fieldChecks.push({
      field: "overallFirstStageWeight",
      value: d?.overallFirstStageWeight ?? null,
      present: !!d?.overallFirstStageWeight,
      semantic: classifySemantic(d?.overallFirstStageWeight ?? null),
    });

    // Track semantics
    for (const fc of fieldChecks) {
      const key = `${fc.field}:${fc.semantic}`;
      fieldSemantics[key] = (fieldSemantics[key] ?? 0) + 1;
    }

    // Second stage items
    const secondStageChecks: SecondStageCheck[] = [];
    let pos = 1;
    for (const item of (d?.secondStageItems ?? [])) {
      secondStageChecks.push({
        position: pos++,
        name: item.name,
        requirement: item.requirement,
        weight: item.weight,
        classifiedType: classifyItemType(item.name),
      });
      secondStageTotal++;
    }

    // Tech screening
    let techCheck: TechScreeningCheck | null = null;
    if (d?.techScreening) {
      techCheck = {
        weight: d.techScreening.weight,
        weightStatus: d.techScreening.weightStatus,
        itemCount: d.techScreening.items.length,
        items: d.techScreening.items.map((it) => ({ name: it.name, multiplier: it.multiplier })),
      };
      techScreeningTotal++;
    }

    // Special requirements
    const specialChecks: SpecialRequirementCheck[] = [];
    const extraQuotas = d?.extraQuotas ?? {};
    for (const [kind, val] of Object.entries(extraQuotas)) {
      if (val) specialChecks.push({ kind, value: val });
    }
    if (d?.genderRequirement) specialChecks.push({ kind: "gender_restriction", value: d.genderRequirement });
    if (d?.offshoreRestriction) specialChecks.push({ kind: "offshore_restriction", value: d.offshoreRestriction });

    results.push({
      departmentCode,
      schoolCode,
      schoolName: d?.schoolName ?? null,
      departmentName: d?.departmentName ?? null,
      quota: d?.quota ?? null,
      recordOk,
      parseErrors: recordErrs,
      parseWarnings: recordWarns,
      fieldChecks,
      secondStageItems: secondStageChecks,
      techScreening: techCheck,
      specialRequirements: specialChecks,
      sourceHtml: f,
      sha256: sha,
    });
  }

  return {
    records: results,
    summary: {
      total: results.length,
      valid,
      invalid,
      warnings,
      errors,
      fieldSemantics,
      secondStageTotal,
      techScreeningTotal,
      bySchool,
    },
  };
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const { records, summary } = validateAll();

  console.log("=== P8.1-B 115 學年度資料完整驗證 ===");
  console.log(`總記錄數: ${summary.total}`);
  console.log(`有效記錄: ${summary.valid}`);
  console.log(`無效記錄: ${summary.invalid}`);
  console.log(`警告數: ${summary.warnings}`);
  console.log(`錯誤數: ${summary.errors}`);
  console.log(`第二階段項目總數: ${summary.secondStageTotal}`);
  console.log(`術科區塊總數: ${summary.techScreeningTotal}`);
  console.log("");

  console.log("=== 各學校驗證狀態 ===");
  for (const [sc, st] of Object.entries(summary.bySchool).sort()) {
    console.log(`  校${sc}: 總=${st.total}, 有效=${st.valid}, 無效=${st.invalid}`);
  }
  console.log("");

  console.log("=== 欄位語義分佈 (前 20) ===");
  const sortedSemantics = Object.entries(summary.fieldSemantics)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 20);
  for (const [key, count] of sortedSemantics) {
    console.log(`  ${key}: ${count}`);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    parserVersion: PARSER_VERSION,
    dataVersion: DATA_VERSION,
    academicYear: 115,
    summary,
    records: records.map((r) => ({
      departmentCode: r.departmentCode,
      schoolCode: r.schoolCode,
      schoolName: r.schoolName,
      departmentName: r.departmentName,
      quota: r.quota,
      recordOk: r.recordOk,
      errorCount: r.parseErrors.length,
      warningCount: r.parseWarnings.length,
      secondStageCount: r.secondStageItems.length,
      hasTechScreening: r.techScreening !== null,
      specialRequirementCount: r.specialRequirements.length,
      sha256: r.sha256,
      sourceHtml: r.sourceHtml,
    })),
  };

  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.log(`\n驗證報告: ${REPORT_PATH}`);
}

main();
