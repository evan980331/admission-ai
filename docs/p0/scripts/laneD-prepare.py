#!/usr/bin/env python3
"""Lane D prepare: unified unresolved items (laneA candidate/pending excl. derived
sieve_sequence + laneB pending reasons), exact-bitmap library matching (program-first),
contact sheets for remaining visual review. Outputs /tmp/laneD/items.jsonl + sheets/."""
import json,hashlib,collections,os,re,sys
import numpy as np
from PIL import Image,ImageDraw,ImageFont
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT='/tmp/laneD'; os.makedirs(OUT+'/sheets',exist_ok=True)
COLS=['code','gender','name','quota','chk_chinese','chk_english','chk_math_a','chk_math_b','chk_social','chk_science','chk_listening','mul_chinese','mul_english','mul_math_a','mul_math_b','mul_social','mul_science','mul_combo','sieve_1','sieve_2','sieve_3','sieve_4','sieve_5','sieve_6','tiebreak']
SUBJ={'國':'國文','英':'英文','數A':'數學A','數B':'數學B','數':'數學','社':'社會','自':'自然','國文':'國文','英文':'英文','數學A':'數學A','數學B':'數學B','數學':'數學','社會':'社會','自然':'自然','英聽':'英聽'}
def canon_sieve(v):
    if v in ('--','',None): return v
    m=re.search(r'(\d+(?:\.\d+)?)$',v or '')
    if not m: return v
    score=m.group(1); body=v[:m.start()].strip('()')
    toks=re.findall(r'國文|英文|數學[AB]|數學|社會|自然|英聽|數[AB]|國|英|數|社|自',body)
    residue=body
    for t in toks: residue=residue.replace(t,'',1)
    if residue.replace('+','') or not toks: return v
    full=[SUBJ[t] for t in toks]
    return full[0]+score if len(full)==1 else '('+'+'.join(full)+')'+score
geo=json.load(open(f'{ROOT}/ocr-out/post/laneA-geometry.json'))
S=list(map(json.loads,open(f'{ROOT}/ocr-out/post/structured.jsonl')))
smap={(r['year'],r['source_file'],r['row_y0']):r for r in S}
groups=json.load(open(f'{ROOT}/laneB-work/groups.json'))['groups']
grow={}
for g in groups:
    for r in g['rows']: grow[(r['year'],g['source_file'],r['row_y0'])]=(g,r)
cache={}
def img(sf):
    if sf not in cache:
        if len(cache)>6: cache.clear()
        cache[sf]=np.array(Image.open(f'{ROOT}/png/{sf}').convert('L'))
    return cache[sf]
def cellbin(sf,x0,x1,y0,y1):
    a=img(sf); g=a[max(0,y0-1):y1+2, max(0,x0-1):x1+2].copy()
    g[:,:3]=255;g[:,-3:]=255;g[:3,:]=255;g[-3:,:]=255
    b=g<128; b[:,b.mean(axis=0)>0.6]=False; b[b.mean(axis=1)>0.6,:]=False
    return b
def bhash(b):
    ys,xs=np.where(b)
    if len(ys)==0: return None,(0,0)
    bb=b[ys.min():ys.max()+1,xs.min():xs.max()+1]
    return hashlib.md5(bb.tobytes()+str(bb.shape).encode()).hexdigest(),bb.shape
def sanity(ftype,v,shape):
    h,w=shape
    if v=='--': return h<=3
    if ftype=='chk': return h>=10 and w>=18
    if ftype=='gender': return h>=10
    return h>=8
def ftype(field): return field.split('_')[0].split('.')[0]
# --- library A: clean general cells
libA=collections.defaultdict(collections.Counter)
for r in S:
    if r['review_flag'] or r['block_category'] not in ('general','hope','youth_savings'): continue
    if r['source_file'] not in geo: continue
    xs=geo[r['source_file']]['v']
    vals={'code':r['dept_code'],'gender':r['gender'],'quota':str(r['quota']) if r['quota'] is not None else None}
    for c in COLS[4:11]: vals[c]=r[c]
    for c in COLS[11:18]:
        v=r[c]; vals[c]='--' if r[c+'_raw']=='--' else (str(int(v)) if v is not None and v==int(v) else str(v) if v is not None else None)
    for c in COLS[18:24]: vals[c]=canon_sieve(r[c])
    for c,v in vals.items():
        if v is None: continue
        i=COLS.index(c); h,shape=bhash(cellbin(r['source_file'],xs[i],xs[i+1],r['row_y0'],r['row_y1']))
        if h and sanity(ftype(c),str(v),shape): libA[(ftype(c),h)][str(v)]+=1
print('libA cells unique',len(libA))
# --- library B: accept rows, per subtype
B=list(map(json.loads,open(f'{ROOT}/ocr-out/post/laneB-results.jsonl')))
SUBJECTS=['chinese','english','math_a','math_b','social','science']
TECH={'music':['主修','副修','樂理','視唱','聽寫'],'art':['素描','彩繪技法','創意表現','水墨書畫','美術鑑賞'],'sport':['體育百分等級']}
libB=collections.defaultdict(collections.Counter)
def b_box(row,col):
    g,gr=grow[(row['year'],row['source_file'],row['row_y0'])]
    i=g['cols'].index(col)
    return g['v_lines'][i],g['v_lines'][i+1],gr['row_y0'],gr['row_y1'],gr['divider_y']
def b_hash(row,col,part='all'):
    x0,x1,y0,y1,div=b_box(row,col)
    if part=='top': y1=div
    elif part=='bottom': y0=div
    return bhash(cellbin(row['source_file'],x0,x1,y0,y1))
for r in B:
    if r['decision']!='accept_mapped': continue
    sub=r['subtype']; f=r['fields']; ex=r['extra_fields']
    entries=[('dept','code','all',f['dept_code']),('gender','gender','all',f['gender']),
             ('quota','quota','all',str(f['quota']) if f['quota'] is not None else None)]
    for i,s in enumerate(SUBJECTS):
        entries.append(('chk',f'chk{i}','top',f[f'chk_{s}']))
        entries.append(('mul',f'mul{i}','top',f[f'mul_{s}_raw']))
    entries.append(('chk','chk5' if sub!='apcs' else 'chk6','bottom' if sub!='apcs' else 'all',f['chk_listening']))
    entries.append(('mul','mul6','all',f['mul_combo_raw']))
    for i in range(1,7): entries.append(('sieve',f'sieve{i}','all',f[f'sieve_{i}']))
    if sub=='apcs':
        entries += [('chk','chk0','bottom',ex.get('apcs_chk',{}).get('觀念題')),
                    ('chk','chk3','bottom',ex.get('apcs_chk',{}).get('實作題')),
                    ('mul','mul0','bottom',ex.get('apcs_mul',{}).get('觀念題')),
                    ('mul','mul3','bottom',ex.get('apcs_mul',{}).get('實作題'))]
    else:
        for i,t in enumerate(TECH[sub]):
            entries.append(('chk',f'chk{i}','bottom',ex.get('tech_chk',{}).get(t)))
            entries.append(('mul',f'mul{i}','bottom',ex.get('tech_mul_raw',{}).get(t)))
    for ft,col,part,v in entries:
        if v is None: continue
        h,shape=b_hash(r,col,part)
        if h and sanity(ft,str(v),shape): libB[(sub,ft,h)][str(v)]+=1
print('libB unique',len(libB))
# --- items A
A=list(map(json.loads,open(f'{ROOT}/ocr-out/post/laneA-results.jsonl')))
items=[]
for r in A:
    if r['decision']=='accept' or r['rule']=='R22_sieve_gap': continue
    s=smap[(r['year'],r['source_file'],r['row_y0'])]
    col='code' if r['field']=='dept_code' else r['field']
    xs=geo[r['source_file']]['v']; i=COLS.index(col)
    box=[xs[i],xs[i+1],s['row_y0'],s['row_y1']]
    h,shape=bhash(cellbin(r['source_file'],*box))
    items.append({'lane':'A','year':r['year'],'school_code':r['school_code'],'dept_code':r['dept_code'],
        'source_file':r['source_file'],'row_y0':r['row_y0'],'field':r['field'],'rule':r['rule'],
        'decision_in':r['decision'],'old':r['old'],'candidate':r['new'],'votes':r.get('ocr_votes'),
        'agree':r.get('ocr_agree'),'template':r.get('template'),'note':r.get('note'),
        'box':box,'hash':h,'shape':list(shape),'ftype':ftype(r['field'])})
# --- items B
for r in B:
    if r['decision']=='accept_mapped': continue
    sub=r['subtype']; f=r['fields']; ex=r['extra_fields']; reasons=r['reasons']
    todo={}  # field -> (col,part,hint,current)
    for i in range(1,7):
        if f[f'sieve_{i}'] is None:
            hint=';'.join(x for x in reasons if x.startswith(f'sieve{i}_') or x==f'sieve_{i}_null')
            todo[f'sieve_{i}']=(f'sieve{i}','all',hint,None)
    if any(x.startswith('dept_code_') for x in reasons):
        todo['dept_code']=('code','all',';'.join(x for x in reasons if x.startswith('dept_code')),f['dept_code'])
    if f['quota'] is None:
        todo['quota']=('quota','all',';'.join(x for x in reasons if x.startswith('quota')),None)
    if f['gender'] is None or any('gender' in x for x in reasons):
        todo['gender']=('gender','all',';'.join(x for x in reasons if 'gender' in x),f['gender'])
    for i,s in enumerate(SUBJECTS):
        if f[f'chk_{s}'] is None: todo[f'chk_{s}']=(f'chk{i}','top',f'chk_{s}_null',None)
    if f['chk_listening'] is None:
        todo['chk_listening']=('chk5','bottom','chk_listening_null',None) if sub!='apcs' else ('chk6','all','chk_listening_null',None)
    for x in reasons:
        m=re.match(r'(chk|mul)(\d)_(top|bottom)(?:_|$)',x)
        m6=re.match(r'mul6(?:_|$)',x)
        if m6 and 'mul_combo' not in todo:
            todo['mul_combo']=('mul6','all',x,f['mul_combo_raw'])
        elif m:
            kind,idx,part=m.group(1),int(m.group(2)),m.group(3)
            if part=='top':
                fld=f'{kind}_{SUBJECTS[idx]}'; cur=f[fld] if kind=='chk' else f[fld+'_raw']
            elif sub=='apcs':
                grp='觀念題' if idx<3 else '實作題'; fld=f'apcs_{kind}.{grp}'
                cur=ex.get(f'apcs_{kind}',{}).get(grp)
            elif idx< len(TECH[sub]):
                t=TECH[sub][idx]; fld=f'tech_{kind}.{t}'
                cur=ex.get(f'tech_{kind}',{}).get(t) if kind=='chk' else ex.get('tech_mul_raw',{}).get(t)
            else:
                continue
            if fld not in todo: todo[fld]=(f'{kind}{idx}',part,x,cur)
            else: todo[fld]=(todo[fld][0],todo[fld][1],todo[fld][2]+';'+x,todo[fld][3])
    for fld,(col,part,hint,cur) in todo.items():
        x0,x1,y0,y1,div=b_box(r,col)
        hy0,hy1=(y0,div) if part=='top' else (div,y1) if part=='bottom' else (y0,y1)
        h,shape=bhash(cellbin(r['source_file'],x0,x1,hy0,hy1))
        items.append({'lane':'B','subtype':sub,'year':r['year'],'school_code':r['school_code'],
            'dept_code':r['dept_code'],'source_file':r['source_file'],'row_y0':r['row_y0'],
            'field':fld,'col':col,'part':part,'rule':hint,'decision_in':'pending',
            'old':cur,'candidate':cur,'box':[x0,x1,y0,y1],'hash':h,'shape':list(shape),
            'ftype':ftype(fld)})
print('items',len(items),collections.Counter((x['lane'],x['ftype']) for x in items))
# --- program adjudication via library
for it in items:
    if it['lane']=='A':
        m=libA.get((it['ftype'],it['hash']))
    else:
        m=libB.get((it['subtype'],it['ftype'],it['hash']))
        if not m and it['subtype']=='apcs': m=libA.get((it['ftype'],it['hash']))
    it['lib']=dict(m) if m else None
    it['program']=None
    if m:
        val,cnt=m.most_common(1)[0]; tot=sum(m.values()); share=cnt/tot
        cand=it['candidate']
        cand_s=None if cand is None else str(int(cand)) if isinstance(cand,float) and cand==int(cand) else str(cand)
        if it['lane']=='A' and it['ftype']=='sieve': cand_s=canon_sieve(cand_s)
        if share>=0.9 and cnt>=3 and (cand_s is None or cand_s==val):
            it['program']={'value':val,'rule':'P1_lib_exact_majority','lib_n':cnt,'lib_total':tot}
        elif cand_s is not None and cand_s==val and share>=0.5:
            it['program']={'value':val,'rule':'P2_lib_exact_agree_candidate','lib_n':cnt,'lib_total':tot}
print('program resolved',sum(bool(x['program']) for x in items),
      collections.Counter((x['lane'],bool(x['program'])) for x in items))
# visual dedupe by hash within lane+ftype (+subtype for B? glyph same across subtypes may differ font size; keep subtype)
seen={}
for it in items:
    if it['program']: continue
    key=(it['lane'],it.get('subtype'),it['ftype'],it['hash'])
    if key in seen: it['visual_rep']=seen[key]
    else: seen[key]=len([x for x in items if x.get('visual_rep') is None and not x['program'] and x is not it])  # placeholder
# assign visual ids in order
vid=0; repmap={}
for it in items:
    if it['program']: it['vid']=None; continue
    key=(it['lane'],it.get('subtype'),it['ftype'],it['hash'])
    if key in repmap: it['vid']=repmap[key]; it['is_rep']=False
    else: repmap[key]=vid; it['vid']=vid; it['is_rep']=True; vid+=1
print('visual unique',vid,'visual items',sum(not x['program'] for x in items))
for i,it in enumerate(items): it['id']=i
with open(OUT+'/items.jsonl','w') as fh:
    for it in items: fh.write(json.dumps(it,ensure_ascii=False)+'\n')
# --- contact sheets for reps, sorted A sieve cand, A sieve pend, A other, B sieve, B other
reps=[x for x in items if x.get('is_rep')]
def sortkey(x):
    grp=(0 if x['lane']=='A' and x['ftype']=='sieve' and x['decision_in']=='candidate' else
         1 if x['lane']=='A' and x['ftype']=='sieve' else
         2 if x['lane']=='A' else
         3 if x['ftype']=='sieve' else 4)
    return (grp,x['year'],x['source_file'],x['row_y0'])
reps.sort(key=sortkey)
FONT='/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
font=ImageFont.truetype(FONT,19); fontb=ImageFont.truetype(FONT,19)
EW,EH,COLS_N,ROWS_N=392,128,4,11
per=COLS_N*ROWS_N
for si in range((len(reps)+per-1)//per):
    sheet=Image.new('L',(EW*COLS_N,EH*ROWS_N),255); d=ImageDraw.Draw(sheet)
    for j,it in enumerate(reps[si*per:(si+1)*per]):
        cx,cy=(j%COLS_N)*EW,(j//COLS_N)*EH
        cand=it['candidate']
        label=f"#{it['vid']} {it['lane']}{it.get('subtype','')[:2]} {it['field']}"
        hint=f"cand={cand}" if it['lane']=='A' else f"hint={str(it['rule'])[:44]}"
        d.text((cx+4,cy+2),label,font=font,fill=0)
        d.text((cx+4,cy+24),hint[:46],font=font,fill=0)
        x0,x1,y0,y1=it['box']
        a=img(it['source_file']); pad=2
        crop=a[max(0,y0-pad):y1+pad, max(0,x0-pad):x1+pad]
        im=Image.fromarray(crop)
        scale=min((EW-8)/im.width,(EH-50)/im.height)
        im=im.resize((max(1,int(im.width*scale)),max(1,int(im.height*scale))),Image.LANCZOS)
        sheet.paste(im,(cx+4,cy+48))
        d.rectangle([cx,cy,cx+EW-1,cy+EH-1],outline=180)
    sheet.save(f'{OUT}/sheets/sheet-{si:02d}.png')
print('sheets',(len(reps)+per-1)//per,'reps',len(reps))
with open(OUT+'/reps.json','w') as fh: json.dump([x['vid'] for x in reps],fh)
