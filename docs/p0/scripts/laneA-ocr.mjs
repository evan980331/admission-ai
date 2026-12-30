#!/usr/bin/env node
// Lane A recrop OCR: per-cell crops from laneA-extract.py, tesseract.js workers.
// Usage: node scripts/laneA-ocr.mjs /tmp/laneA [kindFilter] [limit]
// Output: <dir>/ocr-results.jsonl (append-safe: writes ocr-results.<kind>.jsonl if filter)
import { createWorker } from 'tesseract.js';
import fs from 'fs'; import path from 'path';
const DIR = process.argv[2] || '/tmp/laneA';
const KIND = process.argv[3] || '';
const LIMIT = process.argv[4] ? +process.argv[4] : Infinity;
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TESSDATA = path.join(ROOT, 'tessdata');
const manifest = fs.readFileSync(path.join(DIR, 'manifest.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l))
  .filter(m => !KIND || m.kind === KIND).slice(0, LIMIT);
const PROFILE = field =>
  field === 'code' || field === 'quota' ? { lang: 'eng', wl: '0123456789', psm: '7' } :
  field === 'gender' ? { lang: 'chi_tra', wl: '無男女', psm: '7' } :
  field.startsWith('chk_') ? { lang: 'chi_tra', wl: '前標均頂底後-', psm: '7' } :
  field.startsWith('mul_') ? { lang: 'eng', wl: '0123456789.-', psm: '7' } :
  field.startsWith('sieve_') ? { lang: 'chi_tra', wl: '國文英文數學社會自然英聽自社AB+()0123456789-', psm: '6' } :
  { lang: 'chi_tra', wl: '', psm: '6' };
const VARIANTS = (process.env.VARIANTS || 'bin4,gray4,bin4d').split(',');
const PSM_OVERRIDE = process.env.PSM || '';
const jobs = [];
for (const m of manifest) for (const v of VARIANTS) jobs.push({ m, v });
console.log('jobs', jobs.length);
const pool = [];
for (const lang of ['eng', 'eng', 'chi_tra', 'chi_tra', 'chi_tra', 'chi_tra'])
  pool.push({ busy: false, lang, worker: await createWorker(lang, 1, { langPath: TESSDATA, cacheMethod: 'none', gzip: false }) });
async function getWorker(lang) {
  for (;;) { const w = pool.find(x => !x.busy && x.lang === lang); if (w) { w.busy = true; return w; } await new Promise(r => setTimeout(r, 20)); }
}
const out = fs.createWriteStream(path.join(DIR, process.env.OUT || (KIND ? `ocr-results.${KIND}.jsonl` : 'ocr-results.jsonl')));
let done = 0; const t0 = Date.now();
async function runner() {
  while (jobs.length) {
    const { m, v } = jobs.shift();
    const prof = PROFILE(m.field); const { lang, wl } = prof; const psm = PSM_OVERRIDE || prof.psm;
    const w = await getWorker(lang);
    try {
      await w.worker.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: '1', tessedit_char_whitelist: wl });
      const img = path.join(DIR, 'crops', `${String(m.idx).padStart(5, '0')}_${v}.png`);
      const { data } = await w.worker.recognize(img, {}, { text: true, blocks: true });
      const words = [];
      for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const wd of l.words || [])
        words.push({ text: wd.text, conf: Math.round(wd.confidence) });
      out.write(JSON.stringify({ idx: m.idx, variant: PSM_OVERRIDE ? v + '_psm' + PSM_OVERRIDE : v, psm, text: data.text.replace(/\s+/g, ''), conf: Math.round(data.confidence), words }) + '\n');
    } catch (e) {
      out.write(JSON.stringify({ idx: m.idx, variant: v, error: String(e) }) + '\n');
    } finally { w.busy = false; }
    if (++done % 500 === 0) console.log(done, 'elapsed', Math.round((Date.now() - t0) / 1000) + 's');
  }
}
await Promise.all(Array.from({ length: 6 }, runner));
for (const w of pool) await w.worker.terminate();
out.end();
console.log('done', done, Math.round((Date.now() - t0) / 1000) + 's');
