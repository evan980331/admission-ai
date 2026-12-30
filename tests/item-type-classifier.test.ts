import { describe, expect, it } from "vitest";
import { classifyItemType, classifyTechApplicability } from "../src/data/importers/official/application115/detail/item-type-classifier";

describe("item-type classifier", () => {
  it("classifies interview", () => expect(classifyItemType("面試").type).toBe("interview"));
  it("classifies written", () => expect(classifyItemType("學科能力測驗").type).toBe("written"));
  it("classifies review", () => expect(classifyItemType("審查資料").type).toBe("review"));
  it("classifies practical", () => expect(classifyItemType("術科項目").type).toBe("practical"));
  it("classifies portfolio", () => expect(classifyItemType("作品集").type).toBe("portfolio"));
  it("unknown for empty", () => expect(classifyItemType("").type).toBe("unknown"));
  it("other for unmatched", () => expect(classifyItemType("其他項目").type).toBe("other"));
  it("tech applicable", () => expect(classifyTechApplicability({ hasTechItems: true, nameHasTechKeyword: true, sourceHasTechTable: true })).toBe("applicable"));
  it("tech unknown when no evidence", () => expect(classifyTechApplicability({ hasTechItems: false, nameHasTechKeyword: false, sourceHasTechTable: false })).toBe("unknown"));
  it("tech needs_review when table but no items", () => expect(classifyTechApplicability({ hasTechItems: false, nameHasTechKeyword: false, sourceHasTechTable: true })).toBe("needs_review"));
});