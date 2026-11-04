/**
 * P12.0 — vision extraction for one CAC 超篩 report image.
 * Usage: node scripts/p12/gemini-extract.mjs <png> [--model NAME] [--out DIR]
 *
 * Strict transcription only: no inference, no filling of blank cells.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";

dotenv.config({ path: ".env.local" });
dotenv.config();

const argv = process.argv.slice(2);
const take = (flag) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv.splice(i, 2)[1] : undefined;
};
const model = take("--model") ?? process.env.GEMINI_MODEL ?? "gemini-3.8-flash";
const outDir = take("--out") ?? "data/research/p12-vision/raw";
const thinking = take("--thinking");
const image = argv.find((a) => !a.startsWith("--"));
if (!image) {
  console.error("usage: node scripts/p12/gemini-extract.mjs <png>");
  process.exit(2);
}

const PROMPT = `你是招生資料轉錄員。圖片是臺灣「大學申請入學各校系篩選標準一覽表」的掃描/截圖。

任務：逐列轉錄表格內容，只輸出 JSON，不要說明。

規則（務必遵守）：
1. 只轉錄圖片中實際看得到的內容。看不到就填 null，絕對不要猜測或推算。
2. "--" 代表「不檢定／不篩選」，必須輸出字串 "--"，不可變成 null 或 0。
3. 空白儲存格輸出 null。數字 0 只有在圖片明確印出 0 時才輸出 0。
4. 招生名額必須是圖片中該列的整數。
5. 校系代碼為 6 位數字（例如 001012）。若該列沒有代碼，dept_code 填 null。
6. 同一張圖可能有多個區塊（【一般校系】【離島校系】【原住民】【海外】【APCS組】等），
   每列都要標明所屬區塊 section。
7. 檢定標準與篩選倍率為 7 欄（國文、英文、數學A、數學B、社會、自然、英聽），
   外加「學測科目組合」1 欄（僅篩選倍率區有）。
8. 「通過倍率篩選最低級分（分數）」有數個「篩選順序」欄位與最後的「同級分超額篩選」欄，
   請依圖片欄位順序輸出 screen_min 陣列，每項含 order（1 起算）與 text（原樣文字，
   例如 "國B13"、"數學A15"），同級分超額篩選放 same_score_extra。
9. 不要輸出圖片沒有的第二階段資料或錄取結果。

JSON 結構：
{
  "school_name": string|null,
  "academic_year": number|null,
  "rows": [
    {
      "section": string,
      "dept_code": string|null,
      "gender": string|null,
      "dept_name": string|null,
      "quota": number|null,
      "check": {"國文":string|null,"英文":string|null,"數學A":string|null,"數學B":string|null,"社會":string|null,"自然":string|null,"英聽":string|null},
      "multiplier": {"國文":string|null,"英文":string|null,"數學A":string|null,"數學B":string|null,"社會":string|null,"自然":string|null,"英聽":string|null,"學測科目組合":string|null},
      "screen_min": [{"order":1,"text":string}],
      "same_score_extra": string|null
    }
  ]
}`;

const buf = fs.readFileSync(image);
const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY ?? "" });

const t0 = Date.now();
const res = await ai.models.generateContent({
  model,
  contents: [
    { inlineData: { mimeType: "image/png", data: buf.toString("base64") } },
    { text: PROMPT },
  ],
  config: {
    responseMimeType: "application/json",
    temperature: 0,
    ...(thinking !== undefined ? { thinkingConfig: { thinkingBudget: Number(thinking) } } : {}),
  },
});
const elapsed = Date.now() - t0;
const text = res.text ?? "";
const usage = res.usageMetadata ?? {};

let parsed = null;
try {
  parsed = JSON.parse(text);
} catch {
  const m = text.match(/\{[\s\S]*\}/);
  if (m) parsed = JSON.parse(m[0]);
}

fs.mkdirSync(outDir, { recursive: true });
const stem = path.basename(image).replace(/\.png$/i, "");
const outPath = path.join(outDir, `${stem}.vision.json`);
fs.writeFileSync(
  outPath,
  JSON.stringify(
    {
      meta: {
        image,
        sha256,
        model,
        elapsedMs: elapsed,
        extractedAt: new Date().toISOString(),
        usage,
        research_only: true,
        verified: false,
      },
      data: parsed,
      raw_text_len: text.length,
    },
    null,
    2,
  ) + "\n",
);

console.log("model", model, "elapsed_ms", elapsed, "rows", parsed?.rows?.length ?? "PARSE_FAIL");
console.log("usage", JSON.stringify(usage));
console.log("out", outPath);
if (parsed?.rows?.length) {
  console.log(JSON.stringify(parsed.rows.slice(0, 4), null, 1));
}
