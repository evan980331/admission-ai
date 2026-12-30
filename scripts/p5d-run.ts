/**
 * P5-D experiment driver (research_only, 001.png only).
 *
 * Fixed 22-case subset (from existing GT + P5-C attribution; no new answers):
 * strips are cropped per case, preprocessed with PIL variants A-E, OCRed with
 * the inbox WinRT engine, and scored with identical rules.
 * Reference: pilot full-image OCR mapped into the same case regions.
 *
 * Usage: npx tsx scripts/p5d-run.ts
 * Products (untracked, originals untouched):
 *   data/research/p5d/<case>-<variant>.png + .ocr.json
 *   tests/fixtures/sieve/p5d-results.json
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..");
const IMG = path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", "114_001.png");
const GT = JSON.parse(fs.readFileSync(path.join(ROOT, "tests", "fixtures", "sieve", "groundtruth-114-001.json"), "utf8")) as {
  rows: { code: string; gender?: string; name?: string; quota?: string; s1?: string; eq?: string; check?: string[]; exclude: string[] }[];
};
const ATTR = JSON.parse(fs.readFileSync(path.join(ROOT, "tests", "fixtures", "sieve", "p5c-attribution.json"), "utf8")) as {
  records: { code: string; field: string; verifiable: boolean; bandY: [number, number] | null }[];
};
const PILOT = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", "114_001.ocr.json"), "utf8"),
) as { words: { text: string; x: number; y: number; w: number; h: number }[] }[];

const OUTDIR = path.join(ROOT, "data", "research", "p5d");
fs.mkdirSync(OUTDIR, { recursive: true });
const OCR_EXE = "C:\\Users\\User\\AppData\\Local\\Temp\\opencode\\p5d-ocr-winrt.exe";

interface CaseDef {
  id: string;
  code: string;
  kind: "name" | "gender" | "quota" | "s1" | "eq" | "dash";
  expected: string;
  zone: [number, number] | null; // x-zone in ORIGINAL pixels; null = full strip
}

const Z = { gender: [80, 165] as [number, number], name: [140, 345] as [number, number], quota: [520, 620] as [number, number] };
const rowOf = (code: string) => GT.rows.find((r) => r.code === code)!;
const cases: CaseDef[] = [];
const add = (code: string, kind: CaseDef["kind"], expected: string) =>
  cases.push({ id: `${code}.${kind}`, code, kind, expected, zone: kind === "gender" ? Z.gender : kind === "name" ? Z.name : kind === "quota" ? Z.quota : null });

for (const c of ["001012", "001022", "001052", "001592", "001412", "001032", "001042", "001242"]) add(c, "name", rowOf(c).name!);
add("001012", "gender", "無");
add("001042", "gender", "無");
for (const c of ["001012", "001592", "001242"]) add(c, "quota", rowOf(c).quota!);
for (const c of ["001012", "001022", "001592", "001242"]) add(c, "s1", rowOf(c).s1!);
add("001012", "eq", "*");
add("001022", "eq", "*");
const dashIdx: [string, number][] = [["001012", 5], ["001022", 5], ["001242", 3]];
for (const [c, i] of dashIdx) {
  const v = rowOf(c).check![i];
  if (v !== "--") throw new Error(`dash case assumption broken: ${c}.check[${i}]=${v}`);
  cases.push({ id: `${c}.dash${i}`, code: c, kind: "dash", expected: "--", zone: null });
}
if (cases.length !== 22) throw new Error(`subset size changed: ${cases.length}`);

const bandYOf = (code: string): [number, number] => ATTR.records.find((x) => x.code === code && x.verifiable)!.bandY!;

interface OcrWord { text: string; x: number; y: number; w: number; h: number }
interface OcrOut { meta: { elapsed_ms: number; input_sha256: string }; lines: { text: string; words: OcrWord[] }[] }

const SCALE: Record<string, number> = { A: 1, B: 2, C: 1, D: 1, E: 2 };

const prep = (name: string, variant: string, extra: string[]) => {
  execFileSync("python", ["scripts/p5d-preprocess.py", "--in", IMG, "--outdir", OUTDIR, "--name", name, "--variant", variant, ...extra],
    { cwd: ROOT, stdio: "pipe" });
};
const runOcr = (png: string, json: string): OcrOut => {
  execFileSync(OCR_EXE, [png, json], { stdio: "pipe" });
  return JSON.parse(fs.readFileSync(json, "utf8")) as OcrOut;
};
const zoneText = (o: OcrOut, zone: [number, number] | null, scale: number): string => {
  const words = o.lines.flatMap((l) => l.words);
  const kept = zone
    ? words.filter((w) => { const cx = (w.x + w.w / 2) / scale; return cx >= zone[0] && cx < zone[1]; })
    : words;
  return kept.sort((a, b) => a.x - b.x || a.y - b.y).map((w) => w.text).join("").replace(/[\s　]/g, "");
};
const pilotText = (y0: number, y1: number, zone: [number, number] | null): string => {
  const ws = PILOT.flatMap((l) => l.words).filter((w) => w.y + w.h / 2 >= y0 && w.y + w.h / 2 < y1);
  const kept = zone ? ws.filter((w) => { const cx = w.x + w.w / 2; return cx >= zone[0] && cx < zone[1]; }) : ws;
  return kept.sort((a, b) => a.x - b.x || a.y - b.y).map((w) => w.text).join("").replace(/[\s　]/g, "");
};

const lev = (a: string, b: string): number => {
  const A = [...a], B = [...b];
  const dp = Array.from({ length: A.length + 1 }, (_, i) => [i, ...new Array(B.length).fill(0)]);
  for (let j = 0; j <= B.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= A.length; i++)
    for (let j = 1; j <= B.length; j++)
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (A[i - 1] === B[j - 1] ? 0 : 1));
  return dp[A.length]![B.length]!;
};

const variants = ["A", "B", "C", "D"] as const;
const perCase: Record<string, { expected: string; kind: string; pilot: { text: string; hit: boolean }; runs: Record<string, { text: string; hit: boolean; ms: number; sha: string }> }> = {};

for (const c of cases) {
  const [by0, by1] = bandYOf(c.code);
  const y0 = Math.max(0, by0 - 15), y1 = by1 + 15;
  const entry = { expected: c.expected, kind: c.kind, pilot: { text: "", hit: false }, runs: {} as Record<string, { text: string; hit: boolean; ms: number; sha: string }> };
  const pt = pilotText(y0, y1, c.zone);
  entry.pilot = { text: pt, hit: pt.includes(c.expected) };
  for (const v of variants) {
    const name = `${c.id}-${v}`;
    prep(name, v, ["--stripy", `${y0},${y1}`]);
    const o = runOcr(path.join(OUTDIR, name + ".png"), path.join(OUTDIR, name + ".ocr.json"));
    const t = zoneText(o, c.zone, SCALE[v]!);
    entry.runs[v] = { text: t, hit: t.includes(c.expected), ms: o.meta.elapsed_ms, sha: o.meta.input_sha256 };
  }
  if (c.zone) {
    const [zx0, zx1] = c.zone;
    const name = `${c.id}-E`;
    prep(name, "E", ["--crop", `${zx0},${y0},${zx1 - zx0},${y1 - y0}`]);
    const o = runOcr(path.join(OUTDIR, name + ".png"), path.join(OUTDIR, name + ".ocr.json"));
    const t = zoneText(o, null, 1); // E crop IS the zone (2x coords local)
    entry.runs["E"] = { text: t, hit: t.includes(c.expected), ms: o.meta.elapsed_ms, sha: o.meta.input_sha256 };
  }
  perCase[c.id] = entry;
  console.log(`done ${c.id}`);
}

// ---- scoring (identical rules, all variants) ----
const variantKeys = ["PILOT", "A", "B", "C", "D", "E"];
const textOf = (id: string, v: string) => (v === "PILOT" ? perCase[id]!.pilot.text : perCase[id]!.runs[v]?.text ?? "");
const hitOf = (id: string, v: string) => (v === "PILOT" ? perCase[id]!.pilot.hit : perCase[id]!.runs[v]?.hit ?? null);
const summary: Record<string, { n: number; hits: number; missed: number; wrongvalue: number }> = {};
for (const v of variantKeys) {
  let n = 0, hits = 0, missed = 0, wrong = 0;
  for (const c of cases) {
    if (v === "E" && !c.zone) continue;
    n++;
    const t = textOf(c.id, v);
    if (t.includes(c.expected)) hits++;
    else if (t === "") missed++;
    else wrong++;
  }
  summary[v] = { n, hits, missed, wrongvalue: wrong };
}
const nameIds = cases.filter((c) => c.kind === "name").map((c) => c.id);
const cer: Record<string, number> = {};
for (const v of variantKeys) {
  let ed = 0, len = 0;
  for (const id of nameIds) {
    if (v === "E" && !perCase[id]!.runs["E"]) continue;
    const t = textOf(id, v);
    ed += lev(t, perCase[id]!.expected);
    len += [...perCase[id]!.expected].length;
  }
  cer[v] = len ? ed / len : -1;
}
const digitIds = cases.filter((c) => c.kind === "quota").map((c) => c.id);
const digitPrec: Record<string, string> = {};
for (const v of variantKeys) {
  const hs = digitIds.filter((id) => hitOf(id, v)).length;
  digitPrec[v] = `${hs}/${digitIds.length}`;
}
const starIds = cases.filter((c) => c.kind === "eq").map((c) => c.id);
const dashIds = cases.filter((c) => c.kind === "dash").map((c) => c.id);
const starHit: Record<string, string> = {}, dashHit: Record<string, string> = {};
for (const v of variantKeys) {
  starHit[v] = `${starIds.filter((id) => hitOf(id, v)).length}/${starIds.length}`;
  dashHit[v] = `${dashIds.filter((id) => hitOf(id, v)).length}/${dashIds.length}`;
}
// improve / regress vs A (E excluded from head-to-head: fewer cases)
const delta: Record<string, { improve: string[]; regress: string[] }> = {};
for (const v of ["PILOT", "B", "C", "D"]) {
  const improve: string[] = [], regress: string[] = [];
  for (const c of cases) {
    const a = hitOf(c.id, "A"), b = hitOf(c.id, v);
    if (a === b) continue;
    (b && !a ? improve : regress).push(`${c.id} A=${JSON.stringify(textOf(c.id, "A")).slice(0, 24)} ${v}=${JSON.stringify(textOf(c.id, v)).slice(0, 24)}`);
  }
  delta[v] = { improve, regress };
}
const ms: Record<string, number> = {};
for (const v of ["A", "B", "C", "D", "E"]) {
  ms[v] = cases.reduce((s, c) => s + (perCase[c.id]!.runs[v]?.ms ?? 0), 0);
}

const report = {
  research_only: true,
  image: "data/raw/official/114/apply-sieve/report/114_001.png",
  groundtruth: "tests/fixtures/sieve/groundtruth-114-001.json",
  rule: "zone-filtered join includes expected; identical for all variants; no GT patching",
  engines: { ocr: "Windows.Media.Ocr inbox zh-Hant-TW (local rerun)", ref: "pilot WinRT full-image OCR (existing output)", tools: "PIL 10.2.0 + numpy (preinstalled); no new deps; tesseract absent so method F unavailable" },
  subset: cases.map((c) => ({ id: c.id, expected: c.expected, zone: c.zone })),
  summary, cer, digitPrec, starHit, dashHit, delta, msTotal: ms,
  perCase,
};
fs.writeFileSync(path.join(ROOT, "tests", "fixtures", "sieve", "p5d-results.json"), JSON.stringify(report, null, 1) + "\n");
console.log("SUMMARY " + JSON.stringify(summary));
console.log("CER " + JSON.stringify(cer));
console.log("DIGIT " + JSON.stringify(digitPrec) + " STAR " + JSON.stringify(starHit) + " DASH " + JSON.stringify(dashHit));
console.log("MS " + JSON.stringify(ms));
for (const v of Object.keys(delta)) console.log(`DELTA ${v} +${delta[v]!.improve.length} -${delta[v]!.regress.length}`);
