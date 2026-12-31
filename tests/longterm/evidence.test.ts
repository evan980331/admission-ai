// Adapted by longterm lane A from longterm/modules/tests/07-evidence.test.ts (vitest + repo paths; assertions unchanged).
import { describe, it } from "vitest";
import assert from "node:assert/strict";
import { organiseEvidence, parseWeightPercent } from "@/domain/portfolio-evidence/organise";

describe("parseWeightPercent", () => {
  it("parses percent text, unparseable stays null (never 0)", () => {
    assert.equal(parseWeightPercent("40%"), 40);
    assert.equal(parseWeightPercent("佔 30%"), 30);
    assert.equal(parseWeightPercent("依簡章"), null);
    assert.equal(parseWeightPercent(null), null);
    assert.equal(parseWeightPercent("150%"), null);
  });
});

describe("organiseEvidence", () => {
  const report = organiseEvidence(
    [
      { name: "課程學習成果", requirementText: "上傳課程學習成果", weightText: "30%" },
      { name: "多元表現", requirementText: "社團與競賽證明", weightText: "20%" },
      { name: "其他", requirementText: "校系自訂項目說明", weightText: null },
    ],
    [
      { id: "a1", title: "物理專題報告", type: "課程學習成果", tags: [], date: "2026-01-01", description: null },
      { id: "a2", title: "物理專題報告", type: null, tags: [], date: null, description: null },
      { id: "a3", title: "機器人社幹部證明", type: "多元表現", tags: ["社團"], date: "2026-02-01", description: null },
    ],
  );
  it("organises without scoring", () => {
    assert.equal(report.score, null);
    assert.equal(report.coverages[0].status, "covered");
    assert.equal(report.coverages[0].weightPercent, 30);
    assert.equal(report.coverages[1].status, "covered");
  });
  it("unclassifiable requirement is unknown, not assumed covered", () => {
    assert.equal(report.coverages[2].status, "unknown");
    assert.deepEqual(report.unknownRequirements, ["其他"]);
  });
  it("flags duplicates, missing date/type", () => {
    assert.deepEqual(report.duplicateTitleGroups, [["a1", "a2"]]);
    assert.deepEqual(report.artifactsMissingDate, ["a2"]);
    assert.deepEqual(report.artifactsMissingType, ["a2"]);
  });
  it("uncovered requirement listed when no artifact matches", () => {
    const r = organiseEvidence(
      [{ name: "學習歷程自述", requirementText: "就讀動機與反思", weightText: "50%" }], []);
    assert.deepEqual(r.uncoveredRequirements, ["學習歷程自述"]);
  });
});
