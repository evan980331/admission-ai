// Adapted by longterm lane A from longterm/modules/tests/08-essay.test.ts (vitest + repo paths; assertions unchanged).
import { describe, it } from "vitest";
import assert from "node:assert/strict";
import { checkEssayStructure } from "@/domain/essay/structure-check";

const good = [
  "我申請貴系的動機源於高中專題課程，三年間完成 2 件專題並參加 1 次全國競賽。",
  "在學習歷程中，我從課程學習成果累積程式能力，社團幹部經驗也訓練了協作。",
  "過程中曾遭遇挫折，我反思後改進方法，這段體會讓我學到系統性思考。",
  "未來計畫是深入資訊工程領域，目標在畢業後投入軟體開發。",
].join("\n\n");

describe("checkEssayStructure", () => {
  it("complete structure: sections present, no score, no rewrite", () => {
    const r = checkEssayStructure(good, { departmentName: "資訊工程" });
    assert.ok(r.report);
    assert.equal(r.report.score, null);
    assert.deepEqual(r.report.sectionsMissing, []);
    assert.equal(r.report.paragraphCount, 4);
  });
  it("empty text -> null + reason", () => {
    const r = checkEssayStructure("   ");
    assert.equal(r.report, null);
    assert.match(r.reason ?? "", /為空/);
  });
  it("detects placeholders, repetition, vague claims", () => {
    const r = checkEssayStructure("TODO 待補。我表現優異，獲益良多。我表現優異，獲益良多。");
    assert.ok(r.report);
    const checks = r.report.findings.map((f) => f.check);
    assert.ok(checks.includes("placeholder"));
    assert.ok(checks.includes("repetition"));
    assert.ok(checks.includes("vague-claim"));
    assert.ok(checks.includes("evidence")); // no digits
  });
  it("missing department mention is flagged as info", () => {
    const r = checkEssayStructure(good, { departmentName: "醫學系" });
    assert.ok(r.report?.findings.some((f) => f.check === "department-mention"));
  });
});
