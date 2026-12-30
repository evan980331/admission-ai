/** P5.3 gap inventory: seven states stay independent (offline, research_only). */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FILE = path.join(__dirname, "..", "data", "research", "p5r", "gap-inventory-111-115.json");
const STATES = ["link_exists", "page_read", "image_acquired", "sha_consistent", "origin_verified", "content_reviewed", "parsed_validated"];
const VOCAB = new Set(["yes", "no", "partial", "asserted-unverified", "unknown", "na"]);

const load = () => JSON.parse(fs.readFileSync(FILE, "utf8")) as {
  years: number[];
  rows: { year: number; school: string; states: Record<string, string>; next_action: string }[];
};

describe("gap inventory integrity", () => {
  it("covers 111-115 x 64 schools with seven independent states", () => {
    const g = load();
    expect(g.years).toEqual([111, 112, 113, 114, 115]);
    expect(g.rows).toHaveLength(320);
    for (const r of g.rows) {
      expect(Object.keys(r.states).sort()).toEqual([...STATES].sort());
      for (const s of STATES) expect(VOCAB.has(r.states[s]!)).toBe(true);
      expect(r.next_action.length).toBeGreaterThan(0);
    }
  });
  it("never merges link/download/hash/verification into one completion", () => {
    const g = load();
    // Nothing in the repo is origin-verified against server bytes.
    expect(g.rows.filter((r) => r.states.origin_verified === "yes")).toHaveLength(0);
    // Hash consistency is only meaningful where an image was acquired.
    for (const r of g.rows) {
      if (r.states.sha_consistent === "yes") expect(r.states.image_acquired).toBe("yes");
    }
    // 114: exactly the three captured schools are complete through sha.
    const y114 = g.rows.filter((r) => r.year === 114);
    expect(y114.filter((r) => r.states.image_acquired === "yes").map((r) => r.school).sort())
      .toEqual(["001", "002", "008"]);
  });
});
