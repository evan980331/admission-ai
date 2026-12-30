export type ItemType = "interview" | "written" | "review" | "practical" | "portfolio" | "other" | "unknown";

export interface ItemTypeRule {
  id: string;
  pattern: RegExp;
  result: ItemType;
  basis: string;
}

export const ITEM_TYPE_RULES: ItemTypeRule[] = [
  { id: "IT-01", pattern: /面試|口試|面談/, result: "interview", basis: "name contains 面試/口試/面談" },
  { id: "IT-02", pattern: /筆試|測驗|學科/, result: "written", basis: "name contains 筆試/測驗/學科" },
  { id: "IT-03", pattern: /審查/, result: "review", basis: "name contains 審查" },
  { id: "IT-04", pattern: /實作|實驗|術科|實測/, result: "practical", basis: "name contains 實作/實驗/術科/實測" },
  { id: "IT-05", pattern: /作品|備審/, result: "portfolio", basis: "name contains 作品/備審" },
];

export function classifyItemType(name: string | null): { type: ItemType; ruleId: string | null; basis: string } {
  const n = (name ?? "").trim();
  if (n === "") return { type: "unknown", ruleId: null, basis: "empty name" };
  for (const r of ITEM_TYPE_RULES) {
    if (r.pattern.test(n)) return { type: r.result, ruleId: r.id, basis: r.basis };
  }
  return { type: "other", ruleId: null, basis: "no rule matched" };
}

export type TechApplicability = "applicable" | "not_applicable" | "unknown" | "needs_review";

export function classifyTechApplicability(args: { hasTechItems: boolean; nameHasTechKeyword: boolean; sourceHasTechTable: boolean }): TechApplicability {
  if (args.hasTechItems && args.sourceHasTechTable) return "applicable";
  if (!args.sourceHasTechTable && !args.nameHasTechKeyword) return "unknown";
  if (args.sourceHasTechTable && !args.hasTechItems) return "needs_review";
  return "unknown";
}