/**
 * P12.0 — batch vision extraction over CAC sieve report images.
 *
 * Usage:
 *   node scripts/p12/vision-batch.mjs [--limit N] [--concurrency N] [--years 111,112]
 *                                     [--out DIR] [--force] [--dry-run]
 *
 * Property of this run:
 *  - resumable: existing per-image JSON is skipped unless --force
 *  - model fallback + exponential backoff on 429/5xx
 *  - verifies input SHA-256 against the .meta.json captured at download
 *  - never writes to the database; output is research evidence only
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";
import { VISION_PROMPT, MODEL_FALLBACKS } from "./vision-prompt.mjs";

dotenv.config({ path: ".env.local" });
dotenv.config();

const argv = process.argv.slice(2);
const take = (flag) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv.splice(i, 2)[1] : undefined;
};
const has = (flag) => argv.includes(flag);

const limit = Number(take("--limit") ?? 0);
const concurrency = Number(take("--concurrency") ?? 4);
const years = (take("--years") ?? "111,112,113,114").split(",").map((s) => s.trim());
const outDir = take("--out") ?? "data/research/p12-vision/raw";
const force = has("--force");
const dryRun = has("--dry-run");

fs.mkdirSync(outDir, { recursive: true });
const manifestPath = path.join(outDir, "..", "manifest.jsonl");

const images = [];
for (const year of years) {
  const dir = path.join("data/raw/official", year, "apply-sieve", "report");
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).sort()) {
    if (!f.endsWith(".png")) continue;
    images.push({ year, file: path.join(dir, f), stem: f.replace(/\.png$/i, "") });
  }
}

let todo = force
  ? images
  : images.filter((it) => !fs.existsSync(path.join(outDir, `${it.stem}.vision.json`)));
if (limit > 0) todo = todo.slice(0, limit);

console.log(
  `images=${images.length} pending=${todo.length} concurrency=${concurrency} years=${years.join(",")}`,
);

if (dryRun) process.exit(0);

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY ?? "" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function metaSha(file) {
  try {
    const m = JSON.parse(fs.readFileSync(`${file}.meta.json`, "utf8"));
    return m.sha256 ?? null;
  } catch {
    return null;
  }
}

async function extractOne(item) {
  const buf = fs.readFileSync(item.file);
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  const expected = metaSha(item.file);
  const b64 = buf.toString("base64");

  let lastErr = null;
  for (const model of MODEL_FALLBACKS) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const t0 = Date.now();
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [
            { inlineData: { mimeType: "image/png", data: b64 } },
            { text: VISION_PROMPT },
          ],
          config: { responseMimeType: "application/json", temperature: 0 },
        });
        const text = res.text ?? "";
        let parsed = null;
        try {
          parsed = JSON.parse(text);
        } catch {
          const m = text.match(/\{[\s\S]*\}/);
          if (m) parsed = JSON.parse(m[0]);
        }
        if (!parsed || !Array.isArray(parsed.rows)) throw new Error("no rows in response");

        const out = {
          meta: {
            image: item.file,
            stem: item.stem,
            academicYear: Number(item.year),
            schoolCode: item.stem.split("_")[1] ?? null,
            sha256,
            metaSha256: expected,
            sha256MatchesMeta: expected ? expected === sha256 : null,
            model,
            elapsedMs: Date.now() - t0,
            extractedAt: new Date().toISOString(),
            usage: res.usageMetadata ?? {},
            research_only: true,
            verified: false,
            verificationLevel: "machine_candidate",
          },
          data: parsed,
        };
        fs.writeFileSync(
          path.join(outDir, `${item.stem}.vision.json`),
          JSON.stringify(out, null, 2) + "\n",
        );
        fs.appendFileSync(
          manifestPath,
          JSON.stringify({
            stem: item.stem,
            year: Number(item.year),
            model,
            rows: parsed.rows.length,
            elapsedMs: out.meta.elapsedMs,
            sha256MatchesMeta: out.meta.sha256MatchesMeta,
            at: out.meta.extractedAt,
          }) + "\n",
        );
        return { ok: true, stem: item.stem, rows: parsed.rows.length, model };
      } catch (err) {
        lastErr = err;
        const msg = String(err?.message ?? err);
        const status = err?.status ?? 0;
        const retryable = status === 429 || status >= 500 || /UNAVAILABLE|high demand|timeout/i.test(msg);
        if (!retryable) {
          // fatal for this model, try next model immediately
          break;
        }
        await sleep(2000 * 2 ** attempt);
      }
    }
  }
  return { ok: false, stem: item.stem, error: String(lastErr?.message ?? lastErr).slice(0, 200) };
}

let index = 0;
let done = 0;
let failed = 0;
const failures = [];

async function worker(id) {
  while (true) {
    const i = index++;
    if (i >= todo.length) return;
    const item = todo[i];
    const r = await extractOne(item);
    done += 1;
    if (!r.ok) {
      failed += 1;
      failures.push(r);
      console.log(`[w${id}] FAIL ${r.stem}: ${r.error}`);
    } else if (done % 8 === 0 || todo.length <= 12) {
      console.log(`[w${id}] ok ${r.stem} rows=${r.rows} model=${r.model} (${done}/${todo.length})`);
    }
  }
}

const t0 = Date.now();
await Promise.all(Array.from({ length: Math.min(concurrency, todo.length || 1) }, (_, i) => worker(i)));
const elapsed = Math.round((Date.now() - t0) / 1000);
console.log(`DONE ok=${done - failed} failed=${failed} elapsed_s=${elapsed}`);
if (failures.length) {
  console.log("FAILURES", JSON.stringify(failures.slice(0, 10)));
  process.exitCode = 1;
}
