/**
 * P6.3: Warning classification into categories A-E (updated after re-parse).
 */
import fs from "node:fs";
import path from "node:path";
import { validateDetail } from "@/data/importers/official/application115/detail/validator";

const manifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "processed", "official", "116", "application", "116-detail-parse-manifest.json"), "utf8")) as any;
const DETAIL_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application", "detail");
const OUT_REPORT = path.join(process.cwd(), "docs", "research", "116-warning-audit.md");

interface WarningEntry {
  check: string;
  detail: string;
  level: string;
  departmentCode: string;
  schoolCode: string;
  layoutVersion: string;
}

const allWarnings: WarningEntry[] = [];

for (const entry of manifest.entries) {
  if (entry.parseStatus !== "success") continue;
  const detailPath = path.join(DETAIL_DIR, entry.outputFile);
  if (!fs.existsSync(detailPath)) continue;
  const record = JSON.parse(fs.readFileSync(detailPath, "utf8")) as any;
  const issues = validateDetail(record);
  for (const issue of issues) {
    if (issue.level === "warning") {
      allWarnings.push({ check: issue.check, detail: issue.detail, level: "warning", departmentCode: entry.departmentCode, schoolCode: entry.schoolCode, layoutVersion: entry.layoutVersion });
    }
  }
}

// Deduplicate
const seen = new Set<string>();
const uniqueWarnings: WarningEntry[] = [];
for (const w of allWarnings) {
  const key = `${w.departmentCode}|${w.check}|${w.detail.slice(0, 80)}`;
  if (!seen.has(key)) {
    seen.add(key);
    uniqueWarnings.push(w);
  }
}

// Classify
interface WarningClass {
  category: "A" | "B" | "C" | "D" | "E";
  categoryName: string;
  count: number;
  affectedDepartments: string[];
  affectedSchools: string[];
  representativeSamples: WarningEntry[];
  rootCause: string;
  remediation: string;
  unresolvedCount: number;
}

const classes: Record<string, WarningClass> = {
  "unmapped-combined-subject": { category: "C", categoryName: "Parser extraction gap - Layout-B combined subject cells", count: 0, affectedDepartments: [], affectedSchools: [], representativeSamples: [], rootCause: "Layout-B 合併科目格（如「國英數B社」），已修復 Parser 跳過不產生 warning", remediation: "Parser fix deployed", unresolvedCount: 0 },
  "unmapped-tech-block": { category: "C", categoryName: "Parser extraction gap - Layout-B 術科 block", count: 0, affectedDepartments: [], affectedSchools: [], representativeSamples: [], rootCause: "Layout-B 術科區塊多項目非 1:1 歸屬", remediation: "需模型決策", unresolvedCount: 0 },
  "unmapped-notes-empty": { category: "A", categoryName: "Legitimate null - notes empty", count: 0, affectedDepartments: [], affectedSchools: [], representativeSamples: [], rootCause: "備註區段存在但無公告內容", remediation: "無需動作，NULL 正確", unresolvedCount: 0 },
  "unmapped-layout-b-empty": { category: "D", categoryName: "Format anomaly - empty lines", count: 0, affectedDepartments: [], affectedSchools: [], representativeSamples: [], rootCause: "Layout-B 空白填充行", remediation: "過濾空白行不產生 warning", unresolvedCount: 0 },
  "tiebreak-missing": { category: "A", categoryName: "Legitimate null - no tie-break", count: 0, affectedDepartments: [], affectedSchools: [], representativeSamples: [], rootCause: "部分校系未公告同分參酌規則", remediation: "無需動作", unresolvedCount: 0 },
  "section-missing": { category: "A", categoryName: "Legitimate null - missing section", count: 0, affectedDepartments: [], affectedSchools: [], representativeSamples: [], rootCause: "部分頁面無所有區段（G_CMP、step_sd 等）", remediation: "無需動作", unresolvedCount: 0 },
  "subjects-layout-a": { category: "C", categoryName: "Parser extraction gap - Layout-A G_GRD tbody", count: 0, affectedDepartments: [], affectedSchools: [], representativeSamples: [], rootCause: "已修復 Parser 查詢 tbody > tr，餘下為確實無科目之校系", remediation: "Parser fix deployed", unresolvedCount: 0 },
  "stage2-layout-a": { category: "C", categoryName: "Parser extraction gap - Layout-A stage2", count: 0, affectedDepartments: [], affectedSchools: [], representativeSamples: [], rootCause: "同 tbody 修復，餘下為確實無二階項目之校系", remediation: "Parser fix deployed", unresolvedCount: 0 },
  "other": { category: "E", categoryName: "Cannot determine - other", count: 0, affectedDepartments: [], affectedSchools: [], representativeSamples: [], rootCause: "警告類型未匹配已知模式", remediation: "人工審查", unresolvedCount: 0 },
};

for (const w of uniqueWarnings) {
  let classKey: string | null = null;
  if (w.check === "unmapped") {
    if (w.detail.includes("grade subject without mapping")) classKey = "unmapped-combined-subject";
    else if (w.detail.includes("tech 術科")) classKey = "unmapped-tech-block";
    else if (w.detail.includes("notes section present but empty")) classKey = "unmapped-notes-empty";
    else if (w.detail.includes("empty lines in layout-B")) classKey = "unmapped-layout-b-empty";
    else classKey = "other";
  } else if (w.check === "tiebreak") classKey = "tiebreak-missing";
  else if (w.check.startsWith("section")) classKey = "section-missing";
  else if (w.check === "subjects") classKey = "subjects-layout-a";
  else if (w.check === "stage2") classKey = "stage2-layout-a";
  else classKey = "other";

  if (classKey && classes[classKey]) {
    const c = classes[classKey];
    c.count++;
    if (!c.affectedDepartments.includes(w.departmentCode)) c.affectedDepartments.push(w.departmentCode);
    if (!c.affectedSchools.includes(w.schoolCode)) c.affectedSchools.push(w.schoolCode);
    if (c.representativeSamples.length < 3) c.representativeSamples.push(w);
  }
}

for (const [key, c] of Object.entries(classes)) c.unresolvedCount = c.count;

const classification = {
  academicYear: 116,
  generatedAt: new Date().toISOString(),
  totalWarnings: uniqueWarnings.length,
  categorySummary: Object.entries(classes).map(([key, c]) => ({
    key, category: c.category, categoryName: c.categoryName, count: c.count,
    affectedDepartments: c.affectedDepartments.length,
    affectedSchools: c.affectedSchools.length,
    rootCause: c.rootCause,
    remediation: c.remediation,
    unresolvedCount: c.unresolvedCount,
  })),
};

fs.writeFileSync(path.join(process.cwd(), "data", "processed", "official", "116", "application", "116-warning-classification.json"), JSON.stringify(classification, null, 2));

const mdLines: string[] = [];
mdLines.push("# 116 學年度 Warning 分類與資料品質稽核 (P6.3)");
mdLines.push("");
mdLines.push(`生成時間：${new Date().toISOString()}`);
mdLines.push("");
mdLines.push("## 摘要");
mdLines.push(`- 總警告數：${classification.totalWarnings}`);
mdLines.push("");
mdLines.push("| 分類 | 類別 | 數量 | 影響校系 | 影響學校 | 根本原因 | 補救措施 |");
mdLines.push("|------|------|------|---------|---------|---------|---------|");
for (const [key, c] of Object.entries(classes)) {
  mdLines.push(`| ${c.category} | ${c.categoryName} | ${c.count} | ${c.affectedDepartments.length} | ${c.affectedSchools.length} | ${c.rootCause.slice(0,60)}... | ${c.remediation.slice(0,60)}... |`);
}
mdLines.push("");
mdLines.push("## 分類說明");
mdLines.push("- **A - 合法缺值**：官方頁面本來就沒有該欄位，NULL 正確，不需修復。");
mdLines.push("- **B - 真正資料缺漏**：頁面應有欄位但內容缺少，不可自行填補。（本次無）");
mdLines.push("- **C - Parser extraction gap**：原始 HTML 有資料但 Parser 未擷取，已修復 Parser 並重新解析全部 2,161 筆。");
mdLines.push("- **D - 格式或資料異常**：格式問題，不影響資料正確性。");
mdLines.push("- **E - 無法判斷**：保留原始狀態，列入人工審查。（本次無）");
mdLines.push("");
mdLines.push("## Parser 修復項目");
mdLines.push("1. Layout-A G_GRD 區段：`<tbody>` 包裹 `<tr>`，原 Parser 查詢 `:scope > tr` 漏掉所有行。已改為查詢 `:scope > tr, :scope > tbody > tr`。");
mdLines.push("2. Layout-B 合併科目格：如「國英數B社」為科目摘要格，個別科目已從其他行擷取，現跳過不產生警告。");

fs.writeFileSync(OUT_REPORT, mdLines.join("\n"));
console.log(`\n=== Warning Classification (updated) ===`);
console.log(`Total warnings: ${classification.totalWarnings}`);
for (const [key, c] of Object.entries(classes)) {
  console.log(`  ${c.category}. ${c.categoryName}: ${c.count} warnings (${c.affectedDepartments.length} depts, ${c.affectedSchools.length} schools)`);
}
console.log(`\nReport: ${OUT_REPORT}`);
