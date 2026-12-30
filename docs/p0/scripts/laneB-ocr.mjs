#!/usr/bin/env node
// Lane B strip OCR: reads manifest.json from laneB-prepare.py, OCRs each
// column strip with per-column profile, writes ocr-results.json (checkpointed).
// Usage: node scripts/laneB-ocr.mjs /tmp/laneB/work
import { createWorker } from 'tesseract.js';
import fs from 'fs'; import path from 'path';

const DIR = process.argv[2] || '/tmp/laneB/work';
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));
const TESSDATA = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../tessdata');

const SIEVE_WL = '國文英文數學社會自然英聽自社AB+()0123456789.-'
  + '主修副修樂理視唱聽寫素描彩繪技法創意表現水墨書畫美術鑑賞體育百分等級觀念實作題PCS';
const PROFILE = (col, psm) =>
  (col === 'chk5' || col === 'chk6') && psm === 6 ? { lang: 'eng', wl: 'ABC-' } :
  col === 'code' || col === 'quota' ? { lang: 'eng', wl: '0123456789' } :
  col === 'gender' ? { lang: 'chi_tra', wl: '無男女' } :
  col === 'name' || col === 'instrument' ? { lang: 'chi_tra', wl: '' } :
  col.startsWith('chk') ? { lang: 'chi_tra', wl: '前標均頂底後ABC0123456789-' } :
  col.startsWith('mul') ? { lang: 'eng', wl: '0123456789.-' } :
  col.startsWith('sieve') ? { lang: 'chi_tra', wl: SIEVE_WL } :
  { lang: 'eng', wl: '*-' }; // tiebreak

const pool = [];
for (const lang of ['eng','eng','chi_tra','chi_tra','chi_tra','chi_tra'])
  pool.push({ busy: false, lang, worker: await createWorker(lang, 1, { langPath: TESSDATA, cacheMethod: 'none', gzip: false }) });
async function getWorker(lang) {
  for (;;) {
    const w = pool.find(x => !x.busy && x.lang === lang);
    if (w) { w.busy = true; return w; }
    await new Promise(r => setTimeout(r, 30));
  }
}
const outPath = path.join(DIR, 'ocr-results.json');
let results = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, 'utf8')) : {};
const key = m => m.path + '#psm' + m.psm;
const todo = manifest.filter(m => !(key(m) in results));
console.log(`manifest ${manifest.length}, todo ${todo.length}`);
let done = 0;
async function run(m) {
  const { lang, wl } = PROFILE(m.col, m.psm);
  const w = await getWorker(lang);
  try {
    await w.worker.setParameters({ tessedit_pageseg_mode: String(m.psm), preserve_interword_spaces: '1', tessedit_char_whitelist: wl });
    const { data } = await w.worker.recognize(m.path, {}, { text: true, blocks: true });
    const words = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const wd of l.words || [])
      words.push({ text: wd.text, conf: Math.round(wd.confidence),
                   cx: ((wd.bbox.x0 + wd.bbox.x1) / 2 - 12) / 3,
                   cy: ((wd.bbox.y0 + wd.bbox.y1) / 2 - 12) / 3,
                   w: (wd.bbox.x1 - wd.bbox.x0) / 3, h: (wd.bbox.y1 - wd.bbox.y0) / 3 });
    results[key(m)] = { gid: m.gid, col: m.col, psm: m.psm, words };
  } finally { w.busy = false; }
  if (++done % 500 === 0) {
    fs.writeFileSync(outPath, JSON.stringify(results));
    console.log(done, '/', todo.length, new Date().toISOString());
  }
}
let idx = 0;
async function runner() { while (idx < todo.length) await run(todo[idx++]); }
await Promise.all(pool.map(() => runner()));
fs.writeFileSync(outPath, JSON.stringify(results));
for (const w of pool) await w.worker.terminate();
console.log('done', Object.keys(results).length);
