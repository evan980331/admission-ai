#!/usr/bin/env node
// Batch-OCR block title crops (【一般校系】 etc.) with tesseract.js chi_tra+eng.
// Usage: node scripts/block-title-ocr.mjs manifest.json out.json
// manifest: [{"id": "...", "path": "/abs/crop.png"}, ...]
// out:      [{"id": "...", "text": "...", "conf": 0-100}, ...]
import { createWorker } from 'tesseract.js';
import fs from 'fs'; import path from 'path';

const [manifestPath, outPath] = process.argv.slice(2);
if (!manifestPath || !outPath) { console.error('usage: block-title-ocr.mjs manifest.json out.json'); process.exit(2); }
const items = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const TESSDATA = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../tessdata');
const worker = await createWorker(['chi_tra', 'eng'], 1,
  { langPath: TESSDATA, cacheMethod: 'none', gzip: false });
await worker.setParameters({ tessedit_pageseg_mode: '7' }); // single text line
const out = [];
for (const it of items) {
  try {
    const { data } = await worker.recognize(it.path, {}, { text: true });
    out.push({ id: it.id, text: (data.text || '').replace(/\s+/g, ''), conf: Math.round(data.confidence) });
  } catch (e) {
    out.push({ id: it.id, text: '', conf: null, error: String(e && e.message || e) });
  }
}
await worker.terminate();
fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
console.log(`title-ocr ${out.length} crops`);
