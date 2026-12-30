#!/usr/bin/env python3
"""Detect table grid (row/col separators) from a sieve-table PNG and emit geometry + line-removed image."""
import sys, json
import numpy as np
from PIL import Image

def runs(mask):
    out=[]; s=None
    for i,v in enumerate(mask):
        if v and s is None: s=i
        if not v and s is not None: out.append((s,i-1)); s=None
    if s is not None: out.append((s,len(mask)-1))
    return out

def detect(path):
    im=Image.open(path).convert('L'); a=np.array(im)
    dark=a<160
    H,W=dark.shape
    row_frac=dark.mean(axis=1); col_frac=dark.mean(axis=0)
    # horizontal separators span most of width; vertical span a large fraction of table height
    h=[(s+e)//2 for s,e in runs(row_frac>0.45)]
    v=[(s+e)//2 for s,e in runs(col_frac>0.25)]
    # merge v within 6px (double lines at group borders)
    vm=[]
    for x in v:
        if vm and x-vm[-1]<=6: vm[-1]=(vm[-1]+x)//2
        else: vm.append(x)
    return im,a,h,vm

if __name__=='__main__':
    path=sys.argv[1]
    im,a,h,v=detect(path)
    print(json.dumps({'size':im.size,'h_lines':h,'v_lines':v,'n_h':len(h),'n_v':len(v)}))
    if len(sys.argv)>2:  # cleaned output: white out separator rows/cols +-1, upscale 2x
        b=a.copy()
        for y in h: b[max(0,y-1):y+2,:]=255
        for x in v: b[:,max(0,x-1):x+2]=255
        out=Image.fromarray(b).resize((im.width*2,im.height*2),Image.LANCZOS)
        out.save(sys.argv[2]); print('saved',sys.argv[2],out.size)
