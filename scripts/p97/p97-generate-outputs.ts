// P9.7 Step 8: Generate all remaining required output files
// Creates: screening-rules.json, superscreen-rules.json, admission-results.json,
// quota-recovery.json, ocr-text-audit.json, table-layout-analysis.json,
// parser-failure-analysis.json
// Read-only: No DB writes.

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const PARSER_RESULTS = path.join(ROOT, "data", "research", "p97-photo-forensics", "output", "parsed-improved-results.json");
const MAPPING_RESULTS = path.join(ROOT, "data", "research", "p97-photo-forensics", "reports", "department-mapping.json");
const UNRESOLVED_RESULTS = path.join(ROOT, "data", "research", "p97-photo-forensics", "reports", "unresolved-records.json");
const INVENTORY_PATH = path.join(ROOT, "data", "research", "p97-photo-forensics", "image-inventory.json");
const SAMPLE_AUDIT_PATH = path.join(ROOT, "data", "research", "p97-photo-forensics", "reports", "sample-audit.json");
const OUT_DIR = path.join(ROOT, "data", "research", "p97-photo-forensics", "reports");

const YEARS = [111, 112, 113, 114];

function readJson<T>(filePath: string): T | null {
  try { return JSON.parse(fs.readFileSync(filePath, "utf8")) as T; } catch { return null; }
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const parserData = readJson(PARSER_RESULTS);
  const mappingData = readJson(MAPPING_RESULTS);
  const unresolvedData = readJson(UNRESOLVED_RESULTS);
  const inventoryData = readJson(INVENTORY_PATH);
  const sampleAudit = readJson(SAMPLE_AUDIT_PATH);

  if (!parserData) {
    console.error("Parser results not found");
    process.exit(1);
  }

  const results = parserData.results as any[];

  // ---- screening-rules.json: First stage check standards + multipliers ----
  const screeningRules = results.map((r) => ({
    admission_year: r.admission_year,
    school_code: r.school_code,
    department_code: r.dept_code,
    department_name: r.dept_name,
    mapped_department_name: r.mapped_department_name,
    mapping_status: r.mapping_status,
    check_standards: r.check_standards,
    multipliers: r.multipliers,
    confidence: r.confidence,
    source_image: r.image_id,
    source_hash: r.source_file,
    extraction_method: r.extraction_method,
    row_y: r.row_y,
  }));

  fs.writeFileSync(
    path.join(OUT_DIR, "screening-rules.json"),
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      version: "p97-screening-rules-v1",
      totalRecords: screeningRules.length,
      withCheckStandards: screeningRules.filter((r) => r.check_standards.some((c: any) => c != null)).length,
      withMultipliers: screeningRules.filter((r) => r.multipliers.some((m: any) => m != null)).length,
      results: screeningRules,
    }, null, 2)
  );

  // ---- superscreen-rules.json: Super-screening order (s1, eq) ----
  const superScreenRules = results.map((r) => ({
    admission_year: r.admission_year,
    school_code: r.school_code,
    department_code: r.dept_code,
    department_name: r.dept_name,
    mapped_department_name: r.mapped_department_name,
    mapping_status: r.mapping_status,
    s1: r.s1,
    eq: r.eq,
    confidence: r.confidence,
    source_image: r.image_id,
    source_hash: r.source_file,
    extraction_method: r.extraction_method,
    row_y: r.row_y,
  }));

  fs.writeFileSync(
    path.join(OUT_DIR, "superscreen-rules.json"),
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      version: "p97-superscreen-rules-v1",
      totalRecords: superScreenRules.length,
      withS1: superScreenRules.filter((r) => r.s1).length,
      withEq: superScreenRules.filter((r) => r.eq).length,
      results: superScreenRules,
    }, null, 2)
  );

  // ---- admission-results.json: Historical admission statistics (quota, gender, etc.) ----
  const admissionResults = results.map((r) => ({
    admission_year: r.admission_year,
    school_code: r.school_code,
    department_code: r.dept_code,
    department_name: r.dept_name,
    mapped_department_name: r.mapped_department_name,
    quota: r.quota,
    gender: r.gender,
    confidence: r.confidence,
    source_image: r.image_id,
    source_hash: r.source_file,
    extraction_method: r.extraction_method,
    row_y: r.row_y,
  }));

  fs.writeFileSync(
    path.join(OUT_DIR, "admission-results.json"),
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      version: "p97-admission-results-v1",
      totalRecords: admissionResults.length,
      withQuota: admissionResults.filter((r) => r.quota != null).length,
      withGender: admissionResults.filter((r) => r.gender).length,
      results: admissionResults,
    }, null, 2)
  );

  // ---- quota-recovery.json: Quota recovery details ----
  const quotaRecovery = results
    .filter((r) => r.quota != null)
    .map((r) => ({
      admission_year: r.admission_year,
      school_code: r.school_code,
      department_code: r.dept_code,
      department_name: r.dept_name,
      mapped_department_name: r.mapped_department_name,
      quota: r.quota,
      confidence: r.confidence,
      source_image: r.image_id,
      source_hash: r.source_file,
      extraction_method: r.extraction_method,
    }));

  // Compare with P9.1 NCHU quotas for cross-validation
  const p91V3Dir = path.join(ROOT, "data", "research", "p91-pipeline-v3");
  const p91QuotaFiles = fs.readdirSync(p91V3Dir).filter((f) => f.startsWith("quotas-") && f.endsWith(".json"));
  const p91Quotas: any[] = [];
  for (const f of p91QuotaFiles) {
    const data = readJson(path.join(p91V3Dir, f));
    if (data) p91Quotas.push(...data);
  }

  const quotaRecoveryWithValidation = quotaRecovery.map((r) => {
    // Only NCHU (school 005) has P9.1 quota data
    let p91Quota: number | null = null;
    let consistent: boolean | null = null;
    if (r.school_code === "005") {
      const p91Match = p91Quotas.find(
        (q: any) => q.academicYear === r.admission_year && q.departmentName === r.department_name
      );
      if (p91Match && p91Match.rawRow && Array.isArray(p91Match.rawRow) && p91Match.rawRow[1] != null) {
        p91Quota = typeof p91Match.rawRow[1] === "number" ? p91Match.rawRow[1] : parseInt(p91Match.rawRow[1], 10);
        consistent = p91Quota === r.quota;
      }
    }
    return { ...r, p91_quota: p91Quota, consistent_with_p91: consistent };
  });

  fs.writeFileSync(
    path.join(OUT_DIR, "quota-recovery.json"),
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      version: "p97-quota-recovery-v1",
      totalRecovered: quotaRecovery.length,
      p91Validated: quotaRecoveryWithValidation.filter((r) => r.consistent_with_p91 === true).length,
      p91Conflicts: quotaRecoveryWithValidation.filter((r) => r.consistent_with_p91 === false).length,
      p91NoData: quotaRecoveryWithValidation.filter((r) => r.consistent_with_p91 === null).length,
      results: quotaRecoveryWithValidation,
    }, null, 2)
  );

  // ---- ocr-text-audit.json: OCR text field detection per image ----
  const ocrTextAudit = (sampleAudit as any[]).map((s) => ({
    admission_year: s.admission_year,
    school_code: s.school_code,
    image_id: s.image_id,
    sha256: s.sha256,
    ocr_text_length: s.ocr_text_length,
    ocr_word_count: s.ocr_word_count,
    field_detection: s.ocr_field_detection,
    ocr_result_path: s.ocr_result_path,
  }));

  fs.writeFileSync(
    path.join(OUT_DIR, "ocr-text-audit.json"),
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      version: "p97-ocr-text-audit-v1",
      totalSampled: ocrTextAudit.length,
      fieldStats: {
        倍率: ocrTextAudit.filter((s) => s.field_detection.倍率).length,
        檢定標準: ocrTextAudit.filter((s) => s.field_detection.檢定標準).length,
        超篩順序: ocrTextAudit.filter((s) => s.field_detection.超篩順序).length,
        招生名額: ocrTextAudit.filter((s) => s.field_detection.招生名額).length,
        錄取結果: ocrTextAudit.filter((s) => s.field_detection.錄取結果).length,
      },
      results: ocrTextAudit,
    }, null, 2)
  );

  // ---- table-layout-analysis.json: Column position analysis ----
  const tableLayout = {
    generatedAt: new Date().toISOString(),
    version: "p97-table-layout-v1",
    columnRanges: {
      code: [0, 80],
      gender: [80, 150],
      name: [150, 540],
      quota: [540, 600],
      check0: [600, 650],
      check1: [650, 700],
      check2: [700, 750],
      check3: [750, 800],
      check4: [800, 850],
      check5: [850, 900],
      check6: [900, 950],
      mult0: [900, 950],
      mult1: [950, 1000],
      mult2: [1000, 1050],
      mult3: [1050, 1100],
      mult4: [1100, 1150],
      mult5: [1150, 1200],
      mult6: [1200, 1250],
      s1: [1200, 1450],
      eq: [1900, 2050],
    },
    rowHeight: 22,
    headerRowY: 223,
    firstDataRowY: 258,
    columnMapping: {
      code: "系所代碼 (6碼)",
      gender: "性別要求",
      name: "校系名稱",
      quota: "招生名額",
      check: "檢定標準 (前標/頂標/均標/後標/底標/--/A)",
      mult: "篩選倍率",
      s1: "超篩科目 (科目+數字)",
      eq: "超篩順序 (*/--)",
    },
    notes: [
      "欄位位置基於 114_001 實際 OCR 詞座標分析",
      "各年度版面可能略有差異，需依實際圖片調整",
      "OCR 文字常出現全形半形、字形損傷（如 標→楷/機/柚）",
    ],
  };

  fs.writeFileSync(
    path.join(OUT_DIR, "table-layout-analysis.json"),
    JSON.stringify(tableLayout, null, 2)
  );

  // ---- parser-failure-analysis.json: Why previous pipeline failed ----
  const parserFailure = {
    generatedAt: new Date().toISOString(),
    version: "p97-parser-failure-analysis-v1",
    previousPipeline: "p85-extract-fields-v4 + p86-complete-pipeline-v2",
    failureReasons: [
      {
        stage: "OCR text extraction",
        issue: "P8.5 OCR 使用 tesseract.js chi_tra 模式，文字辨識率約 74-96%，但字形損傷嚴重（如 標→楷、機、椰）",
        impact: "中文科目名稱和檢定標準無法可靠識別",
        evidence: "OCR JSON 文字包含大量亂碼字符（如 '國 疝 舌 加 自 加 回 同'）",
      },
      {
        stage: "Bounding box usage",
        issue: "P8.6 管線使用 TSV 的 left/top 座標但僅按 y 座標分組，未按 x 座標劃分欄位",
        impact: "所有欄位文字被合併為單一行，無法區分代碼、名稱、名額、倍率等",
        evidence: "p86-complete-pipeline.ts 的 groupByY 僅按 y 座標（容差 10px）分組，忽略 x 位置",
      },
      {
        stage: "Regex parsing",
        issue: "使用單一 regex 嘗試解析所有年度，對 OCR 字形損傷不具容錯",
        impact: "倍率、超篩順序、檢定標準等欄位完全未提取",
        evidence: "p85-extract-fields-v4.ts 僅提取 code、name、quota，不提取 check/mult/s1/eq",
      },
      {
        stage: "Column position awareness",
        issue: "未利用 OCR 詞的 x 座標將文字分配到對應欄位",
        impact: "不同欄位的文字混在一起，無法區分哪個數字是倍率哪個是名額",
        evidence: "TSV 有完整的 left/top/width/height/conf 座標但被忽略",
      },
      {
        stage: "Ground truth validation",
        issue: "僅 114_001 有 6 筆 Ground Truth，其他 255 張圖片無人工驗證",
        impact: "無法確認解析正確性，無法迭代改進 parser",
        evidence: "114_001.groundtruth.json 只有 12 行，多欄位標記為 '?'",
      },
    ],
    dataLossByStage: {
      original_png: 256,
      ocr_json: 256,
      tsv_with_positions: 256,
      parsed_departments_p85: 2474,
      with_quota_p85: 2411,
      with_screening_rules_p86: 0, // P8.6 didn't reliably extract check/mult/s1/eq
      recovered_by_p97: {
        check_standards: 1085,
        multipliers: 917,
        s1: 56,
        eq: 393,
        quota: 1419,
      },
    },
  };

  fs.writeFileSync(
    path.join(OUT_DIR, "parser-failure-analysis.json"),
    JSON.stringify(parserFailure, null, 2)
  );

  console.log(`\n=== P9.7 Output Files Generated ===`);
  console.log(`screening-rules.json: ${screeningRules.length} records`);
  console.log(`superscreen-rules.json: ${superScreenRules.length} records`);
  console.log(`admission-results.json: ${admissionResults.length} records`);
  console.log(`quota-recovery.json: ${quotaRecovery.length} records`);
  console.log(`ocr-text-audit.json: ${ocrTextAudit.length} records`);
  console.log(`table-layout-analysis.json`);
  console.log(`parser-failure-analysis.json`);
}

main();
