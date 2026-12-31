import { describe, expect, it } from "vitest";
import {
  groupReviewRequirements,
  isReviewDataSecondStageItem,
  parseReviewItems,
} from "@/domain/admission/reviewItems";
import { requirementRowsToRequirements } from "@/server/analysis/db-adapters";

const HEAD =
  "修課紀錄(A)、課程學習成果(B、C)、多元表現(F、J、K、N)、學習歷程自述(O、P、Q)\n※項目內容請參照本簡章「貳、分則」乙、審查資料項目內容對照表";

describe("parseReviewItems (mirrors deep-lane2 SQL grammar)", () => {
  it("expands groups in order with A-Q official names", () => {
    const items = parseReviewItems(HEAD);
    expect(items.map((i) => i.categoryCode)).toEqual(["A", "B", "C", "F", "J", "K", "N", "O", "P", "Q"]);
    expect(items[0]).toEqual({ categoryCode: "A", categoryName: "修課紀錄", group: "修課紀錄" });
    expect(items.find((i) => i.categoryCode === "N")?.categoryName).toBe("多元表現綜整心得");
  });
  it("其他 greedy: nested parens in R/S/T names do not truncate later tokens", () => {
    const items = parseReviewItems(
      "修課紀錄(A)、其他(R.其他有利審查資料、S.自傳(學生自述)、T.學系志願表(E組))",
    );
    expect(items.map((i) => i.categoryCode)).toEqual(["A", "R", "S", "T"]);
    expect(items[2]?.categoryName).toBe("自傳(學生自述)");
    expect(items[3]?.categoryName).toBe("學系志願表(E組)");
  });
  it("uncoded blob text yields no items (73-row semantics, never guessed)", () => {
    expect(parseReviewItems("面試評分項目：專業知識、表達能力")).toEqual([]);
    expect(parseReviewItems("")).toEqual([]);
  });
  it("duplicate code keeps first occurrence", () => {
    const items = parseReviewItems("課程學習成果(B、B)、多元表現(F)");
    expect(items.map((i) => i.categoryCode)).toEqual(["B", "F"]);
  });
});

describe("groupReviewRequirements (UI grouping)", () => {
  it("buckets by 大項, uncoded last verbatim", () => {
    const buckets = groupReviewRequirements([
      { category_code: "F" }, { category_code: "A" }, { category_code: null },
      { category_code: "R" }, { category_code: "B" }, { category_code: "O" },
    ]);
    expect(buckets.map((b) => b.group)).toEqual([
      "修課紀錄", "課程學習成果", "多元表現", "學習歷程自述", "其他", "未編碼原文",
    ]);
  });
});

describe("requirementRowsToRequirements dedup", () => {
  const coded = [
    { category_code: "A", category_name: "修課紀錄", description: null, source_text: HEAD },
    { category_code: "B", category_name: "書面報告", description: null, source_text: HEAD },
  ];
  it("coded rows suppress second-stage 審查資料, weight carried as groupWeightText", () => {
    const reqs = requirementRowsToRequirements(coded, [
      { name: "審查資料", requirement: null, weight: "40%" },
      { name: "面試", requirement: null, weight: "60%" },
    ]);
    expect(reqs.map((r) => r.name)).toEqual(["修課紀錄", "書面報告", "面試"]);
    expect(reqs[0]).toMatchObject({ categoryCode: "A", weightText: null, groupWeightText: "40%" });
    // full 分則原文 must not become per-item matching text
    expect(reqs[0]?.requirementText).toBeNull();
    expect(reqs[2]?.weightText).toBe("60%");
  });
  it("uncoded blob does not suppress second-stage 審查資料", () => {
    const reqs = requirementRowsToRequirements(
      [{ category_code: null, category_name: null, description: null, source_text: "面試評分項目…" }],
      [{ name: "審查資料", requirement: null, weight: "40%" }],
    );
    expect(reqs).toHaveLength(2);
    expect(reqs[0]?.name).toContain("未編碼原文");
    expect(reqs[1]?.weightText).toBe("40%");
  });
  it("no second-stage 審查資料: groupWeightText null, never 0", () => {
    const reqs = requirementRowsToRequirements(coded, []);
    expect(reqs.every((r) => r.groupWeightText === null && r.weightText === null)).toBe(true);
  });
  it("exact-name match only", () => {
    expect(isReviewDataSecondStageItem("審查資料")).toBe(true);
    expect(isReviewDataSecondStageItem("作品集面試")).toBe(false);
    expect(isReviewDataSecondStageItem("審查資料面試")).toBe(false);
  });
});
