// Integrated by longterm lane A from longterm/modules/08-essay/essay.ts.
// Logic unchanged except import paths aligned to repo layout (@/* -> src/*).
/**
 * Stage 8 — 申請文章結構檢查 (application-essay structure check).
 *
 * Checks structure only: section presence, length, repetition, placeholders,
 * unsupported-vague-claim prompts, department mention. It NEVER rewrites,
 * generates replacement text, grades, or promises any admission effect.
 * Empty input returns { report: null, reason }.
 */

export interface EssayFinding {
  check: string;
  level: "info" | "warning";
  message: string;
}

export interface EssayReport {
  kind: "essay-structure-check-no-rewrite";
  score: null;
  disclaimer: string;
  charCount: number;
  paragraphCount: number;
  sentenceCount: number;
  sectionsPresent: string[];
  sectionsMissing: string[];
  duplicateSentences: string[];
  findings: EssayFinding[];
}

export type EssayResult =
  | { report: EssayReport; reason: null }
  | { report: null; reason: string };

const DISCLAIMER =
  "結構檢查僅指出文章組成與可讀性問題，不代寫、不改寫、不評分，" +
  "亦不保證對審查結果有任何效果；內容真實性由申請者自行負責。";

const SECTIONS: Array<{ name: string; keywords: string[] }> = [
  { name: "就讀動機", keywords: ["動機", "為什麼想", "申請貴系", "嚮往"] },
  { name: "學習經歷", keywords: ["課程", "專題", "競賽", "社團", "學習歷程"] },
  { name: "反思", keywords: ["反思", "學到", "體會", "挫折", "改進"] },
  { name: "未來計畫", keywords: ["未來", "計畫", "目標", "畢業後"] },
];

const VAGUE_CLAIMS = ["非常優秀", "表現優異", "獲益良多", "收穫滿滿", "深受啟發", "名列前茅"];
const PLACEHOLDER_RE = /(TODO|XXX|待補|範例文字|Lorem)/i;

export function checkEssayStructure(
  text: string,
  options: { departmentName?: string | null; minChars?: number; maxChars?: number } = {},
): EssayResult {
  const trimmed = text.trim();
  if (trimmed.length === 0) return { report: null, reason: "文章為空，無法檢查結構" };

  const paragraphs = trimmed.split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean);
  const sentences = trimmed.split(/[。！？!?]/).map((s) => s.trim()).filter((s) => s.length >= 4);
  const charCount = trimmed.replace(/\s/g, "").length;

  const sectionsPresent = SECTIONS.filter((s) => s.keywords.some((k) => trimmed.includes(k))).map((s) => s.name);
  const sectionsMissing = SECTIONS.map((s) => s.name).filter((n) => !sectionsPresent.includes(n));

  const seen = new Map<string, number>();
  for (const s of sentences) seen.set(s, (seen.get(s) ?? 0) + 1);
  const duplicateSentences = [...seen.entries()].filter(([, n]) => n > 1).map(([s]) => s);

  const findings: EssayFinding[] = [];
  for (const missing of sectionsMissing) {
    findings.push({ check: "section", level: "warning", message: `未偵測到「${missing}」相關段落（關鍵字比對，可能已用其他寫法表達，請自行確認）` });
  }
  if (paragraphs.length === 1 && charCount > 400) {
    findings.push({ check: "paragraphs", level: "warning", message: "全文為單一段落且篇幅較長，建議自行分段以利閱讀（不代為改寫）" });
  }
  const minChars = options.minChars ?? 300;
  const maxChars = options.maxChars ?? 3000;
  if (charCount < minChars) findings.push({ check: "length", level: "warning", message: `篇幅 ${charCount} 字，低於參考下限 ${minChars} 字（實際限制以簡章為準）` });
  if (charCount > maxChars) findings.push({ check: "length", level: "warning", message: `篇幅 ${charCount} 字，高於參考上限 ${maxChars} 字（實際限制以簡章為準）` });
  for (const dup of duplicateSentences) {
    findings.push({ check: "repetition", level: "warning", message: `句子重複出現：「${dup.slice(0, 30)}…」` });
  }
  if (PLACEHOLDER_RE.test(trimmed)) {
    findings.push({ check: "placeholder", level: "warning", message: "偵測到疑似佔位文字（TODO/待補等），送出前須自行處理" });
  }
  for (const vague of VAGUE_CLAIMS) {
    if (trimmed.includes(vague)) {
      findings.push({ check: "vague-claim", level: "info", message: `「${vague}」為概括性宣稱，可考慮自行補上具體事實或數字佐證` });
    }
  }
  if (!/\d/.test(trimmed)) {
    findings.push({ check: "evidence", level: "info", message: "全文未出現任何數字；具體數據（名次、時數、成績）通常比形容詞更可驗證" });
  }
  if (options.departmentName && !trimmed.includes(options.departmentName)) {
    findings.push({ check: "department-mention", level: "info", message: `未提及目標系所「${options.departmentName}」，請確認是否為通用版本誤投` });
  }
  const longSentences = sentences.filter((s) => s.replace(/\s/g, "").length > 80);
  if (longSentences.length > 0) {
    findings.push({ check: "sentence-length", level: "info", message: `${longSentences.length} 個句子超過 80 字，閱讀負擔較高` });
  }

  return {
    reason: null,
    report: {
      kind: "essay-structure-check-no-rewrite",
      score: null,
      disclaimer: DISCLAIMER,
      charCount,
      paragraphCount: paragraphs.length,
      sentenceCount: sentences.length,
      sectionsPresent,
      sectionsMissing,
      duplicateSentences,
      findings,
    },
  };
}
