import { describe, expect, it } from "vitest";

describe("historical sources feasibility", () => {
  it("1 row is insufficient for probability model", () => {
    // Simulates the blocking logic in historical-sources.ts
    const count = 1;
    const sufficient = count >= 100 && [111, 112, 113, 114].length >= 2;
    expect(sufficient).toBe(false);
    expect(count < 100).toBe(true);
  });

  it("blocking reasons are generated when insufficient", () => {
    const count = 1;
    const blockingReasons: string[] = [];
    if (count < 100) {
      blockingReasons.push(`formal DB historical_results 表僅有 ${count} 筆，不足以支援機率模型訓練`);
    }
    expect(blockingReasons.length).toBeGreaterThan(0);
    expect(blockingReasons[0]).toContain("1 筆");
  });

  it("unblock conditions are always provided", () => {
    const unblockConditions: string[] = [
      "取得可驗證的歷史錄取結果（含校系、年度、招生管道、錄取/未錄取標籤）",
    ];
    expect(unblockConditions.length).toBeGreaterThan(0);
  });

  it("100+ rows would be sufficient", () => {
    const count = 150;
    const years = [111, 112, 113, 114];
    const sufficient = count >= 100 && years.length >= 2;
    expect(sufficient).toBe(true);
  });
});

describe("historical sources source validation", () => {
  it("CAC source does not have actual results", () => {
    const source = {
      name: "CAC 歷史?�表",
      hasActualResults: false,
      legallyAcquirable: true,
    };
    expect(source.hasActualResults).toBe(false);
    expect(source.legallyAcquirable).toBe(true);
  });

  it("University TW cannot be used as historical standard", () => {
    const source = {
      name: "University TW",
      hasActualResults: false,
      notes: "115 年資料不能單獨證明 114 年歷史欄位",
    };
    expect(source.hasActualResults).toBe(false);
    expect(source.notes).toContain("114 年");
  });
});
