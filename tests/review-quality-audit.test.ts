import { beforeEach, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { auditFor, deriveAxes, resetAuditCache } from "../src/server/review/audit";
import { reportQuality, deptQuality, fieldQuality } from "../src/server/review/quality";
import { buildQueue, loadRecords, submit } from "../src/server/review/store";

beforeEach(() => {
  process.env.REVIEW_STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "review-q-"));
  resetAuditCache();
});

describe("audit flags surface (R01/R02 verbatim, no redefinition)", () => {
  it("known R01 tail-null cell is flagged", () => {
    const f = auditFor("114-001", "001462", "col17");
    expect(f).not.toBeNull();
    expect(f!.rules).toContain("tail_null_review_required");
    expect(f!.basis).toMatch(/audit-results\.csv/);
  });
  it("unknown cell stays unknown and never defaults to pass", () => {
    const axes = deriveAxes({
      report: "114-009", code: "009999", field: "col0",
      ocrRaw: "x", recordStatus: null, hasHistory: false,
    });
    expect(axes.auditGate.label).toBe("未知");
    expect(axes.auditGate.label).not.toMatch(/通過|合格/);
    expect(axes.engineConsistency.label).toBe("未知");
  });
});

describe("uncertain states persist with history; raw never overwritten", () => {
  it("undetermined + second_review save, reload, and append history", () => {
    submit({ report: "114-008", code: "008022", field: 2, action: "undetermined", reason: "字形糊" });
    const r = submit({ report: "114-008", code: "008022", field: 2, action: "second_review", reason: "請覆核" });
    expect(r.status).toBe("needs_second_review");
    expect(r.history).toHaveLength(2);
    expect(r.history[1]).toMatchObject({ action: "second_review", reason: "請覆核" });
    // raw preserved, to == raw for non-correct actions
    expect(r.ocrRaw).toBe(r.history[0]!.to);
    const all = loadRecords();
    expect(all["114-008:008022#0:2"]?.history).toHaveLength(2);
  });
  it("correction keeps ocrRaw and appends history", () => {
    const r = submit({ report: "114-008", code: "008032", field: 2, action: "correct", value: "--", reason: "依圖" });
    expect(r.ocrRaw).not.toBe("--"); // raw untouched (original OCR kept)
    expect(r.history[0]!.to).toBe("--"); // reviewer value stored in history only
    expect(r.status).toBe("corrected");
  });
});

describe("no false upgrades; no import eligibility", () => {
  it("corrected is not source_verified and never import-eligible", () => {
    const r = submit({ report: "114-008", code: "008042", field: 1, action: "correct", value: "V", reason: "t" });
    const axes = deriveAxes({
      report: "114-008", code: "008042", field: "col1",
      ocrRaw: r.ocrRaw, recordStatus: r.status, hasHistory: true,
    });
    expect(r.status).toBe("corrected");
    expect(axes.sourceVerification.label).toBe("未驗證");
    expect(axes.importEligibility.label).toBe("無資格");
  });
});

describe("specials stay distinct; reports do not merge", () => {
  it("'--' correction round-trips without conversion", () => {
    const r = submit({ report: "114-008", code: "008052", field: 1, action: "correct", value: "--", reason: "glyph" });
    expect(r.history[0]!.to).toBe("--");
    const r2 = submit({ report: "114-008", code: "008052", field: 1, action: "correct", value: "*", reason: "star" });
    expect(r2.history[1]!.to).toBe("*");
    expect(r2.history[0]!.to).toBe("--");
  });
  it("cross-report and same-code rows stay separate", () => {
    submit({ report: "114-001", code: "001242", field: 0, action: "confirm" });
    const q008 = buildQueue("114-008").filter((x) => x.code === "001242");
    expect(q008).toHaveLength(0);
    const items = buildQueue("114-002").filter((x) => x.code === "002502");
    expect(new Set(items.map((x) => x.key)).size).toBe(items.length);
  });
});

describe("quality summary is recomputable and honest", () => {
  it("001/002/008 known limits remain visible", () => {
    const q = reportQuality();
    expect(q.universeTotal).toBe("unknown");
    for (const k of ["114-001", "114-002", "114-008"]) {
      const r = q.reports.find((x) => x.key === k)!;
      expect(r.knownLimits.length).toBeGreaterThan(0);
    }
    expect(q.universeTotal).toBe("unknown");
    // No fabricated overall rate: no numeric percent, no overall-rate keys.
    // (The honest disclaimer "不報整體覆蓋率" is required, not banned.)
    expect(JSON.stringify(q)).not.toMatch(/"overallCoverage"|"coverageRate"|"totalCoverage"|\d+%/);
    expect(JSON.stringify(q)).toMatch(/不報整體覆蓋率/);
  });
  it("dept + field levels expose gaps without inventing correctness", () => {
    const depts = deptQuality("114-002");
    expect(depts.length).toBeGreaterThan(0);
    // Loaded 002 rows carry OCR-derived/unresolved identity or pending audit gaps;
    // unresolved manifest codes surface at report level as uncovered (never "nonexistent").
    const q = reportQuality();
    const r002 = q.reports.find((x) => x.key === "114-002")!;
    expect(r002.uncoveredCodes.length).toBeGreaterThan(0);
    expect(
      depts.some((d) => d.mappingIssue !== null || d.pendingGaps.length > 0 || d.identityReliable !== "reliable"),
    ).toBe(true);
    const fq = fieldQuality("114-008", "008012", 0);
    expect(fq.length).toBeGreaterThan(0);
    expect(fq.every((f) => f.sourceVerification === "未驗證")).toBe(true);
    expect(fq.every((f) => f.coordsAvailable === false)).toBe(true);
  });
  it("non-empty OCR is not counted as correct", () => {
    const q = reportQuality();
    expect(JSON.stringify(q)).not.toMatch(/正確欄位/);
  });
});

describe("sources immutable; blocks list policy-bound", () => {
  it("p5g sources unchanged after submits", () => {
    const p = path.join(process.cwd(), "data", "research", "p5g", "a-008", "a-table0.json");
    const sha = (f: string) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
    const before = sha(p);
    submit({ report: "114-008", code: "008012", field: 2, action: "confirm" });
    expect(sha(p)).toBe(before);
  });
  it("blocks.md exists with policy constraints and no fetch claims", () => {
    const md = fs.readFileSync(path.join(process.cwd(), "data", "research", "acquisition", "blocks.md"), "utf8");
    expect(md).toMatch(/Disallow/);
    expect(md).toMatch(/不.*取得|blocked/i);
  });
  it("review modules touch no database client (static)", () => {
    const files = [
      "src/server/review/store.ts",
      "src/server/review/audit.ts",
      "src/server/review/quality.ts",
      "src/app/api/review/quality/route.ts",
      "src/app/api/review/blocks/route.ts",
      "src/app/api/review/task/route.ts",
    ];
    for (const f of files) {
      const t = fs.readFileSync(path.join(process.cwd(), f), "utf8");
      expect(t, f).not.toMatch(/from\s+["']pg["']|require\(\s*["']pg|@neondatabase|DATABASE_URL|INSERT\s+INTO/i);
    }
  });
});
