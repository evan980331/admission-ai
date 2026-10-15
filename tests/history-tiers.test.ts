/** P4.4-D tier rules: promotion forbidden, unknowns never trainable. */
import { describe, expect, it } from "vitest";
import { isCrossCheckOnly, isTrainable, weakestTier } from "../src/data/sieve/history-tiers";

describe("weakestTier", () => {
  it("third_party never promotes to official", () => {
    expect(weakestTier("official", "third_party")).toBe("third_party");
    expect(weakestTier("third_party", "official")).toBe("third_party");
    expect(weakestTier("official", "official")).toBe("official");
    expect(weakestTier("research_only", "user_report")).toBe("research_only");
  });
});

describe("isTrainable", () => {
  it("requires authoritative tier + confirmed value + verified source", () => {
    expect(isTrainable({ tier: "official", kind: "human_confirmed", sourceVerified: true })).toBe(true);
    expect(isTrainable({ tier: "official", kind: "official_value", sourceVerified: true })).toBe(true);
    expect(isTrainable({ tier: "third_party", kind: "human_confirmed", sourceVerified: true })).toBe(false);
    expect(isTrainable({ tier: "official", kind: "ocr_candidate", sourceVerified: true })).toBe(false);
    expect(isTrainable({ tier: "official", kind: "human_confirmed", sourceVerified: false })).toBe(false);
    expect(isTrainable({ tier: "official", kind: "estimated", sourceVerified: true })).toBe(false);
    expect(isTrainable({ tier: "official", kind: "missing_unknown", sourceVerified: true })).toBe(false);
  });
  it("P5-Q 008 rows are not trainable today (unverified source)", () => {
    expect(isTrainable({ tier: "official", kind: "ocr_candidate", sourceVerified: false })).toBe(false);
    expect(isCrossCheckOnly({ tier: "third_party", kind: "third_party_value", sourceVerified: false })).toBe(true);
  });
});
