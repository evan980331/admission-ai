#!/usr/bin/env python3
"""Lane A control-group evaluation: per-variant + ensemble + gated accuracy.
Reads ocr-out/laneA-tmp/{manifest,ocr-results}.jsonl. Sieve truth/readings
canonicalised (abbreviations expanded: 數A->數學A, 英->英文, compact combos)."""
import json,collections,re,os,importlib.util
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR=os.path.join(ROOT,'ocr-out/laneA-tmp')
spec=importlib.util.spec_from_file_location('nv',os.path.join(ROOT,'scripts/normalize-validate.py'))
nv=importlib.util.module_from_spec(spec); spec.loader.exec_module(nv)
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
VARIANTS=['bin4','gray4','bin4d','tight4d','tight6d','bin4d_psm11','bin4h']
man={m['idx']:m for m in map(json.loads,open(os.path.join(DIR,'manifest.jsonl')))}
res=collections.defaultdict(dict)
for fn in ['ocr-results.jsonl','ocr-psm11.jsonl','ocr-bin4h.jsonl']:
    p=os.path.join(DIR,fn)
    if os.path.exists(p):
        for l in open(p):
            r=json.loads(l); res[r['idx']][r['variant']]=r
def truth(m): return canon_sieve(m['truth']) if m['field'].startswith('sieve_') else m['truth']
def votes(m):
    vals=[norm(m['field'],res[m['idx']][v]['text'],m['ink']) for v in VARIANTS if v in res[m['idx']]]
    top,n=collections.Counter(vals).most_common(1)[0]
    return vals,top,n
out={}
for rule in sorted(set(m['rule'] for m in man.values() if m['kind']=='control')):
    idxs=[m for m in man.values() if m['kind']=='control' and m['rule']==rule]
    st={'n':len(idxs)}
    for v in VARIANTS:
        st[v]=sum(1 for m in idxs if v in res[m['idx']] and norm(m['field'],res[m['idx']][v]['text'],m['ink'])==truth(m))
    for name,need in [('majority',1),('agree2',2),('agree3',3),('agree4',4),('agree5',5),('agree6',6),('unanimous',7)]:
        cov=ok=0
        for m in idxs:
            vals,top,n=votes(m)
            if n>=need: cov+=1; ok+=(top==truth(m))
        st[name]={'cov':cov,'correct':ok}
    st['majority_errors']=collections.Counter((truth(m),votes(m)[1],votes(m)[2]) for m in idxs if votes(m)[1]!=truth(m)).most_common(12)
    out[rule]=st
    print(rule,st)
# gated
gates={}
def gated(name,idxs,cond):
    cov=ok=0
    for m in idxs:
        vals,top,n=votes(m)
        if cond(m,top,n): cov+=1; ok+=(top==truth(m))
    gates[name]={'n':len(idxs),'cov':cov,'correct':ok}
    print('GATE',name,gates[name],round(ok/cov,4) if cov else None)
chk=[m for m in man.values() if m['rule']=='control_chk' and m['truth']!='--']
for need in [2,3]:
    gated(f'chk_agree{need}_validlevel',chk,lambda m,t,n,need=need:n>=need and t in ('頂標','前標','均標','後標','底標'))
code=[m for m in man.values() if m['rule']=='control_code']
for need in [2,3]:
    gated(f'code_agree{need}_prefix',code,lambda m,t,n,need=need:n>=need and bool(re.fullmatch(r'\d{6}',t or '')) and t[:3]==m['school_code'])
for rule in ['control_sieve_combo','control_sieve_single','control_sieve_dash']:
    idxs=[m for m in man.values() if m['rule']==rule]
    for need in [5,6,7]:
        gated(f'{rule}_agree{need}_strict',idxs,lambda m,t,n,need=need:n>=need and strict_sieve(t))
quota=[m for m in man.values() if m['rule']=='control_quota']
for need in [3,4,5]:
    gated(f'quota_agree{need}',quota,lambda m,t,n,need=need:n>=need and (t or '').isdigit() and 1<=int(t)<=300)
    gated(f'quota_agree{need}_inkw',quota,lambda m,t,n,need=need:n>=need and (t or '').isdigit() and 1<=int(t)<=300 and m['ink_w'] and abs(m['ink_w']-len(t)*7)<=6)
mul=[m for m in man.values() if m['rule'] in ('control_mul','control_mul_dash')]
for need in [3,4,5]:
    gated(f'mul_agree{need}',mul,lambda m,t,n,need=need:n>=need and (t=='--' or (t and re.fullmatch(r'\d+(\.\d)?',t) and 0<float(t)<=30)))
    gated(f'mul_agree{need}_ink',mul,lambda m,t,n,need=need:n>=need and ((t=='--' and (m['ink'] or 0)<=60) or (t and t!='--' and re.fullmatch(r'\d+(\.\d)?',t) and 0<float(t)<=30 and (m['ink'] or 0)>60)))
gender=[m for m in man.values() if m['rule']=='control_gender']
for need in [1,2,3]:
    gated(f'gender_agree{need}',gender,lambda m,t,n,need=need:n>=need and t in ('無','男','女'))

# chk valid-vote gate: >=need votes read same valid level, none read a different valid level
for need in [1,2,3]:
    cov=ok=0
    for m in chk:
        vals,top,n=votes(m)
        valid=[x for x in vals if x in ('頂標','前標','均標','後標','底標')]
        if len(valid)>=need and len(set(valid))==1:
            cov+=1; ok+=(valid[0]==m['truth'])
    gates[f'chk_validvote{need}_noconflict']={'n':len(chk),'cov':cov,'correct':ok}
    print('GATE',f'chk_validvote{need}_noconflict',gates[f'chk_validvote{need}_noconflict'])

json.dump({'variants':out,'gates':gates},open(os.path.join(ROOT,'reports/laneA-control.json'),'w'),ensure_ascii=False,indent=1,default=str)
