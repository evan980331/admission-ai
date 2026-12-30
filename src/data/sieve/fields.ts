import type { SieveToken } from "./tokens";
import type { ColumnSpec } from "./columns";
import { assignTokenColumns } from "./columns";
import { classifyRawValue, suggestVocabularyCorrection, type RawKind } from "./values";
import type { RowBand } from "./rows";

/**
 * Cell resolution (P5-C). Groups one row-band's tokens by column overlap
 * and classifies each cell WITHOUT rewriting raw OCR:
 * - `text` is the x-ordered join of the cell's token normalized_text.
 * - `kind` comes from classifyRawValue (empty-absent vs dash vs star kept
 *   distinct per the AGENTS null rule).
 * - `suggested` is a vocabulary hint only (null unless unique edit-1);
 *   callers keep both strings. Ambiguous or unknown stays needs_review.
 */

export interface ResolvedCell {
  columnId: string;
  semantic: string | null;
  text: string;
  kind: RawKind;
  tokenOrders: number[];
  suggested: string | null;
  suggestReason: string;
  needsReview: boolean;
  reviewNote: string;
}

/** Controlled vocabularies observed on 114 sieve pages (hints only). */
export const GENDER_VOCAB: ReadonlySet<string> = new Set(["無", "男", "女"]);
export const CHECK_VOCAB: ReadonlySet<string> = new Set(["頂標", "前標", "均標", "後標", "底標", "--"]);

export function resolveBandCells(
  band: RowBand,
  columns: ColumnSpec[],
  vocabFor: (semantic: string | null) => ReadonlySet<string> | null = (s) =>
    s === "gender" ? GENDER_VOCAB : null,
): ResolvedCell[] {
  const buckets = new Map<string, SieveToken[]>();
  for (const c of columns) buckets.set(c.id, []);
  for (const t of band.tokens) {
    const a = assignTokenColumns(t, columns);
    // Spanning tokens (merged cells) are NOT forced into one cell: they are
    // reported once under the first overlapped column and flagged, so no
    // evidence is duplicated or silently dropped.
    const first = a.columnIds[0];
    if (!first) continue;
    buckets.get(first)!.push(t);
    (t as { __spanNote?: string }).__spanNote = a.rule === "spans" ? a.note : "";
  }
  return columns.map((c) => {
    const toks = [...buckets.get(c.id)!].sort(
      (p, q) => p.bounding_box.x - q.bounding_box.x || p.source_order - q.source_order,
    );
    const text = toks.map((t) => t.normalized_text).join("");
    const kind = classifyRawValue(toks.length === 0 ? null : text);
    const vocab = vocabFor(c.semantic);
    const sug = vocab ? suggestVocabularyCorrection(text, vocab) : null;
    const spanned = toks.some((t) => (t as { __spanNote?: string }).__spanNote);
    const needsReview =
      c.semantic === null || kind === "empty-absent" || spanned || (sug !== null && sug.suggested === null && text !== "" && vocab?.has(text) !== true && kind === "text");
    const reviewNote = [
      c.semantic === null ? "unlabelled-column" : "",
      toks.length === 0 ? "no-tokens-in-cell(vs dash vs missing kept distinct)" : "",
      spanned ? "span-token-present" : "",
      sug && sug.suggested ? `vocab-hint:${sug.suggested}` : sug ? `vocab:${sug.reason}` : "",
    ]
      .filter(Boolean)
      .join("; ");
    return {
      columnId: c.id,
      semantic: c.semantic,
      text,
      kind,
      tokenOrders: toks.map((t) => t.source_order),
      suggested: sug?.suggested ?? null,
      suggestReason: sug?.reason ?? "no-vocab-for-column",
      needsReview,
      reviewNote,
    };
  });
}
