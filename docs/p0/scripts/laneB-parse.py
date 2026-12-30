#!/usr/bin/env python3
"""Lane B parse: assemble laneB OCR (two PSM passes) + ink into mapped fields.

Semantics (verified visually, see reports/laneB-template-mapping.md):
- chk/mul top subrow = 學測科目 (same semantics as general chk_*/mul_*),
  bottom subrow = 術科/APCS item (extra_fields), last chk column bottom = 英聽.
- sieve sequence same semantics as general sieve_1..6, extended to 11 for
  music/art/sport (sieve_7..11 in extra_fields); tokens may be 術科 items.
- Never guess: dash/empty decided by ink height; OCR passes must agree
  (after deterministic token repairs) or the field is pending.
Outputs laneB-results.jsonl in --out (default ocr-out/post).
"""
import argparse, collections, json, os, re, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

SUBJECTS = ['chinese','english','math_a','math_b','social','science']
TECH = {
    'music': ['主修','副修','樂理','視唱','聽寫'],
    'art': ['素描','彩繪技法','創意表現','水墨書畫','美術鑑賞'],
    'sport': ['體育百分等級'],
}
LEVELS = {'頂標','前標','均標','後標','底標'}
SIEVE_TOKENS = ['國文','英文','數學A','數學B','數A','數B','社會','自然','英聽',
                '主修','副修','樂理','視唱','聽寫','素描','彩繪技法','創意表現',
                '水墨書畫','美術鑑賞','體育百分等級','APCS觀念題','APCS實作題',
                '國','英','數','社','自']
_TOK = '(' + '|'.join(SIEVE_TOKENS) + ')'
SIEVE_RE = re.compile(r'^\(?' + _TOK + r'(\+' + _TOK + r')*\)?\d+(\.\d+)?$')
# compact combos without '+': 國英數B社35, 國社12, 國英自27
COMPACT_RE = re.compile(r'^(國|英|數[AB]?|社|自){2,}\d+(\.\d+)?$')

def is_dash(ink):
    return ink['h'] <= 3

def norm_sieve(v):
    v = re.sub(r'\s+', '', v or '')
    # deterministic OCR token repairs (closed vocabulary)
    v = v.replace('A8觀念題', 'APCS觀念題').replace('A8實作題', 'APCS實作題')
    v = re.sub(r'(?<![A-Z])A觀念題', 'APCS觀念題', v)
    v = re.sub(r'(?<![A-Z])A實作題', 'APCS實作題', v)
    v = v.replace('美術鑑實', '美術鑑賞').replace('鑑實', '鑑賞')
    v = v.replace('墨水書畫', '水墨書畫').replace('術美鑑賞', '美術鑑賞').replace('術鑑賞', '美術鑑賞')
    v = re.sub(r'(\d)-(\d)', r'\1.\2', v)  # decimal point misread as dash
    v = v.replace('體育百分等', '體育百分等級').replace('水書畫', '水墨書畫')
    v = v.replace('APCS作題', 'APCS實作題').replace('觀念+', '觀念題+')
    v = v.replace('題APCS', '題+APCS')
    v = re.sub(r'^\(文\+', '(國文+', v)
    v = re.sub(r'(數學[AB])S$', r'\g<1>5', v)
    v = re.sub(r'[A-Z8]{2,6}(觀念題|實作題)', r'APCS\1', v)
    v = re.sub(r'\+寫(?=[\)\d])', '+聽寫', v)  # 聽 dropped in combo
    v = v.replace('國英國', '國英數')
    if not v.startswith('(') and '+' in v and ')' in v:
        v = '(' + v
    if v.startswith('(') and ')' not in v:
        v = re.sub(r'(\d+(?:\.\d+)?)$', r')\1', v)
    return v

def sieve_ok(v):
    if v == '--':
        return True
    if not (SIEVE_RE.match(v) or COMPACT_RE.match(v)):
        return False
    m = re.search(r'(\d+(?:\.\d+)?)$', v)
    score = float(m.group(1))
    body = v[:m.start()]
    # score bounds: 學測級分 <=15/subject; 術科分數 <=100/item (combo <=100*n)
    tech = sum(t in body for t in
               ['主修','副修','樂理','視唱','聽寫','素描','彩繪技法','創意表現',
                '水墨書畫','美術鑑賞','體育百分等級'])
    apcs = body.count('APCS')
    if tech:
        return score <= 100 * tech + 15  # mixed combos rare; loose bound
    if apcs:
        return score <= 5 * apcs + 15
    n = max(1, body.count('+') + 1) if '+' in body else max(1, len(re.findall(r'國|英|數[AB]?|社|自|數學[AB]|社會|自然|國文|英文', body)))
    return score <= 15 * n

def norm_chk(v):
    v = re.sub(r'\s+', '', v or '')
    if v in ('頂','前','均','後','底'):
        return v + '標'
    return v

def chk_ok(v, kind):
    if v == '--':
        return True
    if kind == 'level':
        return v in LEVELS
    if kind == 'listening':
        return v in ('A','B','C')
    if kind == 'apcs_grade':
        return bool(re.fullmatch(r'[1-5]', v))
    return False

def norm_mul(v):
    v = re.sub(r'\s+', '', v or '')
    if re.fullmatch(r'\d+\.0', v):
        v = v[:-2]
    return v

def mul_ok(v):
    if v == '--':
        return True
    if not re.fullmatch(r'\d+(\.\d)?', v):
        return False
    return 0 < float(v) <= 30  # 35 = 3.5 decimal-point misread (sample-verified)

def gender_match(bitmap, protos, year):
    if not bitmap:
        return None, None, None
    x = np.array(bitmap)
    best = {}
    for p in protos:
        d = int(np.abs(x - np.array(p['bitmap'])).sum())
        if p['gender'] not in best or d < best[p['gender']]:
            best[p['gender']] = d
    ranked = sorted(best.items(), key=lambda kv: kv[1])
    return ranked[0][0], ranked[0][1], (ranked[1][1] - ranked[0][1] if len(ranked) > 1 else None)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--work', default='/tmp/laneB/work')
    ap.add_argument('--out', default=os.path.join(ROOT, 'ocr-out/post/laneB-results.jsonl'))
    args = ap.parse_args()
    G = json.load(open(os.path.join(args.work, 'groups.json')))['groups']
    R = json.load(open(os.path.join(args.work, 'ocr-results.json')))
    protos = json.load(open(os.path.join(args.work, 'gender-prototypes.json')))
    by = {(v['gid'], v['col'], v['psm']): v['words'] for v in R.values()}
    # digit prototypes from dept_code cells (known labels, same font)
    digit_protos = []
    for g in G:
        for r in g['rows']:
            cd = r.get('code_digits') or []
            if r['dept_code'] and len(cd) == 6 and r['dept_code'].isdigit():
                for comp, d in zip(cd, r['dept_code']):
                    digit_protos.append((r['year'], d, np.array(comp['bitmap'])))
    print('digit prototypes', len(digit_protos))
    chk_protos = json.load(open(os.path.join(args.work, 'chk-prototypes.json')))
    def chk_template(r, col, part, kind):
        bm = (r.get('chk_bitmaps') or {}).get(f'{col}_{part}')
        if not bm:
            return None
        x = np.array(bm); best = {}
        for p in chk_protos:
            if p['kind'] != kind or p['year'] != r['year']:
                continue
            d = int(np.abs(x - np.array(p['bitmap'])).sum())
            if p['value'] not in best or d < best[p['value']]:
                best[p['value']] = d
        if not best:
            return None
        ranked = sorted(best.items(), key=lambda kv: kv[1])
        if ranked[0][1] > 100 or (len(ranked) > 1 and ranked[1][1] - ranked[0][1] < 15):
            return None
        return ranked[0][0]
    def numeric_value(r, key):
        comps = (r.get('numeric') or {}).get(key) or []
        if not comps or len(comps) > 5:
            return None
        out = []
        for comp in comps:
            if comp['h'] <= 4 and comp['w'] <= 4:
                out.append('.'); continue
            if comp['h'] <= 3:
                return None  # dash fragment
            x = np.array(comp['bitmap'])
            best = {}
            for year, d, bm in digit_protos:
                if year != r['year']:
                    continue
                dist = int(np.abs(x - bm).sum())
                if d not in best or dist < best[d]:
                    best[d] = dist
            if not best:
                return None
            ranked = sorted(best.items(), key=lambda kv: kv[1])
            if ranked[0][1] > 70 or (len(ranked) > 1 and ranked[1][1] - ranked[0][1] < 12):
                return None
            out.append(ranked[0][0])
        return ''.join(out)

    results = []
    for g in G:
        sub = g['subtype']
        for r in g['rows']:
            reasons, fields, extra = [], {}, {}
            # --- raw OCR text per column/subcell, per pass ---
            def cell_text(col, part):
                """part: 'all'|'top'|'bottom'. Returns {psm: (text, minconf)}"""
                out = {}
                for psm in (6, 11):
                    ws = by.get((g['gid'], col, psm))
                    if ws is None:
                        continue
                    div = r['divider_y'] - g['y_start']
                    sel = [w for w in ws
                           if r['row_y0']-g['y_start'] < w['cy'] < r['row_y1']-g['y_start']]
                    if part == 'top':
                        sel = [w for w in sel if w['cy'] < div]
                    elif part == 'bottom':
                        sel = [w for w in sel if w['cy'] >= div]
                    # keep tesseract reading order (wrap lines)
                    out[psm] = (''.join(w['text'] for w in sel),
                                min([w['conf'] for w in sel], default=None))
                return out

            def resolve(col, part, norm, ok, label, numeric=False, chk_kind=None):
                """Return value or None (pending, reason appended)."""
                if part not in r['cells'][col]:
                    if part == 'top' and col == 'mul6':
                        part = 'all'
                    else:
                        return None
                ink = r['cells'][col][part]
                if ink['n'] == 0:
                    return None  # merged/blank subcell, no value printed
                if is_dash(ink):
                    return '--'
                texts = cell_text(col, part)
                cands = {}
                for psm, (t, conf) in texts.items():
                    v = norm(t)
                    if ok(v):
                        cands.setdefault(v, []).append((psm, conf))
                tmpl = numeric_value(r, f'{col}_{part}') if numeric else None
                if chk_kind:
                    ct = chk_template(r, col, part, chk_kind)
                    if ct is not None:
                        tmpl = ct
                if tmpl is not None:
                    tmpl = norm(tmpl)
                    if not ok(tmpl):
                        tmpl = None
                if len(cands) == 1:
                    v = next(iter(cands))
                    if tmpl is not None and tmpl != v:
                        if '.' in tmpl and tmpl.replace('.', '') == v:
                            extra.setdefault('numeric_template_used', []).append(label)
                            return tmpl
                        reasons.append(f'{label}_ocr_template_disagree:{v}vs{tmpl}')
                        return None
                    if tmpl == v:
                        return v
                    if len(cands[v]) == 1 and len(texts) > 1:
                        # only one pass produced a valid value; other pass
                        # produced something invalid/empty -> require conf
                        conf = cands[v][0][1]
                        if conf is None or conf < 60:
                            reasons.append(f'{label}_single_pass_lowconf:{texts}')
                            return None
                    return v
                if tmpl is not None:
                    extra.setdefault('numeric_template_used', []).append(label)
                    return tmpl
                if len(cands) > 1:
                    reasons.append(f'{label}_pass_disagree:{sorted(cands)}')
                    return None
                reasons.append(f'{label}_unread:{ {p:t for p,(t,c) in texts.items()} }')
                return None

            # identity
            fields['dept_code'] = r['dept_code']
            if not r['dept_code'] or not re.fullmatch(r'\d{6}', r['dept_code']):
                cd = r.get('code_digits') or []
                filled = None
                if len(cd) == 6:
                    digits = []
                    for comp in cd:
                        x = np.array(comp['bitmap']); best = {}
                        for year, d, bm in digit_protos:
                            if year != r['year']:
                                continue
                            dist = int(np.abs(x - bm).sum())
                            if d not in best or dist < best[d]:
                                best[d] = dist
                        ranked = sorted(best.items(), key=lambda kv: kv[1]) if best else []
                        if ranked and ranked[0][1] <= 70 and (len(ranked) == 1 or ranked[1][1] - ranked[0][1] >= 12):
                            digits.append(ranked[0][0])
                    if len(digits) == 6:
                        filled = ''.join(digits)
                if filled and filled[:3] == r['school_code']:
                    fields['dept_code'] = filled
                    extra['dept_code_template'] = filled
                else:
                    reasons.append('dept_code_missing')
            elif fields['dept_code'][:3] != r['school_code']:
                reasons.append('dept_code_prefix_mismatch')
            if r['dept_code_inferred']:
                reasons.append('dept_code_inferred')
            gen, gdist, gmargin = gender_match(r.get('gender_bitmap'), protos, r['year'])
            if gen and gdist <= 180 and (gmargin or 0) >= 25:
                fields['gender'] = gen
            else:
                fields['gender'] = None
                reasons.append(f'gender_template_weak:{gen},{gdist},{gmargin}')
            extra['gender_template'] = {'match': gen, 'dist': gdist, 'margin': gmargin}
            # name / instrument (cross-check / extra, not formal name)
            name_texts = cell_text('name', 'all')
            extra['name_reocr'] = name_texts.get(6, ('', None))[0] or None
            if sub == 'music':
                inst = cell_text('instrument', 'all').get(6, ('', None))[0]
                ink = r['cells']['instrument']['all']
                extra['instrument'] = None if ink['n'] == 0 else (inst or None)
                if ink['n'] > 0 and not inst:
                    reasons.append('instrument_unread')
            # quota
            qtexts = cell_text('quota', 'all')
            q = qtexts.get(6, ('', None))[0]
            if q.isdigit() and 0 < int(q) <= 300:
                fields['quota'] = int(q)
            else:
                fields['quota'] = None
                reasons.append(f'quota_unread:{q!r}')
            # chk / mul
            nchk = 7 if sub == 'apcs' else 6
            chk_top, chk_bot, mul_top, mul_bot = [], [], [], []
            for i in range(nchk):
                chk_top.append(resolve(f'chk{i}', 'top', norm_chk,
                                       lambda v: chk_ok(v, 'level'), f'chk{i}_top', chk_kind='level'))
                if sub == 'apcs' and i == 6:
                    chk_bot.append(None)
                else:
                    kind = 'listening' if i == 5 else ('apcs_grade' if sub == 'apcs' else 'level')
                    chk_bot.append(resolve(f'chk{i}', 'bottom', norm_chk,
                                           lambda v, k=kind: chk_ok(v, k), f'chk{i}_bottom', numeric=(sub=='apcs'), chk_kind=(None if sub=='apcs' else kind)))
            for i in range(7):
                if i == 6:
                    mul_top.append(resolve('mul6', 'all', norm_mul, mul_ok, 'mul6', numeric=True))
                    mul_bot.append(None)
                else:
                    mul_top.append(resolve(f'mul{i}', 'top', norm_mul, mul_ok, f'mul{i}_top', numeric=True))
                    mul_bot.append(resolve(f'mul{i}', 'bottom', norm_mul, mul_ok, f'mul{i}_bottom', numeric=True))
            # map top -> general semantics
            for i, sname in enumerate(SUBJECTS):
                fields[f'chk_{sname}'] = chk_top[i]
                fields[f'mul_{sname}'] = None if mul_top[i] in (None, '--') else float(mul_top[i])
                fields[f'mul_{sname}_raw'] = mul_top[i]
            fields['chk_listening'] = chk_bot[5] if sub != 'apcs' else resolve(
                'chk6', 'all', norm_chk, lambda v: chk_ok(v, 'listening'), 'chk_listening', chk_kind='listening')
            fields['mul_combo'] = None if mul_top[6] in (None, '--') else float(mul_top[6])
            fields['mul_combo_raw'] = mul_top[6]
            # bottom -> extra
            if sub == 'apcs':
                # merged cells: concept under chk0-2, practice under chk3-5
                def merged(vals, label):
                    got = [v for v in vals if v is not None]
                    if len(set(got)) > 1:
                        reasons.append(f'{label}_merged_conflict:{got}')
                        return None
                    return got[0] if got else None
                extra['apcs_chk'] = {
                    '觀念題': merged(chk_bot[0:3], 'apcs_chk_concept'),
                    '實作題': merged(chk_bot[3:6], 'apcs_chk_practice')}
                extra['apcs_mul'] = {
                    '觀念題': merged(mul_bot[0:3], 'apcs_mul_concept'),
                    '實作題': merged(mul_bot[3:6], 'apcs_mul_practice')}
            else:
                tech = TECH[sub]
                extra['tech_chk'] = {tech[i]: chk_bot[i] for i in range(len(tech))}
                extra['tech_mul'] = {tech[i]: (None if mul_bot[i] in (None, '--') else float(mul_bot[i]))
                                     for i in range(len(tech))}
                extra['tech_mul_raw'] = {tech[i]: mul_bot[i] for i in range(len(tech))}
            # sieve
            nsieve = 6 if sub == 'apcs' else 11
            sieve = [resolve(f'sieve{i}', 'all', norm_sieve, sieve_ok, f'sieve{i}')
                     for i in range(1, nsieve+1)]
            for i in range(6):
                fields[f'sieve_{i+1}'] = sieve[i]
            if nsieve > 6:
                extra['sieve_7_11'] = sieve[6:]
            # sieve sequence: no value after '--' (blank None already pending)
            seen_dash = False
            for v in sieve:
                if v == '--':
                    seen_dash = True
                elif v is not None and seen_dash:
                    extra['sieve_sequence_gap'] = True  # printed pattern in art
                    break
            # tiebreak by ink: star h~6 n~20-29, dash h1 n~10
            tink = r['cells']['tiebreak']['all']
            if tink['h'] >= 4 and tink['n'] >= 15:
                fields['tiebreak_star'] = True
            elif is_dash(tink):
                fields['tiebreak_star'] = False
            else:
                fields['tiebreak_star'] = None
                reasons.append(f'tiebreak_ink_ambiguous:{tink}')
            # nulls in mapped fields that are not '--' semantics -> pending
            for k, v in list(fields.items()):
                if v is None and not k.startswith('mul_'):
                    if not any(k in x or x.startswith(k) for x in reasons):
                        reasons.append(f'{k}_null')
            decision = 'accept_mapped' if not reasons else 'pending'
            results.append({
                'year': r['year'], 'school_code': r['school_code'],
                'dept_code': fields['dept_code'], 'block_category': r['block_category'],
                'block_title': r['block_title'], 'subtype': sub,
                'source_file': r['source_file'], 'row_y0': r['row_y0'],
                'decision': decision, 'reasons': reasons,
                'fields': fields, 'extra_fields': extra,
                'fit_score': g['fit_score'], 'dx': g['dx'],
            })
    with open(args.out, 'w', encoding='utf-8') as fh:
        for r in results:
            fh.write(json.dumps(r, ensure_ascii=False) + '\n')
    print(len(results), collections.Counter(r['decision'] for r in results))
    print(collections.Counter(r['subtype'] for r in results))
    print('accept by subtype', collections.Counter(
        r['subtype'] for r in results if r['decision'] == 'accept_mapped'))
    rc = collections.Counter(x.split(':')[0] for r in results for x in r['reasons'])
    for k, v in rc.most_common(30):
        print(k, v)

if __name__ == '__main__':
    main()
