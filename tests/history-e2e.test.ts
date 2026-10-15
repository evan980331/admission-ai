/**
 * End-to-end (synthetic, no FS/DB): acquire -> canonical -> arbitrate ->
 * verify -> classify -> preview. Representative 008-like + 002-like rows.
 */
import { describe, expect, it } from "vitest";
import { acquireTsv } from "../src/data/sieve/tsv-acquire";
import { arbitrateVariants, toCanonical, verifyCanonical } from "../src/data/sieve/history-pipeline";
import { classifyForImport, planPreview } from "../src/data/sieve/import-plan";

const TSV = [
  "school_key\tdep_key\tdep_name\tenrollment\tvariant_index\tfilter_1\tfilter_2\tfilter_excess\tfilter_status",
  "008\t008012\t應用數學系\t68\t1\t數A=8\t\t有\tcomplete",
  "008\t008382\t英國牛津布魯克斯\t12\t1\t國文11\t英文8\t有\tcomplete",
  "008\t002472\t晨光招生\t3\t1\t國=9\t\t有\tcomplete",
].join("\n");

describe("history e2e (synthetic)", () => {
  it("acquire -> canonical -> arbitrate keeps 3 distinct rows", () => {
    const { candidates } = acquireTsv(114, TSV, { sourceName: "t", sourceUrl: null });
    expect(candidates).toHaveLength(3);
    const prov = { sourceName: "t", sha256: "s" };
    const canon = candidates.map((c) => toCanonical(114, c, prov));
    expect(new Set(canon.map((c) => c.identityKey)).size).toBe(3);
    const verdicts = arbitrateVariants(canon);
    expect(verdicts.filter((v) => v.type === "keep")).toHaveLength(3);
    expect(canon[0]!.provenance.sha256).toBe("s");
    expect(canon[0]!.tier).toBe("third_party");
  });

  it("verify + classify: verified official imports,晨光 mismatch rejects", () => {
    const { candidates } = acquireTsv(114, TSV, { sourceName: "t", sourceUrl: null });
    const prov = { sourceName: "t", sha256: "s" };
    const canon = candidates.map((c) => toCanonical(114, c, prov));
    const cacFor = (code: string, quota: string | null, name: string | null) => ({
      present: true, gtQuota: quota, gtEq: null, atableQuota: quota, name,
    });
    const v012 = verifyCanonical(canon[0]!, cacFor("008012", "68", "應用數學系"));
    expect(v012.bucket).toBe("cac_verified");
    const v472 = verifyCanonical(canon[2]!, cacFor("002472", "10", "設計學系視覺設計組"));
    expect(v472.bucket).toBe("unmappable");
    const cls = classifyForImport([
      { identityKey: "a", bucket: "cac_verified", tier: "official", kind: "human_confirmed", sourceVerified: true },
      { identityKey: "b", bucket: "unmappable", tier: "third_party", kind: "third_party_value", sourceVerified: false },
      { identityKey: "c", bucket: "utw_only_unverified", tier: "third_party", kind: "third_party_value", sourceVerified: false },
    ]);
    expect(cls.map((c) => c.class)).toEqual(["importable", "rejected", "rejected"]);
  });

  it("preview executes the classification (verified official only)", () => {
    const r = planPreview(
      [{
        year: 114, depKey: "008012", subject: "math_a", requirement: "後標", multiplier: 3,
        threshold: "數A=8", sequenceNo: 1, rawText: "數A=8", bucket: "cac_verified",
        tier: "official", kind: "human_confirmed",
        sourceId: "11111111-1111-1111-1111-111111111111", fileSha256: "abc",
      }],
      new Map([["008012", "d1"]]),
      new Map([["114", "p1"]]),
    );
    expect(r.statements).toHaveLength(1);
    expect(r.issues).toHaveLength(0);
  });
});
