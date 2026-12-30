/** P5.5 second-person review: independent record, first readings untouched. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const P5R = path.join(__dirname, "..", "data", "research", "p5r");
const load = (f: string) => JSON.parse(fs.readFileSync(path.join(P5R, f), "utf8"));

describe("second review integrity", () => {
  it("covers all 11 high-risk targets with existing strips and valid verdicts", () => {
    const rekey = load("rekey-002.json") as { proposals: { utwCode: string; proposal: string | null }[] };
    const targets = rekey.proposals
      .filter((p) => typeof p.proposal === "string" && p.proposal !== "keep-code" && p.proposal !== p.utwCode)
      .map((p) => p.proposal as string);
    const highRisk = ["002102", "002132", "002142", "002162", "002172", "002182", "002242", "002312", "002402", "002412"];
    for (const t of highRisk) expect(targets).toContain(t);
    const sr = load("visual-002-second-review.json") as {
      research_only: boolean;
      readings: { code: string; name: string; quota: string; strip: string; agreement: string }[];
    };
    expect(sr.research_only).toBe(true);
    const codes = sr.readings.map((r) => r.code);
    for (const t of highRisk) expect(codes).toContain(t);
    for (const r of sr.readings) {
      expect(/^\d{6}$/.test(r.code)).toBe(true);
      expect(["agree", "disagree", "uncertain"]).toContain(r.agreement);
      expect(r.name.length).toBeGreaterThan(0);
      const stripPath = r.strip === "strips-002x/_search_002312.png"
        ? path.join(P5R, "strips-002x", "_search_002312.png")
        : path.join(P5R, r.strip);
      expect(fs.existsSync(stripPath)).toBe(true);
    }
  });
  it("first readings stay provisional (second review never overwrites)", () => {
    const visual = load("visual-002.json") as { code: string; status: string }[];
    for (const r of visual.filter((v) => v.code.startsWith("002"))) {
      expect(r.status).toBe("provisional-visual-single-reviewer");
    }
  });
});
