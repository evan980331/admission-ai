#!/usr/bin/env node
// OCR pipeline for CAC 篩選標準一覽表 PNGs (111-114).
// Method: binarize<128 (text=0, row shading>=191) -> grid detect (h-lines + 25-col template fit)
// -> remove gridlines -> per-column strips 3x upscale -> tesseract.js with per-column lang/whitelist
// -> words assigned to row intervals by y-center; code column (6 digits) anchors data rows.
// Usage: node scripts/ocr-pipeline.mjs --out ocr-out/run1 png/*.png
import { createWorker } from 'tesseract.js';
import { execFileSync } from 'child_process';
import fs from 'fs'; import path from 'path'; import os from 'os';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const OUT = outIdx >= 0 ? args[outIdx + 1] : 'ocr-out/run';
let files = args.filter((a, i) => a !== '--out' && i !== outIdx + 1 && a !== '--dedupe');
if (args.includes('--dedupe')) {  // 273 files -> 256 unique year_school (reruns are byte-identical)
  const seen = new Map();
  for (const f of files) { const { year, school } = parseYearSchool(f); const k = `${year}_${school}`;
    if (!seen.has(k) || fs.statSync(f).size > fs.statSync(seen.get(k)).size) seen.set(k, f); }
  files = [...seen.values()].sort();
  console.log('deduped to', files.length, 'files');
}
fs.mkdirSync(OUT, { recursive: true });
const TESSDATA = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../tessdata');
const PRE = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'preprocess.py');

const PROFILE = col =>
  col === 'code' || col === 'quota' ? { lang: 'eng', wl: '0123456789' } :
  col === 'gender' ? { lang: 'chi_tra', wl: '無男女' } :
  col === 'name' ? { lang: 'chi_tra', wl: '' } :
  col === 'chk_listening' ? { lang: 'eng', wl: 'ABC-' } :
  col.startsWith('chk_') ? { lang: 'chi_tra', wl: '前標均頂底後-' } :
  col.startsWith('mul_') ? { lang: 'eng', wl: '0123456789.-' } :
  col.startsWith('sieve_') ? { lang: 'chi_tra', wl: '國文英文數學社會自然英聽自社AB+()0123456789-' } :
  { lang: 'eng', wl: '*-' }; // tiebreak

// worker pool: dedicated language workers (reinitialize corrupts lang in tesseract.js 5.1.1)
const pool = [];
const POOL_SPEC = ['eng', 'eng', 'chi_tra', 'chi_tra'];
async function initPool() {
  for (const lang of POOL_SPEC)
    pool.push({ busy: false, lang, worker: await createWorker(lang, 1, { langPath: TESSDATA, cacheMethod: 'none', gzip: false }) });
}
async function getWorker(lang) {
  for (;;) {
    const w = pool.find(x => !x.busy && x.lang === lang);
    if (w) { w.busy = true; return w; }
    await new Promise(r => setTimeout(r, 50));
  }
}
async function ocrStrip(img, col) {
  const { lang, wl } = PROFILE(col);
  const w = await getWorker(lang);
  try {
    await w.worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1', tessedit_char_whitelist: wl });
    const { data } = await w.worker.recognize(img, {}, { text: true, blocks: true, tsv: true });
    const words = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const wd of l.words || [])
      words.push({ text: wd.text, conf: Math.round(wd.confidence), bbox: wd.bbox,
                   cx: ((wd.bbox.x0 + wd.bbox.x1) / 2 - 12) / 3, cy: ((wd.bbox.y0 + wd.bbox.y1) / 2 - 12) / 3 });
    return { col, lang, wl, meanConf: data.confidence, text: data.text, tsv: data.tsv, words };
  } finally { w.busy = false; }
}

function parseYearSchool(file) {
  const m = path.basename(file).match(/(11[1-4])_(\d{3})/);
  return m ? { year: +m[1], school: m[2] } : { year: null, school: null };
}

async function processFile(file) {
  const t0 = Date.now();
  const { year, school } = parseYearSchool(file);
  const tag = `${year}_${school}`;
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ocr-'));
  execFileSync('python3', [PRE, file, work], { stdio: 'pipe' });
  const geo = JSON.parse(fs.readFileSync(path.join(work, 'geometry.json'), 'utf8'));
  // OCR all 25 strips, max 4 concurrent
  const strips = {};
  let idx = 0;
  async function runner() {
    while (idx < geo.cols.length) {
      const i = idx++; const col = geo.cols[i];
      strips[col] = await ocrStrip(path.join(work, `col-${String(i).padStart(2, '0')}-${col}.png`), col);
    }
  }
  await Promise.all([runner(), runner(), runner(), runner()]);
  // data rows anchored by 6-digit code words
  const intervalOf = cy => geo.intervals.findIndex(([y0, y1]) => cy > y0 && cy < y1);
  const records = [];
  const seenInterval = new Set();
  for (const w of strips.code.words) {
    const code = w.text.replace(/\D/g, '');
    if (!/^\d{6}$/.test(code)) continue;
    const iv = intervalOf(w.cy);
    if (iv < 0 || seenInterval.has(iv)) continue;
    seenInterval.add(iv);
    const [y0, y1] = geo.intervals[iv];
    const rec = { year, school_code: school, dept_code: code, row_interval: [y0, y1], fields: {} };
    geo.cols.forEach((col, ci) => {
      const ws = strips[col].words.filter(x => x.cy > y0 && x.cy < y1); // keep tesseract reading order
      rec.fields[col] = {
        value: ws.map(x => x.text).join('') || null,
        conf: ws.length ? Math.min(...ws.map(x => x.conf)) : null,
        words: ws.map(x => ({ text: x.text, conf: x.conf, bbox: x.bbox })),
        ink: geo.ink[iv][ci].n, ink_w: geo.ink[iv][ci].w, ink_h: geo.ink[iv][ci].h,
      };
    });
    records.push(rec);
  }
  // recover rows whose code OCR failed: interval with code+name+quota ink, not a header
  geo.intervals.forEach(([y0, y1], iv) => {
    if (seenInterval.has(iv) || y1 - y0 < 18 || y1 - y0 > 50) return;
    const ci = Object.fromEntries(geo.cols.map((c, i) => [c, i]));
    if (geo.ink[iv][ci.code].n < 120 || geo.ink[iv][ci.name].n < 120 || geo.ink[iv][ci.quota].n < 15) return;
    const nameWords = strips.name.words.filter(x => x.cy > y0 && x.cy < y1).map(x => x.text).join('');
    if (nameWords.includes('校系名稱') || nameWords.includes('名稱')) return;
    const codeWords = strips.code.words.filter(x => x.cy > y0 && x.cy < y1);
    const digits = codeWords.map(x => x.text.replace(/\D/g, '')).join('');
    const rec = { year, school_code: school, dept_code: /^\d{6}$/.test(digits) ? digits : null,
      dept_code_raw: digits || null, recovered: true, row_interval: [y0, y1], fields: {} };
    geo.cols.forEach((col, i) => {
      const ws = strips[col].words.filter(x => x.cy > y0 && x.cy < y1);
      rec.fields[col] = { value: ws.map(x => x.text).join('') || null,
        conf: ws.length ? Math.min(...ws.map(x => x.conf)) : null,
        words: ws.map(x => ({ text: x.text, conf: x.conf, bbox: x.bbox })),
        ink: geo.ink[iv][i].n, ink_w: geo.ink[iv][i].w, ink_h: geo.ink[iv][i].h };
    });
    seenInterval.add(iv); records.push(rec);
  });
  records.sort((a, b) => a.row_interval[0] - b.row_interval[0]);
  // infer recovered dept_code from neighbours when exactly one step (10) is missing
  records.forEach((r, i) => {
    if (r.dept_code) return;
    const prev = records[i - 1]?.dept_code, next = records[i + 1]?.dept_code;
    if (prev && next && +next - +prev === 20) { r.dept_code = String(+prev + 10).padStart(6, '0'); r.dept_code_inferred = true; }
  });
  const result = { source_file: path.basename(file), year, school_code: school, ms: Date.now() - t0,
    geometry: { size: geo.size, fit: geo.fit, v_lines: geo.v_lines, n_h_lines: geo.h_lines.length },
    strip_conf: Object.fromEntries(Object.entries(strips).map(([k, v]) => [k, { meanConf: v.meanConf, nWords: v.words.length }])),
    n_records: records.length, records };
  fs.writeFileSync(path.join(OUT, `${tag}.json`), JSON.stringify(result, null, 1));
  // TSV: one row per record, value+conf per field
  const cols = geo.cols;
  const tsv = [['year','school','dept_code',...cols.flatMap(c=>[c,c+'_conf'])].join('\t'),
    ...records.map(r => [year, school, r.dept_code, ...cols.flatMap(c => [r.fields[c].value ?? '', r.fields[c].conf ?? ''])].join('\t'))].join('\n');
  fs.writeFileSync(path.join(OUT, `${tag}.tsv`), tsv);
  console.log(`${tag} records=${records.length} ms=${result.ms} fit=${geo.fit.fit_score}`);
  return result;
}

await initPool();
const summary = [];
for (const f of files) summary.push(await processFile(f));
for (const w of pool) await w.worker.terminate();
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary.map(s => ({ file: s.source_file, year: s.year, school: s.school_code, records: s.n_records, ms: s.ms })), null, 1));
console.log('done', summary.length, 'files, total records', summary.reduce((a, s) => a + s.n_records, 0));
