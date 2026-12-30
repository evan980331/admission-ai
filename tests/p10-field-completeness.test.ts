import { describe, expect, it } from "vitest";
import {
  FIELD_DEFINITIONS,
  FIELD_STATUSES,
  getFieldDefinition,
  getAllFieldNames,
  isFieldApplicable,
  isValidFieldValue,
  isValidNumericRange,
  calculateCompletenessScore,
  checkImportEligibility,
  IMPORT_THRESHOLDS,
  SOURCE_WEIGHTS,
  VERIFICATION_WEIGHTS,
  FieldStatus,
  FieldDefinition,
} from "../scripts/p10/p10-field-definitions";

// ---- Test 1: Field Definition Retrieval ----
describe("P10.0: Field Definition Retrieval", () => {
  it("取得已知欄位定義", () => {
    const def = getFieldDefinition("quota");
    expect(def).toBeDefined();
    expect(def?.fieldName).toBe("quota");
    expect(def?.displayName).toBe("招生名額");
    expect(def?.category).toBe("admission");
    expect(def?.required).toBe(true);
  });

  it("未知欄位回傳 undefined", () => {
    const def = getFieldDefinition("nonexistent_field");
    expect(def).toBeUndefined();
  });

  it("取得所有欄位名稱", () => {
    const names = getAllFieldNames();
    expect(names.length).toBeGreaterThan(0);
    expect(names).toContain("quota");
    expect(names).toContain("department_code");
    expect(names).toContain("screening_multiplier");
  });

  it("依類別取得欄位", () => {
    const identityFields = FIELD_DEFINITIONS.filter(f => f.category === "identity");
    expect(identityFields.length).toBeGreaterThan(0);
    expect(identityFields.every(f => f.category === "identity")).toBe(true);
  });
});

// ---- Test 2: Field Applicability ----
describe("P10.0: Field Applicability", () => {
  it("配額欄位適用於 111-114 年", () => {
    for (const y of [111, 112, 113, 114]) {
      expect(isFieldApplicable("quota", y)).toBe(true);
    }
    expect(isFieldApplicable("quota", 115)).toBe(false);
    expect(isFieldApplicable("quota", 110)).toBe(false);
  });

  it("超篩科目適用於 111-114 年", () => {
    for (const y of [111, 112, 113, 114]) {
      expect(isFieldApplicable("superscreen_subjects", y)).toBe(true);
    }
  });

  it("不適用的欄位回傳 false", () => {
    expect(isFieldApplicable("nonexistent_field", 114)).toBe(false);
  });
});

// ---- Test 3: Field Status Enum ----
describe("P10.0: Field Status Enum", () => {
  it("8 種完整度狀態皆定義", () => {
    expect(FIELD_STATUSES.length).toBe(8);
    expect(FIELD_STATUSES).toContain("verified");
    expect(FIELD_STATUSES).toContain("extracted");
    expect(FIELD_STATUSES).toContain("missing_source");
    expect(FIELD_STATUSES).toContain("not_collected");
    expect(FIELD_STATUSES).toContain("ocr_failed");
    expect(FIELD_STATUSES).toContain("manual_review");
    expect(FIELD_STATUSES).toContain("not_applicable");
    expect(FIELD_STATUSES).toContain("unknown");
  });
});

// ---- Test 4: Value Validation ----
describe("P10.0: Value Validation", () => {
  it("檢定標準值驗證", () => {
    expect(isValidFieldValue("chinese_requirement", "前標")).toBe(true);
    expect(isValidFieldValue("chinese_requirement", "頂標")).toBe(true);
    expect(isValidFieldValue("chinese_requirement", "均標")).toBe(true);
    expect(isValidFieldValue("chinese_requirement", "--")).toBe(true);
    expect(isValidFieldValue("chinese_requirement", "A")).toBe(true);
    expect(isValidFieldValue("chinese_requirement", "無效值")).toBe(false);
    expect(isValidFieldValue("chinese_requirement", null)).toBe(true);
    expect(isValidFieldValue("chinese_requirement", null as string | null)).toBe(true);
  });

  it("英聽檢定標準驗證", () => {
    expect(isValidFieldValue("english_listening_requirement", "A")).toBe(true);
    expect(isValidFieldValue("english_listening_requirement", "B")).toBe(true);
    expect(isValidFieldValue("english_listening_requirement", "C")).toBe(true);
    expect(isValidFieldValue("english_listening_requirement", "F")).toBe(true);
    expect(isValidFieldValue("english_listening_requirement", "無效")).toBe(false);
  });

  it("性別要求驗證", () => {
    expect(isValidFieldValue("gender_requirement", "無")).toBe(true);
    expect(isValidFieldValue("gender_requirement", "男")).toBe(true);
    expect(isValidFieldValue("gender_requirement", "女")).toBe(true);
    expect(isValidFieldValue("gender_requirement", "未知")).toBe(false);
  });

  it("超篩記號驗證", () => {
    expect(isValidFieldValue("superscreen_marker", "*")).toBe(true);
    expect(isValidFieldValue("superscreen_marker", "--")).toBe(true);
    expect(isValidFieldValue("superscreen_marker", "A")).toBe(false);
  });

  it("倍率數值範圍驗證", () => {
    expect(isValidNumericRange("screening_multiplier", 1)).toBe(true);
    expect(isValidNumericRange("screening_multiplier", 3)).toBe(true);
    expect(isValidNumericRange("screening_multiplier", 20)).toBe(true);
    expect(isValidNumericRange("screening_multiplier", 0.5)).toBe(false);
    expect(isValidNumericRange("screening_multiplier", 21)).toBe(false);
    expect(isValidNumericRange("screening_multiplier", null)).toBe(true);
  });

  it("招生名額數值範圍驗證", () => {
    expect(isValidNumericRange("quota", 1)).toBe(true);
    expect(isValidNumericRange("quota", 500)).toBe(true);
    expect(isValidNumericRange("quota", 1000)).toBe(true);
    expect(isValidNumericRange("quota", 0)).toBe(false);
    expect(isValidNumericRange("quota", 1001)).toBe(false);
  });
});

// ---- Test 5: Completeness Score Calculation ----
describe("P10.0: Completeness Score Calculation", () => {
  it("官方 + verified + 高信心 = 高分", () => {
    const score = calculateCompletenessScore("verified", "official", 95);
    expect(score).toBe(95);
  });

  it("研究 + extracted + 中信心 = 低分", () => {
    const score = calculateCompletenessScore("extracted", "research_only", 80);
    expect(score).toBe(16.8);
  });

  it("missing_source = 0 分", () => {
    const score = calculateCompletenessScore("missing_source", "official", 100);
    expect(score).toBe(0);
  });

  it("not_applicable = 0 分", () => {
    const score = calculateCompletenessScore("not_applicable", "official", 100);
    expect(score).toBe(0);
  });

  it("信心分數超出範圍會被夾緊", () => {
    const score = calculateCompletenessScore("verified", "official", 150);
    expect(score).toBe(100);
  });
});

// ---- Test 6: Import Eligibility ----
describe("P10.0: Import Eligibility", () => {
  it("系所代碼 100% verified 才可匯入", () => {
    const result = checkImportEligibility("department_code", 1.0);
    expect(result.eligible).toBe(true);
    expect(result.blockImport).toBe(true);
    expect(result.threshold).toBe(1.0);
  });

  it("系所代碼 99% 不可匯入", () => {
    const result = checkImportEligibility("department_code", 0.99);
    expect(result.eligible).toBe(false);
    expect(result.blockImport).toBe(true);
  });

  it("招生名額 90% 可匯入", () => {
    const result = checkImportEligibility("quota", 0.90);
    expect(result.eligible).toBe(true);
    expect(result.blockImport).toBe(false);
  });

  it("招生名額 89% 不可匯入", () => {
    const result = checkImportEligibility("quota", 0.89);
    expect(result.eligible).toBe(false);
    expect(result.blockImport).toBe(false);
  });

  it("倍率 50% 可匯入", () => {
    const result = checkImportEligibility("screening_multiplier", 0.50);
    expect(result.eligible).toBe(true);
  });

  it("倍率 49% 不可匯入", () => {
    const result = checkImportEligibility("screening_multiplier", 0.49);
    expect(result.eligible).toBe(false);
  });

  it("錄取結果 0% 可匯入（非必填）", () => {
    const result = checkImportEligibility("admitted_count", 0.0);
    expect(result.eligible).toBe(true);
    expect(result.blockImport).toBe(false);
  });
});

// ---- Test 6: Import Eligibility ----
describe("P10.0: Import Eligibility", () => {
  it("系所代碼 100% verified 才可匯入", () => {
    const result = checkImportEligibility("department_code", 1.0);
    expect(result.eligible).toBe(true);
    expect(result.blockImport).toBe(true);
    expect(result.threshold).toBe(1.0);
  });

  it("系所代碼 99% 不可匯入", () => {
    const result = checkImportEligibility("department_code", 0.99);
    expect(result.eligible).toBe(false);
    expect(result.blockImport).toBe(true);
  });

  it("招生名額 90% 可匯入", () => {
    const result = checkImportEligibility("quota", 0.90);
    expect(result.eligible).toBe(true);
    expect(result.blockImport).toBe(false);
  });

  it("招生名額 89% 不可匯入", () => {
    const result = checkImportEligibility("quota", 0.89);
    expect(result.eligible).toBe(false);
    expect(result.blockImport).toBe(false);
  });

  it("倍率 50% 可匯入", () => {
    const result = checkImportEligibility("screening_multiplier", 0.50);
    expect(result.eligible).toBe(true);
  });

  it("倍率 49% 不可匯入", () => {
    const result = checkImportEligibility("screening_multiplier", 0.49);
    expect(result.eligible).toBe(false);
  });

  it("錄取結果 0% 可匯入（非必填）", () => {
    const result = checkImportEligibility("admitted_count", 0.0);
    expect(result.eligible).toBe(true);
    expect(result.blockImport).toBe(false);
  });
});

// ---- Test 7: Source Weights ----
describe("P10.0: Source Weights", () => {
  it("官方來源權重最高", () => {
    expect(SOURCE_WEIGHTS["official"]).toBe(1.0);
    expect(SOURCE_WEIGHTS["university"]).toBe(0.8);
    expect(SOURCE_WEIGHTS["third_party"]).toBe(0.6);
    expect(SOURCE_WEIGHTS["research_only"]).toBe(0.3);
  });
});

// ---- Test 8: Verification Weights ----
describe("P10.0: Verification Weights", () => {
  it("verified 權重最高", () => {
    expect(VERIFICATION_WEIGHTS["verified"]).toBe(1.0);
    expect(VERIFICATION_WEIGHTS["extracted"]).toBe(0.7);
    expect(VERIFICATION_WEIGHTS["manual_review"]).toBe(0.3);
    expect(VERIFICATION_WEIGHTS["missing_source"]).toBe(0.0);
    expect(VERIFICATION_WEIGHTS["not_collected"]).toBe(0.0);
    expect(VERIFICATION_WEIGHTS["ocr_failed"]).toBe(0.0);
    expect(VERIFICATION_WEIGHTS["not_applicable"]).toBe(0.0);
    expect(VERIFICATION_WEIGHTS["unknown"]).toBe(0.0);
  });
});

// ---- Test 9: Import Thresholds ----
describe("P10.0: Import Thresholds", () => {
  it("關鍵欄位有較高門檻", () => {
    expect(IMPORT_THRESHOLDS["department_code"].minVerifiedPlusExtracted).toBe(1.0);
    expect(IMPORT_THRESHOLDS["department_code"].blockImport).toBe(true);
    expect(IMPORT_THRESHOLDS["quota"].minVerifiedPlusExtracted).toBe(0.90);
    expect(IMPORT_THRESHOLDS["screening_multiplier"].minVerifiedPlusExtracted).toBe(0.50);
  });

  it("非關鍵欄位門檻較低", () => {
    expect(IMPORT_THRESHOLDS["admitted_count"].minVerifiedPlusExtracted).toBe(0.0);
    expect(IMPORT_THRESHOLDS["admitted_count"].blockImport).toBe(false);
  });
});

// ---- Test 10: NULL vs 0 distinction ----
describe("P10.0: NULL vs 0 Distinction", () => {
  it("NULL 是缺漏，不等於 0", () => {
    expect(isValidFieldValue("quota", null)).toBe(true);
    expect(isValidFieldValue("quota", "0")).toBe(true);
  });

  it("0 是合法數值", () => {
    // quota 不能為 0 (minValue=1)
    expect(isValidNumericRange("quota", 0)).toBe(false);
    // 但第二階段權重可以是 0
    expect(isValidNumericRange("second_stage_weight", 0)).toBe(true);
  });
});
