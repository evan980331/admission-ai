/** Unified pipeline: arbitration, offset detection, idempotency, wiring. */
import { describe, expect, it } from "vitest";
import {
  arbitrateVariants, detectOffset, toCanonical, verifyCanonical,
  type CanonicalRecord,
} from "../src/data/sieve/history-pipeline";

const rec = (p: Partial<CanonicalRecord> & { depKey: string }): CanonicalRecord => {
  const { depKey, ...rest } = p;
  return {
    identityKey: `111|001|${depKey}|application|∅`,
    year: 111, schoolKey: "001", depKey, groupName: null,
    enrollment: null, checks: {}, rates: {}, filters: [null], excess: null,
    tier: "third_party", kind: "ocr_candidate",
    provenance: { sourceName: "t", sha256: "s" },
    ...rest,
  };
};

describe("arbitrateVariants", () => {
  it("single rows keep; identical dupes collapse; differing queue with fields", () => {
    const a = rec({ depKey: "001001", filters: ["國=12"] });
    const b = rec({ depKey: "001001", filters: ["國=12"] });
    const c = rec({ depKey: "001001", filters: ["國=13"] });
    const d = rec({ depKey: "001002", filters: [null] });
    const out = arbitrateVariants([a, b, c, d]);
    expect(out.filter((v) => v.type === "keep")).toHaveLength(2);
    expect(out.filter((v) => v.type === "duplicate")).toHaveLength(1);
    const nr = out.filter((v) => v.type === "needs_review");
    expect(nr).toHaveLength(1);
    if (nr[0]!.type === "needs_review") expect(nr[0]!.diffFields).toContain("filters");
  });
  it("missing rows never merge into present ones", () => {
    const a = rec({ depKey: "001003", filters: [null] });
    const out = arbitrateVariants([a]);
    expect(out).toHaveLength(1);
    expect(out[0]!.type).toBe("keep");
  });
});

describe("detectOffset", () => {
  const names = new Map([
    ["001552", "資管系"], ["001562", "公衛系"], ["001572", "電機系"], ["001582", "資工系"],
  ]);
  const shifted = new Map([
    ["001552", "資管系"], ["001562", "公衛系X"], ["001572", "公衛系"], ["001582", "電機系"],
  ]);
  it("flags runs of 2+ consecutive mismatches, ignores isolated ones", () => {
    const ev = detectOffset(
      ["001552", "001562", "001572", "001582"],
      (c) => shifted.get(c) ?? null,
      (c) => names.get(c) ?? null,
    );
    expect(ev).toHaveLength(1);
    expect(ev[0]!.codes).toEqual(["001562", "001572", "001582"]);
    const single = detectOffset(["001552", "001562"], (c) => (c === "001562" ? "X" : names.get(c) ?? null), (c) => names.get(c) ?? null);
    expect(single).toHaveLength(0);
  });
  it("inserted-row mirror case also surfaces as a run", () => {
    const ev = detectOffset(
      ["A", "B", "C"],
      (c) => ({ A: "a", B: "x", C: "y" })[c] ?? null,
      (c) => ({ A: "a", B: "b", C: "c" })[c] ?? null,
    );
    expect(ev).toHaveLength(1);
    expect(ev[0]!.codes).toEqual(["B", "C"]);
  });
});

describe("verifyCanonical wiring", () => {
  it("passes names through to the group check", () => {
    const r = rec({ depKey: "002472", enrollment: "10", groupName: "晨光招生" });
    const v = verifyCanonical(r, { present: true, gtQuota: null, gtEq: null, atableQuota: "10", name: "設計學系視覺設計組" });
    expect(v.bucket).toBe("unmappable");
  });
});

describe("idempotency", () => {
  it("same inputs yield same outputs twice", () => {
    const rows = [rec({ depKey: "001001", filters: ["國=12"] }), rec({ depKey: "001001", filters: ["國=12"] })];
    const one = JSON.stringify(arbitrateVariants(rows));
    const two = JSON.stringify(arbitrateVariants(rows));
    expect(one).toBe(two);
  });
});
