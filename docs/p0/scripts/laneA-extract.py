#!/usr/bin/env python3
"""Lane A: extract per-cell crops (control + pending) for recrop OCR.
Geometry: preprocess.analyze v_lines cached to ocr-out/post/laneA-geometry.json
Crop: cell interior, gridline columns/rows whitened, variants:
  bin4  : binarize<128, 4x LANCZOS, 16px border
  gray4 : original gray, 4x LANCZOS, 16px border
  bin4d : binarize<128, 4x LANCZOS + MinFilter(3) dilation, 16px border
Manifest: /tmp/laneA/manifest.jsonl (or --out-dir)
"""
import json, os, sys, random, collections, importlib.util
import numpy as np
from PIL import Image, ImageFilter
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COLS=['code','gender','name','quota','chk_chinese','chk_english','chk_math_a','chk_math_b','chk_social','chk_science','chk_listening','mul_chinese','mul_english','mul_math_a','mul_math_b','mul_social','mul_science','mul_combo','sieve_1','sieve_2','sieve_3','sieve_4','sieve_5','sieve_6','tiebreak']
CHK=COLS[4:10]; MUL=COLS[11:18]; SIEVE=COLS[18:24]
spec=importlib.util.spec_from_file_location('pre',os.path.join(ROOT,'scripts/preprocess.py'))
pre=importlib.util.module_from_spec(spec); spec.loader.exec_module(pre)

def load_geo(rows):
    cache=os.path.join(ROOT,'ocr-out/post/laneA-geometry.json')
    if os.path.exists(cache):
        return json.load(open(cache))
    geo={}
    for sf in sorted(set(r['source_file'] for r in rows)):
        im,a,dark,h,xs,fit=pre.analyze(os.path.join(ROOT,'png',sf))
        geo[sf]={'size':list(im.size),'v':xs,'h':h,'fit':fit}
    json.dump(geo,open(cache,'w'))
    return geo

class Cells:
    def __init__(self,geo):
        self.geo=geo; self.imgs={}
    def img(self,sf):
        if sf not in self.imgs:
            if len(self.imgs)>32: self.imgs.clear()
            self.imgs[sf]=np.array(Image.open(os.path.join(ROOT,'png',sf)).convert('L'))
        return self.imgs[sf]
    def cell(self,r,col):
        """Return (gray_crop, bin_crop) with gridlines whitened."""
        g=self.geo[r['source_file']]; i=COLS.index(col); xs=g['v']
        a=self.img(r['source_file'])
        x0,x1=xs[i],xs[i+1]; y0,y1=r['row_y0'],r['row_y1']
        gray=a[max(0,y0-1):y1+2, max(0,x0-1):x1+2].copy()
        # whiten gridline bands: left/right 3 cols, top/bottom 3 rows (relative)
        gray[:,:3]=255; gray[:,-3:]=255; gray[:3,:]=255; gray[-3:,:]=255
        binr=np.where(gray<128,0,255).astype(np.uint8)
        return gray,binr

def variant_img(gray,binr,name):
    if name.startswith('tight'):
        ink=binr<128; ys,xs=np.where(ink)
        if len(ys):
            y0,y1=max(0,ys.min()-6),min(binr.shape[0],ys.max()+7)
            x0,x1=max(0,xs.min()-6),min(binr.shape[1],xs.max()+7)
            binr=binr[y0:y1,x0:x1]
        scale=6 if name=='tight6d' else 4
        im=Image.fromarray(binr).resize((binr.shape[1]*scale,binr.shape[0]*scale),Image.LANCZOS)
        im=im.filter(ImageFilter.MinFilter(3))
    elif name=='gray4':
        im=Image.fromarray(gray).resize((gray.shape[1]*4,gray.shape[0]*4),Image.LANCZOS)
    else:
        im=Image.fromarray(binr).resize((binr.shape[1]*4,binr.shape[0]*4),Image.LANCZOS)
        if name=='bin4d': im=im.filter(ImageFilter.MinFilter(3))
    canvas=Image.new('L',(im.width+32,im.height+32),255); canvas.paste(im,(16,16))
    return canvas

def main():
    outdir=sys.argv[1] if len(sys.argv)>1 else '/tmp/laneA'
    os.makedirs(os.path.join(outdir,'crops'),exist_ok=True)
    rows=[json.loads(l) for l in open(os.path.join(ROOT,'ocr-out/post/structured.jsonl'))]
    adj=[json.loads(l) for l in open(os.path.join(ROOT,'ocr-out/post/stage4-adjudication.jsonl'))]
    geo=load_geo(rows); cells=Cells(geo)
    key=lambda r:(r['year'],r['school_code'],r['source_file'],r['row_y0'])
    smap={key(r):r for r in rows}
    tasks=[]  # dict kind, row, field, truth/old, rule
    # pending
    for a in adj:
        if a['decision']!='pending': continue
        r=smap[key(a)]
        for f in a['field_adjudications']:
            if f['decision']!='pending': continue
            if f['field']=='sieve_sequence':
                # OCR all sieve cells of the row to resolve gap
                for s in SIEVE:
                    tasks.append({'kind':'gap_sieve','row':r,'field':s,'old':r[s],'rule':f['rule']})
            else:
                field='code' if f['field']=='dept_code' else f['field']
                tasks.append({'kind':'pending','row':r,'field':field,'old':f['old'],'rule':f['rule'],'candidate':f.get('candidate')})
    # control: clean rows, stratified
    rng=random.Random(42)
    clean=[r for r in rows if not r['review_flag']]
    def sample(items,n):
        items=list(items); rng.shuffle(items); return items[:n]
    # chk: 120 per level
    for v in ['頂標','前標','均標','後標','底標','--']:
        pool=[(r,c) for r in clean for c in CHK if r[c]==v]
        for r,c in sample(pool,120):
            tasks.append({'kind':'control','row':r,'field':c,'truth':v,'rule':'control_chk'})
    # sieve: combo (contains + or () 300, single 200, dash 60
    pool=[(r,c) for r in clean for c in SIEVE if r[c] and ('+' in r[c] or '(' in r[c])]
    for r,c in sample(pool,300): tasks.append({'kind':'control','row':r,'field':c,'truth':r[c],'rule':'control_sieve_combo'})
    pool=[(r,c) for r in clean for c in SIEVE if r[c] and r[c]!='--' and '+' not in r[c] and '(' not in r[c]]
    for r,c in sample(pool,200): tasks.append({'kind':'control','row':r,'field':c,'truth':r[c],'rule':'control_sieve_single'})
    pool=[(r,c) for r in clean for c in SIEVE if r[c]=='--']
    for r,c in sample(pool,60): tasks.append({'kind':'control','row':r,'field':c,'truth':'--','rule':'control_sieve_dash'})
    # gender: all valid gender rows (incl review rows where gender valid), cap 無 200, 男/女 all
    for v,cap in [('無',200),('男',999),('女',999)]:
        pool=[r for r in rows if r['gender']==v and r['block_category'] in ('general','hope','youth_savings')]
        for r in sample(pool,cap): tasks.append({'kind':'control','row':r,'field':'gender','truth':v,'rule':'control_gender'})
    # code: clean 200
    for r in sample(clean,200): tasks.append({'kind':'control','row':r,'field':'code','truth':r['dept_code'],'rule':'control_code'})
    # quota: clean stratified by digits
    for d in [1,2,3]:
        pool=[r for r in clean if r['quota'] is not None and len(str(r['quota']))==d]
        for r in sample(pool,100): tasks.append({'kind':'control','row':r,'field':'quota','truth':str(r['quota']),'rule':'control_quota'})
    # mul: clean non-null 200, dash 60
    pool=[(r,c) for r in clean for c in MUL if r[c] is not None]
    for r,c in sample(pool,200):
        v=r[c]; truth=str(int(v)) if v==int(v) else str(v)
        tasks.append({'kind':'control','row':r,'field':c,'truth':truth,'rule':'control_mul'})
    pool=[(r,c) for r in clean for c in MUL if r[c+'_raw']=='--']
    for r,c in sample(pool,60): tasks.append({'kind':'control','row':r,'field':c,'truth':'--','rule':'control_mul_dash'})
    print('tasks',len(tasks),collections.Counter(t['kind'] for t in tasks),collections.Counter(t['rule'] for t in tasks))
    # dedupe identical (kind,rowkey,field) keep first (gap_sieve may dup pending sieve)
    seen=set(); uniq=[]
    for t in tasks:
        k=(t['kind'],key(t['row']),t['field'],t['rule'])
        if k in seen: continue
        seen.add(k); uniq.append(t)
    tasks=uniq
    order=sorted(range(len(tasks)),key=lambda i:tasks[i]['row']['source_file'])
    manifest=[None]*len(tasks)
    for idx in order:
        t=tasks[idx]
        if True:
            r=t['row']; gray,binr=cells.cell(r,t['field'])
            for var in ['bin4','gray4','bin4d','tight4d','tight6d']:
                variant_img(gray,binr,var).save(os.path.join(outdir,'crops',f'{idx:05d}_{var}.png'))
            # raw binary cell for template matching
            np.save(os.path.join(outdir,'crops',f'{idx:05d}_bin.npy'),binr)
            manifest[idx]=json.dumps({'idx':idx,'kind':t['kind'],'field':t['field'],'rule':t['rule'],
                'truth':t.get('truth'),'old':t.get('old'),'candidate':t.get('candidate'),
                'year':r['year'],'school_code':r['school_code'],'dept_code':r['dept_code'],
                'source_file':r['source_file'],'row_y0':r['row_y0'],'row_y1':r['row_y1'],
                'block_category':r['block_category'],
                'ink':(r['raw_fields'].get(t['field']) or {}).get('ink'),
                'ink_w':(r['raw_fields'].get(t['field']) or {}).get('ink_w'),
                'ink_h':(r['raw_fields'].get(t['field']) or {}).get('ink_h'),
                'cell_shape':list(binr.shape)},ensure_ascii=False)
    with open(os.path.join(outdir,'manifest.jsonl'),'w') as fh:
        fh.write('\n'.join(manifest)+'\n')
    print('wrote',len(tasks),'to',outdir)
if __name__=='__main__': main()
