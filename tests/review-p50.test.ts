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

describe("P0 002452 cross-year reassignment (regression, synthetic fixtures)", () => {
  const MUSIC = { code: "002452", name: "音樂學系", quota: "1", eq: "--" };
  const MBA_IMG = { code: "002382", name: "企業管理學系", quota: "17", eq: "*" };

  function writeP0(proposal: string | null) {
    write("p5r/visual-002.json", [MUSIC, MBA_IMG]);
    write("p5r/rekey-002.json", {
      proposals: [
        { utwCode: "002452", utwName: "企業管理學系", utwQuota: "17", proposal, reason: "CROSS-YEAR CODE REASSIGNMENT suspected" },
      ],
    });
    write("p5r/offset-scan-001.json", { events: [] });
    write("p5r/offset-scan-002.json", { events: [] });
    write("p5r/utw-cac-closure-002.json", {
      records: [{ code: "002452", bucket: "utw_only_unverified", basis: ["no CAC"] }],
    });
    write("p5r/utw-cac-closure-008.json", { records: [] });
    write("p5r/gt-008-frozen.json", { rows: [] });
    const dir = path.join(tmp, "p5r", "strips-002x");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "002382.png"), "fake-png-bytes");
  }

  it("never pairs music image evidence with the enterprise-management UTW row", () => {
    writeP0("002382");
    const t = getP50Task("114|002|002452");
    expect("error" in t).toBe(false);
    if ("error" in t) return;
    expect(t.codeMapping).toMatchObject({ utwCode: "002452", imageCode: "002382", status: "proposed-unconfirmed" });
    expect(t.imageValues).toMatchObject({ name: "企業管理學系", quota: "17" });
    expect(t.imageValues!.name).not.toBe("音樂學系");
    expect(t.image!.strip).toBe("strips-002x/002382.png");
  });

  it("quota 1 is not substituted into the task by a wrong same-code join", () => {
    writeP0("002382");
    const t = getP50Task("114|002|002452");
    if ("error" in t) throw new Error("task missing");
    // Image side follows the proposed code, so its quota agrees with the UTW
    // row through the mapping — the music row quota (1) appears nowhere.
    expect(t.imageValues!.quota).toBe(t.utw!.enrollment);
    expect(t.imageValues!.quota).not.toBe("1");
  });

  it("ambiguous mapping (null proposal) stays pending with an insufficient issue", () => {
    writeP0(null);
    const q = buildP50Queue();
    const item = q.items.find((i) => i.key === "114|002|002452")!;
    expect(item.status).toBe("pending");
    expect(item.issues.map((x) => x.kind)).toContain("insufficient");
    const t = getP50Task("114|002|002452");
    if ("error" in t) throw new Error("task missing");
    expect(t.codeMapping).toBeNull();
    // No silent auto-resolution: empty corrections are rejected server-side.
    expect(validateDecision({ key: "114|002|002452", action: "correct", value: "" })).toMatch(/reason/);
  });

  it("identity conditions are not skippable (key shape, value rules)", () => {
    expect(validateDecision({ key: "114|002|00245", action: "confirm" })).toMatch(/unknown task key/);
    expect(validateDecision({ key: "114|002|002452", action: "confirm", value: "x" })).toMatch(/takes no value/);
    expect(validateDecision({ key: "114|002|002452", action: "undetermined", value: "x" })).toMatch(/takes no value/);
    expect(validateDecision({ key: "114|002|002452", action: "bogus" })).toMatch(/unknown action/);
  });
});

describe("P1 group preservation (regression, synthetic fixtures)", () => {
  it("variant group segments survive queueing and collisions stay pending", () => {
    write("p5r/history/111/arbitration.json", {
      needsReview: [
        { identityKey: "111|001|001082|application|男", diffFields: ["filters"] },
        { identityKey: "111|001|001082|application|女", diffFields: ["filters"] },
      ],
    });
    const q = buildP50Queue();
    const item = q.items.find((i) => i.key === "111|001|001082")!;
    expect(item.groups.sort()).toEqual(["女", "男"]);
    expect(item.issues.some((x) => /group collision/.test(x.detail))).toBe(true);
    expect(item.status).toBe("pending");
  });
});

describe("P5.2 mapping safety (regression, synthetic fixtures)", () => {
  function writeScope(extraProposals: { utwCode: string; proposal: string | null }[] = []) {
    write("p5r/visual-002.json", [
      { code: "002452", name: "音樂學系", quota: "1", eq: "--" },
      { code: "002382", name: "企業管理學系", quota: "17", eq: "*" },
      { code: "002381", name: "甲系", quota: "5", eq: "*" },
      { code: "002380", name: "乙系", quota: "6", eq: "*" },
    ]);
    write("p5r/rekey-002.json", {
      proposals: [
        { utwCode: "002452", utwName: "企業管理學系", utwQuota: "17", proposal: "002382", reason: "reassign" },
        ...extraProposals.map((p) => ({ utwCode: p.utwCode, utwName: "X", utwQuota: "9", proposal: p.proposal, reason: "t" })),
      ],
    });
    write("p5r/offset-scan-001.json", { events: [] });
    write("p5r/offset-scan-002.json", { events: [] });
    write("p5r/utw-cac-closure-002.json", { records: [] });
    write("p5r/utw-cac-closure-008.json", {
      records: [{ code: "002452", bucket: "unmappable", basis: ["008 side row"] }],
    });
    write("p5r/gt-008-frozen.json", { rows: [] });
    write("p5r/history/111/arbitration.json", {
      needsReview: [{ identityKey: "111|002|002452|application", diffFields: ["filters"] }],
    });
    write("p5r/history/112/arbitration.json", { needsReview: [] });
    write("p5r/history/113/arbitration.json", { needsReview: [] });
  }

  it("wrong year never inherits the 114 mapping (no cross-year leakage)", () => {
    writeScope();
    const t = getP50Task("111|002|002452");
    if ("error" in t) throw new Error("task missing");
    expect(t.codeMapping).toBeNull();
  });

  it("wrong school never inherits the 002 mapping (no cross-school leakage)", () => {
    writeScope();
    const t = getP50Task("114|008|002452");
    if ("error" in t) throw new Error("task missing");
    expect(t.codeMapping).toBeNull();
  });

  it("keep-code, malformed, and conflicting proposals yield no mapping", () => {
    writeScope([
      { utwCode: "002460", proposal: "keep-code" },
      { utwCode: "002461", proposal: "ABC" },
      { utwCode: "002462", proposal: "002381" },
    ]);
    // Conflicting duplicate: second distinct target for 002462.
    const rp = JSON.parse(fs.readFileSync(path.join(tmp, "p5r", "rekey-002.json"), "utf8"));
    rp.proposals.push({ utwCode: "002462", utwName: "X", utwQuota: "9", proposal: "002380", reason: "conflict" });
    fs.writeFileSync(path.join(tmp, "p5r", "rekey-002.json"), JSON.stringify(rp));
    // keep-code creates no review task at all (nothing to map).
    expect(buildP50Queue().items.some((i) => i.key === "114|002|002460")).toBe(false);
    expect(getP50Task("114|002|002460")).toMatchObject({ error: expect.any(String) });
    for (const code of ["002461", "002462"]) {
      const t = getP50Task(`114|002|${code}`);
      if ("error" in t) throw new Error(`task missing for ${code}`);
      expect(t.codeMapping).toBeNull();
    }
  });

  it("confirm flips the mapping to human-confirmed; field corrections do not", () => {
    writeScope([
      { utwCode: "002470", proposal: "002381" },
      { utwCode: "002471", proposal: "002380" },
    ]);
    submitDecision({ key: "114|002|002470", action: "confirm" });
    const a = getP50Task("114|002|002470");
    if ("error" in a) throw new Error("task A missing");
    expect(a.codeMapping!.status).toBe("human-confirmed");
    submitDecision({ key: "114|002|002471", action: "correct", value: '{"招生名額":"6"}', reason: "strip" });
    const b = getP50Task("114|002|002471");
    if ("error" in b) throw new Error("task B missing");
    expect(b.codeMapping!.status).toBe("proposed-unconfirmed");
  });

  it("decisions never touch anything but review-decisions.json (no adoption path)", () => {
    writeScope([{ utwCode: "002473", proposal: "002381" }]);
    const snap = new Map<string, string>();
    const walk = (d: string) => {
      for (const f of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, f.name);
        if (f.isDirectory()) walk(p);
        else snap.set(path.relative(tmp, p), fs.readFileSync(p, "utf8"));
      }
    };
    walk(tmp);
    submitDecision({ key: "114|002|002473", action: "confirm" });
    const changed: string[] = [];
    const walk2 = (d: string, seen: Set<string>) => {
      for (const f of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, f.name);
        if (f.isDirectory()) { walk2(p, seen); continue; }
        const rel = path.relative(tmp, p);
        seen.add(rel);
        if (snap.get(rel) !== fs.readFileSync(p, "utf8")) changed.push(rel);
      }
    };
    const seen = new Set<string>();
    walk2(tmp, seen);
    expect(changed).toEqual([path.join("p5r", "review-decisions.json")]);
  });
});

describe("P5.4 chained mappings and shift zones (regression, synthetic fixtures)", () => {
  function writeChain() {
    write("p5r/visual-002.json", [
      { code: "002132", name: "教育學院學士班", quota: "8", eq: "*" },
      { code: "002152", name: "國文學系", quota: "36", eq: "*" },
    ]);
    write("p5r/rekey-002.json", {
      proposals: [
        { utwCode: "002152", utwName: "教育學院學士班", utwQuota: "8", proposal: "002132", reason: "chain link 1" },
        { utwCode: "002172", utwName: "國文學系", utwQuota: "36", proposal: "002152", reason: "chain link 2" },
      ],
    });
    write("p5r/offset-scan-001.json", { events: [] });
    write("p5r/offset-scan-002.json", {
      events: [{ kind: "shift", codes: ["002172"], basis: "consecutive mismatches; inspect, never auto-repair" }],
    });
    write("p5r/utw-cac-closure-002.json", { records: [] });
    write("p5r/utw-cac-closure-008.json", { records: [] });
    write("p5r/gt-008-frozen.json", { rows: [] });
  }

  it("chained proposals resolve independently without cross-talk", () => {
    writeChain();
    const a = getP50Task("114|002|002152");
    const b = getP50Task("114|002|002172");
    if ("error" in a || "error" in b) throw new Error("chain tasks missing");
    expect(a.codeMapping).toMatchObject({ utwCode: "002152", imageCode: "002132" });
    expect(a.imageValues).toMatchObject({ name: "教育學院學士班", quota: "8" });
    expect(b.codeMapping).toMatchObject({ utwCode: "002172", imageCode: "002152" });
    expect(b.imageValues).toMatchObject({ name: "國文學系", quota: "36" });
  });

  it("shift-zone tasks keep both rekey and offset issues (no silent merge)", () => {
    writeChain();
    const item = buildP50Queue().items.find((i) => i.key === "114|002|002172")!;
    expect(item.issues.map((x) => x.kind).sort()).toEqual(["offset", "rekey"]);
    expect(item.status).toBe("pending");
  });
});

describe("P5.6 mapping amend flow (regression, synthetic fixtures)", () => {
  function writeMap() {
    write("p5r/visual-002.json", [
      { code: "002102", name: "特殊教育學系", quota: "15", eq: "*" },
      { code: "002103", name: "特殊教育學系", quota: "15", eq: "*" },
      { code: "002112", name: "特殊教育學系(公費生)", quota: "1", eq: "--" },
      { code: "002122", name: "其他系", quota: "9", eq: "*" },
    ]);
    write("p5r/rekey-002.json", {
      proposals: [
        { utwCode: "002112", utwName: "特殊教育學系", utwQuota: "15", proposal: "002102", reason: "reassign" },
        { utwCode: "002122", utwName: "其他系", utwQuota: "9", proposal: "keep-code", reason: "agree" },
      ],
    });
    write("p5r/offset-scan-001.json", { events: [] });
    write("p5r/offset-scan-002.json", { events: [] });
    write("p5r/utw-cac-closure-002.json", { records: [] });
    write("p5r/utw-cac-closure-008.json", { records: [] });
    write("p5r/gt-008-frozen.json", { rows: [] });
  }

  it("002112 can amend report code to 002102 with full trace, system code intact", () => {
    writeMap();
    const r = submitDecision({
      key: "114|002|002112", action: "correct", value: '{"reportCode":"002102"}',
      reason: "strip shows 002102",
      mapping: { systemCode: "002112", oldReportCode: "002102", newReportCode: "002102", reason: "strip shows 002102" },
    });
    expect(r.mapping).toMatchObject({ systemCode: "002112", oldReportCode: "002102", newReportCode: "002102" });
    const t = getP50Task("114|002|002112");
    if ("error" in t) throw new Error("task missing");
    expect(t.item.code).toBe("002112");
    expect(t.codeMapping).toMatchObject({ utwCode: "002112", imageCode: "002102" });
  });

  it("amend to a different code records amended-unconfirmed and re-resolves evidence", () => {
    writeMap();
    submitDecision({
      key: "114|002|002112", action: "correct", value: '{"reportCode":"002103"}',
      reason: "testing amend path",
      mapping: { systemCode: "002112", oldReportCode: "002102", newReportCode: "002103", reason: "testing amend path" },
    });
    const t = getP50Task("114|002|002112");
    if ("error" in t) throw new Error("task missing");
    expect(t.item.code).toBe("002112");
    expect(t.codeMapping!.status).toBe("amended-unconfirmed");
    expect(t.codeMapping!.imageCode).toBe("002103");
  });

  it("illegal codes, cross-school codes and amend-without-reason are rejected", () => {
    writeMap();
    const bad = [
      { systemCode: "002112", oldReportCode: "002102", newReportCode: "ABC", reason: "x" },
      { systemCode: "002112", oldReportCode: "002102", newReportCode: "02112", reason: "x" },
      { systemCode: "002112", oldReportCode: "002102", newReportCode: "008012", reason: "x" },
      { systemCode: "002112", oldReportCode: "002102", newReportCode: "002122", reason: "  " },
      { systemCode: "002999", oldReportCode: "002102", newReportCode: "002122", reason: "x" },
    ];
    for (const m of bad) {
      expect(validateDecision({ key: "114|002|002112", action: "correct", value: "{}", mapping: m })).not.toBeNull();
    }
    expect(() => submitDecision({
      key: "114|002|002112", action: "correct", value: "{}", mapping: bad[0]!,
    })).toThrow();
  });

  it("duplicate targets and disagreeing identities are refused (both stay pending)", () => {
    write("p5r/visual-002.json", [
      { code: "002102", name: "特殊教育學系", quota: "15", eq: "*" },
      { code: "002112", name: "特殊教育學系(公費生)", quota: "1", eq: "--" },
      { code: "002122", name: "其他系", quota: "9", eq: "*" },
    ]);
    write("p5r/rekey-002.json", {
      proposals: [
        { utwCode: "002112", utwName: "特殊教育學系", utwQuota: "15", proposal: "002102", reason: "reassign" },
        { utwCode: "002131", utwName: "特殊教育學系(乙組)", utwQuota: "15", proposal: "002102", reason: "reassign" },
      ],
    });
    // Same target claimed by another key: refused even though identity agrees.
    const before = (loadDecisions()["114|002|002112"] ?? []).length;
    expect(() => submitDecision({
      key: "114|002|002112", action: "correct", value: '{"reportCode":"002102"}', reason: "duplicate attempt",
      mapping: { systemCode: "002112", oldReportCode: "002102", newReportCode: "002102", reason: "duplicate attempt" },
    })).toThrow(/already claimed by 114\|002\|002131/);
    expect((loadDecisions()["114|002|002112"] ?? []).length).toBe(before);
    // Fully disagreeing identity (name and quota both differ) is refused.
    expect(validateDecision({
      key: "114|002|002112", action: "correct", value: "{}",
      mapping: { systemCode: "002112", oldReportCode: "002102", newReportCode: "002122", reason: "x" },
    })).toMatch(/disagrees/);
  });

  it("confirm-map never becomes CAC verification; legacy decisions stay readable", () => {
    writeMap();
    submitDecision({
      key: "114|002|002112", action: "confirm",
      mapping: { systemCode: "002112", oldReportCode: "002102", newReportCode: "002102", reason: "" },
    });
    const t = getP50Task("114|002|002112");
    if ("error" in t) throw new Error("task missing");
    expect(t.codeMapping!.status).toBe("human-confirmed");
    expect(JSON.stringify(t)).not.toContain("cac_verified");
    // Legacy file without mapping field still loads.
    const legacy = { version: 1, records: { "114|002|002112": [{ key: "114|002|002112", action: "confirm", value: null, reason: "", evidence: [], imageSha: null, ts: "2026-01-01T00:00:00.000Z" }] } };
    fs.writeFileSync(path.join(tmp, "p5r", "review-decisions.json"), JSON.stringify(legacy));
    const t2 = getP50Task("114|002|002112");
    if ("error" in t2) throw new Error("task missing after legacy rewrite");
    expect(t2.codeMapping!.status).toBe("human-confirmed");
  });
});
