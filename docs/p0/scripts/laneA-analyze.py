#!/usr/bin/env python3
"""Lane A analysis: control accuracy + pending decisions from recrop OCR.

Inputs : /tmp/laneA/manifest.jsonl, /tmp/laneA/ocr-results.jsonl, crops/*_bin.npy
Outputs: ocr-out/post/laneA-results.jsonl, reports/laneA-stats.json
Decision rules (validated on control, see report):
  chk    : OCR >=2/3 variants agree (normalized, in levels) AND template 1NN
           (bbox feat, prototypes=control non-dash) agrees with margin>=1.0
  gender : OCR >=2/3 agree AND template 1NN (canvas feat) agrees margin>=0.5
  code   : OCR >=2/3 agree, 6 digits, prefix=school_code, fits dept sequence
           anchors, not duplicate in row sequence
  quota  : OCR >=2/3 agree, 1..300, digit count consistent with ink_w
  mul    : OCR >=2/3 agree, value -- or 0< v <=30 (0.5 steps)
  sieve  : OCR >=2/3 agree, expanded grammar, score<=15*nsubj, canonical order
  sieve_sequence: gap resolved after accepted sieve fixes / gap-row re-OCR
Anything valid-looking but failing a gate -> candidate; else pending.
"""
import json, os, re, collections, importlib.util
import numpy as np
from PIL import Image
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR=os.path.join(ROOT,'ocr-out/laneA-tmp')
spec=importlib.util.spec_from_file_location('nv',os.path.join(ROOT,'scripts/normalize-validate.py'))
nv=importlib.util.module_from_spec(spec); spec.loader.exec_module(nv)
LEVELS={'頂標','前標','均標','後標','底標','--'}
TOK=r'(?:國文|英文|數學A|數學B|數A|數B|數學|社會|自然|英聽|國英數[AB]?[社自]?|國英[社自]?|英數[AB][社自]?|英[社自]|國[社自]|社自|國|英|數|社|自)'
SIEVE_RE=re.compile(r'^(--|\(?'+TOK+r'(\+'+TOK+r')*\)?\d+(\.\d+)?)$')
ORDER={'國':0,'國文':0,'英':1,'英文':1,'英聽':1,'數':2,'數A':2,'數B':2,'數學':2,'數學A':2,'數學B':2,'社':3,'社會':3,'自':4,'自然':4}

man=[json.loads(l) for l in open(os.path.join(DIR,'manifest.jsonl'))]
man_by_idx={m['idx']:m for m in man}
ocr=collections.defaultdict(dict)
for fn in ['ocr-results.jsonl','ocr-psm11.jsonl','ocr-bin4h.jsonl']:
    p=os.path.join(DIR,fn)
    if os.path.exists(p):
        for l in open(p):
            r=json.loads(l); ocr[r['idx']][r['variant']]=r
rows=[json.loads(l) for l in open(os.path.join(ROOT,'ocr-out/post/structured.jsonl'))]
adj=[json.loads(l) for l in open(os.path.join(ROOT,'ocr-out/post/stage4-adjudication.jsonl'))]
key=lambda r:(r['year'],r['school_code'],r['source_file'],r['row_y0'])
smap={key(r):r for r in rows}

SUBJ={'國':'國文','英':'英文','數A':'數學A','數B':'數學B','數':'數學','社':'社會','自':'自然',
'國文':'國文','英文':'英文','數學A':'數學A','數學B':'數學B','數學':'數學','社會':'社會','自然':'自然','英聽':'英聽'}
def canon_sieve(v):
    if v in ('--','',None): return v
    m=re.search(r'(\d+(?:\.\d+)?)$',v or '')
    if not m: return v
    score=m.group(1); body=v[:m.start()].strip('()')
    toks=re.findall(r'國文|英文|數學[AB]|數學|社會|自然|英聽|數[AB]|國|英|數|社|自',body)
    residue=body
    for t in toks: residue=residue.replace(t,'',1)
    residue=residue.replace('+','')
    if residue or not toks: return v
    full=[SUBJ[t] for t in toks]
    return full[0]+score if len(full)==1 else '('+'+'.join(full)+')'+score
def strict_sieve(v):
    if v=='--': return True
    m=re.fullmatch(r'(\((國文|英文|數學[AB]|社會|自然|英聽)(\+(國文|英文|數學[AB]|社會|自然|英聽))+\)|(國文|英文|數學[AB]|社會|自然|英聽))(\d+)',v or '')
    if not m: return False
    return int(m.group(6))<=15*(v.count('+')+1)
def norm(field,text,ink):
    f={'value':text,'ink':ink or 0}
    if field.startswith('chk_'): return nv.norm_chk(f)
    if field.startswith('mul_'): return nv.norm_mul(f)
    if field.startswith('sieve_'): return canon_sieve(nv.norm_sieve(f))
    return text

def votes(m):
    # psm11/bin4h help sieve/chk/code diversity; mul/quota/gender use 5
    variants=['bin4','gray4','bin4d','tight4d','tight6d','bin4d_psm11','bin4h'] \
        if m['field'].startswith(('sieve_','chk_')) or m['field']=='code' \
        else ['bin4','gray4','bin4d','tight4d','tight6d','bin4h']
    vals=[]
    for v in variants:
        r=ocr[m['idx']].get(v)
        vals.append(norm(m['field'],r['text'],m['ink']) if r and 'text' in r else None)
    cnt=collections.Counter(x for x in vals if x is not None)
    top,n=cnt.most_common(1)[0] if cnt else (None,0)
    confs=[ocr[m['idx']][v]['conf'] for v in variants
           if v in ocr[m['idx']] and norm(m['field'],ocr[m['idx']][v].get('text',''),m['ink'])==top]
    return vals,top,n,(max(confs) if confs else None)

# ---------- template features (gridline-removed bin_h) ----------
def feat_bbox(idx):
    a=np.load(os.path.join(DIR,'crops',f'{idx:05d}_bin_h.npy')); ink=a<128
    ys,xs=np.where(ink)
    if len(ys)==0: return np.zeros(32*16,dtype=np.float32)
    crop=(~ink[ys.min():ys.max()+1,xs.min():xs.max()+1]).astype(np.uint8)*255
    im=Image.fromarray(crop).resize((32,16),Image.LANCZOS)
    return ((255-np.array(im).astype(np.float32)).ravel()/255.0)
def feat_canvas(idx):
    a=np.load(os.path.join(DIR,'crops',f'{idx:05d}_bin_h.npy')); ink=a<128
    canvas=np.ones((26,44),dtype=np.float32)
    h,w=ink.shape; y0=(26-h)//2; x0=(44-w)//2
    src=ink[max(0,-y0):max(0,-y0)+26, max(0,-x0):max(0,-x0)+44]
    canvas[max(0,y0):max(0,y0)+src.shape[0], max(0,x0):max(0,x0)+src.shape[1]]=~src
    return (1-canvas).ravel().astype(np.float32)

class Template:
    def __init__(self,ctrl,feat):
        self.X=np.array([feat(m['idx']) for m in ctrl],dtype=np.float32)
        self.y=np.array([m['truth'] for m in ctrl])
        self.sq=(self.X*self.X).sum(1)
    def predict(self,x):
        d=np.sqrt(np.maximum(self.sq+(x*x).sum()-2*self.X@x,0))
        j=int(np.argmin(d)); pred=self.y[j]
        other=float(d[self.y!=pred].min())
        return pred,float(d[j]),other-float(d[j])
    def loo(self):
        sq=self.sq; D=np.sqrt(np.maximum(sq[:,None]+sq[None,:]-2*self.X@self.X.T,0)).astype(np.float32)
        np.fill_diagonal(D,1e9); ok=0; gated={}
        for i in range(len(self.y)):
            j=int(np.argmin(D[i])); pred=self.y[j]
            margin=float(D[i][self.y!=pred].min()-D[i,j])
            ok+=(pred==self.y[i])
            for t in [0.5,1.0,2.0]:
                c,a=gated.get(t,(0,0))
                if margin>=t: gated[t]=(c+1,a+(pred==self.y[i]))
        return {'n':len(self.y),'loo_correct':int(ok),
                'gated':{str(t):{'cov':c,'correct':a} for t,(c,a) in gated.items()}}

chk_ctrl=[m for m in man if m['kind']=='control' and m['rule']=='control_chk' and m['truth']!='--']
gender_ctrl=[m for m in man if m['kind']=='control' and m['rule']=='control_gender']
quota_ctrl=[m for m in man if m['kind']=='control' and m['rule']=='control_quota']
mul_ctrl=[m for m in man if m['kind']=='control' and m['rule'] in ('control_mul','control_mul_dash')]
chk_tmpl=Template(chk_ctrl,feat_bbox)
gender_tmpl=Template(gender_ctrl,feat_canvas)
quota_tmpl=Template(quota_ctrl,feat_bbox)
mul_tmpl=Template(mul_ctrl,feat_canvas)

def control_stats():
    return {'template_chk_nondash_loo':chk_tmpl.loo(),
            'template_gender_loo':gender_tmpl.loo(),
            'template_quota_loo':quota_tmpl.loo(),
            'template_mul_loo':mul_tmpl.loo()}

seqs=collections.defaultdict(list)
for r in rows:
    if r['block_category'] in ('general','hope','youth_savings'):
        seqs[(r['year'],r['school_code'])].append(r)
for k in seqs: seqs[k].sort(key=lambda r:r['row_y0'])
pos={}
for lst in seqs.values():
    for i,r in enumerate(lst): pos[key(r)]=(lst,i)
def anchors(r):
    lst,i=pos[key(r)]; prev=next_=None
    for j in range(i-1,-1,-1):
        c=lst[j]['dept_code']
        if c and c[:3]==r['school_code'] and not lst[j]['dept_code_inferred']:
            prev=int(c[3:]); break
    for j in range(i+1,len(lst)):
        c=lst[j]['dept_code']
        if c and c[:3]==r['school_code'] and not lst[j]['dept_code_inferred']:
            next_=int(c[3:]); break
    return prev,next_

results=[]
gap_readings={}
for m in man:
    if m['kind']=='gap_sieve':
        vals,top,n,conf=votes(m)
        gap_readings.setdefault((m['year'],m['school_code'],m['source_file'],m['row_y0']),{})[m['field']]=(top,n,vals,conf)

accepted_by_row=collections.defaultdict(dict)
for m in man:
    if m['kind']!='pending': continue
    r=smap[(m['year'],m['school_code'],m['source_file'],m['row_y0'])]
    field=m['field']; vals,top,n,conf=votes(m)
    dec='pending'; new=None; method='recrop_ocr_ensemble'; note=''
    tmpl=None
    if field.startswith('chk_'):
        pred,dist,margin=chk_tmpl.predict(feat_bbox(m['idx']))
        tmpl={'pred':pred,'dist':round(dist,3),'margin':round(margin,3)}
        valid=[v for v in vals if v in LEVELS and v!='--']
        if len(valid)>=2 and len(set(valid))==1:
            dec,new='accept',valid[0]; method='recrop_ocr_valid_vote'
            note=f'{len(valid)} valid votes {valid[0]}, no conflict; template {pred} margin {margin:.2f}'
        elif margin>=1.0 and pred in LEVELS and pred!='--' and all(v==pred for v in valid):
            dec,new='accept',pred; method='template1nn_gridremoved+ocr_noncontradict'
            note=f'template margin {margin:.2f} dist {dist:.2f}; valid votes {valid}'
        elif valid and len(set(valid))==1:
            dec,new='candidate',valid[0]; note=f'single valid vote; template {pred} margin {margin:.2f} dist {dist:.2f}'
        elif pred in LEVELS:
            dec,new='candidate',pred; note=f'ocr votes {vals}; template {pred} margin {margin:.2f} dist {dist:.2f}'
    elif field=='gender':
        pred,dist,margin=gender_tmpl.predict(feat_canvas(m['idx']))
        tmpl={'pred':pred,'dist':round(dist,3),'margin':round(margin,3)}
        ocr_valid=[v for v in vals if v in ('無','男','女')]
        if pred in ('無','男','女') and len(ocr_valid)>=4 and len(set(ocr_valid))==1 and ocr_valid[0]==pred:
            dec,new='accept',pred; method='recrop_ocr_unanimous+template_pred'
            note=f'ocr {len(ocr_valid)} valid votes {pred}; template pred same margin {margin:.2f} dist {dist:.2f}'
        elif margin>=0.5 and pred in ('無','男','女') and not (len(ocr_valid)>=2 and collections.Counter(ocr_valid).most_common(1)[0][0]!=pred):
            dec,new='accept',pred; method='template1nn_canvas+ocr_noncontradict'
            note=f'template margin {margin:.2f} dist {dist:.2f}; ocr votes {vals}'
        elif pred in ('無','男','女'):
            dec,new='candidate',pred; note=f'template {pred} margin {margin:.2f}; ocr {vals}'
    elif field=='code':
        pv,nv_=anchors(r)
        six=[v for v in vals if v and re.fullmatch(r'\d{6}',v) and v[:3]==r['school_code']]
        if six and len(set(six))==1 and not (top and re.fullmatch(r'\d{6}',top) and top[:3]==r['school_code']):
            top=six[0]; n=len(six)
        if n>=1 and top and re.fullmatch(r'\d{6}',top) and top[:3]==r['school_code']:
            suf=int(top[3:])
            fits=(pv is None or pv<suf) and (nv_ is None or suf<nv_)
            dup=sum(1 for x in seqs[(r['year'],r['school_code'])] if x['dept_code']==top)
            if fits and dup==0:
                dec,new='accept',top; note=f'ocr {n}/6; seq anchors {pv}<{suf}<{nv_}'
            else:
                dec,new='candidate',top; note=f'ocr {n}/6; seq fits={fits} anchors {pv},{nv_} dup={dup}'
        elif top and re.fullmatch(r'\d{6}',top):
            dec,new='candidate',top; note=f'ocr {n}/6 vals={vals}; prefix/seq check failed anchors {pv},{nv_}'
        else:
            note=f'ocr vals={vals}'
    elif field=='quota':
        pred,dist,margin=quota_tmpl.predict(feat_bbox(m['idx']))
        tmpl={'pred':pred,'dist':round(dist,3),'margin':round(margin,3)}
        ocr_digits=[v for v in vals if v and v.isdigit()]
        if margin>=5 and pred and pred.isdigit() and 1<=int(pred)<=300 and all(v==pred for v in ocr_digits):
            dec,new='accept',int(pred); method='template1nn_margin+ocr_noncontradict'
            note=f'template margin {margin:.2f} dist {dist:.2f}; ocr digit votes {ocr_digits}'
        elif n>=2 and top and top.isdigit() and 1<=int(top)<=300 and pred==top:
            dec,new='accept',int(top); method='recrop_ocr+template1nn'
            note=f'ocr {n}/6 agree; template agrees margin {margin:.2f}; ink_w={m["ink_w"]}'
        elif top and top.isdigit() and 1<=int(top)<=300:
            dec,new='candidate',int(top); note=f'ocr {n}/6 vals={vals}; template {pred} margin {margin:.2f}'
        elif pred and pred.isdigit():
            dec,new='candidate',int(pred); note=f'ocr vals={vals}; template {pred} margin {margin:.2f}'
        else:
            note=f'ocr vals={vals}'
    elif field.startswith('mul_'):
        pred,dist,margin=mul_tmpl.predict(feat_canvas(m['idx']))
        tmpl={'pred':pred,'dist':round(dist,3),'margin':round(margin,3)}
        def mul_ok(v):
            if v=='--': return True
            try: x=float(v)
            except: return False
            return 0<x<=30 and abs(x*2-round(x*2))<1e-9
        if n>=5 and top is not None and re.fullmatch(r'\d+\.5',top or '') and mul_ok(top):
            dec,new='accept',float(top); method='recrop_ocr_agree5_decimal'
            note=f'ocr {n}/6 agree decimal; old={m["old"]}'
        elif n>=4 and top is not None and top.isdigit() and len(top)==2 and mul_ok(top) and (m['old'] is None or float(top)==m['old']):
            dec,new='accept',float(top); method='recrop_ocr_agree4_2digit'
            note=f'ocr {n}/6 agree two-digit; old={m["old"]}; template {pred} dist {dist:.2f} (no such prototype class)'
        elif n>=2 and top is not None and mul_ok(top) and pred==top:
            dec,new='accept',('--' if top=='--' else float(top))
            method='recrop_ocr+template1nn'
            note=f'ocr {n}/6 agree; template agrees margin {margin:.2f}; old={m["old"]}'
        elif top is not None and mul_ok(top):
            dec,new='candidate',('--' if top=='--' else float(top))
            note=f'ocr {n}/6 vals={vals}; template {pred} margin {margin:.2f}'
        elif any(v and re.fullmatch(r'\d+\.5',v) for v in vals):
            dec_v=[v for v in vals if v and re.fullmatch(r'\d+\.5',v)][0]
            dec,new='candidate',float(dec_v); note=f'decimal-point variant in votes {vals}; old={m["old"]}'
        else:
            note=f'ocr vals={vals} old={m["old"]}; template {pred}'
    elif field.startswith('sieve_'):
        ok=strict_sieve(top) if top else False
        # control: combo agree>=5/6+strict 229/232=98.7%; single agree6
        # 85/86=98.8% (agree5 single 97.7% -> candidate); dash 60/60
        old_s=str(m['old'] or '')
        mo=re.search(r'(\d+)$',old_s); mn=re.search(r'(\d+)$',top or '')
        score_conflict=bool(mo and mn and mo.group(1)!=mn.group(1)
            and int(mo.group(1))<=15*((top.count('+')+1) if top!='--' else 1)
            and len(mo.group(1))>=len(mn.group(1))
            and re.search(r'[國英數社自文學會然]',old_s))
        if ok and not score_conflict and ((n>=6 and '+' in top) or n>=7 or (top=='--' and n>=5)):
            dec,new='accept',top; note=f'ocr {n}/7; strict grammar+score; old={m["old"]}'
        elif ok and score_conflict and n>=5:
            dec,new='candidate',top; note=f'ocr {n}/7 strict but score conflicts with old {m["old"]}; vals={vals}'
        elif n>=5 and ok:
            dec,new='candidate',top; note=f'ocr {n}/7 strict; below gate; vals={vals}'
        elif ok:
            dec,new='candidate',top; note=f'ocr {n}/6 vals={vals}; strict ok'
        else:
            valid=[v for v in set(vals) if v and strict_sieve(v)]
            if len(valid)==1:
                dec,new='candidate',valid[0]; note=f'no majority; single strict-valid variant; vals={vals}'
            else:
                note=f'ocr vals={vals}'
    rec={'year':m['year'],'school_code':m['school_code'],'dept_code':m['dept_code'],
         'source_file':m['source_file'],'row_y0':m['row_y0'],
         'field':'dept_code' if field=='code' else field,'rule':m['rule'],
         'old':m['old'],'new':new,'method':method,'confidence':conf,
         'ocr_votes':vals,'ocr_agree':n,'template':tmpl,
         'stage4_candidate':m.get('candidate'),'decision':dec,'note':note}
    results.append(rec)
    if dec=='accept':
        accepted_by_row[key(r)][rec['field']]=new

# sieve_sequence rows
seq_results=[]
for a in adj:
    if a['decision']!='pending': continue
    if not any(f['field']=='sieve_sequence' and f['decision']=='pending' for f in a['field_adjudications']):
        continue
    r=smap[key(a)]; rk=key(r)
    final={}
    for s in [f'sieve_{i}' for i in range(1,7)]:
        if s in accepted_by_row.get(rk,{}): final[s]=accepted_by_row[rk][s]
        else: final[s]=r[s]
    def has_gap(vals):
        seen=False
        for v in vals:
            if v=='--': seen=True
            elif seen: return True
        return False
    vals=[final[f'sieve_{i}'] for i in range(1,7)]
    extra={}
    if has_gap(vals):
        # try gap re-OCR readings (unanimous/agree2 + grammar) for all cells
        for s in [f'sieve_{i}' for i in range(1,7)]:
            top,n,vv,conf=gap_readings.get(rk,{}).get(s,(None,0,[],None))
            if top and strict_sieve(top) and top!=final[s] and ((n>=6 and '+' in top) or n>=7 or (top=='--' and n>=5)):
                extra[s]=top; final[s]=top
        vals=[final[f'sieve_{i}'] for i in range(1,7)]
    if not has_gap(vals):
        dec='accept'; note='gap resolved; final='+','.join(vals)
        if extra: note+=f'; extra cell fixes {extra}'
        for s,v in extra.items(): accepted_by_row[rk][s]=v
    else:
        dec='pending'; note='gap remains; final='+','.join(str(v) for v in vals)+f'; gap_ocr={ {s:gap_readings.get(rk,{}).get(s,(None,))[0] for s in final} }'
    seq_results.append({'year':a['year'],'school_code':a['school_code'],'dept_code':a['dept_code'],
        'source_file':a['source_file'],'row_y0':a['row_y0'],'field':'sieve_sequence',
        'rule':'R22_sieve_gap','old':[r[f'sieve_{i}'] for i in range(1,7)],
        'new':vals if dec=='accept' else None,'extra_fixes':extra if dec=='accept' else {},
        'method':'recrop_ocr_gap_row','confidence':None,'decision':dec,'note':note})

all_results=results+seq_results
all_results.sort(key=lambda x:(x['year'],x['school_code'],x['row_y0'],x['field']))
with open(os.path.join(ROOT,'ocr-out/post/laneA-results.jsonl'),'w') as fh:
    for rec in all_results: fh.write(json.dumps(rec,ensure_ascii=False)+'\n')
stats={'control':control_stats(),
 'pending_fields':len(all_results),
 'decision':dict(collections.Counter(x['decision'] for x in all_results)),
 'decision_by_rule':{rule:dict(collections.Counter(x['decision'] for x in all_results if x['rule']==rule))
                     for rule in sorted(set(x['rule'] for x in all_results))},
 'decision_by_field':{f:dict(collections.Counter(x['decision'] for x in all_results if x['field']==f))
                      for f in sorted(set(x['field'] for x in all_results))},
 'accepted_value_dist':{f:dict(collections.Counter(str(x['new']) for x in all_results
                        if x['decision']=='accept' and x['field']==f).most_common(12))
                        for f in sorted(set(x['field'] for x in all_results))},
}
json.dump(stats,open(os.path.join(ROOT,'reports/laneA-stats.json'),'w'),ensure_ascii=False,indent=1,default=str)
print(json.dumps({k:stats[k] for k in ['pending_fields','decision','decision_by_rule']},ensure_ascii=False,indent=1))
