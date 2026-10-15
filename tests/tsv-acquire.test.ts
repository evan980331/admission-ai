/** TSV acquisition: both schemas, raw preserved, variants never merged. */
import { describe, expect, it } from "vitest";
import { acquireTsv, parseTsv, toCandidate } from "../src/data/sieve/tsv-acquire";

const SIEVE = [
  "school_key\tdep_key\tdep_name\tenrollment\tvariant_index\tfilter_1\tfilter_2\tocr_filter_1\tfilter_status",
  "008\t008012\t\t\t1\t數A=8\t\t數A=8\tcomplete",
  "008\t008012\t\t\t2\t數A=9\t\t數A=9\tcomplete",
  "008\t008022\t\t\t1\t\t\t\tno_subject_cutoff",
].join("\n");

describe("parseTsv", () => {
  it("rejects empty input", () => {
    expect(() => parseTsv("")).toThrow(/empty/);
  });
});

describe("acquireTsv sieve schema", () => {
  it("preserves raw, tracks variants, counts coverage", () => {
    const r = acquireTsv(111, SIEVE, { sourceName: "cac-111", sourceUrl: null });
    expect(r.coverage.rows).toBe(3);
    expect(r.coverage.uniqueDeps).toBe(2);
    expect(r.coverage.multiVariantDeps).toBe(1);
    expect(r.coverage.statusCounts).toMatchObject({ complete: 2, no_subject_cutoff: 1 });
    const v1 = r.candidates[0]!;
    expect(v1.variantIndex).toBe(1);
    expect(v1.filters).toEqual(["數A=8", null]);
    expect(v1.ocrRaw).toEqual(["數A=8"]);
    expect(v1.depName).toBeNull();
    expect(v1.raw["dep_key"]).toBe("008012");
    expect(r.manifest.academicYear).toBe(111);
  });
  it("blank stays null, never zero", () => {
    const c = toCandidate(111, { dep_key: "008022", enrollment: "", filter_1: "" } as Record<string, string>);
    expect(c.enrollment).toBeNull();
    expect(c.filters).toEqual([null]);
  });
});
