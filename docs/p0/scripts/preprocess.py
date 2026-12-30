#!/usr/bin/env python3
"""Binarize (<128: text=0, row shading>=191), detect grid, remove lines, emit column strips + geometry."""
import sys, os, json
import numpy as np
from PIL import Image, ImageFilter

# 25-col template boundaries at reference scale (114_001, width 2008); fitted per-image by anchor search
TEMPLATE=[9,89,165,538,615,655,694,734,773,812,851,910,950,990,1029,1068,1108,1147,1206,1322,1437,1552,1665,1778,1891,2006]
COLS=['code','gender','name','quota',
 'chk_chinese','chk_english','chk_math_a','chk_math_b','chk_social','chk_science','chk_listening',
 'mul_chinese','mul_english','mul_math_a','mul_math_b','mul_social','mul_science','mul_combo',
 'sieve_1','sieve_2','sieve_3','sieve_4','sieve_5','sieve_6','tiebreak']

def runs(mask):
    out=[];s=None
    for i,v in enumerate(mask):
        if v and s is None:s=i
        if not v and s is not None:out.append((s,i-1));s=None
    if s is not None:out.append((s,len(mask)-1))
    return out

def analyze(path):
    im=Image.open(path).convert('L'); a=np.array(im)
    dark=a<128
    h=[(s+e)//2 for s,e in runs(dark.mean(axis=1)>0.45)]
    cf=dark.mean(axis=0)
    # fit template: search dx in [-8,8], scale in [0.98,1.02] maximizing mean col_frac at boundaries
    best=None
    for scale in np.arange(0.90,1.501,0.005):
        for dx in range(-2,5):
            xs=[int(round(x*scale))+dx for x in TEMPLATE]
            if xs[0]<0 or xs[-1]>=dark.shape[1]: continue
            score=float(np.mean([cf[max(0,x-1):x+2].max() for x in xs]))
            if best is None or score>best[0]: best=(score,float(scale),dx,xs)
    score,scale,dx,xs=best
    return im,a,dark,h,xs,{'fit_score':round(score,4),'scale':round(scale,3),'dx':dx}

if __name__=='__main__':
    path,outdir=sys.argv[1],sys.argv[2]
    os.makedirs(outdir,exist_ok=True)
    im,a,dark,h,xs,fit=analyze(path)
    print(path,im.size,'h_lines',len(h),'v',xs,fit)
    # cleaned binary, lines removed
    b=np.where(dark,0,255).astype(np.uint8)
    for y in h: b[max(0,y-1):y+2,:]=255
    for x in xs: b[:,max(0,x-1):x+2]=255
    # Blank non-table text above first / below last h-line (school name,
    # block title, footnotes/legend). In narrow strips (gender/quota) that
    # dense end text breaks tesseract line segmentation for some files:
    # 111_008 gender strip yielded 1 word vs 41 records; blanking either
    # end restored 41/41 (see reports/layout-variant-fix.md). Coordinates
    # unchanged, so interval/word-y mapping is unaffected.
    if h:
        b[:h[0],:]=255
        b[h[-1]+1:,:]=255
    Image.fromarray(b).save(os.path.join(outdir,'clean.png'))
    # column strips, 3x upscale, 12px white border (in upscaled coords added after resize)
    for i,name in enumerate(COLS):
        strip=b[:,xs[i]+2:xs[i+1]-1]
        img=Image.fromarray(strip).resize((strip.shape[1]*3,strip.shape[0]*3),Image.LANCZOS)
        img=img.filter(ImageFilter.MinFilter(3))  # dilate strokes 1px@3x: code conf 58->86 on 111_001
        canvas=Image.new('L',(img.width+24,img.height+24),255); canvas.paste(img,(12,12))
        canvas.save(os.path.join(outdir,f'col-{i:02d}-{name}.png'))
    intervals=[[h[i],h[i+1]] for i in range(len(h)-1)]
    ink=[]
    for y0,y1 in intervals:
        row=[]
        for i in range(len(COLS)):
            cell=b[y0+2:y1-1,xs[i]+2:xs[i+1]-1]
            ys,xs_ = np.where(cell<128)
            row.append({'n':int(len(ys)),'w':int(xs_.max()-xs_.min()+1) if len(ys) else 0,'h':int(ys.max()-ys.min()+1) if len(ys) else 0})
        ink.append(row)
    json.dump({'source':os.path.basename(path),'size':im.size,'h_lines':h,'v_lines':xs,'cols':COLS,'fit':fit,
               'intervals':intervals,'ink':ink},
              open(os.path.join(outdir,'geometry.json'),'w'),ensure_ascii=False,indent=1)
