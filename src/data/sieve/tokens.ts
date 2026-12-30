/**
 * Sieve table tokens (P5-B). Standardized OCR token envelope.
 *
 * - `raw_text` is sacred: normalization writes ONLY `normalized_text` and
 *   appends to `normalization_notes`. Nothing here overwrites raw input.
 * - WinRT OCR yields word-level boxes; there are NO character-level boxes
 *   (do not claim otherwise). Downstream layers merge words, never split.
 * - Coordinates: pixel space, origin top-left, matching source image dims.
 */

export interface BoundingBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ReviewStatus = "unassigned" | "assigned" | "needs_review";

export interface SieveToken {
  raw_text: string;
  normalized_text: string;
  bounding_box: BoundingBox;
  source_image_sha256: string;
  source_order: number;
  row_id: string | null;
  column_id: string | null;
  review_status: ReviewStatus;
  normalization_notes: string[];
}

export interface OcrWord {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** De-space CJK (WinRT inserts spaces between CJK glyphs); ASCII kept. */
export function normalizeOcrText(raw: string): { text: string; notes: string[] } {
  const notes: string[] = [];
  if (raw == null || typeof raw !== "string") {
    return { text: "", notes: ["non-string-text"] };
  }
  const text = raw.replace(/[\s　]/g, "");
  if (text !== raw) notes.push("cjk-spacing-removed");
  return { text, notes };
}

/** Envelope raw OCR words without interpreting them. Zero-area boxes are kept but flagged. */
export function standardizeOcrWords(
  words: OcrWord[],
  sourceImageSha256: string,
): SieveToken[] {
  return words.map((w, i) => {
    const { text, notes } = normalizeOcrText(w.text);
    const notesOut = [...notes];
    let review_status: ReviewStatus = "unassigned";
    if (!(w.w > 0 && w.h > 0)) {
      review_status = "needs_review";
      notesOut.push("zero-area-box");
    }
    return {
      raw_text: w.text,
      normalized_text: text,
      bounding_box: { x: w.x, y: w.y, w: w.w, h: w.h },
      source_image_sha256: sourceImageSha256,
      source_order: i,
      row_id: null,
      column_id: null,
      review_status,
      normalization_notes: notesOut,
    };
  });
}
