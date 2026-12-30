#!/usr/bin/env python3
"""Normalize OCR records (snap to closed vocabularies / numeric rules / ink-based '--')
and validate against manual ground truth. Usage: normalize-validate.py ocr-out/run3 [tag...]"""
import json, re, sys, collections
CHK=['chk_chinese','chk_english','chk_math_a','chk_math_b','chk_social','chk_science','chk_listening']
MUL=['mul_chinese','mul_english','mul_math_a','mul_math_b','mul_social','mul_science','mul_combo']
SIEVE=[f'sieve_{i}' for i in range(1,7)]
LEVELS={'頂標','前標','均標','後標','底標'}

def norm_chk(f):
    v=(f['value'] or '').strip()
    if v in LEVELS: return v
    if v in ('頂','前','均','後','底'): return v+'標'
    if v in ('A','B','C'): return v
    if v in ('','-','--') or f['ink']<80: return '--'
    return v  # unresolved, keep raw
def norm_mul(f):
    v=(f['value'] or '').strip()
    # '.'/'1-' are '--' misreads (partial 2026-12-30: 75 cells, ink 23-35,
    # concentrated in mul_combo); raw value preserved by caller for soft flag.
    # '-10'/'1-10' are NOT snapped: dash+digits may be a real multiplier with
    # column bleed, guessing the value would fabricate data.
    if v in ('','-','--','.','1-','-.'): return '--'
    if re.fullmatch(r'[0-9]5',v) and int(v)>15: return f"{v[0]}.5"  # lost decimal point: 25->2.5
    if re.fullmatch(r'\d+(\.\d)?',v): return v.rstrip('0').rstrip('.') if '.' in v else v
    return v
def norm_sieve(f):
    v=re.sub(r'\s+','',f['value'] or '')
    # '1'/'1-'/'-1' are '--' misreads (partial: 409 cells, mostly trailing
    # sieve columns flanked by '--'); a bare digit is never a valid sieve
    # entry. If a real entry lost its subject token, the resulting
    # sieve_sequence_gap still routes the row to review; raw is preserved.
    if v in ('','-','--','1','1-','-1'): return '--'
    v=v.replace('國英國','國英數')
    m=re.fullmatch(r'(自|國|英|社)(\d+)',v)
    if m: v={'自':'自然','國':'國文','英':'英文','社':'社會'}[m.group(1)]+m.group(2)
    if v.startswith('(') and ')' not in v:
        v=re.sub(r'(\d+)$',r')\1',v)
    return v
def norm_tie(f):
    if f['value'] and '*' in f['value']: return '*'
    w,h=f.get('ink_w',0),f.get('ink_h',0)
    if h>=5 and w<=14: return '*'      # asterisk: roughly square blob
    if w>=8 and h<=4: return '--'       # dashes: wide and flat
    return '--' if f['ink']<15 else '*'
def norm_name(v):
    if not v: return v
    v=re.sub(r'[銷償]$','系',v); v=v.replace('學人系','學系')
    return v
def normalize(rec):
    f=rec['fields']; out={}
    out['code']=rec['dept_code']; out['gender']=f['gender']['value']; out['name']=norm_name(f['name']['value']); out['quota']=f['quota']['value']
    out['chk']=[norm_chk(f[c]) for c in CHK]; out['mul']=[norm_mul(f[c]) for c in MUL]
    out['sieve']=[norm_sieve(f[c]) for c in SIEVE]; out['tiebreak']=norm_tie(f['tiebreak'])
    return out

if __name__=='__main__':
    rundir=sys.argv[1]; tags=sys.argv[2:] or ['114_001','111_001']
    gt=json.load(open('scripts/ground-truth-001.json'))
    total=collections.Counter(); correct=collections.Counter(); errors=[]
    for tag in tags:
        d=json.load(open(f'{rundir}/{tag}.json'))
        recs=[normalize(r) for r in d['records']]
        # match GT rows in order by code+quota occurrence
        used=set()
        for g in gt[tag]:
            cand=[i for i,r in enumerate(recs) if i not in used and r['code']==g[0]]
            if not cand:
                errors.append((tag,g[0],'ROW MISSING')); 
                for k,n in [('code',1),('gender',1),('name',1),('quota',1),('chk',7),('mul',7),('sieve',6),('tiebreak',1)]: total[k]+=n
                continue
            i=cand[0]; used.add(i); r=recs[i]
            pairs=[('code',r['code'],g[0]),('gender',r['gender'],g[1]),('name',r['name'],g[2]),('quota',r['quota'],g[3]),('tiebreak',r['tiebreak'],g[7])]
            pairs+=[('chk',a,b) for a,b in zip(r['chk'],g[4])]
            pairs+=[('mul',a,b) for a,b in zip(r['mul'],g[5])]
            pairs+=[('sieve',a,b) for a,b in zip(r['sieve'],g[6])]
            for k,a,b in pairs:
                total[k]+=1
                if a==b: correct[k]+=1
                else: errors.append((tag,g[0],k,a,b))
        print(tag,'records',len(recs),'ms',d['ms'])
    print(f"{'field':10s} {'correct/total':>14s} acc")
    for k in ['code','gender','name','quota','chk','mul','sieve','tiebreak']:
        print(f"{k:10s} {correct[k]:>6d}/{total[k]:<7d} {correct[k]/total[k]*100:.1f}%")
    tc,tt=sum(correct.values()),sum(total.values())
    print(f"{'ALL':10s} {tc:>6d}/{tt:<7d} {tc/tt*100:.1f}%")
    num_c=correct['code']+correct['quota']+correct['mul']; num_t=total['code']+total['quota']+total['mul']
    print(f"numeric(code+quota+mul) {num_c}/{num_t} {num_c/num_t*100:.1f}%")
    print('errors:')
    for e in errors: print(' ',e)
