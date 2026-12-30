#!/usr/bin/env python3
"""Lane D: exact ink-bitmap template library from known-value cells.
Known sources: structured clean rows (general), laneA accept cells, laneB accept rows.
Match unresolved cells by md5 of ink-bbox binary bitmap (+shape). Exact match =
identical printed glyphs. Edge-touching ink excluded (possible clipping)."""
import json,hashlib,collections,os
import numpy as np
from PIL import Image
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COLS=['code','gender','name','quota','chk_chinese','chk_english','chk_math_a','chk_math_b','chk_social','chk_science','chk_listening','mul_chinese','mul_english','mul_math_a','mul_math_b','mul_social','mul_science','mul_combo','sieve_1','sieve_2','sieve_3','sieve_4','sieve_5','sieve_6','tiebreak']
geo=json.load(open(f'{ROOT}/ocr-out/post/laneA-geometry.json'))
S=list(map(json.loads,open(f'{ROOT}/ocr-out/post/structured.jsonl')))
smap={(r['year'],r['source_file'],r['row_y0']):r for r in S}
cache={}
def img(sf):
    if sf not in cache:
        if len(cache)>6: cache.clear()
        cache[sf]=np.array(Image.open(f'{ROOT}/png/{sf}').convert('L'))
    return cache[sf]
def bitmap(sf,x0,x1,y0,y1):
    a=img(sf); g=a[max(0,y0-1):y1+2, max(0,x0-1):x1+2].copy()
    g[:,:3]=255;g[:,-3:]=255;g[:3,:]=255;g[-3:,:]=255
    b=g<128
    # remove gridline bars: cols/rows with ink fraction >0.6
    b[:, b.mean(axis=0)>0.6]=False
    b[b.mean(axis=1)>0.6,:]=False
    ys,xs=np.where(b)
    if len(ys)==0: return None,True
    edge = ys.min()<=1 or xs.min()<=1 or ys.max()>=b.shape[0]-2 or xs.max()>=b.shape[1]-2
    bb=b[ys.min():ys.max()+1,xs.min():xs.max()+1]
    return hashlib.md5(bb.tobytes()+str(bb.shape).encode()).hexdigest(),edge
def cell_hash_general(r,col):
    xs=geo[r['source_file']]['v']; i=COLS.index(col)
    return bitmap(r['source_file'],xs[i],xs[i+1],r['row_y0'],r['row_y1'])
def ftype(field):
    return field.split('_')[0]
def sanity(col,v,r):
    # ink bbox shape must fit value type; rejects misaligned crops from multi-table files
    xs=geo[r['source_file']]['v']; i=COLS.index(col)
    a=img(r['source_file']); g=a[max(0,r['row_y0']-1):r['row_y1']+2, max(0,xs[i]-1):xs[i+1]+2].copy()
    g[:,:3]=255;g[:,-3:]=255;g[:3,:]=255;g[-3:,:]=255
    b=g<128; b[:,b.mean(axis=0)>0.6]=False; b[b.mean(axis=1)>0.6,:]=False
    ys,x2=np.where(b)
    if len(ys)==0: return False
    h,w=ys.max()-ys.min()+1,x2.max()-x2.min()+1
    if v=='--': return h<=3
    if col.startswith('chk'): return h>=10 and w>=18
    if col=='gender': return h>=10
    return h>=8
if __name__=='__main__':
    lib=collections.defaultdict(collections.Counter)
    n=0
    for r in S:
        if r['review_flag'] or r['block_category'] not in ('general','hope','youth_savings'): continue
        if r['source_file'] not in geo: continue
        vals={'code':r['dept_code'],'gender':r['gender'],'quota':str(r['quota']) if r['quota'] is not None else None}
        for c in COLS[4:11]: vals[c]=r[c]
        for c in COLS[11:18]:
            v=r[c]; vals[c]='--' if r[c+'_raw']=='--' else (str(int(v)) if v is not None and v==int(v) else str(v) if v is not None else None)
        for c in COLS[18:24]: vals[c]=r[c]
        for c,v in vals.items():
            if v is None: continue
            h,edge=cell_hash_general(r,c)
            if h and not edge and sanity(c,str(v),r): lib[(ftype(c),h)][str(v)]+=1; n+=1
    print('lib cells',n,'unique',len(lib))
    amb=sum(1 for v in lib.values() if len(v)>1)
    print('ambiguous hash (multi value)',amb)
    for k,v in list((k,v) for k,v in lib.items() if len(v)>1)[:10]: print(k,v)
    A=list(map(json.loads,open(f'{ROOT}/ocr-out/post/laneA-results.jsonl')))
    # add laneA accept as known (after measuring? include, they are adjudicated)
    items=[r for r in A if r['decision']!='accept' and r['rule']!='R22_sieve_gap']
    stat=collections.Counter()
    for r in items:
        s=smap[(r['year'],r['source_file'],r['row_y0'])]
        col='code' if r['field']=='dept_code' else r['field']
        h,edge=cell_hash_general(s,col); r['_h']=h; r['_edge']=bool(edge)
        m=lib.get((ftype(r['field']),h)) if h else None
        if edge: stat['edge']+=1
        elif not m: stat['nomatch']+=1
        elif len(m)>1: stat['ambig']+=1
        else:
            v=list(m)[0]; stat['match_agree' if str(r['new'])==v else 'match_diff']+=1
            r['_lib']=v; r['_libn']=list(m.values())[0]
        stat['total']+=1
    print(stat)
    print('by field match',collections.Counter((r['field'].split('_')[0],bool(r.get('_lib'))) for r in items))
    for r in items:
        if r.get('_lib') and str(r['new'])!=r['_lib']:
            print('DIFF',r['year'],r['dept_code'],r['field'],r['decision'],'cand',r['new'],'lib',r['_lib'],r['_libn'],'old',r['old'])
    json.dump({f'{k[0]}|{k[1]}':dict(v) for k,v in lib.items()},open('/tmp/laneD-lib.json','w'),ensure_ascii=False)
    with open('/tmp/laneD-A-items.jsonl','w') as f:
        for r in items: f.write(json.dumps(r,ensure_ascii=False)+'\n')
