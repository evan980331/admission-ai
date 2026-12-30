import { describe, expect, it } from "vitest";
import {
  COL_TYPE,
  lev,
  PROFILES,
  snap,
  validate,
  type CellType,
} from "../scripts/p69-batch-cells-ocr";

describe("P6.10 cell OCR validation", () => {
  it("COL_TYPE covers all 25 columns with sensible types", () => {
    expect(COL_TYPE).toHaveLength(25);
    expect(COL_TYPE[0]).toBe("digits"); // 校系代碼
    expect(COL_TYPE[1]).toBe("digits"); // 招生名額
    expect(COL_TYPE[2]).toBe("gender"); // 性別要求
    expect(COL_TYPE[3]).toBe("name"); // 校系名稱
    expect(COL_TYPE[4]).toBe("level"); // 檢定標準 1
    expect(COL_TYPE[9]).toBe("level"); // 檢定標準 6
    expect(COL_TYPE[10]).toBe("level"); // 英聽
    expect(COL_TYPE[11]).toBe("decimal"); // 篩選倍率 1
    expect(COL_TYPE[17]).toBe("decimal"); // 篩選倍率 7
    expect(COL_TYPE[18]).toBe("rule"); // 篩選順序 1
    expect(COL_TYPE[23]).toBe("rule"); // 篩選順序 6
    expect(COL_TYPE[24]).toBe("flag"); // 同級分超額篩選
    for (const t of COL_TYPE) expect(t).toMatch(/^(digits|decimal|level|flag|name|rule|gender)$/);
  });

  it("PROFILES defines one profile per cell type", () => {
    const types = new Set(COL_TYPE);
    for (const t of types) expect(PROFILES[t as CellType]).toBeDefined();
    expect(PROFILES.digits.wl).toBe("0123456789");
    expect(PROFILES.level.lang).toBe("chi_tra");
    expect(PROFILES.name.wl).toBeNull();
  });

  it("lev distance", () => {
    expect(lev("", "")).toBe(0);
    expect(lev("abc", "abc")).toBe(0);
    expect(lev("kitten", "sitting")).toBe(3);
    expect(lev("前標", "前標")).toBe(0);
  });

  it("snap returns nearest candidate", () => {
    expect(snap("前標", ["前標", "頂標", "均標"])).toEqual({ value: "前標", dist: 0 });
    expect(snap("頂標", ["前標", "頂標", "均標"]).value).toBe("頂標");
    expect(snap("x", ["a", "b"]).dist).toBeGreaterThan(0);
  });

  it("validate digits: 6 digits exact, other digits near, non-digits mismatch", () => {
    expect(validate("digits", "001012", 95)).toMatchObject({
      normalizedValue: "001012",
      snapStatus: "exact",
      reviewReason: null,
    });
    expect(validate("digits", "21", 95)).toMatchObject({
      normalizedValue: "21",
      snapStatus: "near",
      reviewReason: "digits_not_6",
    });
    expect(validate("digits", "abc", 95).snapStatus).toBe("pending_review");
  });

  it("validate decimal accepts number or --", () => {
    expect(validate("decimal", "3", 95).snapStatus).toBe("exact");
    expect(validate("decimal", "1.5", 95).snapStatus).toBe("exact");
    expect(validate("decimal", "--", 95).snapStatus).toBe("exact");
    expect(validate("decimal", "abc", 95).snapStatus).toBe("pending_review");
  });

  it("validate level snaps to candidate set", () => {
    expect(validate("level", "前標", 95).normalizedValue).toBe("前標");
    expect(validate("level", "前標", 95).snapStatus).toBe("exact");
    expect(validate("level", "頂標", 95).normalizedValue).toBe("頂標");
    expect(validate("level", "ZZZ", 95).snapStatus).toBe("mismatch");
  });

  it("validate rule matches RULE_RE", () => {
    expect(validate("rule", "國英數A自43", 95).snapStatus).toBe("exact");
    expect(validate("rule", "(英文+數學A+自然)41", 95).snapStatus).toBe("exact");
    expect(validate("rule", "not a rule", 95).snapStatus).toBe("pending_review");
  });

  it("validate gender snaps", () => {
    expect(validate("gender", "男", 95).normalizedValue).toBe("男");
    expect(validate("gender", "女", 95).normalizedValue).toBe("女");
    expect(validate("gender", "無", 95).normalizedValue).toBe("無");
    expect(validate("gender", "XXXXX", 95).snapStatus).toBe("mismatch");
  });

  it("validate flag accepts * or --", () => {
    expect(validate("flag", "*", 95).snapStatus).toBe("exact");
    expect(validate("flag", "--", 95).snapStatus).toBe("exact");
    expect(validate("flag", "x", 95).snapStatus).toBe("mismatch");
  });

  it("low confidence forces pending_review for digits", () => {
    const r = validate("digits", "001012", 50);
    expect(r.snapStatus).toBe("near");
    expect(r.reviewReason).toContain("low_confidence");
  });

  it("empty OCR is pending_review", () => {
    expect(validate("digits", "", 95).snapStatus).toBe("pending_review");
    expect(validate("digits", "", 95).reviewReason).toBe("empty_ocr");
  });
});
