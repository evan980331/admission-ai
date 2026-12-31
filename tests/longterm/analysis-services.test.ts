import { describe, expect, it } from "vitest";
import {
  essayService, evidenceService, placementService, suitabilityService,
} from "@/server/analysis/services";
import { ValidationError } from "@/server/analysis/validation";
import { parseSieveStep, type HistoricalSieveStandard } from "@/domain/algorithm-ready/contracts";
import type { DepartmentProfile } from "@/domain/suitability/assess";

function std(year: number, steps: string[], block: HistoricalSieveStandard["blockCategory"] = "general", gender = "無"): HistoricalSieveStandard {
  return {
    academicYear: year, schoolCode: "001", deptCode: "001012", gender,
    blockCategory: block, quota: 20, checks: {}, multipliers: {},
    sieveSteps: steps.map(parseSieveStep), reviewStatus: "accepted",
    provenance: { sourceFile: `${year}_001.png`, parserVersion: "v2" },
  };
}
const scores = { chinese: 14, english: 12, math_a: null, math_b: null, social: 13, science: null };

describe("placementService", () => {
  const deps = { loadHistory: async () => [std(112, ["社會11", "英文9"]), std(113, ["社會12", "英文10"])] };
  it("returns band with probability structurally null", async () => {
    const r = await placementService({ scores, departmentCode: "001012" }, deps);
    expect(r.status).toBe(200);
    expect(r.body.kind).toBe("placement-non-probability");
    expect(r.body.probability).toBeNull();
    expect(r.body.data.placement?.band).toBe("歷年標準之上");
    expect(r.body.meta.availableSelections).toHaveLength(1);
  });
  it("no history -> placement null + reason, still 200", async () => {
    const r = await placementService({ scores, departmentCode: "001012" }, { loadHistory: async () => [] });
    expect(r.body.data.placement).toBeNull();
    expect(r.body.data.reason).toContain("資料不足");
  });
  it("multiple series without selection -> null + asks to choose; explicit selection works", async () => {
    const mixed = {
      loadHistory: async () => [std(113, ["社會12"]), std(113, ["社會10"], "hope")],
    };
    const amb = await placementService({ scores, departmentCode: "001012" }, mixed);
    expect(amb.body.data.placement).toBeNull();
    expect(amb.body.data.reason).toContain("blockCategory");
    expect(amb.body.meta.availableSelections).toHaveLength(2);
    const picked = await placementService(
      { scores, departmentCode: "001012", blockCategory: "hope" }, mixed);
    expect(picked.body.data.placement).not.toBeNull();
  });
  it("missing scores stay null (unknown verdict), invalid scores/dept code -> 400", async () => {
    const r = await placementService(
      { scores: { chinese: null }, departmentCode: "001012" },
      { loadHistory: async () => [std(113, ["國文13"])] });
    expect(r.body.data.placement).toBeNull(); // cannot compare, not treated as 0
    await expect(placementService({ scores: { chinese: 99 }, departmentCode: "001012" }, deps))
      .rejects.toBeInstanceOf(ValidationError);
    await expect(placementService({ scores, departmentCode: "1012" }, deps))
      .rejects.toBeInstanceOf(ValidationError);
  });
  it("accepts fit-check camelCase score aliases", async () => {
    const r = await placementService(
      { scores: { chinese: 14, english: 12, mathA: 13, social: 13 }, departmentCode: "001012" }, deps);
    expect(r.body.data.placement).not.toBeNull();
  });
});

describe("suitabilityService", () => {
  const profiles: DepartmentProfile[] = [
    { schoolCode: "001", schoolName: "範例大學", deptCode: "001012", deptName: "資訊工程學系", region: "北部", tags: null, description: null },
    { schoolCode: "002", schoolName: "範例大學", deptCode: "002001", deptName: "歷史學系", region: "南部", tags: null, description: null },
  ];
  const deps = { loadDepartments: async () => ({ profiles, truncated: false }) };
  it("matches labelled, probability null, ordering is display-only", async () => {
    const r = await suitabilityService({ keywords: ["程式", "歷史"] }, deps);
    expect(r.body.probability).toBeNull();
    expect(r.body.data.totalAssessed).toBe(2);
    expect(r.body.data.matchedCount).toBe(2);
    expect(r.body.warnings.join("")).toContain("不構成推薦");
  });
  it("no keywords -> coverage null, not 0", async () => {
    const r = await suitabilityService({ keywords: [] }, deps);
    expect(r.body.data.results[0].coverage).toBeNull();
  });
  it("excluded keyword flags but does not remove the row", async () => {
    const r = await suitabilityService({ keywords: ["資訊"], excludeKeywords: ["工程"] }, deps);
    const hit = r.body.data.results.find((x) => x.deptCode === "001012");
    expect(hit?.excludedByKeyword).toEqual(["工程"]);
    expect(r.body.data.results).toHaveLength(2);
  });
  it("invalid departmentCodes -> 400", async () => {
    await expect(suitabilityService({ keywords: [], departmentCodes: ["abc"] }, deps))
      .rejects.toBeInstanceOf(ValidationError);
  });
});

describe("evidenceService", () => {
  const deps = {
    loadRequirements: async () => [
      { name: "課程學習成果", requirementText: "上傳課程學習成果", weightText: null },
      { name: "多元表現", requirementText: "社團與競賽證明", weightText: "20%" },
    ],
  };
  const artifacts = [
    { id: "a1", title: "資訊專題", type: "課程學習成果", tags: ["專題"], date: "2026-05-01", description: null },
  ];
  it("DB requirements: coverage without scoring", async () => {
    const r = await evidenceService(
      { year: 115, departmentCode: "001012", programType: "application", artifacts }, deps);
    expect(r.body.score).toBeNull();
    expect(r.body.meta.requirementSource).toBe("database");
    expect(r.body.data.coverages[0].status).toBe("covered");
    expect(r.body.data.coverages[0].weightPercent).toBeNull(); // missing weight, never 0
    expect(r.body.data.uncoveredRequirements).toEqual(["多元表現"]);
  });
  it("direct requirements bypass DB; missing year without requirements -> 400", async () => {
    const r = await evidenceService(
      { requirements: [{ name: "學習歷程自述", requirementText: "自述與反思", weightText: "依簡章" }], artifacts },
      { loadRequirements: async () => { throw new Error("must not be called"); } });
    expect(r.body.meta.requirementSource).toBe("request");
    expect(r.body.data.coverages[0].weightPercent).toBeNull();
    await expect(evidenceService({ artifacts }, deps)).rejects.toBeInstanceOf(ValidationError);
    await expect(evidenceService(
      { year: 115, departmentCode: "001012", programType: "bogus", artifacts }, deps))
      .rejects.toBeInstanceOf(ValidationError);
  });
  it("no requirements found -> warning, not silent success", async () => {
    const r = await evidenceService(
      { year: 116, departmentCode: "001012", programType: "application", artifacts },
      { loadRequirements: async () => [] });
    expect(r.body.warnings.join("")).toContain("查無審查資料項目");
  });
});

describe("essayService", () => {
  it("structure findings, score null, no rewrite field", () => {
    const r = essayService({ text: "我想申請貴系。".repeat(3), departmentName: "資訊工程" });
    expect(r.body.score).toBeNull();
    expect(r.body.data.report?.sectionsMissing.length).toBeGreaterThan(0);
    expect(JSON.stringify(r.body)).not.toContain("rewritten");
  });
  it("empty -> report null + reason; oversized -> 400", () => {
    expect(essayService({ text: "  " }).body.data.report).toBeNull();
    expect(() => essayService({ text: "x".repeat(20001) })).toThrow(ValidationError);
    expect(() => essayService({})).toThrow(ValidationError);
  });
});
