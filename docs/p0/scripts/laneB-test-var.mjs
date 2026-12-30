import { createWorker } from 'tesseract.js';
import path from 'path';
const TESSDATA = path.resolve(path.dirname(new URL(import.meta.url).pathname),'../tessdata');
for (const lang of ['eng','chi_tra']) {
 const w=await createWorker(lang,1,{langPath:TESSDATA,cacheMethod:'none',gzip:false});
 for (const psm of ['6','11','10']) {
  await w.setParameters({tessedit_pageseg_mode:psm,preserve_interword_spaces:'1',tessedit_char_whitelist:'ABC-'});
  const {data}=await w.recognize('laneB-work/strips/g0184-10-chk5.png',{},{text:true,blocks:true});
  const words=[]; for(const b of data.blocks||[])for(const p of b.paragraphs||[])for(const l of p.lines||[])for(const wd of l.words||[])words.push(wd.text+'@'+Math.round((wd.bbox.y0+wd.bbox.y1)/6)+':'+Math.round(wd.confidence));
  console.log(lang,psm,words.join(' '));
 }
 await w.terminate();
}
