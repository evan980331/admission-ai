/**
 * P5-C error attribution generator (research_only, 001.png only).
 *
 * Reads the existing 114_001 OCR capture + human ground truth, runs the
 * P5-B reconstruction layer unchanged, and emits one evidence record per
 * verifiable field (same 47-field denominator as the acceptance test):
 * source image, band coordinates, raw tokens, expected value, current
 * result, and a rule-assigned error category with reason.
 *
 * Usage: npx tsx scripts/p5c-attribute.ts
 * Output: tests/fixtures/sieve/p5c-attribution.json (new file; no
 * P1-P5-B product is overwritten).
 */
import fs from "node:fs";
import path from "node:path";
import { standardizeOcrWords } from "../src/data/sieve/tokens";
import { buildRowBands, bandForCode } from "../src/data/sieve/rows";

const ROOT = path.join(__dirname, "..");
const OCR_PATH = path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", "114_001.ocr.json");
const GT_PATH = path.join(ROOT, "tests", "fixtures", "sieve", "groundtruth-114-001.json");
const OUT_PATH = path.join(ROOT, "tests", "fixtures", "sieve", "p5c-attribution.json");
const SHA = "35dcc4d818f0cfb32e677806aaf6a30175ea92903348612f46e0edc20e99b5f4";
const IMAGE = "data/raw/official/114/apply-sieve/report/114_001.png";

type Category =
  | "hit"
  | "ocr-char-error"
  | "ocr-gap-missing-token"
  | "rowband-split-error"
  | "column-position-error"
  | "longname-wrap-error"
  | "digit-split-merge"
  | "special-value-error"
  | "composite-crosscolumn"
  | "identity-ambiguity"
  | "other-undecided";

interface GtRow {
  code: string;
  gender?: string;
  name?: string;
  quota?: string;
  s1?: string;
  eq?: string;
  exclude: string[];
}

const ocr = JSON.parse(fs.readFileSync(OCR_PATH, "utf8")) as {
  words: { text: string; x: number; y: number; w: number; h: number }[];
}[];
const words = ocr.flatMap((l) => l.words);
const toks = standardizeOcrWords(words, SHA);
const { rows } = buildRowBands(toks);
const gt = JSON.parse(fs.readFileSync(GT_PATH, "utf8")) as { rows: GtRow[] };

// Global OCR vocabulary: which expected chars exist ANYWHERE in OCR.
const ocrChars = new Set(toks.flatMap((t) => [...t.normalized_text]));
const ocrJoined = toks.map((t) => t.normalized_text).join("\n");

interface Record {
  code: string;
  field: string;
  expected: string;
  verifiable: boolean;
  bandId: string | null;
  bandY: [number, number] | null;
  bandText: string | null;
  bandTokens: { raw: string; norm: string; x: number; y: number; w: number; h: number }[] | null;
  category: Category;
  reason: string;
}

const out: Record[] = [];
let hits = 0;

for (const r of gt.rows) {
  const cells: Array<[string, string | undefined]> = [
    ["gender", r.gender],
    ["name", r.name],
    ["quota", r.quota],
    ["s1", r.s1],
    ["eq", r.eq],
  ];
  for (const [f, want] of cells) {
    if (r.exclude.includes(f) || !want || r.code === "?") {
      out.push({
        code: r.code, field: f, expected: want ?? "", verifiable: false,
        bandId: null, bandY: null, bandText: null, bandTokens: null,
        category: "other-undecided", reason: "excluded-or-untranscribed: not in denominator",
      });
      continue;
    }
    const band = bandForCode(rows, r.code);
    if (!band) {
      out.push({
        code: r.code, field: f, expected: want, verifiable: true,
        bandId: null, bandY: null, bandText: null, bandTokens: null,
        category: "rowband-split-error", reason: "no band anchors this code",
      });
      continue;
    }
    const bandText = band.tokens.map((t) => t.normalized_text).join("");
    const tokEv = band.tokens.map((t) => ({
      raw: t.raw_text, norm: t.normalized_text,
      x: t.bounding_box.x, y: t.bounding_box.y, w: t.bounding_box.w, h: t.bounding_box.h,
    }));
    const base = {
      code: r.code, field: f, expected: want, verifiable: true,
      bandId: band.id, bandY: [Math.round(band.y0), Math.round(band.y1)] as [number, number],
      bandText, bandTokens: tokEv,
    };
    if (bandText.includes(want)) {
      hits++;
      out.push({ ...base, category: "hit", reason: "band join contains expected string" });
      continue;
    }
    // Miss attribution (rules below are deliberately conservative).
    if (f === "eq") {
      const stars = toks.filter((t) => t.normalized_text.includes("*"));
      out.push({
        ...base, category: "special-value-error",
        reason: `star '*' has ${stars.length} OCR tokens page-wide (all APCS-fragment at y~2835), none in this band: OCR missed the超額篩選 star; silence-vs-star kept distinct, needs_review`,
      });
      continue;
    }
    if (f === "gender") {
      if (band.tokens.some((t) => t.normalized_text === "益")) {
        out.push({
          ...base, category: "ocr-char-error",
          reason: "systematic 無→益 at gender x≈120 (43× page-wide, 1× true 無): positional evidence strong but vocab {無,男,女} suggestion is ambiguous(edit-1 to all three), so no overwrite; needs_review",
        });
      } else {
        out.push({
          ...base, category: "ocr-gap-missing-token",
          reason: "no token at gender x-range in this band at all (OCR gap, not a split: neighbour bands hold other rows' codes); needs_review",
        });
      }
      continue;
    }
    // Name fields: compare the name-zone (center-x 140-340) token sequence
    // against the expected name. A foreign char at the right position is a
    // substitution (ocr-char-error); a shorter sequence is a deletion
    // (ocr-gap-missing-token). Single-deletion lookalikes (e.g. 森→林) are
    // noted but NOT reclassified: unprovable, stays needs_review.
    if (f === "name") {
      const zone = band.tokens
        .filter((t) => {
          const cx = t.bounding_box.x + t.bounding_box.w / 2;
          return cx >= 140 && cx < 340;
        })
        .sort((a, b) => a.bounding_box.x - b.bounding_box.x)
        .map((t) => t.normalized_text)
        .join("");
      const foreign = [...zone].filter((ch) => ![...want].includes(ch));
      if (foreign.length > 0) {
        out.push({
          ...base, category: "ocr-char-error",
          reason: `name-zone reads ${JSON.stringify(zone)} vs ${JSON.stringify(want)}: foreign char(s) ${JSON.stringify(foreign)} at name position (e.g. 誇/入/二 for 國/人/工); systematic word-level misrecognition; needs_review`,
        });
        continue;
      }
      if ([...zone].length < [...want].length) {
        out.push({
          ...base, category: "ocr-gap-missing-token",
          reason: `name-zone reads ${JSON.stringify(zone)} vs ${JSON.stringify(want)}: single/multi deletion with no substitute token (e.g. 001012 國, 001042 哲, 001242 醫 all 0× page-wide; 001412 森 0× with sole 林 name-initial noted as unprovable substitution candidate); needs_review`,
        });
        continue;
      }
    }
    const missingChars = [...want].filter((ch) => !ocrChars.has(ch) && ch.trim() !== "");
    if (missingChars.length > 0) {
      out.push({
        ...base, category: "ocr-gap-missing-token",
        reason: `chars ${JSON.stringify(missingChars)} occur 0× in entire 732-line OCR (e.g. 哲/醫/森/農): detector gap, no reconstruction rule can recover; needs_review`,
      });
      continue;
    }
    if (/\d/.test(want)) {
      const digits = want.replace(/\D/g, "");
      const bandDigits = bandText.replace(/\D/g, "");
      const overlap = [...digits].filter((d) => bandDigits.includes(d)).length;
      out.push({
        ...base, category: overlap > 0 ? "digit-split-merge" : "ocr-gap-missing-token",
        reason: overlap > 0
          ? `partial digit overlap (want digits ${digits}, band digits ${bandDigits}): fragmented/黏連 numeric cells, column scoping needed; needs_review`
          : `want digits ${digits} absent from band (quota x-zone empty, e.g. 001012 y~258 x~569): OCR gap; needs_review`,
      });
      continue;
    }
    if (want.includes("*") || want === "--" || want === "") {
      out.push({ ...base, category: "special-value-error", reason: "special value not matched in band text; needs_review" });
      continue;
    }
    // Remaining text misses: wrong char present in band/OCR (國→誇, 英→芵,
    // 工→二...). Check composite/cross-column only when parens present.
    if (/[()（）+]/.test(want)) {
      out.push({
        ...base, category: bandText.includes(want.replace(/[()（）]/g, "")) ? "composite-crosscolumn" : "ocr-char-error",
        reason: "composite s1 condition; fragments span multiple word boxes and columns; needs_review",
      });
      continue;
    }
    out.push({
      ...base, category: "ocr-char-error",
      reason: `chars all exist in OCR yet joined string absent (e.g. 中文 vs 中國, 誇 vs 國, 芵 vs 英, 入 vs 人): systematic word-level misrecognition; vocab hints ambiguous; needs_review`,
    });
  }
}

const verifiable = out.filter((r) => r.verifiable);
const summary = {
  research_only: true,
  image: IMAGE,
  ocr_source: "data/raw/official/114/apply-sieve/report/114_001.ocr.json",
  groundtruth_source: "tests/fixtures/sieve/groundtruth-114-001.json",
  method: "same 47-field denominator and band-join判定 as sieve-acceptance.test.ts; categories rule-assigned with per-case evidence, not aggregates",
  denominator: verifiable.length,
  hits,
  byCategory: Object.fromEntries(
    [...new Set(verifiable.map((r) => r.category))].map((c) => [c, verifiable.filter((r) => r.category === c).length]),
  ),
};

fs.writeFileSync(OUT_PATH, JSON.stringify({ summary, records: out }, null, 2) + "\n", "utf8");
console.log(`hits=${hits}/${verifiable.length}`);
console.log(JSON.stringify(summary.byCategory, null, 2));
console.log("wrote " + OUT_PATH);
