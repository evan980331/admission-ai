import { createWorker } from 'tesseract.js';
import fs from 'fs';
const [img, langs='chi_tra+eng', psm='6', whitelist=''] = process.argv.slice(2);
const t0=Date.now();
const worker = await createWorker(langs, 1, { langPath: new URL('../tessdata', import.meta.url).pathname, cacheMethod:'none', gzip:false });
const params={ tessedit_pageseg_mode: psm, preserve_interword_spaces:'1' };
if(whitelist) params.tessedit_char_whitelist=whitelist;
await worker.setParameters(params);
const { data } = await worker.recognize(img, {}, { text:true, blocks:true, tsv:true });
await worker.terminate();
const words=[];
for(const b of data.blocks||[]) for(const p of b.paragraphs||[]) for(const l of p.lines||[]) for(const w of l.words||[])
  words.push({text:w.text, conf:Math.round(w.confidence), bbox:w.bbox});
console.log(JSON.stringify({img,langs,psm,ms:Date.now()-t0,meanConf:data.confidence,nWords:words.length,words:words.slice(0,120)},null,1));
console.log('---TEXT---'); console.log(data.text.slice(0,3000));
if(process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify({img,langs,psm,ms:Date.now()-t0,meanConf:data.confidence,text:data.text,tsv:data.tsv,words},null,1));
