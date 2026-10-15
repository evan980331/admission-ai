/**
 * Historical value tiers (P4.4-D proposal enforcement, pure functions).
 * Mirrors data_sources.source_type CHECK; third_party can NEVER promote to
 * official/university. Unknown/missing is a first-class state, never 0,
 * never "no screening".
 */

export type SourceTier = "official" | "university" | "third_party" | "user_report" | "research_only";

export type ValueKind =
  | "official_value"
  | "third_party_value"
  | "ocr_candidate"
  | "human_confirmed"
  | "estimated"
  | "missing_unknown";

export interface TieredValue {
  tier: SourceTier;
  kind: ValueKind;
  sourceVerified: boolean;
}

/** Promotion is forbidden: a value keeps the tier of its weakest source. */
export function weakestTier(a: SourceTier, b: SourceTier): SourceTier {
  const rank: Record<SourceTier, number> = {
    official: 0,
    university: 1,
    third_party: 2,
    user_report: 3,
    research_only: 4,
  };
  return rank[a] >= rank[b] ? a : b;
}

/** Model-trainable only: authoritative tier + confirmed/official value + verified source. */
export function isTrainable(v: TieredValue): boolean {
  if (!v.sourceVerified) return false;
  if (v.tier !== "official" && v.tier !== "university") return false;
  return v.kind === "official_value" || v.kind === "human_confirmed";
}

/** Display/eligibility use may accept third-party cross-checks; training may not. */
export function isCrossCheckOnly(v: TieredValue): boolean {
  return !isTrainable(v) && v.kind !== "estimated" && v.kind !== "missing_unknown";
}
