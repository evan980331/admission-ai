import type { SieveToken } from "./tokens";

/**
 * Column geometry + header-anchored semantics (P5-B). Position-first:
 * tokens are assigned by x-overlap, never by reading order or vocabulary.
 * Semantics come only from an explicit header match step; unmatched bins
 * stay semantic-null (needs_review downstream).
 */

export interface ColumnSpec {
  id: string;
  x0: number;
  x1: number;
  /** Semantic label from header anchoring, or null when unlabelled. */
  semantic: string | null;
  labelReason: string;
}

export interface LayoutSpec {
  name: string;
  imageWidth: number;
  columns: ColumnSpec[];
  derivedFrom: string;
}

export interface ColumnAssignment {
  tokenOrder: number;
  columnIds: string[];
  rule: "contained" | "spans";
  note: string;
}

/**
 * Calibrate column bins from x-density gaps on one image. Bins narrower
 * than minWidth are absorbed into neighbours (noise, not columns).
 */
export function calibrateColumns(
  tokens: SieveToken[],
  imageWidth: number,
  opts: { binPx?: number; gapBins?: number; minWidth?: number; yRange?: { yMin: number; yMax: number } } = {},
): Array<{ x0: number; x1: number }> {
  const binPx = opts.binPx ?? 20;
  const gapBins = opts.gapBins ?? 2;
  const minWidth = opts.minWidth ?? 40;
  // P5-C: optional center-y gate. Full-page density on 001.png leaves no
  // usable x-gap (yields 1 bin); calibrating on the header zone (y 150-250)
  // yields code/name/check/mult bins. Default (no gate) is unchanged.
  const scoped = opts.yRange
    ? tokens.filter((t) => {
        const cy = t.bounding_box.y + t.bounding_box.h / 2;
        return cy >= opts.yRange!.yMin && cy < opts.yRange!.yMax;
      })
    : tokens;
  const nb = Math.max(1, Math.ceil(imageWidth / binPx));
  const hist = new Array<number>(nb).fill(0);
  for (const t of scoped) {
    const b = t.bounding_box;
    if (!(b.w > 0)) continue;
    const from = Math.max(0, Math.floor(b.x / binPx));
    const to = Math.min(nb - 1, Math.floor((b.x + b.w) / binPx));
    for (let i = from; i <= to; i++) hist[i]!++;
  }
  const bins: Array<{ x0: number; x1: number }> = [];
  let start: number | null = null;
  const flush = (endBin: number) => {
    if (start === null) return;
    const x0 = start * binPx;
    const x1 = Math.min(imageWidth, (endBin + 1) * binPx);
    if (x1 - x0 >= minWidth) bins.push({ x0, x1 });
    else if (bins.length > 0) bins[bins.length - 1]!.x1 = x1;
    start = null;
  };
  let gap = 0;
  for (let i = 0; i < nb; i++) {
    if (hist[i]! > 0) {
      if (start === null) start = i;
      gap = 0;
    } else if (start !== null) {
      gap++;
      if (gap >= gapBins) flush(i - gap);
    }
  }
  if (start !== null) flush(nb - 1);
  return bins;
}

/** Header vocabulary observed on 114 sieve pages (extend per layout, never guess). */
export const HEADER_VOCABULARY: Record<string, string> = {
  "校系代碼": "code",
  "性別要求": "gender",
  "校系名稱": "name",
  "招生名額": "quota",
  "檢定標準": "check",
  "篩選倍率": "mult",
  "篩選順序": "order",
  "同級分": "eq",
  "超額篩選": "eq",
  "國文": "sub-zh",
  "英文": "sub-en",
  "數學A": "sub-ma",
  "數學B": "sub-mb",
  "社會": "sub-so",
  "自然": "sub-sc",
  "英聽": "sub-li",
};

/**
 * Label bins by header rows overlapping each bin's x-range within the
 * header zone. Header OCR arrives fragmented (single CJK chars), so rows
 * are first regrouped by y-proximity and joined in x-order; vocabulary is
 * then substring-matched per bin. First hit wins per bin; bins without
 * hits keep semantic null. Nothing is inferred.
 */
export function labelColumnsByHeader(
  bins: Array<{ x0: number; x1: number }>,
  headerTokens: SieveToken[],
  vocabulary: Record<string, string> = HEADER_VOCABULARY,
): ColumnSpec[] {
  // Fragmented single chars are regrouped per bin into y-lines and joined
  // before vocabulary matching (see body). Nothing is inferred.
  return bins.map((b, i) => {
    // Only header tokens overlapping THIS bin may label it (positional
    // attribution); they are regrouped into y-lines and joined so
    // fragmented single chars reassemble before vocabulary matching.
    const inBin = headerTokens.filter((t) => {
      const cx = t.bounding_box.x + t.bounding_box.w / 2;
      return cx >= b.x0 && cx < b.x1;
    });
    const byLine = new Map<number, SieveToken[]>();
    const ordered = [...inBin].sort(
      (p, q) => p.bounding_box.y + p.bounding_box.h / 2 - (q.bounding_box.y + q.bounding_box.h / 2),
    );
    for (const t of ordered) {
      const cy = t.bounding_box.y + t.bounding_box.h / 2;
      let placed = false;
      for (const [k, group] of byLine) {
        if (Math.abs(cy - k) <= 15) {
          group.push(t);
          placed = true;
          break;
        }
      }
      if (!placed) byLine.set(Math.round(cy), [t]);
    }
    for (const group of byLine.values()) {
      const text = [...group]
        .sort((a, c) => a.bounding_box.x - c.bounding_box.x)
        .map((t) => t.normalized_text)
        .join("");
      for (const [word, semantic] of Object.entries(vocabulary)) {
        if (text.includes(word)) {
          return { id: `col_${i}`, x0: b.x0, x1: b.x1, semantic, labelReason: `header:${semantic}` };
        }
      }
    }
    return { id: `col_${i}`, x0: b.x0, x1: b.x1, semantic: null, labelReason: "no-header-hit" };
  });
}

/** Assign a token to every column it overlaps (merged cells span honestly). */
export function assignTokenColumns(token: SieveToken, columns: ColumnSpec[]): ColumnAssignment {
  const x0 = token.bounding_box.x;
  const x1 = x0 + token.bounding_box.w;
  const hit = columns.filter((c) => x0 < c.x1 && x1 > c.x0).map((c) => c.id);
  if (hit.length <= 1) {
    return { tokenOrder: token.source_order, columnIds: hit, rule: "contained", note: hit.length === 0 ? "outside-all-columns" : "single-column" };
  }
  return { tokenOrder: token.source_order, columnIds: hit, rule: "spans", note: `spans-${hit.length}-columns(merged-cell candidate)` };
}
