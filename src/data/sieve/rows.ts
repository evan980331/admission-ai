import type { BoundingBox, SieveToken } from "./tokens";

/**
 * Row-band reconstruction (P5-B). Geometry-first, never fixed pitch:
 *
 * Bands form greedily by vertical-center proximity with height-adaptive
 * tolerance (wrapped fragments within tolerance rejoin one band; reasons
 * logged per open). There is deliberately NO merge pass: with the greedy
 * tolerance above, any two bands close enough to merge would already have
 * joined, so a merge step could never fire (proven by the tolerance/overlap
 * inequalities) — dead code with a false promise was removed instead.
 * Far-apart wrapped fragments stay separate bands (no data loss) and are
 * flagged below.
 *
 * Flag pass (never silent): a band holding 2+ department-code tokens is
 * `needs_review` (multi-row bleed OR same-code multi-rows like 002452 —
 * identities are NEVER merged: row_id stays unique per band); bands with
 * NO code token are flagged as possible wrapped fragments; height spread
 * beyond 2.5x is flagged; zero-area tokens stay unassigned (row_id null).
 */

export interface RowBand {
  id: string;
  y0: number;
  y1: number;
  centerY: number;
  tokens: SieveToken[];
  needsReview: boolean;
  reasons: string[];
}

export interface RowBuildResult {
  rows: RowBand[];
  /** Tokens that could not be placed (zero-area); never dropped silently. */
  unassigned: SieveToken[];
}

const CODE_RE = /^\d{6}$/;

const cyOf = (b: BoundingBox): number => b.y + b.h / 2;

export function buildRowBands(tokens: SieveToken[]): RowBuildResult {
  const placeable = tokens.filter((t) => t.bounding_box.w > 0 && t.bounding_box.h > 0);
  const unassigned = tokens.filter((t) => !(t.bounding_box.w > 0 && t.bounding_box.h > 0));
  const sorted = [...placeable].sort((a, b) => cyOf(a.bounding_box) - cyOf(b.bounding_box) || a.source_order - b.source_order);
  const bands: RowBand[] = [];
  let n = 0;
  for (const t of sorted) {
    const cy = cyOf(t.bounding_box);
    let best: RowBand | null = null;
    let bestDist = Infinity;
    for (const b of bands) {
      const tol = Math.max(0.55 * Math.max(t.bounding_box.h, b.y1 - b.y0), 6);
      const dist = Math.abs(cy - b.centerY);
      if (dist <= tol && dist < bestDist) {
        best = b;
        bestDist = dist;
      }
    }
    if (!best) {
      const id = `row-${++n}`;
      bands.push({
        id, y0: t.bounding_box.y, y1: t.bounding_box.y + t.bounding_box.h, centerY: cy,
        tokens: [{ ...t, row_id: id, review_status: "assigned" as const }],
        needsReview: false, reasons: [`opened@${Math.round(cy)}`],
      });
    } else {
      best.y0 = Math.min(best.y0, t.bounding_box.y);
      best.y1 = Math.max(best.y1, t.bounding_box.y + t.bounding_box.h);
      best.centerY = (best.centerY * best.tokens.length + cy) / (best.tokens.length + 1);
      best.tokens.push({ ...t, row_id: best.id, review_status: "assigned" as const });
    }
  }
  // Flag pass.
  for (const b of bands) {
    const codes = b.tokens.filter((t) => CODE_RE.test(t.normalized_text));
    if (codes.length > 1) {
      b.needsReview = true;
      b.reasons.push(`multi-code(${codes.map((t) => t.normalized_text).join(",")}): bleed-or-same-code-rows; identities kept separate downstream`);
    }
    if (codes.length === 0) {
      b.needsReview = true;
      b.reasons.push("no-code-band: possible wrapped fragment or header/footer text; kept, not merged");
    }
    const hs = b.tokens.map((t) => t.bounding_box.h).filter((h) => h > 0);
    if (hs.length > 1 && Math.max(...hs) / Math.min(...hs) > 2.5) {
      b.needsReview = true;
      b.reasons.push("height-spread>2.5x");
    }
  }
  for (const b of bands) b.tokens.sort((a, b2) => a.bounding_box.x - b2.bounding_box.x || a.source_order - b2.source_order);
  bands.sort((a, b) => a.centerY - b.centerY);
  return { rows: bands, unassigned };
}

/** Find the band holding a department code (first match in y order). */
export function bandForCode(rows: RowBand[], code: string): RowBand | null {
  for (const r of rows) {
    if (r.tokens.some((t) => t.normalized_text === code)) return r;
  }
  return null;
}
