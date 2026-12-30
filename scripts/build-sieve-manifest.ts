/**
 * Sieve report manifest builder (research-only, read-only on sources).
 * Builds data/research/acquisition/reports.json: one row per department with
 * report linkage. Rules: codes kept as strings (leading zeros); names flagged
 * by origin (gt-human / ocr-derived / unresolved null); cross-year never merged
 * (114 only here); OCR absence never means the dept doesn't exist.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const RPT = path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report");
const OUT = path.join(ROOT, "data", "research", "acquisition");

interface DeptRow {
  year: string; school: string; code: string; name: string | null; nameOrigin: string;
  report: string; reportUrl: string | null; image: string | null; imageSha: string | null;
  capture: string | null; ocr: string | null; ocrEngine: string | null; ocrAt: string | null;
  coverage: string; coords: string; provenance: string; review: string; reviewStatus: string;
}

const read = (p: string) => JSON.parse(fs.readFileSync(p, "utf8"));

export function buildManifest(): { rows: DeptRow[]; reports: Record<string, unknown> } {
  const rows: DeptRow[] = [];
  const reports: Record<string, unknown> = {};
  for (const n of ["001", "002", "008"]) {
    const mani = read(path.join(RPT, `114_${n}.manifest.json`));
    const meta = read(path.join(RPT, `114_${n}.png.meta.json`));
    void meta;
    // A-output codes+names from research p5g
    const aDir = path.join(ROOT, "data", "research", "p5g", `a-${n}`);
    const aMap: Record<string, string> = {};
    const aTables: number[] = [];
    if (fs.existsSync(aDir)) {
      for (let t = 0; ; t++) {
        const f = path.join(aDir, `a-table${t}.json`);
        if (!fs.existsSync(f)) break;
        aTables.push(t);
        const j = read(f);
        for (const r of j.data) {
          if (typeof r[0] === "string" && /^\d{6}$/.test(r[0]) && !(r[0] in aMap)) {
            aMap[r[0]] = typeof r[2] === "string" ? r[2].replace(/\n/g, "") : "";
          }
        }
      }
    }
    // GT names for 001 (human-transcribed, flagged)
    const gtNames: Record<string, string> = {};
    if (n === "001") {
      const gt = read(path.join(ROOT, "tests", "fixtures", "sieve", "groundtruth-114-001.json"));
      for (const r of gt.rows) {
        if (r.code !== "?") gtNames[r.code] = r.name ?? "";
      }
    }
    // candidates for 002/008 (codes only)
    let candCodes: string[] = [];
    const cf = path.join(RPT, `114_${n}.candidates.json`);
    if (fs.existsSync(cf)) candCodes = [...new Set((read(cf).rows as { department_code: string }[]).map((r) => r.department_code))] as string[];
    const union = [...new Set([...Object.keys(aMap), ...Object.keys(gtNames), ...candCodes])].sort();
    const ocrFile = path.join(RPT, `114_${n}.ocr.json`);
    reports[n] = {
      year: "114", report: n, school: n,
      reportUrl: mani.source_page_url ?? null,
      image: mani.local_path ?? null, imageSha: mani.sha256 ?? null,
      capture: mani.capture_method ?? null, originVerified: mani.origin_verified ?? false,
      ocr: fs.existsSync(ocrFile) ? ocrFile.replace(ROOT + path.sep, "").replace(/\\/g, "/") : null,
      ocrEngine: "WinRT-pilot",
      deptCount: union.length, aTables,
      review: n === "008" ? "review-ui-v1" : "not-connected",
    };
    for (const code of union) {
      const inA = code in aMap;
      const gtName = gtNames[code];
      rows.push({
        year: "114", school: n, code,
        name: gtName ?? (inA ? aMap[code]! : null),
        nameOrigin: gtName !== undefined ? "gt-human-transcribed" : inA ? "ocr-derived-unconfirmed" : "unresolved",
        report: n,
        reportUrl: mani.source_page_url ?? null,
        image: mani.local_path ?? null,
        imageSha: mani.sha256 ?? null,
        capture: mani.capture_method ?? null,
        ocr: fs.existsSync(ocrFile) ? `data/raw/official/114/apply-sieve/report/114_${n}.ocr.json` : null,
        ocrEngine: fs.existsSync(ocrFile) ? "WinRT-pilot" : null,
        ocrAt: null,
        coverage: inA ? "ocr-anchored" : "uncovered",
        coords: "none",
        provenance: `manifest+capture_method=${mani.capture_method ?? "?"};origin_verified=${mani.origin_verified ?? false}`,
        review: n === "008" ? "review-ui-v1" : "not-connected",
        reviewStatus: "pending",
      });
    }
  }
  return { rows, reports };
}

export function main(): void {
  fs.mkdirSync(OUT, { recursive: true });
  const m = buildManifest();
  fs.writeFileSync(path.join(OUT, "reports.json"), JSON.stringify({ research_only: true, ...m }, null, 2));
  // eslint-disable-next-line no-console
  console.log(`reports=${Object.keys(m.reports).length} dept-rows=${m.rows.length}`);
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/build-sieve-manifest.ts") ?? false;
if (isMain) main();
