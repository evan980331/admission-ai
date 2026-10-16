/** P5.0 queue/decisions: isolated RESEARCH_ROOT, synthetic fixtures only. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { buildP50Queue, getP50Task, loadDecisions, submitDecision, validateDecision } from "../src/server/review/p50";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "p50-"));
process.env.REVIEW_RESEARCH_ROOT = tmp;

function write(rel: string, obj: unknown): void {
  const full = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify(obj));
}

beforeEach(() => {
  write("p5r/rekey-002.json", {
    proposals: [
      { utwCode: "002472", utwName: "晨光招生", utwQuota: "3", proposal: "002402", reason: "r" },
      { utwType: "x", utwCode: "002502", utwName: null, utwQuota: null, proposal: null, reason: "blank" },
    ],
  });
  write("p5r/offset-scan-001.json", { events: [{ kind: "shift", codes: ["001562", "001572"], basis: "b" }] });
  write("p5r/offset-scan-002.json", { events: [] });
  write("p5r/utw-cac-closure-002.json", {
    records: [
      { code: "002472", bucket: "unmappable", basis: ["group mismatch"] },
      { code: "002999", bucket: "utw_only_unverified", basis: ["no CAC"] },
    ],
  });
  write("p5r/utw-cac-closure-008.json", { records: [{ code: "008012", bucket: "cac_verified", basis: ["ok"] }] });
  write("p5r/gt-008-frozen.json", { rows: [{ code: "008012", status: "verified-visual", quotaGt: "68", eqGt: "*" }] });
  write("p5r/history/111/arbitration.json", { needsReview: [{ identityKey: "111|001|001082|application", diffFields: ["filters"] }] });
  write("p5r/history/112/arbitration.json", { needsReview: [] });
  write("p5r/history/113/arbitration.json", { needsReview: [] });
});

describe("buildP50Queue", () => {
  it("dedupes same key across queues but keeps all issue refs", () => {
    const q = buildP50Queue();
    const item = q.items.find((i) => i.key === "114|002|002472");
    expect(item).toBeDefined();
    expect(item!.issues.map((x) => x.kind).sort()).toEqual(["rekey", "unmapped"].sort());
  });
  it("counts by status", () => {
    const q = buildP50Queue();
    expect(q.counts.total).toBeGreaterThan(0);
    expect(q.counts.pending).toBe(q.counts.total);
  });
  it("task carries source URLs and missing-image fallback", () => {
    const t = getP50Task("114|002|002472");
    expect("error" in t).toBe(false);
    if (!("error" in t)) {
      expect(t.image!.reportPageUrl).toContain("cac.edu.tw");
      expect(t.image!.utwUrl).toContain("university-tw.ldkrsi.men/caac/002/002472");
    }
  });
  it("unknown key 404-shapes", () => {
    expect(getP50Task("999|999|999999")).toMatchObject({ error: expect.any(String) });
  });
});

describe("p50 decisions", () => {
  it("validates actions and appends history without touching field store", () => {
    expect(validateDecision({ key: "bad", action: "confirm" })).toMatch(/unknown task key/);
    expect(validateDecision({ key: "114|002|002472", action: "correct", value: 1 })).toMatch(/explicit string/);
    expect(validateDecision({ key: "114|002|002472", action: "correct", value: "" })).toMatch(/reason/);
    const r = submitDecision({ key: "114|002|002472", action: "correct", value: "002402", reason: "strip confirms" });
    expect(r.action).toBe("correct");
    const recs = loadDecisions();
    expect(recs["114|002|002472"]).toHaveLength(1);
    expect(fs.existsSync(path.join(tmp, "review", "v1", "records.json"))).toBe(false);
    expect(buildP50Queue().items.find((i) => i.key === "114|002|002472")!.status).toBe("correct");
  });
  it("rejects unknown task keys on submit", () => {
    expect(() => submitDecision({ key: "114|009|009999", action: "confirm" })).toThrow(/unknown task/);
  });
});
