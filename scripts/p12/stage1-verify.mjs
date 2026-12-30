/**
 * P12.1 第一階段超篩結果完整性驗證（Batch 1，111 年）
 *
 * 第一階段超篩欄位（依 parser 定義）：
 *   check_國文 / check_英文 / check_數學A / check_數學B / check_社會 / check_自然 / check_英聽  (檢定標準)
 *   multiplier_國文 / ... / multiplier_英聽 / multiplier_學測科目組合  (篩選倍率)
 *
 * Parser 規則：check_/multiplier 欄位僅在 OCR 讀到非空值時才建立欄位；
 * 空白／不適用不視為缺漏錯誤（line 401-402, 404-407）。因此「欄位不存在」
 * 可能表示：(a) 原圖未提供該項，或 (b) OCR 漏抓。兩者僅憑既有產物無法區分，
 * 需逐張原圖複核。
 */
import fs from "node:fs";
import path from "node:path";

const REPORT = "data/research/p12-ocr/batch-reports/batch-01-report.json";

const STAGE1_PREFIX = ["check_", "multiplier_"];
function isStage1(fieldName) {
  return STAGE1_PREFIX.some((p) => fieldName.startsWith(p));
}

function main() {
  const rep = JSON.parse(fs.readFileSync(REPORT, "utf8"));
  const ents = (rep.reviewEntries || []);
  const stage1 = ents.filter((e) => isStage1(e.fieldName));
  const core = ents.filter((e) => !isStage1(e.fieldName));

  console.log("=== 第一階段超篩完整性驗證 — Batch 1（111 年）===");
  console.log("校系總數（辨識）：", rep.departmentsRecognized);
  console.log("解析欄位總數：", rep.parsedFields);
  console.log("異常審查項目總數：", ents.length);
  console.log("其中第一階段超篩欄位異常：", stage1.length);
  console.log("其中核心欄位（dept_name/gender/quota/...）異常：", core.length);

  console.log("\n--- 第一階段超篩異常明細 ---");
  if (stage1.length === 0) {
    console.log("(無)");
  } else {
    stage1.forEach((e) => {
      console.log(
        `  ${e.image} | ${e.departmentCode} | ${e.fieldName} | ${e.status} | conf ${e.confidence} | 原始值 ${JSON.stringify(e.originalValue)}`,
      );
    });
  }

  console.log("\n--- 完整性統計表（基於現有審查項目產物）===");
  const totalDepts = rep.departmentsRecognized;
  const stage1AnomalyDepts = new Set(stage1.map((e) => e.departmentCode));
  console.log(`| 項目 | 數量 |`);
  console.log(`|---|---:|`);
  console.log(`| 本批校系總數 | ${totalDepts} |`);
  console.log(`| 原圖有第一階段資料（檢定/倍率） | （無法由既有產物確定，需逐張原圖複核） |`);
  console.log(`| OCR 成功擷取（正常欄位） | 未記錄於審查報告（並入 907 正常欄位） |`);
  console.log(`| 完整擷取 | 未記錄 |`);
  console.log(`| 部分擷取 | 未記錄 |`);
  console.log(`| 完全未擷取 | ${stage1AnomalyDepts.size} 個校系有 stage-1 欄位旗標為需審查 |`);
  console.log(`| 原圖沒有提供（空白/不適用） | Parser 已略過，不計入異常（依欄位語義，非錯誤） |`);
  console.log(`| 無法判斷 | ${stage1.length} 個 stage-1 欄位異常 |`);

  console.log("\n--- 需人工補正之校系（stage-1 欄位異常）---");
  stage1.forEach((e) => {
    console.log(`  ${e.image} | 校系 ${e.departmentCode} | 欄位 ${e.fieldName} | 原始圖片：D:\\落點\\data\\raw\\official\\111\\apply-sieve\\report\\${e.image}.png | 原始值：${JSON.stringify(e.originalValue)}`);
  });

  console.log("\n--- 寫入資料庫之表及欄位 ---");
  console.log("  historical_source_evidence: admission_year, school_code, department_code, field_name, source_hash, ocr_confidence, original_text, standardized_value, field_status");
  console.log("  historical_field_completeness: admission_year, school_code, department_code, program_type, field_name, field_status, confidence, source_text, standardized_value");
  console.log("  historical_admission_results: admission_year, school_code, department_code, program_type, result_type, quota (僅 quota 欄位)");
  console.log("  註：check_*/multiplier_* 若入庫，會寫入上述表的 field_name 欄位；並無獨立「第一階段超篩結果表」");

  console.log("\n--- 限制說明 ---");
  console.log("1. 既有產物僅保留異常審查項目（302 筆），未保留全部 1,256 解析欄位的逐欄狀態，");
  console.log("   因此無法從既有產物完整推導每個校系的 stage-1 擷取完整度。");
  console.log("2. check_/multiplier_ 欄位為空時 parser 略過，不記錄為異常；「原圖未提供」與「OCR 漏抓」");
  console.log("   在既有產物中不可區分，須逐張開啟原圖複核（本介面已提供原始圖片放大檢視）。");
  console.log("3. 第一階段超篩規則（檢定標準/倍率）與最終錄取結果分開，不得混淆。");
}

main();
