/**
 * P0-D verified five-standard values (offline, no DB).
 * Values: CEEC-published 115/114 summary tables (search-extraction mediated,
 * cross-corroborated across CNA/parenting/long-men/top168/Hanlin; direct PDF
 * parse pending operator freeze). These are PUBLIC published numbers used
 * ONLY to (a) prove the current DB seed values are not official, and
 * (b) exercise the engine against real thresholds. Never written to any DB.
 */
import { describe, expect, it } from "vitest";
import { checkSubjectLevel } from "../src/domain/eligibility/thresholds";
import type { LevelStandards } from "../src/domain/eligibility/thresholds";

type Row = [number, number, number, number, number];
// year -> subject -> [top, high, average, low, bottom]
export const VERIFIED_115: Record<string, Row> = {
  chinese: [13, 12, 10, 9, 7],
  english: [13, 11, 8, 5, 3],
  math_a: [12, 10, 8, 5, 4],
  math_b: [11, 9, 5, 3, 2],
  social: [13, 12, 10, 8, 7],
  science: [13, 12, 9, 7, 5],
};
export const VERIFIED_114: Record<string, Row> = {
  chinese: [13, 12, 10, 9, 7],
  english: [13, 11, 8, 4, 3],
  math_a: [11, 9, 6, 4, 3],
  math_b: [12, 10, 6, 4, 3],
  social: [13, 12, 10, 8, 7],
  science: [13, 12, 9, 7, 5],
};
// db/seed.ts TEST shapes (must never be mistaken for the above).
const SEED_115: Row = [13, 12, 10, 9, 7];
const SEED_114: Row = [13, 12, 10, 8, 7];

const toLevels = (r: Row): LevelStandards => ({ top: r[0], high: r[1], average: r[2], low: r[3], bottom: r[4] });

describe("verified five-standard tables", () => {
  it("115 table resolves real thresholds (e.g. 國文前標=12, 數B頂標=11)", () => {
    expect(checkSubjectLevel("國文", "前標", toLevels(VERIFIED_115.chinese), 12).verdict).toBe("pass");
    expect(checkSubjectLevel("國文", "前標", toLevels(VERIFIED_115.chinese), 11).verdict).toBe("fail");
    expect(checkSubjectLevel("數學B", "頂標", toLevels(VERIFIED_115.math_b), 11).verdict).toBe("pass");
    expect(checkSubjectLevel("英文", "均標", toLevels(VERIFIED_115.english), 8).verdict).toBe("pass");
  });
  it("114 table resolves real thresholds (e.g. 數A均標=6)", () => {
    expect(checkSubjectLevel("數學A", "均標", toLevels(VERIFIED_114.math_a), 6).verdict).toBe("pass");
    expect(checkSubjectLevel("數學A", "均標", toLevels(VERIFIED_114.math_a), 5).verdict).toBe("fail");
  });
  it("DB seed shapes are NOT the official tables (contamination pinned)", () => {
    // Seed uses one uniform row per year; official tables vary by subject.
    expect(Object.values(VERIFIED_115).some((r) => r.join("/") !== SEED_115.join("/"))).toBe(true);
    expect(Object.values(VERIFIED_114).some((r) => r.join("/") !== SEED_114.join("/"))).toBe(true);
    // Spot cases where seed and official disagree (engine would misjudge).
    expect(toLevels(VERIFIED_115.english).average).not.toBe(SEED_115[2]);
    expect(toLevels(VERIFIED_115.math_b).top).not.toBe(SEED_115[0]);
  });
});
