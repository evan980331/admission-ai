/** P5-D rescore (research_only): recompute the PILOT reference with the band-core
 *  y-window (no ±15 neighbour bleed) and rewrite summary/cer/delta in
 *  p5d-results.json. Strip OCR outputs are reused; no re-OCR. */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..");
const ATTR = JSON.parse(fs.readFileSync(path.join(ROOT, "tests", "fixtures", "sieve", "p5c-attribution.json"), "utf8")) as {
  records: { code: string; field: string; verifiable: boolean; bandY: [number, number] | null }[];
};
const PILOT = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", "114_001.ocr.json"), "utf8"),
) as { words: { text: string; x: number; y: number; w: number; h: number }[] }[];
const RES_PATH = path.join(ROOT, "tests", "fixtures", "sieve", "p5d-results.json");
const report = JSON.parse(fs.readFileSync(RES_PATH, "utf8")) as any;

const bandYOf = (code: string): [number, number] => ATTR.records.find((x) => x.code === code && x.verifiable)!.bandY!;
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

for (const s of report.subset as { id: string }[]) {
  const code = s.id.split(".")[0]!;
  const [by0, by1] = bandYOf(code);
  const zone = (report.perCase[s.id] as any).zone as [number, number] | null
    ?? (report.subset as any[]).find((x) => x.id === s.id)!.zone;
  const t = pilotText(by0, by1, zone);
  report.perCase[s.id].pilot = { text: t, hit: t.includes(report.perCase[s.id].expected) };
}

const ids = Object.keys(report.perCase);
const textOf = (id: string, v: string) => (v === "PILOT" ? report.perCase[id].pilot.text : report.perCase[id].runs[v]?.text ?? "");
const hitOf = (id: string, v: string) => (v === "PILOT" ? report.perCase[id].pilot.hit : report.perCase[id].runs[v]?.hit ?? null);
for (const v of ["PILOT", "A", "B", "C", "D", "E"]) {
  let n = 0, hits = 0, missed = 0, wrong = 0;
  for (const id of ids) {
    if (v === "E" && !report.perCase[id].runs["E"]) continue;
    n++;
    const t = textOf(id, v);
    if (t.includes(report.perCase[id].expected)) hits++;
    else if (t === "") missed++;
    else wrong++;
  }
  report.summary[v] = { n, hits, missed, wrongvalue: wrong };
}
const nameIds = ids.filter((id) => report.perCase[id].kind === "name");
for (const v of ["PILOT", "A", "B", "C", "D", "E"]) {
  let ed = 0, len = 0;
  for (const id of nameIds) {
    if (v === "E" && !report.perCase[id].runs["E"]) continue;
    ed += lev(textOf(id, v), report.perCase[id].expected);
    len += [...report.perCase[id].expected].length;
  }
  report.cer[v] = len ? ed / len : -1;
}
report.delta = {};
for (const v of ["PILOT", "B", "C", "D"]) {
  const improve: string[] = [], regress: string[] = [];
  for (const id of ids) {
    const a = hitOf(id, "A"), b = hitOf(id, v);
    if (a === b) continue;
    (b && !a ? improve : regress).push(`${id} A=${JSON.stringify(textOf(id, "A")).slice(0, 30)} ${v}=${JSON.stringify(textOf(id, v)).slice(0, 30)}`);
  }
  report.delta[v] = { improve, regress };
}
report.rule += "; PILOT mapped with band-core window (no neighbour bleed); A-vs-PILOT geometry differs (strip vs full-image) so that pair is NOT directly comparable";
fs.writeFileSync(RES_PATH, JSON.stringify(report, null, 1) + "\n");
console.log("SUMMARY " + JSON.stringify(report.summary));
console.log("CER " + JSON.stringify(report.cer));
for (const v of Object.keys(report.delta)) {
  console.log(`DELTA ${v} +${report.delta[v].improve.length} -${report.delta[v].regress.length}`);
  for (const s of report.delta[v].improve) console.log("  + " + s);
  for (const s of report.delta[v].regress) console.log("  - " + s);
}
