/**
 * P5-E experiment B candidate packs (research_only, review aids only).
 * Builds "待人工確認" packages for 002/008 from EXISTING candidates.json.
 * Nothing here is ground truth: every value stays needs_review, codes stay
 * unconfirmed, blanks/dashes/stars/misses are never merged. 2x OCR for
 * 002/008 full images was NOT run (conditional per spec; 42MP risk).
 * Usage: npx tsx scripts/p5e-candidates.ts
 * Outputs (data/research/p5e, untracked):
 *   review-002.candidates.json / review-008.candidates.json
 *   review-002.html / review-008.html (local image + checklist)
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..");
const RPT = path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report");
const OUT = path.join(ROOT, "data", "research", "p5e");
fs.mkdirSync(OUT, { recursive: true });

const PICK: Record<string, { img: string; codes: string[]; width: number }> = {
  "002": { img: "data/raw/official/114/apply-sieve/report/114_002.png", codes: ["002012", "002062", "002282", "002522"], width: 2828 },
  "008": { img: "data/raw/official/114/apply-sieve/report/114_008.png", codes: ["008012", "008212", "008422"], width: 2828 },
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const FIELDS = ["code", "gender", "name", "quota", "check", "mult", "s1", "eq", "special-note"];

for (const [n, sel] of Object.entries(PICK)) {
  const cand = JSON.parse(fs.readFileSync(path.join(RPT, `114_${n}.candidates.json`), "utf8")) as {
    rows: { department_code: string; anchor_y: number; ocr_words: { t: string; x: number; y: number; w: number; h: number }[] }[];
  };
  const rows = sel.codes.map((c) => {
    const r = cand.rows.find((x) => x.department_code === c);
    if (!r) throw new Error(`code missing in candidates: ${c}`);
    return {
      department_code_candidate: r.department_code,
      code_confirmed: false,
      anchor_y: r.anchor_y,
      region_hint: { x0: 0, x1: sel.width, y0: Math.max(0, r.anchor_y - 20), y1: r.anchor_y + 25, note: "approximate strip; locate by anchor_y" },
      pilot_ocr_words: r.ocr_words,
      pilot_ocr_joined: r.ocr_words.map((w) => w.t).join(""),
      full2x_ocr: "not-run",
      fields: FIELDS.map((f) => ({ field: f, value: null, status: "needs_review", source: "awaiting-human" })),
      review_status: "needs_review",
    };
  });
  const pack = {
    research_only: true, kind: "candidate-pack (NOT ground truth)",
    academic_year: 114, school: n, image: sel.img,
    candidates: rows, confirmed_ground_truth_count: 0,
  };
  fs.writeFileSync(path.join(OUT, `review-${n}.candidates.json`), JSON.stringify(pack, null, 1) + "\n");

  const rowsHtml = rows.map((r) => {
    const boxes = ["名稱中文難字", "名額短數字", "檢定標準", "複合條件", "*/--/空白", "校系身分"].map((x) => `☐${x}`).join(" ");
    return `<tr><td>${r.department_code_candidate}<br>(未確認)</td><td>y≈${r.anchor_y}<br>[0–${sel.width}]×[${r.region_hint.y0}–${r.region_hint.y1}]</td>` +
      `<td>${esc(r.pilot_ocr_joined).slice(0, 400)}</td><td>2x未跑</td><td>${boxes}</td></tr>`;
  }).join("\n");
  const html = `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf8"><title>114-${n} 人工核對包（candidate, 非ground truth）</title></head><body>` +
    `<h1>114-${n} 待人工確認（${rows.length}列，全 needs_review）</h1>` +
    `<p>OCR結果不是答案；不確定一律留空，不可推測。圖片為本地原圖，僅供對照。</p>` +
    `<img src="../../raw/official/114/apply-sieve/report/114_${n}.png" style="width:100%;border:1px solid #888">` +
    `<table border="1" cellpadding="6"><tr><th>校系代碼候選</th><th>區域</th><th>pilot OCR原文</th><th>2x</th><th>核對項</th></tr>${rowsHtml}</table></body></html>`;
  fs.writeFileSync(path.join(OUT, `review-${n}.html`), html, "utf8");
  console.log(`school ${n}: ${rows.length} candidates, confirmed=0`);
}
