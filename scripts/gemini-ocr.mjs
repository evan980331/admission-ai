#!/usr/bin/env node
/**
 * P5-N1 Gemini API OCR test tool (research only, single image).
 * Usage: node scripts/gemini-ocr.mjs "<local PNG path>" [--out <dir>] [--model <name>]
 * Reads GEMINI_API_KEY from .env.local (never logged, never stored in output).
 * All outputs default to status machine_candidate + manually_verified:false.
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";

dotenv.config({ path: ".env.local" });
dotenv.config();

// ---------- pure helpers (imported by unit tests) ----------
export function resolveConfig(env = process.env, argv = process.argv.slice(2)) {
  const args = [...argv];
  const take = (flag) => {
    const i = args.indexOf(flag);
    if (i >= 0 && i + 1 < args.length) return args.splice(i, 2)[1];
    return undefined;
  };
  const image = args.find((a) => !a.startsWith("--"));
  return {
    image,
    outDir: take("--out") ?? env.GEMINI_OUT_DIR ?? "data/research/gemini-ocr",
    model: take("--model") ?? env.GEMINI_MODEL ?? "gemini-2.0-flash",
    apiKey: env.GEMINI_API_KEY ?? "",
    maxRetries: Number(env.GEMINI_MAX_RETRIES ?? 3),
    baseDelayMs: Number(env.GEMINI_BASE_DELAY_MS ?? 2000),
    maxOutputTokens: Number(env.GEMINI_MAX_OUTPUT_TOKENS ?? 65536),
  };
}

export function isRetryableStatus(status) {
  return [429, 500, 502, 503, 504].includes(status);
}

export function isRetryableError(err) {
  const status = err?.status ?? err?.response?.status ?? err?.code;
  if (typeof status === "number") return isRetryableStatus(status);
  const msg = String(err?.message ?? "");
  if (/timeout|timed out|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up/i.test(msg)) return true;
  return false;
}

export function isFatalError(err) {
  const status = err?.status ?? err?.response?.status ?? err?.code;
  if ([400, 401, 403, 404].includes(status)) return true;
  if (/API_KEY_INVALID|API key|not found|invalid argument|permission/i.test(String(err?.message ?? ""))) return true;
  return false;
}

/** Exponential backoff with jitter. Slot index 0-based. Structure allows a future per-minute budget. */
export function backoffMs(attempt, baseDelayMs, retryAfterMs = 0) {
  if (retryAfterMs > 0) return retryAfterMs;
  const exp = baseDelayMs * 2 ** attempt;
  return Math.round(exp / 2 + Math.random() * (exp / 2));
}

export function parseRetryAfterMs(err) {
  const h = err?.response?.headers;
  const get = typeof h?.get === "function" ? h.get("retry-after") ?? h.get("Retry-After") : h?.["retry-after"];
  const s = Number(get);
  if (Number.isFinite(s) && s > 0) return Math.round(s * 1000);
  const m = /retry[_\s-]?after["'\s:]+(\d+)/i.exec(String(err?.message ?? ""));
  if (m) return Number(m[1]) * 1000;
  return 0;
}

/** Remove secrets/headers from anything logged or stored. */
export function sanitize(value) {
  const s = typeof value === "string" ? value : JSON.stringify(value ?? "");
  return s.replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED_KEY]")
    .replace(/["']?(x-goog-api-key|authorization)["']?\s*[:=]\s*\S+/gi, "$1: [REDACTED]");
}

export function buildPrompt() {
  return [
    "你是招生報表轉錄員。依照圖片原文逐格重建表格為 JSON，不得推測招生規則。",
    "規則：",
    "1. `--`、`*`、`無`、`0`、空字串、null 六者嚴格區分；空白不得轉`--`，`--`不得轉空值。",
    "2. 不確定的格填 null，並列入 uncertain_fields（含原因）；不得猜校系名、名額、檢定。",
    "3. 不得刪除無法辨識的列，不得排序校系，不得把未看見的區域說成已辨識。",
    "4. 依實際表頭保留所有欄位；有多餘欄位放入 other_fields，不得硬塞 screening_first/last。",
    "5. 若輸出空間不足，truncated=true 並保留已完成列；機器輸出永遠不是人工確認資料。",
    "只輸出 JSON，不加解說文字。",
  ].join("\n");
}

export function responseSchema() {
  const strOrNull = { anyOf: [{ type: "string" }, { type: "null" }] };
  return {
    type: "object",
    required: ["image_coverage", "truncated", "rows"],
    properties: {
      image_coverage: { type: "string" },
      truncated: { type: "boolean" },
      rows: {
        type: "array",
        items: {
          type: "object",
          required: ["code", "name", "gender", "quota", "screening_first", "screening_last", "other_fields", "uncertain_fields"],
          properties: {
            code: strOrNull, name: strOrNull, gender: strOrNull, quota: strOrNull,
            screening_first: strOrNull, screening_last: strOrNull,
            other_fields: { type: "object" },
            uncertain_fields: {
              type: "array",
              items: {
                type: "object",
                required: ["field", "reason"],
                properties: { field: { type: "string" }, reason: { type: "string" } },
              },
            },
          },
        },
      },
    },
  };
}

/** Structural validation. Returns {ok, errors[]}. Never throws on bad input. */
export function validateOutput(obj) {
  const errors = [];
  if (typeof obj !== "object" || obj === null) return { ok: false, errors: ["root-not-object"] };
  if (typeof obj.image_coverage !== "string") errors.push("image_coverage-missing");
  if (typeof obj.truncated !== "boolean") errors.push("truncated-missing");
  if (!Array.isArray(obj.rows)) errors.push("rows-missing");
  else obj.rows.forEach((r, i) => {
    for (const k of ["code", "name", "gender", "quota", "screening_first", "screening_last", "other_fields", "uncertain_fields"]) {
      if (!(k in Object(r))) errors.push(`rows[${i}].${k}-missing`);
    }
    if (r && !Array.isArray(r.uncertain_fields)) errors.push(`rows[${i}].uncertain_fields-not-array`);
    if (r && typeof r.other_fields !== "object") errors.push(`rows[${i}].other_fields-not-object`);
  });
  return { ok: errors.length === 0, errors };
}

export function outputPathFor(imagePath, outDir) {
  const base = path.basename(imagePath, path.extname(imagePath));
  return path.join(outDir, `${base}.gemini.json`);
}

/** Returns error string when output must not be written, else null. */
export function fileGuard(outPath) {
  if (fs.existsSync(outPath)) return `output exists, refusing to overwrite: ${outPath}`;
  return null;
}

/** Build the stored record. Status is always machine_candidate + unverified. */
export function buildRecord(parsed, meta) {
  const usage = meta.usage ?? null;
  return {
    research_only: true,
    status: "machine_candidate",
    manually_verified: false,
    image: meta.image,
    image_bytes: meta.bytes,
    model: meta.model,
    started_at: meta.startedAt,
    finished_at: meta.finishedAt,
    elapsed_ms: meta.elapsedMs,
    attempts: meta.attempts,
    usage: usage ? {
      prompt_token_count: usage.promptTokenCount ?? null,
      candidates_token_count: usage.candidatesTokenCount ?? null,
      total_token_count: usage.totalTokenCount ?? null,
      thoughts_token_count: usage.thoughtsTokenCount ?? null,
    } : null,
    finish_reason: meta.finishReason ?? null,
    row_count: parsed.rows.length,
    truncated: parsed.truncated,
    result: parsed,
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callOnce(ai, model, imageB64, mime, maxOutputTokens) {
  return ai.models.generateContent({
    model,
    contents: [
      { text: buildPrompt() },
      { inlineData: { mimeType: mime, data: imageB64 } },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: responseSchema(),
      maxOutputTokens,
    },
  });
}

function extractText(resp) {
  if (typeof resp?.text === "string") return resp.text;
  const parts = resp?.candidates?.[0]?.content?.parts ?? [];
  return parts.map((p) => p.text ?? "").join("");
}

// ---------- CLI ----------
async function main() {
  const cfg = resolveConfig();
  if (!cfg.image || cfg.image === "--help" || cfg.image === "-h") {
    console.log('Usage: node scripts/gemini-ocr.mjs "<local PNG path>" [--out <dir>] [--model <name>]');
    process.exit(cfg.image ? 0 : 2);
  }
  if (!fs.existsSync(cfg.image)) {
    console.error(`image not found: ${cfg.image}`);
    process.exit(2);
  }
  const ext = path.extname(cfg.image).toLowerCase();
  if (![".png", ".jpg", ".jpeg", ".webp"].includes(ext)) {
    console.error(`unsupported image format: ${ext}`);
    process.exit(2);
  }
  if (!cfg.apiKey) {
    console.error("missing GEMINI_API_KEY in .env.local (value never shown)");
    process.exit(2);
  }
  if (!Number.isFinite(cfg.maxRetries) || cfg.maxRetries < 0 || cfg.maxRetries > 10) {
    console.error("GEMINI_MAX_RETRIES must be 0..10");
    process.exit(2);
  }
  fs.mkdirSync(cfg.outDir, { recursive: true });
  const outPath = outputPathFor(cfg.image, cfg.outDir);
  const guardErr = fileGuard(outPath);
  if (guardErr) {
    console.error(guardErr);
    process.exit(2);
  }
  const bytes = fs.statSync(cfg.image).size;
  const imageB64 = fs.readFileSync(cfg.image).toString("base64");
  const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
  const ai = new GoogleGenAI({ apiKey: cfg.apiKey });
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  let resp = null;
  let attempts = 0;
  for (;;) {
    try {
      resp = await callOnce(ai, cfg.model, imageB64, mime, cfg.maxOutputTokens);
      break;
    } catch (err) {
      attempts += 1;
      if (isFatalError(err) || !isRetryableError(err) || attempts > cfg.maxRetries) {
        const diag = {
          research_only: true, status: "error", image: path.basename(cfg.image),
          model: cfg.model, attempts, error_type: err?.constructor?.name ?? typeof err,
          error_status: err?.status ?? err?.response?.status ?? null,
          error_message: sanitize(err?.message ?? String(err)).slice(0, 500),
        };
        const diagPath = outPath.replace(/\.json$/, ".error.json");
        fs.writeFileSync(diagPath + ".tmp", JSON.stringify(diag, null, 2));
        fs.renameSync(diagPath + ".tmp", diagPath);
        console.error(`request failed (${diag.error_type}${diag.error_status ? " " + diag.error_status : ""}), retry exhausted or fatal. See ${diagPath}`);
        process.exit(1);
      }
      const wait = backoffMs(attempts - 1, cfg.baseDelayMs, parseRetryAfterMs(err));
      console.error(`transient error, retry ${attempts}/${cfg.maxRetries} in ${wait}ms`);
      await sleep(wait);
    }
  }
  const elapsedMs = Date.now() - t0;
  let parsed;
  try {
    parsed = JSON.parse(extractText(resp));
  } catch (err) {
    console.error(`invalid JSON from model: ${sanitize(err.message).slice(0, 200)}`);
    process.exit(1);
  }
  const v = validateOutput(parsed);
  if (!v.ok) {
    console.error(`schema validation failed: ${v.errors.slice(0, 8).join(", ")}`);
    process.exit(1);
  }
  const usage = resp?.usageMetadata ?? null;
  const record = buildRecord(parsed, {
    image: path.basename(cfg.image),
    bytes,
    model: cfg.model,
    startedAt,
    finishedAt: new Date().toISOString(),
    elapsedMs,
    attempts: attempts + 1,
    usage,
    finishReason: resp?.candidates?.[0]?.finishReason ?? null,
  });
  fs.writeFileSync(outPath + ".tmp", JSON.stringify(record, null, 2));
  fs.renameSync(outPath + ".tmp", outPath);
  console.log(`saved ${outPath} rows=${record.row_count} truncated=${record.truncated} elapsed=${elapsedMs}ms` +
    (record.usage ? ` tokens=${record.usage.total_token_count ?? "n/a"}` : " tokens=n/a"));
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(`fatal: ${sanitize(err?.message ?? err).slice(0, 300)}`);
    process.exit(1);
  });
}
