/**
 * Special values + controlled vocabulary (P5-B). Raw text is NEVER
 * rewritten: classifiers return kinds, corrections return SEPARATE
 * suggestion objects. Silence (no tokens) vs dash vs missing are three
 * different states and must never be merged (AGENTS null rule).
 */

export type RawKind = "empty-absent" | "dash" | "star" | "numeric" | "composite" | "text";

const DASHES = new Set(["--", "—", "–", "一", "…"]);
const STARS = new Set(["*", "＊", "×", "﹡", "✳"]);

export function classifyRawValue(text: string | null): RawKind {
  if (text === null || text === "") return "empty-absent";
  const t = text;
  if (DASHES.has(t)) return "dash";
  if (STARS.has(t)) return "star";
  if (/^[\d.,%]+$/.test(t)) return "numeric";
  if (/[()（）+\-×÷]/.test(t)) return "composite";
  return "text";
}

export interface VocabSuggestion {
  original: string;
  suggested: string | null;
  reason: string;
}

function editDistance1(a: string, b: string): boolean {
  if (a === b) return false;
  const longer = [...(a.length >= b.length ? a : b)];
  const shorter = [...(a.length >= b.length ? b : a)];
  if (longer.length - shorter.length > 1) return false;
  let p = 0;
  let q = 0;
  let edits = 0;
  while (p < longer.length && q < shorter.length) {
    if ([...longer][p] === [...shorter][q]) {
      p++;
      q++;
    } else {
      edits++;
      if (edits > 1) return false;
      if (longer.length === shorter.length) {
        p++;
        q++;
      } else {
        p++;
      }
    }
  }
  edits += longer.length - p;
  return edits === 1;
}

/**
 * Candidate correction ONLY: returns a suggestion when exactly one allowed
 * entry is at edit distance 1, else null (ambiguous or unknown stays
 * needs_review). The caller keeps both strings; nothing is overwritten.
 */
export function suggestVocabularyCorrection(value: string, allowed: ReadonlySet<string>): VocabSuggestion {
  if (allowed.has(value)) return { original: value, suggested: null, reason: "already-allowed" };
  const cands = [...allowed].filter((a) => editDistance1(value, a));
  if (cands.length === 1) return { original: value, suggested: cands[0]!, reason: "unique-edit-distance-1" };
  return { original: value, suggested: null, reason: cands.length === 0 ? "no-close-candidate" : `ambiguous(${cands.length})` };
}
