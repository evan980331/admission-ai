import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

/**
 * P5-A: 116 學年度人工採集 Markdown 程式化解析器
 *
 * 讀取 docs/research/116-school-data-manual-capture.md，
 * 從「原始複製資料」區塊的 tab 分隔數據行中提取校系資料。
 *
 * 實際資料格式（每所學校）：
 *   ### 001 國立臺灣大學（校碼：001，校系數：73）
 *   - 學校頁面網址：...
 *   - 資料複製狀態：待複製
 *   - 校系數量：73
 *   - 實際取得校系數量：
 *   #### 原始複製資料
 *
 *   國立臺灣大學                                    <- 學校名稱單獨一行
 *   中國文學系 (001012)	23	不要求	69	無	無	無	1500	116.05.14	一般	否	否	詳細資料
 *   ...
 *
 * 每個數據行有 13 個 tab 分隔欄位：
 * 1. 校系名稱及代碼  2. 招生名額  3. 性別要求  4. 預計甄試人數
 * 5. 原住民外加名額  6. 離島外加名額  7. 願景計畫外加名額  8. 指定項目甄試費
 * 9. 指定項目甄試日期  10. 類別  11. 是否要參加術科考試  12. 是否有扶弱措施
 * 13. 校系分則詳細資料
 *
 * 跨行處理：若某行的日期欄位跨行（如「116.05.22 至116.05.23」），
 * 下一行無六碼代碼但含 tab，視為前一記錄的延續，自動合併。
 *
 * 禁止事項：
 * - 不得讓 LLM 逐行閱讀或將整份 Markdown 載入 Prompt（本腳本以程式解析）
 * - 不得自行推算六碼校系代碼
 * - 不得猜測 URL
 * - 不得修改原始 Markdown 檔案
 *
 * 輸出：
 *   data/processed/official/116/application/116-school-index.json
 *   data/processed/official/116/application/116-department-summary.json
 *   data/processed/official/116/application/116-parse-errors.json
 *   data/processed/official/116/application/116-parse-report.md
 */

const MARKDOWN_PATH = path.join(process.cwd(), "docs", "research", "116-school-data-manual-capture.md");
const OUT_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application");

const EXPECTED_COLUMNS = 13;
const COLUMN_NAMES = [
  "校系名稱及代碼",
  "招生名額",
  "性別要求",
  "預計甄試人數",
  "原住民外加名額",
  "離島外加名額",
  "願景計畫外加名額",
  "指定項目甄試費",
  "指定項目甄試日期",
  "類別",
  "是否要參加術科考試",
  "是否有扶弱措施",
  "校系分則詳細資料",
];

const SCHOOL_HEADER_RE = /^###\s+(\d{3})\s+(.+?)（校碼：\d{3}，校系數：\d+）\s*$/;
const DEPT_CODE_RE = /[（(](\d{1,6})[）)]/;
const TAB_DATA_LINE_RE = /\t.*\t/; // 至少含兩個 tab 的行（有多個欄位）
const HAS_DEPT_CODE_RE = /[（(]\d{1,6}[）)]/;

interface ParseIssue {
  schoolCode: string;
  schoolName: string;
  lineNumber: number;
  check: string;
  level: "error" | "warning";
  detail: string;
  rawLine?: string;
}

interface DepartmentRecord {
  schoolCode: string;
  schoolName: string;
  lineNumber: number;
  sha256: string;
  原始行內容: string;
  欄位: {
    "校系名稱及代碼": string | null;
    招生名額: string | null;
    性別要求: string | null;
    預計甄試人數: string | null;
    原住民外加名額: string | null;
    離島外加名額: string | null;
    願景計畫外加名額: string | null;
    指定項目甄試費: string | null;
    指定項目甄試日期: string | null;
    類別: string | null;
    "是否要參加術科考試": string | null;
    "是否有扶弱措施": string | null;
    "校系分則詳細資料": string | null;
  };
  解析結果: {
    departmentCode: string | null;
    departmentName: string | null;
    detailUrl: string | null;
  };
  issues: ParseIssue[];
}

interface SchoolResult {
  schoolCode: string;
  schoolName: string;
  declaredDepartmentCount: number | null;
  actualDepartmentCount: number;
  lineNumber: number;
  departments: DepartmentRecord[];
  issues: ParseIssue[];
}

interface ParseReport {
  academicYear: number;
  sourceFile: string;
  sourceFileSha256: string;
  sourceFileSize: number;
  sourceFileLines: number;
  parsedAt: string;
  parserVersion: string;
  expectedSchools: number;
  expectedDepartments: number;
  schools: SchoolResult[];
  summary: {
    totalSchools: number;
    totalDepartmentsParsed: number;
    totalDeclaredDepartments: number;
    totalIssues: number;
    errorCount: number;
    warningCount: number;
    duplicateCodes: string[];
    missingUrlCount: number;
    invalidCodeCount: number;
    missingRequiredFieldCount: number;
  };
}

function sha256Hex(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

function isEmptyCell(cell: string): boolean {
  return cell === "" || cell === "無" || cell === "--" || cell === "(無)" || cell === "待解析" || cell === "詳細資料";
}

function toNullCell(cell: string): string | null {
  if (isEmptyCell(cell)) return null;
  return cell;
}

function extractDepartmentCode(nameAndCode: string | null): string | null {
  if (!nameAndCode) return null;
  const m = nameAndCode.match(DEPT_CODE_RE);
  if (m) return m[1]; // 回傳找到的數字（可能是 1-6 碼），由格式驗證判斷是否正確
  return null;
}

function extractDepartmentName(nameAndCode: string | null): string | null {
  if (!nameAndCode) return null;
  const name = nameAndCode.replace(DEPT_CODE_RE, "").trim();
  return name || null;
}

function isValidUrl(url: string | null): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * 解析 Markdown 內容，回傳結構化報告。
 * 整個過程純粹程式化，不將完整內容傳遞給 LLM。
 */
function parseMarkdown(content: string): ParseReport {
  const lines = content.split("\n");
  const fileSha256 = sha256Hex(content);
  const stat = fs.statSync(MARKDOWN_PATH);

  const schools: SchoolResult[] = [];
  const allIssues: ParseIssue[] = [];
  let totalDepartments = 0;
  let totalDeclared = 0;
  const allDepartmentCodes: string[] = [];

  let currentSchool: SchoolResult | null = null;
  let currentSchoolNameFromData: string | null = null; // 從數據行第一欄提取的學校名稱
  let pendingDept: DepartmentRecord | null = null; // 跨行合併用

  function flushPendingDept(): void {
    if (pendingDept) {
      // 補足缺失欄位為 null
      while (pendingDept.原始行內容.split("\t").length < EXPECTED_COLUMNS) {
        // 不需動作，欄位已初始化為 null
      }
      currentSchool!.departments.push(pendingDept);
      currentSchool!.actualDepartmentCount++;
      allIssues.push(...pendingDept.issues);
      pendingDept = null;
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNumber = i + 1;

    // ---- 學校標題 ----
    const schoolMatch = line.match(SCHOOL_HEADER_RE);
    if (schoolMatch) {
      // 刷新前一所學校的 pending dept
      if (currentSchool) {
        flushPendingDept();
        schools.push(currentSchool);
        totalDepartments += currentSchool.actualDepartmentCount;
        totalDeclared += currentSchool.declaredDepartmentCount || 0;
        allDepartmentCodes.push(
          ...currentSchool.departments
            .map((d) => d.解析結果.departmentCode)
            .filter((c): c is string => c !== null),
        );
        allIssues.push(...currentSchool.issues);
      }

      currentSchool = {
        schoolCode: schoolMatch[1],
        schoolName: schoolMatch[2],
        declaredDepartmentCount: null,
        actualDepartmentCount: 0,
        lineNumber,
        departments: [],
        issues: [],
      };
      currentSchoolNameFromData = null;
      continue;
    }

    if (!currentSchool) continue;

    // ---- 提取宣告系數 ----
    const countMatch = line.match(/校系數量：(\d+)/);
    if (countMatch && currentSchool.declaredDepartmentCount === null) {
      currentSchool.declaredDepartmentCount = Number(countMatch[1]);
    }

    // ---- 學校名稱單獨行（在「#### 原始複製資料」之後，數據行之前）----
    // 格式：純中文學校名稱，不含 tab，不含管線符號，不含 HTML 註解
    if (
      line.trim() !== "" &&
      !line.includes("\t") &&
      !line.includes("|") &&
      !line.startsWith("<!--") &&
      !line.startsWith("####") &&
      !line.startsWith("- ") &&
      !line.startsWith("#") &&
      !line.match(SCHOOL_HEADER_RE)
    ) {
      const trimmed = line.trim();
      if (trimmed.length > 1 && trimmed.length < 50 && /[\u4e00-\u9fff]/.test(trimmed)) {
        currentSchoolNameFromData = trimmed;
      }
      continue;
    }

    // ---- tab 分隔數據行 ----
    if (TAB_DATA_LINE_RE.test(line)) {
      // 檢查是否包含六碼代碼（新記錄的開始）
      const hasCode = HAS_DEPT_CODE_RE.test(line);

      if (hasCode) {
        // 先 flush 前一個 pending dept（跨行合併）
        flushPendingDept();

        const parts = line.split("\t");
        const rawContent = line;
        const rowSha256 = sha256Hex(rawContent);

        // 補足欄位
        while (parts.length < EXPECTED_COLUMNS) parts.push("");

        const dept: DepartmentRecord = {
          schoolCode: currentSchool.schoolCode,
          schoolName: currentSchoolNameFromData ?? currentSchool.schoolName,
          lineNumber,
          sha256: rowSha256,
          原始行內容: rawContent,
          欄位: {
            "校系名稱及代碼": toNullCell(parts[0] ?? null),
            招生名額: toNullCell(parts[1] ?? null),
            性別要求: toNullCell(parts[2] ?? null),
            預計甄試人數: toNullCell(parts[3] ?? null),
            原住民外加名額: toNullCell(parts[4] ?? null),
            離島外加名額: toNullCell(parts[5] ?? null),
            願景計畫外加名額: toNullCell(parts[6] ?? null),
            指定項目甄試費: toNullCell(parts[7] ?? null),
            指定項目甄試日期: toNullCell(parts[8] ?? null),
            類別: toNullCell(parts[9] ?? null),
            "是否要參加術科考試": toNullCell(parts[10] ?? null),
            "是否有扶弱措施": toNullCell(parts[11] ?? null),
            "校系分則詳細資料": toNullCell(parts[12] ?? null),
          },
          解析結果: {
            departmentCode: null,
            departmentName: null,
            detailUrl: null,
          },
          issues: [],
        };

        // 提取六碼代碼和校系名稱
        dept.解析結果.departmentCode = extractDepartmentCode(dept.欄位["校系名稱及代碼"]);
        dept.解析結果.departmentName = extractDepartmentName(dept.欄位["校系名稱及代碼"]);
        dept.解析結果.detailUrl = dept.欄位["校系分則詳細資料"];

        // 驗證
        if (!dept.解析結果.departmentCode) {
          dept.issues.push({
            schoolCode: currentSchool.schoolCode,
            schoolName: currentSchool.schoolName,
            lineNumber,
            check: "department_code",
            level: "error",
            detail: "No 6-digit department code found in 校系名稱及代碼",
            rawLine: line,
          });
        } else if (!/^\d{6}$/.test(dept.解析結果.departmentCode)) {
          dept.issues.push({
            schoolCode: currentSchool.schoolCode,
            schoolName: currentSchool.schoolName,
            lineNumber,
            check: "department_code_format",
            level: "error",
            detail: `Department code not 6 digits: ${dept.解析結果.departmentCode}`,
            rawLine: line,
          });
        }

        if (
          dept.解析結果.departmentCode &&
          dept.解析結果.departmentCode.slice(0, 3) !== currentSchool.schoolCode
        ) {
          dept.issues.push({
            schoolCode: currentSchool.schoolCode,
            schoolName: currentSchool.schoolName,
            lineNumber,
            check: "school_code_prefix",
            level: "error",
            detail: `Department code ${dept.解析結果.departmentCode} does not start with school code ${currentSchool.schoolCode}`,
            rawLine: line,
          });
        }

        if (!isValidUrl(dept.解析結果.detailUrl)) {
          dept.issues.push({
            schoolCode: currentSchool.schoolCode,
            schoolName: currentSchool.schoolName,
            lineNumber,
            check: "detail_url",
            level: "error",
            detail: `Invalid or missing Detail URL: ${dept.解析結果.detailUrl ?? "null"}`,
            rawLine: line,
          });
        }

        const requiredFields = ["校系名稱及代碼", "招生名額", "類別"];
        for (const field of requiredFields) {
          if (!dept.欄位[field as keyof typeof dept.欄位]) {
            dept.issues.push({
              schoolCode: currentSchool.schoolCode,
              schoolName: currentSchool.schoolName,
              lineNumber,
              check: "missing_required_field",
              level: "warning",
              detail: `Missing required field: ${field}`,
              rawLine: line,
            });
          }
        }

        pendingDept = dept;
      } else {
        // 沒有六碼代碼的 tab 行：視為前一記錄的跨行延續
        if (pendingDept) {
          const parts = line.split("\t");
          // 將延續內容合併到指定項目甄試日期欄位（索引 8）
          const existingDate = pendingDept.欄位["指定項目甄試日期"] ?? "";
          const continuation = parts.map((p) => p.trim()).filter(Boolean).join(" ");
          pendingDept.欄位["指定項目甄試日期"] = toNullCell(
            (existingDate + " " + continuation).trim(),
          );
          pendingDept.原始行內容 += "\n" + line;
          pendingDept.sha256 = sha256Hex(pendingDept.原始行內容);
          // 如果最後一欄被延續覆蓋，重新設定
          if (parts.length >= EXPECTED_COLUMNS) {
            pendingDept.欄位["校系分則詳細資料"] = toNullCell(parts[12] ?? null);
            pendingDept.解析結果.detailUrl = pendingDept.欄位["校系分則詳細資料"];
          }
          // 重新驗證日期欄位是否有缺失
          if (!pendingDept.欄位["指定項目甄試日期"]) {
            pendingDept.issues.push({
              schoolCode: currentSchool.schoolCode,
              schoolName: currentSchool.schoolName,
              lineNumber,
              check: "missing_required_field",
              level: "warning",
              detail: `Missing required field: 指定項目甄試日期 (continuation)`,
              rawLine: line,
            });
          }
        }
      }
      continue;
    }
  }

  // 刷新最後一個 pending dept 和學校
  if (currentSchool) {
    flushPendingDept();
    schools.push(currentSchool);
    totalDepartments += currentSchool.actualDepartmentCount;
    totalDeclared += currentSchool.declaredDepartmentCount || 0;
    allDepartmentCodes.push(
      ...currentSchool.departments
        .map((d) => d.解析結果.departmentCode)
        .filter((c): c is string => c !== null),
    );
    allIssues.push(...currentSchool.issues);
  }

  // 重複代碼檢查
  const codeCounts: Record<string, number> = {};
  for (const code of allDepartmentCodes) {
    codeCounts[code] = (codeCounts[code] || 0) + 1;
  }
  const duplicateCodes = Object.entries(codeCounts)
    .filter(([, count]) => count > 1)
    .map(([code]) => code);

  const errorCount = allIssues.filter((i) => i.level === "error").length;
  const warningCount = allIssues.filter((i) => i.level === "warning").length;
  const missingUrlCount = schools.reduce(
    (sum, s) => sum + s.departments.filter((d) => !d.解析結果.detailUrl).length,
    0,
  );
  const invalidCodeCount = schools.reduce(
    (sum, s) => sum + s.departments.filter((d) => d.issues.some((i) => i.check === "department_code_format")).length,
    0,
  );
  const missingRequiredFieldCount = schools.reduce(
    (sum, s) =>
      sum +
      s.departments.filter((d) => d.issues.some((i) => i.check === "missing_required_field")).length,
    0,
  );

  const report: ParseReport = {
    academicYear: 116,
    sourceFile: MARKDOWN_PATH,
    sourceFileSha256: fileSha256,
    sourceFileSize: stat.size,
    sourceFileLines: lines.length,
    parsedAt: new Date().toISOString(),
    parserVersion: "116-markdown-parser-v0.2.0",
    expectedSchools: 64,
    expectedDepartments: 2240,
    schools,
    summary: {
      totalSchools: schools.length,
      totalDepartmentsParsed: totalDepartments,
      totalDeclaredDepartments: totalDeclared,
      totalIssues: allIssues.length,
      errorCount,
      warningCount,
      duplicateCodes,
      missingUrlCount,
      invalidCodeCount,
      missingRequiredFieldCount,
    },
  };

  return report;
}

export { parseMarkdown, type ParseReport, type SchoolResult, type DepartmentRecord, type ParseIssue };

function main() {
  if (!fs.existsSync(MARKDOWN_PATH)) {
    console.error(`Markdown file not found: ${MARKDOWN_PATH}`);
    process.exit(1);
  }

  const content = fs.readFileSync(MARKDOWN_PATH, "utf8");
  const report = parseMarkdown(content);

  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 寫入學校索引
  const schoolIndex = {
    academicYear: report.academicYear,
    sourceFile: report.sourceFile,
    sourceFileSha256: report.sourceFileSha256,
    parsedAt: report.parsedAt,
    parserVersion: report.parserVersion,
    expectedSchools: report.expectedSchools,
    expectedDepartments: report.expectedDepartments,
    totalSchools: report.summary.totalSchools,
    totalDepartments: report.summary.totalDepartmentsParsed,
    schools: report.schools.map((s) => ({
      schoolCode: s.schoolCode,
      schoolName: s.schoolName,
      declaredDepartmentCount: s.declaredDepartmentCount,
      actualDepartmentCount: s.actualDepartmentCount,
      lineNumber: s.lineNumber,
      issues: s.issues.length,
    })),
  };
  fs.writeFileSync(path.join(OUT_DIR, "116-school-index.json"), JSON.stringify(schoolIndex, null, 2));

  // 寫入校系摘要
  const departmentSummary = {
    academicYear: report.academicYear,
    sourceFile: report.sourceFile,
    sourceFileSha256: report.sourceFileSha256,
    parsedAt: report.parsedAt,
    parserVersion: report.parserVersion,
    totalDepartments: report.summary.totalDepartmentsParsed,
    departments: report.schools.flatMap((s) =>
      s.departments.map((d) => ({
        schoolCode: d.schoolCode,
        schoolName: d.schoolName,
        lineNumber: d.lineNumber,
        sha256: d.sha256,
        原始行內容: d.原始行內容,
        欄位: d.欄位,
        解析結果: d.解析結果,
        issues: d.issues,
      })),
    ),
  };
  fs.writeFileSync(path.join(OUT_DIR, "116-department-summary.json"), JSON.stringify(departmentSummary, null, 2));

  // 寫入 Detail URL 索引（使用已驗證的官方 URL 模式，僅建立索引，不下載）
  // URL 模式來源：使用者需求文件 §一.2，已在 src/data/discovery/official/application115/universe.ts 中 VERIFIED_DETAIL_YEARS = [115, 116] 驗證
  const DETAIL_URL_BASE = "https://www.cac.edu.tw/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html";
  const detailUrlIndex = {
    academicYear: report.academicYear,
    sourceFile: report.sourceFile,
    sourceFileSha256: report.sourceFileSha256,
    parsedAt: report.parsedAt,
    parserVersion: report.parserVersion,
    urlPattern: DETAIL_URL_BASE + "/116_<6code>.htm?v=1.0",
    urlPatternNote: "構造自已驗證的官方 URL 模式；原始貼上資料最後一欄為「詳細資料」文字，不含實際 URL",
    totalUrls: report.summary.totalDepartmentsParsed,
    urls: report.schools.flatMap((s) =>
      s.departments.map((d) => ({
        schoolCode: d.schoolCode,
        schoolName: d.schoolName,
        departmentCode: d.解析結果.departmentCode ?? null,
        departmentName: d.解析結果.departmentName ?? null,
        detailUrl: d.解析結果.departmentCode
          ? `${DETAIL_URL_BASE}/116_${d.解析結果.departmentCode}.htm?v=1.0`
          : null,
        lineNumber: d.lineNumber,
        urlFromOriginalData: false, // 原始貼上資料不含實際 URL，僅為「詳細資料」文字
      })),
    ),
  };
  fs.writeFileSync(path.join(OUT_DIR, "116-detail-url-index.json"), JSON.stringify(detailUrlIndex, null, 2));

  // 寫入解析錯誤
  const allErrors = report.schools.flatMap((s) =>
    s.departments.flatMap((d) =>
      d.issues.map((i) => ({
        schoolCode: i.schoolCode,
        schoolName: i.schoolName,
        lineNumber: i.lineNumber,
        check: i.check,
        level: i.level,
        detail: i.detail,
        rawLine: i.rawLine,
        rowSha256: d.sha256,
      })),
    ),
  );
  const parseErrors = {
    academicYear: report.academicYear,
    sourceFile: report.sourceFile,
    sourceFileSha256: report.sourceFileSha256,
    parsedAt: report.parsedAt,
    parserVersion: report.parserVersion,
    totalErrors: report.summary.errorCount,
    totalWarnings: report.summary.warningCount,
    duplicateCodes: report.summary.duplicateCodes,
    errors: allErrors,
  };
  fs.writeFileSync(path.join(OUT_DIR, "116-parse-errors.json"), JSON.stringify(parseErrors, null, 2));

  // 寫入報告 markdown
  const reportMd = `# 116 學年度 Markdown 解析報告

> 生成時間：${report.parsedAt}
> 解析器版本：${report.parserVersion}
> 原始檔案：${report.sourceFile}
> 原始檔案 SHA256：${report.sourceFileSha256}
> 原始檔案大小：${report.sourceFileSize} bytes
> 原始檔案行數：${report.sourceFileLines} 行

## 基準比對

| 項目 | 官方基準 | 實際解析 | 差異 |
|---|---|---|---|
| 學校數 | ${report.expectedSchools} | ${report.summary.totalSchools} | ${report.expectedSchools - report.summary.totalSchools} |
| 校系數 | ${report.expectedDepartments} | ${report.summary.totalDepartmentsParsed} | ${report.expectedDepartments - report.summary.totalDepartmentsParsed} |

## 錯誤統計

| 類型 | 數量 |
|---|---|
| 總錯誤數 | ${report.summary.errorCount} |
| 總警告數 | ${report.summary.warningCount} |
| 重複代碼數 | ${report.summary.duplicateCodes.length} |
| URL 缺失數 | ${report.summary.missingUrlCount} |
| 代碼格式錯誤數 | ${report.summary.invalidCodeCount} |
| 缺少必要欄位數 | ${report.summary.missingRequiredFieldCount} |

## 重複代碼

${report.summary.duplicateCodes.length > 0 ? report.summary.duplicateCodes.join(", ") : "無"}

## 各校解析詳情

| 校碼 | 學校名稱 | 宣告系數 | 實際解析 | 問題數 |
|---|---|---|---|---|
${report.schools
  .map(
    (s) =>
      `| ${s.schoolCode} | ${s.schoolName} | ${s.declaredDepartmentCount ?? "N/A"} | ${s.actualDepartmentCount} | ${s.issues.length} |`,
  )
  .join("\n")}

## 結論

${report.summary.totalDepartmentsParsed === report.expectedDepartments && report.summary.totalSchools === report.expectedSchools
  ? "解析結果與官方基準一致。"
  : `解析結果與官方基準有差異（學校差異：${report.expectedSchools - report.summary.totalSchools}，校系差異：${report.expectedDepartments - report.summary.totalDepartmentsParsed}）。請檢查 116-parse-errors.json 並補齊原始資料。`}
`;

  fs.writeFileSync(path.join(OUT_DIR, "116-parse-report.md"), reportMd);

  console.log("=== 116 Markdown Parse Report ===");
  console.log(`Source: ${report.sourceFile}`);
  console.log(`SHA256: ${report.sourceFileSha256}`);
  console.log(`Size: ${report.sourceFileSize} bytes`);
  console.log(`Lines: ${report.sourceFileLines}`);
  console.log(`Schools parsed: ${report.summary.totalSchools} / ${report.expectedSchools}`);
  console.log(`Departments parsed: ${report.summary.totalDepartmentsParsed} / ${report.expectedDepartments}`);
  console.log(`Errors: ${report.summary.errorCount}`);
  console.log(`Warnings: ${report.summary.warningCount}`);
  console.log(`Duplicate codes: ${report.summary.duplicateCodes.length}`);
  console.log(`Missing URLs: ${report.summary.missingUrlCount}`);
  console.log(`Invalid codes: ${report.summary.invalidCodeCount}`);
  console.log(`Missing required fields: ${report.summary.missingRequiredFieldCount}`);
  console.log(`Output dir: ${OUT_DIR}`);
}

if (!process.argv.includes("--test")) {
  main();
}
