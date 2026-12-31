// Integrated by longterm lane A from longterm/modules/07-evidence/evidence.ts.
// Logic unchanged except import paths aligned to repo layout (@/* -> src/*).
/**
 * Stage 7 — 學習歷程證據整理 (learning-portfolio evidence organisation).
 *
 * Organises a student's existing artifacts against a department's published
 * 審查資料項目 (review_requirements / second_stage_items). It does NOT score,
 * grade, rank quality, or predict review outcomes — coverage here means
 * "an artifact plausibly belongs to this item", nothing more.
 * Unparseable requirement text -> status "unknown", never assumed covered.
 * Weight text that cannot be parsed stays null (never 0).
 */

export interface ReviewRequirement {
  name: string;
  requirementText: string | null;
  weightText: string | null; // e.g. "40%"; TEXT in DB, parse failure -> null
  /** A-T code when from coded review_requirements; absent/null otherwise. */
  categoryCode?: string | null;
  /**
   * Weight of the whole 審查資料 set (second_stage_items「審查資料」佔比),
   * carried once per coded item for display only. It is NOT a per-item
   * weight: weightText stays null and coverage never sums it per item.
   */
  groupWeightText?: string | null;
}

export interface Artifact {
  id: string;
  title: string;
  type: string | null; // e.g. 課程學習成果/多元表現/競賽/證照; null = unclassified
  tags: string[];
  date: string | null; // ISO date; null = unknown, flagged not assumed recent
  description: string | null;
}

export interface RequirementCoverage {
  requirement: ReviewRequirement;
  weightPercent: number | null;
  status: "covered" | "uncovered" | "unknown";
  candidateArtifactIds: string[];
  matchReasons: string[];
  note: string | null;
}

export interface EvidenceReport {
  kind: "evidence-organisation-no-scoring";
  score: null;
  disclaimer: string;
  coverages: RequirementCoverage[];
  uncoveredRequirements: string[];
  unknownRequirements: string[];
  unassignedArtifactIds: string[];
  duplicateTitleGroups: string[][];
  artifactsMissingDate: string[];
  artifactsMissingType: string[];
}

const DISCLAIMER =
  "本整理僅將既有學習歷程素材對應至校系公布的審查資料項目，不評分、不判斷品質、" +
  "不預測審查結果；「已對應」不代表審查委員會給予肯定。";

/** "40%" / "佔40%" / "40" -> 40; anything else -> null (never 0). */
export function parseWeightPercent(text: string | null): number | null {
  if (text === null) return null;
  const m = text.trim().match(/^(?:佔|占)?\s*(\d{1,3}(?:\.\d+)?)\s*%?$/);
  if (!m) return null;
  const v = Number(m[1]);
  return v >= 0 && v <= 100 ? v : null;
}

const CATEGORY_KEYWORDS: Array<{ category: string; keywords: string[] }> = [
  { category: "課程學習成果", keywords: ["課程學習成果", "課程成果", "修課紀錄", "成績證明"] },
  { category: "多元表現", keywords: ["多元表現", "社團", "服務學習", "競賽", "證照", "檢定", "幹部", "活動"] },
  { category: "學習歷程自述", keywords: ["學習歷程自述", "自述", "反思", "就讀動機", "讀書計畫", "未來學習計畫"] },
  { category: "其他", keywords: ["其他有利審查", "其他資料", "作品集"] },
];

function categoriesOf(text: string): string[] {
  return CATEGORY_KEYWORDS.filter((c) => c.keywords.some((k) => text.includes(k))).map((c) => c.category);
}

export function organiseEvidence(
  requirements: ReviewRequirement[],
  artifacts: Artifact[],
): EvidenceReport {
  const assigned = new Set<string>();
  const coverages: RequirementCoverage[] = requirements.map((req) => {
    const reqText = `${req.name} ${req.requirementText ?? ""}`;
    const reqCategories = categoriesOf(reqText);
    const candidates: string[] = [];
    const reasons: string[] = [];
    for (const art of artifacts) {
      const artText = `${art.title} ${art.type ?? ""} ${art.tags.join(" ")} ${art.description ?? ""}`;
      const shared = reqCategories.filter((c) => categoriesOf(artText).includes(c));
      const tagHit = art.tags.filter((t) => t.length >= 2 && reqText.includes(t));
      if (shared.length > 0 || tagHit.length > 0) {
        candidates.push(art.id);
        assigned.add(art.id);
        reasons.push(`${art.id}：${[...shared.map((c) => `類別「${c}」`), ...tagHit.map((t) => `標籤「${t}」`)].join("、")}`);
      }
    }
    const status: RequirementCoverage["status"] =
      candidates.length > 0 ? "covered" : reqCategories.length === 0 ? "unknown" : "uncovered";
    return {
      requirement: req,
      weightPercent: parseWeightPercent(req.weightText),
      status,
      candidateArtifactIds: candidates,
      matchReasons: reasons,
      note: status === "unknown" ? "審查項目文字無法歸類，不假設已備齊，請人工對照簡章" : null,
    };
  });

  const byTitle = new Map<string, string[]>();
  for (const art of artifacts) {
    const key = art.title.trim();
    byTitle.set(key, [...(byTitle.get(key) ?? []), art.id]);
  }

  return {
    kind: "evidence-organisation-no-scoring",
    score: null,
    disclaimer: DISCLAIMER,
    coverages,
    uncoveredRequirements: coverages.filter((c) => c.status === "uncovered").map((c) => c.requirement.name),
    unknownRequirements: coverages.filter((c) => c.status === "unknown").map((c) => c.requirement.name),
    unassignedArtifactIds: artifacts.filter((a) => !assigned.has(a.id)).map((a) => a.id),
    duplicateTitleGroups: [...byTitle.values()].filter((g) => g.length > 1),
    artifactsMissingDate: artifacts.filter((a) => a.date === null).map((a) => a.id),
    artifactsMissingType: artifacts.filter((a) => a.type === null).map((a) => a.id),
  };
}
