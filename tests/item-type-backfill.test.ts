import { describe, expect, it } from "vitest";
import { buildBackfillPlan } from "../src/data/backfill/itemTypeBackfill";

describe("backfill plan", () => {
  const base = { id: "1", year: 115, name: "面試", sourceText: "面試", predicted: "interview", ruleId: "IT-01", alreadyTyped: false, evidenceVerified: true };
  it("eligible when all conditions", () => {
    const p = buildBackfillPlan([base], true);
    expect(p.eligible.length).toBe(1);
    expect(p.excluded.length).toBe(0);
  });
  it("excludes already typed", () => {
    const p = buildBackfillPlan([{ ...base, alreadyTyped: true }], true);
    expect(p.eligible.length).toBe(0);
  });
  it("excludes other", () => {
    const p = buildBackfillPlan([{ ...base, predicted: "other" }], true);
    expect(p.eligible.length).toBe(0);
  });
  it("excludes no evidence", () => {
    const p = buildBackfillPlan([{ ...base, evidenceVerified: false }], true);
    expect(p.eligible.length).toBe(0);
  });
  it("excludes wrong year", () => {
    const p = buildBackfillPlan([{ ...base, year: 114 }], true);
    expect(p.eligible.length).toBe(0);
  });
});