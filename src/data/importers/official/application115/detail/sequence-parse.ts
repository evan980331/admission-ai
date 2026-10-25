/**
 * P0-C/C: machine-readable screening-sequence item classifier (pure, offline).
 *
 * Observed 115 shapes (from DB description texts, never invented):
 * - over_quota: "一、學測國文、英文之級分總和" (sum) / "二、學測英文級分" (single)
 * - tie_break: "一、面試" / "二、審查資料" / "三、學測英文級分" (stage or subject ref)
 * Anything else returns null: callers keep the verbatim description and flag
 * human review. Subject multipliers (倍率) are per-subject screening weights
 * and MUST NOT be read as over-quota ratios; this parser emits no ratios.
 */

export type SequenceMode = "sum" | "single" | "stage-ref";

export interface SequenceItemParsed {
  position: number;
  mode: SequenceMode;
  /** GSAT subject labels in source order; null for pure stage refs. */
  subjects: string[] | null;
  /** Stage name for stage-ref (面試/審查資料/口試); null otherwise. */
  stage: string | null;
  raw: string;
}

const NUM = "一二三四五六七八九十";
const ORD = new RegExp(`^[${NUM}]+、`);

function positionOf(raw: string): number | null {
  const m = raw.match(new RegExp(`^([${NUM}]+)、`));
  if (!m) return null;
  const order = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
  const idx = order.indexOf(m[1]);
  return idx >= 0 ? idx + 1 : null;
}

const STAGES = ["面試", "口試", "面談", "審查資料", "學科能力測驗成績", "指定項目甄試成績"];

export function parseSequenceItem(raw: string): SequenceItemParsed | null {
  const t = raw.trim();
  const position = positionOf(t);
  if (position === null) return null;
  const body = t.replace(ORD, "").trim();
  for (const st of STAGES) {
    if (body === st) return { position, mode: "stage-ref", subjects: null, stage: st, raw: t };
  }
  let m = body.match(/^學測(.+)之級分總和$/);
  if (m) {
    const subjects = m[1]!.split("、").map((s) => s.trim()).filter((s) => s.length > 0);
    if (subjects.length === 0) return null;
    return { position, mode: "sum", subjects, stage: null, raw: t };
  }
  m = body.match(/^學測(.+)級分$/);
  if (m) {
    const subjects = m[1]!.split("、").map((s) => s.trim()).filter((s) => s.length > 0);
    if (subjects.length !== 1) return null;
    return { position, mode: "single", subjects, stage: null, raw: t };
  }
  return null;
}
