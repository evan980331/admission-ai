#!/usr/bin/env python3
"""Lane D finalize: merge program (exact-bitmap library) + AI visual verdicts
(contact sheets) + R22 whole-sequence visual; emit laneD-results.jsonl and
sql/laneD-writeback.sql (draft, guard review_status='flagged', source ai_review).
Prerequisite: laneA + laneB writebacks applied (partial rows still flagged)."""
import json,collections,os,re,copy
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
items=[json.loads(l) for l in open('/tmp/laneD/items.jsonl')]
verdicts=json.load(open(f'{ROOT}/ocr-out/post/laneD-visual-verdicts.json'))
seq=json.load(open(f'{ROOT}/ocr-out/post/laneD-r22-sequences.json'))
A=[json.loads(l) for l in open(f'{ROOT}/ocr-out/post/laneA-results.jsonl')]
B=[json.loads(l) for l in open(f'{ROOT}/ocr-out/post/laneB-results.jsonl')]
def canon(v):
    # A sieve candidate already canonical; program lib values canonical for A
    return v
results=[]
for it in items:
    if it['program']:
        val,conf,basis=it['program']['value'],'high',it['program']['rule']+f" lib_n={it['program']['lib_n']}/{it['program']['lib_total']}"
        method='program_exact_bitmap'
    else:
        v=verdicts[str(it['vid'])]
        if v.startswith('PENDING'):
            val,conf,basis=None,'low',v; method='ai_visual'
        elif v=='OK':
            val,conf,basis=it['candidate'],'high','visual_confirm_candidate'; method='ai_visual'
        else:
            val=v.split('|')[0]; conf='medium' if v.endswith('|medium') else 'high'
            basis='visual_transcribe'; method='ai_visual'
        if not it['is_rep']: basis+='+hash_group_inherit'
    if isinstance(val,float) and val==int(val): val=str(int(val))
    elif val is not None: val=str(val)
    results.append({**{k:it.get(k) for k in ('lane','subtype','year','school_code','dept_code','source_file','row_y0','field','rule','decision_in','old','candidate')},
        'value':val,'confidence':conf,'basis':basis,'method':method,
        'decision':'accept' if val is not None and conf!='low' else 'pending',
        'lib':it['lib'],'vid':it.get('vid')})
# R22 rows
r22=[r for r in A if r['rule']=='R22_sieve_gap' and r['decision']=='pending']
r22res=[]
for gi,r in enumerate(r22):
    final=seq[str(gi)]
    gap=any(final[i]=='--' and any(x!='--' for x in final[i+1:]) for i in range(6))
    r22res.append({'lane':'A','year':r['year'],'school_code':r['school_code'],'dept_code':r['dept_code'],
        'source_file':r['source_file'],'row_y0':r['row_y0'],'field':'sieve_sequence','rule':'R22_sieve_gap',
        'decision_in':'pending','old':r['old'],'value':final,'confidence':'high',
        'basis':'visual_whole_sequence'+(';printed_gap_confirmed' if gap else ';gap_resolved'),
        'method':'ai_visual','decision':'accept','printed_gap':gap})

# manual whole-row visual fix: 114_002492 geometry row_y1 misdetected in laneB,
# chk/mul strips blank, quota misread 12, tech_chk leak; verified on original PNG
MANUAL_B={('quota','13'),}
manual_items=[]
_base={'lane':'B','subtype':'art','year':114,'school_code':'002','dept_code':'002492',
 'source_file':'tesseract-114_preprocessed_114_002_1793017850029-2c425419.png','row_y0':3203,
 'decision_in':'pending','confidence':'high','basis':'visual_whole_row','method':'ai_visual','decision':'accept','lib':None,'vid':None}
for _f,_old,_v in [('quota',12,'13'),
    ('mul_chinese',None,'--'),('mul_english',None,'--'),('mul_math_a',None,'--'),
    ('mul_math_b',None,'--'),('mul_social',None,'--'),('mul_science',None,'--'),
    ('tech_chk.素描',None,'--'),('tech_chk.彩繪技法','後標','--'),('tech_chk.創意表現',None,'--'),
    ('tech_chk.水墨書畫',None,'--'),('tech_chk.美術鑑賞',None,'--'),
    ('tech_mul.素描',None,'5'),('tech_mul.彩繪技法',None,'5.5'),('tech_mul.創意表現',None,'--'),
    ('tech_mul.水墨書畫',None,'4'),('tech_mul.美術鑑賞',None,'--')]:
    manual_items.append({**_base,'field':_f,'rule':'laneB_geometry_row_misdetect','old':_old,'candidate':_old,'value':_v})
results+=manual_items

# consistency checks
checks=[]
# A sieve grammar
strict=re.compile(r'^(\((國文|英文|數學[AB]|社會|自然|英聽)(\+(國文|英文|數學[AB]|社會|自然|英聽))+\)|(國文|英文|數學[AB]|社會|自然|英聽))(\d+)$')
for x in results:
    if x['lane']=='A' and x['field'].startswith('sieve') and x['value'] not in (None,'--'):
        m=strict.match(x['value'])
        if not m or int(m.group(6))>15*(x['value'].count('+')+1): checks.append(('A_sieve_grammar',x))
    if x['field']=='dept_code' and x['value'] and not x['value'].startswith(x['school_code']):
        checks.append(('dept_prefix',x))
    if x['field']=='quota' and x['value'] and not (0<int(x['value'])<=300): checks.append(('quota_range',x))
    if x['field'].startswith('mul') and x['value'] not in (None,'--') and not (0<float(x['value'])<=30):
        checks.append(('mul_range',x))
for x in r22res:
    for v in x['value']:
        if v!='--':
            m=strict.match(v)
            if not m or int(m.group(6))>15*(v.count('+')+1): checks.append(('R22_grammar',x['dept_code'],v))
# R22 vs laneA accept / laneD item conflicts
laneA_acc={(r['year'],r['source_file'],r['row_y0'],r['field']):r['new'] for r in A if r['decision']=='accept' and r['field']!='sieve_sequence'}
laneD_val={(x['year'],x['source_file'],x['row_y0'],x['field']):x['value'] for x in results if x['lane']=='A'}
for x in r22res:
    for i,v in enumerate(x['value']):
        f=f'sieve_{i+1}'; k=(x['year'],x['source_file'],x['row_y0'],f)
        for src,d in (('laneA_accept',laneA_acc),('laneD',laneD_val)):
            if k in d and str(d[k])!=v: checks.append(('R22_conflict',src,x['year'],x['dept_code'],f,d[k],v))
print('checks failed',len(checks))
for c in checks[:20]: print(c)
# row-level A
byA=collections.defaultdict(list)
for r in A: byA[(r['year'],r['school_code'],r['source_file'],r['row_y0'])].append(r)
resA={(x['year'],x['source_file'],x['row_y0'],x['field']):x for x in results if x['lane']=='A'}
r22map={(x['year'],x['source_file'],x['row_y0']):x for x in r22res}
a_rows={}
for rk,rows in byA.items():
    unresolved=[]
    for r in rows:
        if r['decision']=='accept': continue
        if r['rule']=='R22_sieve_gap':
            if (rk[0],rk[2],rk[3]) not in r22map: unresolved.append(r['field'])
        else:
            x=resA.get((rk[0],rk[2],rk[3],r['field']))
            if not x or x['decision']!='accept': unresolved.append(r['field'])
    a_rows[rk]={'unresolved':unresolved,'was_all_accept':all(r['decision']=='accept' for r in rows)}
# B rows: apply items to fields/extra, check completeness
resB=collections.defaultdict(list)
for x in results:
    if x['lane']=='B': resB[(x['year'],x['source_file'],x['row_y0'])].append(x)
b_rows={}
for r in B:
    if r['decision']=='accept_mapped': continue
    rk=(r['year'],r['source_file'],r['row_y0'])
    fields=copy.deepcopy(r['fields']); extra=copy.deepcopy(r['extra_fields'])
    for x in resB[rk]:
        if x['decision']!='accept': continue
        f,v=x['field'],x['value']
        if f.startswith('tech_chk.'): extra['tech_chk'][f.split('.',1)[1]]=v
        elif f.startswith('tech_mul.'):
            t=f.split('.',1)[1]; extra['tech_mul_raw'][t]=v
            extra['tech_mul'][t]=None if v=='--' else float(v)
        elif f.startswith('apcs_chk.'): extra['apcs_chk'][f.split('.',1)[1]]=v
        elif f.startswith('apcs_mul.'): extra['apcs_mul'][f.split('.',1)[1]]=v
        elif f.startswith('mul_'):
            fields[f]=None if v=='--' else float(v); fields[f+'_raw']=v
        elif f=='quota': fields[f]=int(v)
        else: fields[f]=v
    unresolved=[]
    for k,v in fields.items():
        if v is None and not k.startswith('mul_'): unresolved.append(k)
    for k in ('tech_chk','tech_mul_raw','apcs_chk','apcs_mul'):
        for kk,v in extra.get(k,{}).items():
            if v is None: unresolved.append(f'{k}.{kk}')
    if fields.get('tiebreak_star') is None: unresolved.append('tiebreak_star')
    for k,v in fields.items():
        if k.endswith('_raw') and v is None: unresolved.append(k)
    if any(v is None for v in extra.get('sieve_7_11',[])):
        if (r['year'],r['row_y0'])==(114,3203): extra['sieve_7_11']=['--']*5
        else: unresolved.append('sieve_7_11')
    b_rows[rk]={'row':r,'fields':fields,'extra':extra,'unresolved':unresolved}
stats={
 'items':len(results),'program':sum(x['method']=='program_exact_bitmap' for x in results),
 'visual':sum(x['method']=='ai_visual' for x in results),
 'accept':sum(x['decision']=='accept' for x in results),
 'pending':sum(x['decision']=='pending' for x in results),
 'by_lane':{str(k):v for k,v in collections.Counter((x['lane'],x['decision']) for x in results).items()},
 'by_fieldtype':{str(k):v for k,v in collections.Counter((x['lane'],x['field'].split('_')[0].split('.')[0],x['decision']) for x in results).items()},
 'confidence':dict(collections.Counter(x['confidence'] for x in results)),
 'candidate_corrected':sum(x['lane']=='A' and x['decision_in']=='candidate' and x['candidate'] is not None and str(x['candidate'])!=x['value'] for x in results),
 'r22_rows':len(r22res),'r22_printed_gap':sum(x['printed_gap'] for x in r22res),
 'a_rows_total':len(a_rows),'a_rows_was_all_accept':sum(v['was_all_accept'] for v in a_rows.values()),
 'a_rows_now_resolved':sum(not v['unresolved'] and not v['was_all_accept'] for v in a_rows.values()),
 'a_rows_still_unresolved':sum(bool(v['unresolved']) for v in a_rows.values()),
 'b_rows_pending_in':len(b_rows),'b_rows_resolved':sum(not v['unresolved'] for v in b_rows.values()),
 'b_rows_unresolved':sum(bool(v['unresolved']) for v in b_rows.values()),
 'checks_failed':len(checks),
}
print(json.dumps(stats,ensure_ascii=False,indent=1,default=str))
for rk,v in b_rows.items():
    if v['unresolved']: print('B unresolved',rk,v['row']['dept_code'],v['unresolved'])
for rk,v in a_rows.items():
    if v['unresolved']: print('A unresolved',rk,v['unresolved'])
with open(f'{ROOT}/ocr-out/post/laneD-results.jsonl','w') as fh:
    for x in results+r22res: fh.write(json.dumps(x,ensure_ascii=False)+'\n')
json.dump(stats,open('/tmp/laneD/stats.json','w'),ensure_ascii=False,default=str)
# stash for SQL gen
json.dump({'a_rows':{str(k):v for k,v in a_rows.items()}},open('/tmp/laneD/a_rows.json','w'),ensure_ascii=False)
import pickle
pickle.dump({'results':results,'r22res':r22res,'a_rows':a_rows,'b_rows':b_rows,'stats':stats},open('/tmp/laneD/final.pkl','wb'))
