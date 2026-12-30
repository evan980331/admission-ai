import { describe, expect, it } from "vitest";
import { standardizeOcrWords, type OcrWord } from "../src/data/sieve/tokens";
import { buildRowBands, bandForCode } from "../src/data/sieve/rows";
import { assignTokenColumns, calibrateColumns, labelColumnsByHeader } from "../src/data/sieve/columns";
import { classifyRawValue, suggestVocabularyCorrection } from "../src/data/sieve/values";
import { resolveBandCells } from "../src/data/sieve/fields";

const W = (text: string, x: number, y: number, w = 20, h = 20): OcrWord => ({ text, x, y, w, h });
const SHA = "0".repeat(64);

describe("tokens: raw sacred, word-level kept", () => {
  it("de-spaces CJK but keeps raw + note", () => {
    const [t] = standardizeOcrWords([W("英 文", 0, 0)], SHA);
    expect(t!.raw_text).toBe("英 文");
    expect(t!.normalized_text).toBe("英文");
    expect(t!.normalization_notes).toContain("cjk-spacing-removed");
    expect(t!.row_id).toBeNull();
    expect(t!.column_id).toBeNull();
    expect(t!.review_status).toBe("unassigned");
  });
  it("zero-area boxes retained and flagged, never dropped", () => {
    const [t] = standardizeOcrWords([W("x", 0, 0, 0, 0)], SHA);
    expect(t!.review_status).toBe("needs_review");
    expect(t!.normalization_notes).toContain("zero-area-box");
  });
  it("word-level boxes never claimed as character-level", () => {
    const toks = standardizeOcrWords([W("ABC", 0, 0, 30, 10)], SHA);
    expect(toks[0]!.bounding_box).toEqual({ x: 0, y: 0, w: 30, h: 10 });
  });
});

describe("rows: adaptive bands, merges logged, bleed flagged", () => {
  it("adjacent rows stay separate (no fixed pitch assumed)", () => {
    const toks = standardizeOcrWords([W("001012", 26, 258), W("x", 500, 259), W("001022", 26, 302), W("y", 500, 303)], SHA);
    const { rows, unassigned } = buildRowBands(toks);
    expect(unassigned).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(bandForCode(rows, "001012")).not.toBeNull();
    expect(bandForCode(rows, "001022")).not.toBeNull();
  });
  it("close wrapped fragments join one band via tolerance", () => {
    const toks = standardizeOcrWords([W("商業設計", 100, 100, 200, 20), W("學系", 100, 108, 80, 20)], SHA);
    const { rows } = buildRowBands(toks);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.reasons.join(" ")).toMatch(/opened/);
  });
  it("far wrapped fragments stay separate and flag as no-code bands", () => {
    const toks = standardizeOcrWords([W("001012", 26, 100, 60, 20), W("續行", 100, 200, 80, 20)], SHA);
    const { rows } = buildRowBands(toks);
    expect(rows).toHaveLength(2);
    const flagged = rows.filter((r) => r.needsReview);
    expect(flagged.length).toBe(1);
    expect(flagged[0]!.reasons.join(" ")).toMatch(/no-code-band/);
  });
  it("multi-code band flags bleed without merging identities", () => {
    const toks = standardizeOcrWords([W("001082", 26, 412), W("001082", 26, 418)], SHA);
    const { rows } = buildRowBands(toks);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.needsReview).toBe(true);
    expect(rows[0]!.reasons.join(" ")).toMatch(/multi-code/);
  });
  it("tall fragments join by overlap, far rows never merge", () => {
    const toks = standardizeOcrWords([W("a", 0, 0, 10, 100), W("b", 0, 200, 10, 20)], SHA);
    const { rows } = buildRowBands(toks);
    expect(rows).toHaveLength(2);
  });
});

describe("columns: position-first, header-anchored semantics", () => {
  it("calibration finds gaps; assignment is positional with span notes", () => {
    const toks = standardizeOcrWords([W("001012", 26, 0), W("x", 500, 0), W("y", 1500, 0)], SHA);
    const bins = calibrateColumns(toks, 2008);
    expect(bins.length).toBeGreaterThanOrEqual(2);
    const cols = bins.map((b, i) => ({ id: `col_${i}`, x0: b.x0, x1: b.x1, semantic: null, labelReason: "t" }));
    const a = assignTokenColumns(toks[0]!, cols);
    expect(a.rule).toBe("contained");
    const wide = assignTokenColumns({ ...toks[0]!, bounding_box: { x: 0, y: 0, w: 2008, h: 10 } }, cols);
    expect(wide.rule).toBe("spans");
    expect(wide.note).toMatch(/merged-cell candidate/);
  });
  it("header vocabulary labels bins; unknown stays null", () => {
    const bins = [{ x0: 0, x1: 100 }, { x0: 100, x1: 200 }];
    const header = standardizeOcrWords([W("校系代碼", 10, 0), W("???", 150, 0)], SHA);
    const cols = labelColumnsByHeader(bins, header);
    expect(cols[0]).toMatchObject({ semantic: "code" });
    expect(cols[0]!.labelReason).toMatch(/header/);
    expect(cols[1]!.semantic).toBeNull();
  });
  it("semantics never come from reading order", () => {
    const bins = [{ x0: 0, x1: 100 }];
    const cols = labelColumnsByHeader(bins, []);
    expect(cols[0]!.semantic).toBeNull();
    expect(cols[0]!.labelReason).toBe("no-header-hit");
  });
});

describe("values: four states distinct; vocab never overwrites", () => {
  it("empty/dash/star/numeric/composite/text stay distinct", () => {
    expect(classifyRawValue(null)).toBe("empty-absent");
    expect(classifyRawValue("")).toBe("empty-absent");
    expect(classifyRawValue("--")).toBe("dash");
    expect(classifyRawValue("一")).toBe("dash");
    expect(classifyRawValue("*")).toBe("star");
    expect(classifyRawValue("23")).toBe("numeric");
    expect(classifyRawValue("84-64")).toBe("composite");
    expect(classifyRawValue("(英文+自然)26")).toBe("composite");
    expect(classifyRawValue("前標")).toBe("text");
  });
  it("unique close candidate suggests; ambiguous or unknown stays null", () => {
    expect(suggestVocabularyCorrection("無", new Set(["無", "男"]))).toEqual({ original: "無", suggested: null, reason: "already-allowed" });
    expect(suggestVocabularyCorrection("益", new Set(["無", "男", "女"])).suggested).toBeNull();
    expect(suggestVocabularyCorrection("益", new Set(["無", "男", "女"])).reason).toMatch(/ambiguous/);
    expect(suggestVocabularyCorrection("芵文", new Set(["英文"])).suggested).toBe("英文");
    expect(suggestVocabularyCorrection("zzz", new Set(["無"])).suggested).toBeNull();
  });
});

describe("columns P5-C: optional y-range gate (default behavior unchanged)", () => {
  it("no yRange keeps full-page density behavior", () => {
    const toks = standardizeOcrWords([W("a", 0, 0), W("b", 500, 0), W("c", 1500, 0)], SHA);
    const full = calibrateColumns(toks, 2008);
    const gated = calibrateColumns(toks, 2008, { yRange: { yMin: 0, yMax: 5000 } });
    expect(gated).toEqual(full);
  });
  it("yRange excludes out-of-zone tokens from density", () => {
    const toks = standardizeOcrWords([W("a", 0, 0), W("b", 500, 0), W("far", 1000, 5000)], SHA);
    const full = calibrateColumns(toks, 2008);
    const gated = calibrateColumns(toks, 2008, { yRange: { yMin: 0, yMax: 100 } });
    expect(gated.length).toBeLessThanOrEqual(full.length);
    // The far token's x-range must not seed a gated bin.
    expect(gated.every((b) => b.x1 <= 600 || b.x0 >= 600)).toBe(true);
  });
});

describe("fields: cell grouping classifies without rewriting raw", () => {
  const cols = [
    { id: "col_0", x0: 0, x1: 160, semantic: "code" as const, labelReason: "t" },
    { id: "col_1", x0: 160, x1: 400, semantic: "gender" as const, labelReason: "t" },
    { id: "col_2", x0: 400, x1: 2008, semantic: null, labelReason: "no-header-hit" },
  ];
  const bandOf = (words: OcrWord[]) => buildRowBands(standardizeOcrWords(words, SHA)).rows[0]!;
  it("groups tokens by column overlap; empty cell stays empty-absent (not dash)", () => {
    const band = bandOf([W("001012", 26, 0), W("益", 200, 0)]);
    const cells = resolveBandCells(band, cols.map((c) => ({ ...c, semantic: c.semantic as string | null })));
    expect(cells[0]!.text).toBe("001012");
    expect(cells[1]!.text).toBe("益");
    expect(cells[2]!.kind).toBe("empty-absent");
    expect(cells[2]!.needsReview).toBe(true);
  });
  it("gender 益 yields ambiguous hint, never an overwrite; exact 無 stays clean", () => {
    const band = bandOf([W("益", 200, 0)]);
    const cells = resolveBandCells(band, cols.map((c) => ({ ...c, semantic: c.semantic as string | null })));
    const g = cells[1]!;
    expect(g.text).toBe("益");
    expect(g.suggested).toBeNull();
    expect(g.suggestReason).toMatch(/ambiguous/);
    expect(g.needsReview).toBe(true);
    const band2 = bandOf([W("無", 200, 0)]);
    const g2 = resolveBandCells(band2, cols.map((c) => ({ ...c, semantic: c.semantic as string | null })))[1]!;
    expect(g2.suggested).toBeNull();
    expect(g2.suggestReason).toBe("already-allowed");
    expect(g2.needsReview).toBe(false);
  });
  it("unlabelled columns stay semantic-null and need review", () => {
    const band = bandOf([W("x", 500, 0)]);
    const cells = resolveBandCells(band, cols.map((c) => ({ ...c, semantic: c.semantic as string | null })));
    expect(cells[2]!.semantic).toBeNull();
    expect(cells[2]!.needsReview).toBe(true);
  });
});
