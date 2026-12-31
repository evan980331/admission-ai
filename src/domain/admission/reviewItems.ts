/**
 * 審查資料項目 (review_requirements) structured-code parsing + grouping.
 *
 * Single source of truth shared by:
 *  - fromDetail.ts (import path: DetailRecord.reviewItems -> 1 row / item)
 *  - validation.ts (categoryCode sanity: A-T, no duplicates)
 *  - detail-page UI grouping (大項分組呈現)
 *  - evidence adapter dedup (second_stage_items「審查資料」is the same
 *    requirement set as the coded review rows, only carrying the weight)
 *
 * Grammar mirrors the DB backfill exactly
 * (sql/deep-lane2-review-backfill.sql, executed 2026-12-31:
 * 44,228 coded rows + 73 uncoded blobs): head = first line before ※;
 * four 大項 groups `大項(代碼、…)`; 「其他」is always last and greedy to
 * end-of-line because R/S/T names contain nested parentheses
 * (e.g. `S.自傳(學生自述)`), which [^)]* would truncate.
 *
 * A-Q names: 115 簡章「貳、分則 乙、審查資料項目內容對照表」.
 * R/S/T are 校系自訂, name taken verbatim from the 分則 token.
 * required/min/max/restriction are NOT derivable per item (see
 * deep-lane2-review.md §4) and stay null — never guessed, never 0.
 */

export const REVIEW_CATEGORY_NAMES: Record<string, string> = {
  A: "修課紀錄",
  B: "書面報告",
  C: "實作作品",
  D: "自然科學領域探究與實作成果，或特殊類型班級之相關課程學習成果",
  E: "社會領域探究活動成果，或特殊類型班級之相關課程學習成果",
  F: "高中自主學習計畫與成果",
  G: "社團活動經驗",
  H: "擔任幹部經驗",
  I: "服務學習經驗",
  J: "競賽表現",
  K: "非修課紀錄之成果作品",
  L: "檢定證照",
  M: "特殊優良表現證明",
  N: "多元表現綜整心得",
  O: "高中學習歷程反思",
  P: "就讀動機",
  Q: "未來學習計畫與生涯規劃",
};

export const REVIEW_GROUPS = [
  "修課紀錄",
  "課程學習成果",
  "多元表現",
  "學習歷程自述",
  "其他",
] as const;
export type ReviewGroup = (typeof REVIEW_GROUPS)[number];

export interface ParsedReviewItem {
  categoryCode: string; // A-T
  categoryName: string;
  group: ReviewGroup;
}

/** 大項 for a code, by 簡章對照表 structure (A / B-E / F-N / O-Q / R-T). */
export function reviewGroupOfCode(code: string | null): ReviewGroup | null {
  if (!code) return null;
  if (code === "A") return "修課紀錄";
  if ("BCDE".includes(code)) return "課程學習成果";
  if ("FGHIJKLMN".includes(code)) return "多元表現";
  if ("OPQ".includes(code)) return "學習歷程自述";
  if ("RST".includes(code)) return "其他";
  return null;
}

/**
 * Parse the 分則「審查資料項目」head line into per-item codes.
 * Returns [] when the text carries no A-T codes (the 73 uncoded blobs:
 * 面試評分項目 etc.) — caller keeps the blob row, category stays null.
 * Duplicate codes keep first occurrence only (DB: 0 duplicates; a repeat
 * in source would violate UNIQUE(admission_id, position) semantics of
 * one row per item and is a parser/source anomaly, not two items).
 */
export function parseReviewItems(sourceText: string): ParsedReviewItem[] {
  const head = (sourceText.split("\n")[0] ?? "").split("※")[0] ?? "";
  const groups: Array<{ group: ReviewGroup; inside: string; ord: number }> = [];
  const groupRe = /(修課紀錄|課程學習成果|多元表現|學習歷程自述)\(([^)]*)\)/g;
  let m: RegExpExecArray | null;
  while ((m = groupRe.exec(head)) !== null) {
    const group = m[1] as ReviewGroup;
    groups.push({ group, inside: m[2] ?? "", ord: REVIEW_GROUPS.indexOf(group) });
  }
  const other = head.match(/其他\((.*)\)\s*$/);
  if (other) groups.push({ group: "其他", inside: other[1] ?? "", ord: 4 });
  groups.sort((a, b) => a.ord - b.ord);

  const items: ParsedReviewItem[] = [];
  const seen = new Set<string>();
  for (const g of groups) {
    for (const raw of g.inside.split("、")) {
      const token = raw.trim();
      let code: string | null = null;
      let name: string | null = null;
      if (/^[A-Q]$/.test(token)) {
        code = token;
        name = REVIEW_CATEGORY_NAMES[token] ?? null;
      } else if (/^[R-T]\..+/.test(token)) {
        code = token[0]!;
        name = token.slice(2);
      }
      if (!code || !name || seen.has(code)) continue;
      seen.add(code);
      items.push({ categoryCode: code, categoryName: name, group: g.group });
    }
  }
  return items;
}

export interface ReviewGroupBucket<T> {
  group: ReviewGroup | "未編碼原文";
  items: T[];
}

/**
 * Group coded review rows by 大項 for UI display (detail page).
 * Uncoded rows (category_code null, the 73 blobs) go last under
 * 「未編碼原文」— shown verbatim, never assigned a guessed category.
 * Input order (position) is preserved within each bucket.
 */
export function groupReviewRequirements<T extends { category_code?: string | null; categoryCode?: string | null }>(
  rows: T[],
): Array<ReviewGroupBucket<T>> {
  const buckets = new Map<string, T[]>();
  for (const row of rows) {
    const group = reviewGroupOfCode(row.category_code ?? row.categoryCode ?? null) ?? "未編碼原文";
    const list = buckets.get(group) ?? [];
    list.push(row);
    buckets.set(group, list);
  }
  const order: Array<ReviewGroup | "未編碼原文"> = [...REVIEW_GROUPS, "未編碼原文"];
  return order
    .filter((g) => buckets.has(g))
    .map((g) => ({ group: g, items: buckets.get(g)! }));
}

/**
 * second_stage_items row that merely restates the review requirement set.
 * Exact name only: 「審查資料」carries the group weight (佔比) for the
 * coded review items; variants (e.g. 作品集面試) are distinct items.
 */
export function isReviewDataSecondStageItem(name: string): boolean {
  return name.trim() === "審查資料";
}
