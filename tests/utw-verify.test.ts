/** UTW->CAC buckets: absence never implies error; damage never guessed. */
import { describe, expect, it } from "vitest";
import { verifyRow, summarizeBuckets, type CacEvidence, type UtwRow } from "../src/data/sieve/utw-verify";

const utw = (p: Partial<UtwRow>): UtwRow => ({
  code: "008012", enroll: "68", filter1: "A=8", filter2: null, filter3: null, excess: "--", ...p,
});
const cac = (p: Partial<CacEvidence> = {}): CacEvidence => ({
  present: true, gtQuota: null, gtEq: null, atableQuota: null, ...p,
});

describe("verifyRow buckets", () => {
  it("unmappable when absent from CAC sources", () => {
    expect(verifyRow(utw({ code: "009999" }), cac({ present: false })).bucket).toBe("unmappable");
    expect(verifyRow(utw({ code: "ABC" }), cac()).bucket).toBe("unmappable");
  });
  it("insufficient when enrollment and all filters blank", () => {
    expect(verifyRow(utw({ enroll: null, filter1: null, filter2: " ", filter3: "" }), cac()).bucket)
      .toBe("insufficient_evidence");
  });
  it("cac_verified on GT quota agreement with intact cells", () => {
    expect(verifyRow(utw({}), cac({ gtQuota: "68", gtEq: "--" })).bucket).toBe("cac_verified");
  });
  it("inconsistent on GT quota disagreement", () => {
    expect(verifyRow(utw({ enroll: "69" }), cac({ gtQuota: "68", gtEq: "*" })).bucket).toBe("inconsistent");
  });
  it("semantics_unknown on damage even with quota agreement", () => {
    expect(verifyRow(utw({ excess: "??" }), cac({ gtQuota: "68", gtEq: "*" })).bucket).toBe("semantics_unknown");
  });
  it("utw_only_unverified with CAC presence but no GT", () => {
    expect(verifyRow(utw({}), cac({ atableQuota: "68" })).bucket).toBe("utw_only_unverified");
  });
  it("inconsistent on a-table disagreement without GT", () => {
    expect(verifyRow(utw({ enroll: "70" }), cac({ atableQuota: "68" })).bucket).toBe("inconsistent");
  });
  it("unmappable on group mismatch despite code+quota agreement", () => {
    const r = verifyRow(
      utw({ code: "002472", enroll: "10", name: "晨光招生(學習科學學士學位學程)" }),
      cac({ atableQuota: "10", name: "設計學系視覺設計組" }),
    );
    expect(r.bucket).toBe("unmappable");
    expect(r.basis.join(" ")).toMatch(/group mismatch/);
  });
  it("name match (whitespace-insensitive) does not block", () => {
    const r = verifyRow(
      utw({ name: "應用數學系" }),
      cac({ gtQuota: "68", gtEq: "*", name: "應用數學系　" }),
    );
    expect(r.bucket).toBe("cac_verified");
  });
  it("summarizeBuckets counts", () => {
    const rs = [verifyRow(utw({}), cac({ gtQuota: "68", gtEq: "--" })), verifyRow(utw({}), cac())];
    expect(summarizeBuckets(rs)).toMatchObject({ total: 2, cac_verified: 1, utw_only_unverified: 1 });
  });
});
