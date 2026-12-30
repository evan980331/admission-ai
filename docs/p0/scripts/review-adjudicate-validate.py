#!/usr/bin/env python3
"""Sampling validation for stage-4 adjudication rules.

1. Ground truth: 26 manually transcribed rows (111_001/114_001) -- check any
   adjudication touching those rows against GT.
2. Corruption simulations on clean rows for rejected candidate rules
   (chk cross-year fill, sieve 文-truncation cross-field completion).
3. Ink-separation checks for dash-artifact rules.
Writes reports/stage4-validation.json.
"""
import collections, json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rows = [json.loads(l) for l in open(
    os.path.join(ROOT, 'ocr-out/post/structured.jsonl'), encoding='utf-8')]
adj = [json.loads(l) for l in open(
    os.path.join(ROOT, 'ocr-out/post/stage4-adjudication.jsonl'),
    encoding='utf-8')]
gen = [r for r in rows if r['block_category'] in
       ('general', 'hope', 'youth_savings')]
clean = [r for r in gen if not r['review_flag']]
out = {}

# 1. ground truth
gt = json.load(open(os.path.join(ROOT, 'scripts/ground-truth-001.json')))
CHK = ['chk_chinese', 'chk_english', 'chk_math_a', 'chk_math_b',
       'chk_social', 'chk_science', 'chk_listening']
MUL = ['mul_chinese', 'mul_english', 'mul_math_a', 'mul_math_b',
       'mul_social', 'mul_science', 'mul_combo']
gt_checked = gt_errors = 0
gt_detail = []
for tag, grows in gt.items():
    if not tag[:3].isdigit():
        continue
    year = int(tag[:3])
    for g in grows:
        code, gender = g[0], g[1]
        cand = [a for a in adj if a['year'] == year
                and a['dept_code'] == code and a['gender'] == gender]
        truth = dict(zip(CHK, g[4]))
        truth.update({m: (None if v == '--' else float(v))
                      for m, v in zip(MUL, g[5])})
        truth.update({f'sieve_{i+1}': v for i, v in enumerate(g[6])})
        truth['dept_code'] = code
        for a in cand:
            for f in a['field_adjudications']:
                if f['decision'] in ('correct', 'accept') \
                        and f['field'] in truth:
                    gt_checked += 1
                    new = f['new'] if f['decision'] == 'correct' else f['old']
                    if new != truth[f['field']]:
                        gt_errors += 1
                        gt_detail.append([tag, code, f['field'], new,
                                          truth[f['field']]])
out['ground_truth'] = {'adjudicated_fields_checked': gt_checked,
                       'errors': gt_errors, 'detail': gt_detail,
                       'note': 'GT rows are mostly clean; small n'}

# 2a. chk cross-year fill simulation (adjacent + both-neighbours)
by = collections.defaultdict(dict)
for r in gen:
    if r['dept_code'] and r['dept_code'][:3] == r['school_code'] \
            and not r['dept_code_inferred']:
        by[(r['school_code'], r['dept_code'], r['gender'])][r['year']] = r
for label, fields in [('chk', CHK), ('mul', MUL),
                      ('sieve', [f'sieve_{i}' for i in range(1, 7)])]:
    for mode in ('adjacent', 'both_neighbours_agree'):
        tot = ok = 0
        for ys in by.values():
            for y in (112, 113, 114):
                if y not in ys or y - 1 not in ys:
                    continue
                for f in fields:
                    a, b = ys[y - 1][f], ys[y][f]
                    if a == '標' or b == '標':
                        continue
                    if mode == 'both_neighbours_agree' and (
                            y + 1 not in ys or ys[y + 1][f] != a):
                        continue
                    tot += 1
                    ok += a == b
        out[f'cross_year_{label}_{mode}'] = {
            'n': tot, 'accuracy': round(ok / tot, 4) if tot else None,
            'error_rate': round(1 - ok / tot, 4) if tot else None}

# 2b. 文-truncation cross-field simulation
tot = decided = ok = 0
for r in clean:
    for i in range(1, 7):
        m = re.match(r'^\((國文|英文)\+(.+)\)(\d+)$', r[f'sieve_{i}'])
        if not m:
            continue
        tot += 1
        mc, me = r['mul_chinese'] is not None, r['mul_english'] is not None
        cc = r['chk_chinese'] != '--'
        ce = r['chk_english'] != '--'
        pred = ('國文' if mc and not me and cc and not ce else
                '英文' if me and not mc and ce and not cc else None)
        if pred:
            decided += 1
            ok += pred == m.group(1)
out['wen_truncation_cross_field'] = {
    'n_clean_combos': tot, 'decided': decided,
    'error_rate': round(1 - ok / decided, 4) if decided else None}

# 2c. combo truncation: clean 國英數A自 with 英 deleted -> score<=45 share
scores = [int(re.search(r'(\d+)$', r[f'sieve_{i}']).group(1))
          for r in clean for i in range(1, 7)
          if re.fullmatch(r'國英數A自\d+', r[f'sieve_{i}'])]
out['combo_truncation_score'] = {
    'n_clean_國英數A自': len(scores),
    'share_score_le_45': round(
        sum(s <= 45 for s in scores) / len(scores), 4) if scores else None,
    'note': 'truncated combos usually pass score<=15n; R10 residual risk'}

# 3. ink separation
def pct(vals, p):
    vals = sorted(vals)
    return vals[min(len(vals) - 1, int(len(vals) * p))] if vals else None
dash_ink = [r['raw_fields'][f'sieve_{i}']['ink'] for r in gen
            for i in range(1, 7) if r[f'sieve_{i}'] == '--']
valid_ink = [r['raw_fields'][f'sieve_{i}']['ink'] for r in gen
             for i in range(1, 7)
             if re.match(r'^(國文|英文|數學[AB]|社會|自然)\d+$',
                         r[f'sieve_{i}'])]
out['sieve_ink'] = {'dash_p50': pct(dash_ink, .5), 'dash_p90': pct(dash_ink, .9),
                    'dash_p99': pct(dash_ink, .99),
                    'valid_single_p01': pct(valid_ink, .01),
                    'valid_single_p10': pct(valid_ink, .1),
                    'threshold_used': 60}
gender_ink = {}
for g in ('無', '男', '女', None):
    vals = [r['raw_fields']['gender']['ink'] for r in gen if r['gender'] == g]
    gender_ink[str(g)] = {'n': len(vals), 'ink_median': pct(vals, .5)}
out['gender_ink'] = gender_ink

# sequence step distribution (anchor-rule premise)
steps = collections.Counter()
seqs = collections.defaultdict(list)
for r in gen:
    seqs[(r['year'], r['school_code'])].append(r)
for lst in seqs.values():
    lst.sort(key=lambda r: r['row_y0'])
    codes = [int(r['dept_code'][3:]) for r in lst
             if r['dept_code'] and r['dept_code'][:3] == r['school_code']]
    for a, b in zip(codes, codes[1:]):
        steps[b - a] += 1
out['dept_suffix_steps'] = {str(k): v for k, v in steps.most_common(8)}

with open(os.path.join(ROOT, 'reports/stage4-validation.json'), 'w',
          encoding='utf-8') as fh:
    json.dump(out, fh, ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False, indent=1))
