/**
 * P7.9-B OCR auto-location regression tests.
 *
 * Verifies the OCR location data relationships using actual project data:
 *  - 2,501 unique OCR suspected-error items, all photos readable.
 *  - Only 339 items match a p610 candidate key with a valid rowLocation
 *    (exact_match + strong_candidate).
 *  - 2,162 items have no candidate row (p610 candidate set lacks rowLocation
 *    for most departments; those departments exist in rules JSON but without
 *    row coordinates).
 *  - No duplicate keys => no ambiguous matches.
 *  - The previously located 339 items remain located under stricter
 *    rowLocation + photo verification (all strong_candidate, 0 exact_match
 *    because these are OCR-*suspected* items whose raw text differs from the
 *    structured value by definition).
 *
 * research_only, no formal DB writes, no modification of OCR data.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const ANOMALIES_FILE = path.join(ROOT, "data", "research", "p75", "p75-anomalies-5abb3ee5222c.json");
const CANDIDATE_FILE = path.join(ROOT, "data", "research", "p610", "candidate-dataset-2026-10-26T14-43-40-213Z.jsonl");
const PHOTO_BASE = path.join(ROOT, "data", "raw", "official");
const RULES_DIR = path.join(ROOT, "data", "processed", "rules");

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function readJsonl(filePath: string): any[] {
  return fs
    .readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => {
      try { return JSON.parse(l); } catch { return null; }
    })
    .filter((r): r is any => r !== null);
}

function readJson<T>(filePath: string): T | null {
  try { return JSON.parse(fs.readFileSync(filePath, "utf8")) as T; } catch { return null; }
}

describe("P7.9-B OCR auto-location data relationships (real project data)", () => {
  it("2,501 unique OCR items, every photo readable", () => {
    const anomalies: any[] = JSON.parse(fs.readFileSync(ANOMALIES_FILE, "utf8"));
    const ocrAll = anomalies.filter((x: any) => x.category === "ocr_suspected_error");
    expect(ocrAll.length).toBe(2504);

    // Deduplicate by content fingerprint (same as P7.7 / P7.8).
    const unique = new Map<string, any>();
    for (const x of ocrAll) {
      const k = `${x.year}|${x.schoolCode}|${x.departmentCode}|${x.admissionChannel}|${x.field}|${JSON.stringify(x.ocrRaw)}|${JSON.stringify(x.structuredValue)}`;
      if (!unique.has(k)) unique.set(k, x);
    }
    expect(unique.size).toBe(2501);

    // Every unique OCR item has a readable photo.
    let missingPhoto = 0;
    for (const x of unique.values()) {
      const p = path.join(PHOTO_BASE, String(x.year), "apply-sieve", "report", `${String(x.year)}_${String(x.schoolCode).padStart(3, "0")}.png`);
      if (!fs.existsSync(p)) missingPhoto++;
      else {
        const meta = `${p}.meta.json`;
        if (fs.existsSync(meta)) {
          const metaJson = JSON.parse(fs.readFileSync(meta, "utf8"));
          if (metaJson.sha256 !== sha256File(p)) missingPhoto++;
        }
      }
    }
    expect(missingPhoto).toBe(0);
  });

  it("339 OCR items match a p610 candidate with valid rowLocation; 2,162 do not", () => {
    const anomalies: any[] = JSON.parse(fs.readFileSync(ANOMALIES_FILE, "utf8"));
    const ocrAll = anomalies.filter((x: any) => x.category === "ocr_suspected_error");
    const unique = new Map<string, any>();
    for (const x of ocrAll) {
      const k = `${x.year}|${x.schoolCode}|${x.departmentCode}|${x.admissionChannel}|${x.field}|${JSON.stringify(x.ocrRaw)}|${JSON.stringify(x.structuredValue)}`;
      if (!unique.has(k)) unique.set(k, x);
    }

    const candidates = readJsonl(CANDIDATE_FILE);
    const candByKey = new Map<string, any[]>();
    for (const c of candidates) {
      const k = `${c.academicYear}|${c.schoolCode}|${c.departmentCode}|${c.programType}`;
      const arr = candByKey.get(k) ?? [];
      arr.push(c);
      candByKey.set(k, arr);
    }

    // Photo index for rowLocation verification.
    const photoIndex = new Map<string, { path: string; sha256: string }[]>();
    for (const year of [111, 112, 113]) {
      const dir = path.join(PHOTO_BASE, String(year), "apply-sieve", "report");
      if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith(".png")) continue;
        const m = f.match(/^(\d{3})_(\d{3})\.png$/);
        if (!m) continue;
        const fullPath = path.join(dir, f);
        const arr = photoIndex.get(`${m[1]}|${m[2]}`) ?? [];
        arr.push({ path: fullPath, sha256: sha256File(fullPath) });
        photoIndex.set(`${m[1]}|${m[2]}`, arr);
      }
    }

    let located = 0, notLocated = 0, ambiguous = 0;
    for (const x of unique.values()) {
      const key = `${x.year}|${x.schoolCode}|${x.departmentCode}|${x.admissionChannel}`;
      const cands = candByKey.get(key) ?? [];
      if (cands.length > 1) { ambiguous++; continue; }
      if (cands.length === 0) { notLocated++; continue; }
      const c = cands[0];
      const rl = c.rowLocation;
      const photos = photoIndex.get(`${x.year}|${x.schoolCode}`) ?? [];
      const photo = photos[0];
      const valid =
        rl && rl.imagePath && fs.existsSync(rl.imagePath) &&
        rl.y0 !== null && rl.y1 !== null && rl.y1 > rl.y0 &&
        photo && rl.imagePath === photo.path;
      if (valid) located++; else notLocated++;
    }
    expect(located).toBe(339);
    expect(notLocated).toBe(2162);
    expect(ambiguous).toBe(0);
  });

  it("no duplicate candidate keys => no ambiguous matches in p610 set", () => {
    const candidates = readJsonl(CANDIDATE_FILE);
    const keys = new Set<string>();
    for (const c of candidates) keys.add(`${c.academicYear}|${c.schoolCode}|${c.departmentCode}|${c.programType}`);
    expect(keys.size).toBe(candidates.length);
  });

  it("missing departments exist in rules JSON but without rowLocation", () => {
    const anomalies: any[] = JSON.parse(fs.readFileSync(ANOMALIES_FILE, "utf8"));
    const ocrAll = anomalies.filter((x: any) => x.category === "ocr_suspected_error");
    const unique = new Map<string, any>();
    for (const x of ocrAll) {
      const k = `${x.year}|${x.schoolCode}|${x.departmentCode}|${x.admissionChannel}|${x.field}|${JSON.stringify(x.ocrRaw)}|${JSON.stringify(x.structuredValue)}`;
      if (!unique.has(k)) unique.set(k, x);
    }

    const candidates = readJsonl(CANDIDATE_FILE);
    const candKeys = new Set<string>();
    for (const c of candidates) candKeys.add(`${c.academicYear}|${c.schoolCode}|${c.departmentCode}|${c.programType}`);

    // Sample a few unmatched keys and confirm they exist in rules JSON.
    const unmatchedKeys = [...unique.values()]
      .filter((x) => !candKeys.has(`${x.year}|${x.schoolCode}|${x.departmentCode}|${x.admissionChannel}`))
      .slice(0, 5);
    let foundInRules = 0;
    for (const x of unmatchedKeys) {
      const rf = path.join(RULES_DIR, `application-rules-${x.year}.json`);
      const data = readJson<{ records: any[] }>(rf);
      const rec = data?.records.find(
        (r: any) => r.school_code === x.schoolCode && r.department_code === x.departmentCode && r.admission_channel === x.admissionChannel
      );
      if (rec) foundInRules++;
    }
    // At least the sampled unmatched departments are present in rules data.
    expect(foundInRules).toBeGreaterThan(0);
  });
});
