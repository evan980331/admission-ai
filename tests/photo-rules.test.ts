/**
 * P6.7-E photo-rules 測試 (research_only, pure functions, no I/O).
 *
 * 驗證招生欄位規則：
 * 1. 校系代碼格式與學校代碼一致
 * 2. 招生名額為非負整數
 * 3. 性別要求為受控詞彙
 * 4. 檢定標準 / 篩選倍率七態分離
 * 5. 同級分為 * / -- / null
 * 6. 自動通過與人工複核判斷
 */

import { describe, expect, it } from "vitest";
import type { StandardizedRecord } from "../src/data/sieve/photo-standardize";
import { verifyRecord as verifyRules, summarizeRules as summarizeRuleResults } from "../src/data/sieve/photo-rules";

function makeRecord(overrides: Partial<StandardizedRecord> = {}): StandardizedRecord {
  return {
    research_only: true,
    academicYear: 114,
    schoolCode: "008",
    departmentCode: "008012",
    departmentName: "應用數學系",
    groupName: null,
    programType: "application",
    identityKey: "114|008|008012|application|NULL",
    quota: "68",
    genderRequirement: "無",
    // 檢定與倍率保持一致：有檢定就有倍率，避免 check-mult-consistency 警告
    checkStandards: { 國文: "前標", 英文: "均標", 數學A: "均標", 數學B: "均標", 社會: "均標", 自然: "--", 英聽: "--" },
    multipliers: { 國文: "3", 英文: "6", 數學A: "6", 數學B: "6", 社會: "8", 自然: null, 英聽: null },
    screeningOrder: null,
    eqFlag: "*",
    needsReview: false,
    reviewReasons: [],
    parserVersion: "photo-standardize-v0.1.0",
    provenance: {
      sourceUrl: "https://example.com",
      sourcePageUrl: "https://example.com",
      capturedAt: null,
      sha256: "abc",
      parserVersion: "photo-standardize-v0.1.0",
      originVerified: false,
    },
    rowLocation: {
      imagePath: "test.png",
      y0: 258,
      y1: 270,
      columnZones: [],
    },
    raw: {
      code: "008012",
      rowId: "row-1",
      y0: 258,
      y1: 270,
      fields: [],
      rawRowText: "",
    },
    ...overrides,
  };
}

describe("verifyRecord: 單筆紀錄規則驗證", () => {
  it("完全符合規則時回 pass", () => {
    const r = verifyRules(makeRecord());
    expect(r.overall).toBe("pass");
    expect(r.autoPass).toBe(true);
    expect(r.needsHumanReview).toBe(false);
    expect(r.violations).toHaveLength(0);
  });

  it("代碼缺漏時回 fail", () => {
    const r = verifyRules(makeRecord({ departmentCode: null }));
    expect(r.overall).toBe("fail");
    expect(r.autoPass).toBe(false);
    expect(r.needsHumanReview).toBe(true);
    expect(r.violations.some((v) => v.rule === "department-code-format")).toBe(true);
  });

  it("代碼前 3 碼與學校不符時回 fail", () => {
    const r = verifyRules(makeRecord({ departmentCode: "001012", schoolCode: "008" }));
    expect(r.overall).toBe("fail");
    expect(r.violations.some((v) => v.rule === "department-code-school-match")).toBe(true);
  });

  it("名額缺漏時回 warning（不補 0）", () => {
    const r = verifyRules(makeRecord({ quota: null }));
    expect(r.overall).toBe("warning");
    expect(r.autoPass).toBe(true);
    expect(r.violations.some((v) => v.rule === "quota-present")).toBe(true);
  });

  it("名額非數字時回 fail", () => {
    const r = verifyRules(makeRecord({ quota: "abc" }));
    expect(r.overall).toBe("fail");
    expect(r.autoPass).toBe(false);
  });

  it("名額為 0 時視為有效數值（不補 null）", () => {
    const r = verifyRules(makeRecord({ quota: "0" }));
    expect(r.overall).toBe("pass");
    expect(r.autoPass).toBe(true);
  });

  it("性別要求非受控詞彙時回 warning", () => {
    const r = verifyRules(makeRecord({ genderRequirement: "未知" }));
    expect(r.overall).toBe("warning");
    expect(r.autoPass).toBe(true);
    expect(r.violations.some((v) => v.rule === "gender-valid")).toBe(true);
  });

  it("eq 為 * 時視為超額篩選發生，不失敗", () => {
    const r = verifyRules(makeRecord({ eqFlag: "*" }));
    expect(r.overall).toBe("pass");
  });

  it("eq 為 -- 時視為無超額篩選，不失敗", () => {
    const r = verifyRules(makeRecord({ eqFlag: "--" }));
    expect(r.overall).toBe("pass");
  });

  it("eq 為未知值時回 warning", () => {
    const r = verifyRules(makeRecord({ eqFlag: "A" }));
    expect(r.overall).toBe("warning");
    expect(r.violations.some((v) => v.rule === "eq-valid")).toBe(true);
  });

  it("篩選倍率為 0 時回 fail（不得為零或負數）", () => {
    const r = verifyRules(makeRecord({
      multipliers: { 國文: "0", 英文: null, 數學A: null, 數學B: null, 社會: null, 自然: null, 英聽: null },
    }));
    expect(r.overall).toBe("fail");
    expect(r.autoPass).toBe(false);
    expect(r.violations.some((v) => v.rule === "multiplier-positive")).toBe(true);
  });

  it("eq=* 但無任何倍率時回 warning", () => {
    const r = verifyRules(makeRecord({
      eqFlag: "*",
      multipliers: { 國文: null, 英文: null, 數學A: null, 數學B: null, 社會: null, 自然: null, 英聽: null },
    }));
    expect(r.overall).toBe("warning");
    expect(r.violations.some((v) => v.rule === "eq-star-requires-multiplier")).toBe(true);
  });
});

describe("summarizeRules: 多筆紀錄彙總", () => {
  it("統計正確", () => {
    const results = [
      verifyRules(makeRecord()),
      verifyRules(makeRecord({ departmentCode: null })),
      verifyRules(makeRecord({ quota: null })),
    ];
    const s = summarizeRuleResults(results);
    expect(s.total).toBe(3);
    expect(s.pass).toBe(1);
    expect(s.fail).toBe(1);
    expect(s.warning).toBe(1);
    expect(s.autoPass).toBe(2); // pass + warning = auto-pass
    expect(s.needsHumanReview).toBe(1); // only fail
  });
});
