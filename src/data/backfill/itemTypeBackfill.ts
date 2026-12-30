export interface BackfillCandidate {
  id: string;
  year: number;
  name: string;
  sourceText: string | null;
  predicted: string;
  ruleId: string | null;
  alreadyTyped: boolean;
  evidenceVerified: boolean;
}

export interface BackfillPlan {
  eligible: BackfillCandidate[];
  excluded: { candidate: BackfillCandidate; reason: string }[];
  dryRun: boolean;
}

export function buildBackfillPlan(candidates: BackfillCandidate[], dryRun: boolean): BackfillPlan {
  const eligible: BackfillCandidate[] = [];
  const excluded: { candidate: BackfillCandidate; reason: string }[] = [];
  for (const c of candidates) {
    if (c.year !== 115) { excluded.push({ candidate: c, reason: "year not 115" }); continue; }
    if (c.alreadyTyped) { excluded.push({ candidate: c, reason: "already typed" }); continue; }
    if (!c.ruleId) { excluded.push({ candidate: c, reason: "no rule id" }); continue; }
    if (c.predicted === "other" || c.predicted === "unknown") { excluded.push({ candidate: c, reason: "not auto-backfillable" }); continue; }
    if (!c.sourceText) { excluded.push({ candidate: c, reason: "no source text" }); continue; }
    if (!c.evidenceVerified) { excluded.push({ candidate: c, reason: "evidence not verified" }); continue; }
    eligible.push(c);
  }
  return { eligible, excluded, dryRun };
}