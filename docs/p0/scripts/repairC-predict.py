#!/usr/bin/env python3
"""RepairC prediction: per-cell value from bitmap evidence, diff vs DB.

Evidence order: AI hash verdict > shape (dash h<=3 vs tall) > exact-hash
majority (n>=3, share>=0.6, shape-consistent) > 1NN template (chk/gender/
listening) / digit-component classifier (mul/quota/code).
Sieve: hash majority / shape only (rare hashes keep DB, marked unverified).
Inputs: /tmp/repairC/{db_rows.json,cells.jsonl.gz,verdicts.json,sheets2/manifest.json}
Output: /tmp/repairC/predictions.jsonl {id,field,db,pred,method,conf}
"""
import base64, collections, gzip, json, re
import numpy as np
from PIL import Image

db = {int(r['id']): r for r in json.load(open('/tmp/repairC/db_rows.json'))}
cells = [json.loads(l) for l in gzip.open('/tmp/repairC/cells.jsonl.gz', 'rt')]
man = json.load(open('/tmp/repairC/sheets2/manifest.json'))
ver = json.load(open('/tmp/repairC/verdicts.json'))
VERDICT = {}
for p, vs in ver.items():
    for i, v in enumerate(vs):
        VERDICT[(p, man[p][i]['hash'])] = v
# sieve AI verdicts (fuzzy-flag + majority-diff hashes, 326)
sman = json.load(open('/tmp/repairC/sievesheets/manifest.json'))
sver = json.load(open('/tmp/repairC/sieve_verdicts.json'))
for i, v in enumerate(sver):
    VERDICT[('sieve', sman[i]['hash'])] = v
lman = json.load(open('/tmp/repairC/sieve_leak_manifest.json'))
lver = json.load(open('/tmp/repairC/sieve_leak_verdicts.json'))
for i, v in enumerate(lver):
    VERDICT[('sieve', lman[i]['hash'])] = v
# AI single-cell overrides confirmed on original-image crops (acceptance/spot checks)
VERDICT[('sieve', '73a2e1248f8189ae')] = '英文10'   # id7383 sieve_3, DB 英文16
VERDICT[('bot_mul', '7e8899290be39cff')] = '10'     # id5234 APCS mul, majority 16 wrong

SUBJ = ['chinese','english','math_a','math_b','social','science']
def label(r, f):
    if f == 'code': return r['dept_code']
    if f == 'gender': return r['gender']
    if f == 'quota': return None if r['quota'] is None else str(r['quota'])
    if f == 'tiebreak': return '*' if r['tiebreak_star'] else '--'
    if f.startswith('mul_'):
        v = r[f]; return '--' if v is None else ('%g' % float(v))
    if f in ('sieve_7','sieve_8','sieve_9','sieve_10','sieve_11'):
        s = (r['extra_fields'] or {}).get('sieve_7_11') or []
        i = int(f.split('_')[1]) - 7
        return s[i] if i < len(s) else None
    if f.startswith('chk_') or f.startswith('sieve_'): return r.get(f)
    if f == 'instrument': return (r['extra_fields'] or {}).get('instrument')
    if f.startswith('bot_chk') or f.startswith('bot_mul'):
        ex = r['extra_fields'] or {}; i = int(f[-1])
        if r['block_category'] == 'apcs':
            d = ex.get('apcs_chk' if 'chk' in f else 'apcs_mul') or {}
            if i == 1: return d.get('觀念題')   # merged cell, value printed in center column
            if i == 4: return d.get('實作題')
            return None
        tech = {'music':['主修','副修','樂理','視唱','聽寫'],
                'art':['素描','彩繪技法','創意表現','水墨書畫','美術鑑賞'],
                'sport':['體育百分等級']}
        # subtype from block_title
        t = r.get('block_title') or ''
        sub = 'music' if ('音樂' in t or '童樂' in t) else 'art' if '美術' in t else 'sport'
        if i >= len(tech[sub]): return None
        d = ex.get('tech_chk' if 'chk' in f else 'tech_mul') or {}
        v = d.get(tech[sub][i])
        if 'mul' in f: return '--' if v is None else ('%g' % float(v))
        return v
    return None

def pool(f):
    if f.startswith('chk_') and f != 'chk_listening': return 'chk'
    if f.startswith('mul_'): return 'mul'
    if f.startswith('sieve_'): return 'sieve'
    if f.startswith('bot_chk'): return 'bot_chk'
    if f.startswith('bot_mul'): return 'bot_mul'
    return f

lib = collections.defaultdict(collections.Counter); rep = {}
for c in cells:
    lab = label(db[c['id']], c['field'])
    if lab is None: continue
    k = (pool(c['field']), c['hash']); lib[k][lab] += 1; rep.setdefault(k, c)

def bitmap(c):
    if not c['w']: return np.zeros((1, 1), bool)
    bits = np.unpackbits(np.frombuffer(base64.b64decode(c['bits']), dtype=np.uint8))
    return bits[:c['w']*c['h']].reshape(c['h'], c['w']).astype(bool)

def pad_feat(c, W, H):
    b = bitmap(c); canvas = np.zeros((H, W), np.uint8)
    h, w = min(b.shape[0], H), min(b.shape[1], W)
    canvas[(H-h)//2:(H-h)//2+h, (W-w)//2:(W-w)//2+w] = b[:h, :w]
    return canvas.flatten()

# --- 1NN prototypes from pure frequent hashes (+ AI verdict hashes) ---
def build_protos(p, W, H, min_n=20, min_share=0.95):
    protos = []
    for (pp, h), cnt in lib.items():
        if pp != p: continue
        n = sum(cnt.values()); lab, lc = cnt.most_common(1)[0]
        if (p, h) in VERDICT:
            protos.append((h, VERDICT[(p, h)]))
        elif n >= min_n and lc / n >= min_share:
            protos.append((h, lab))
    if not protos: return None
    PF = np.stack([pad_feat(rep[(p, h)], W, H) for h, _ in protos])
    return protos, PF, [l for _, l in protos]

PROTOS = {'chk': build_protos('chk', 34, 20), 'gender': build_protos('gender', 54, 44, 5, 1.0),
          'chk_listening': build_protos('chk_listening', 20, 16, 5, 0.9),
          'instrument': build_protos('instrument', 110, 24, 10**9)}
def knn(p, c, W, H):
    protos, PF, PL = PROTOS[p]
    f = pad_feat(c, W, H)
    d = np.abs(PF.astype(int) - f).sum(axis=1)
    best = {}
    for idx in np.argsort(d):
        if PL[idx] not in best: best[PL[idx]] = int(d[idx])
        if len(best) >= 2: break
    items = sorted(best.items(), key=lambda x: x[1])
    return items[0][0], items[0][1], (items[1][1] if len(items) > 1 else 9999)

# --- digit component classifier ---
def components(c):
    b = bitmap(c); seen = np.zeros_like(b); comps = []
    H, W = b.shape
    for yy in range(H):
        for xx in range(W):
            if b[yy, xx] and not seen[yy, xx]:
                stack, pts = [(yy, xx)], []; seen[yy, xx] = True
                while stack:
                    cy, cx = stack.pop(); pts.append((cy, cx))
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            ny, nx = cy+dy, cx+dx
                            if 0 <= ny < H and 0 <= nx < W and b[ny, nx] and not seen[ny, nx]:
                                seen[ny, nx] = True; stack.append((ny, nx))
                ys = [p[0] for p in pts]; xs = [p[1] for p in pts]
                comps.append({'x0': min(xs), 'x1': max(xs), 'y0': min(ys), 'y1': max(ys),
                              'n': len(pts), 'pts': pts})
    comps = [x for x in comps if x['n'] >= 2]
    comps.sort(key=lambda x: x['x0'])
    return comps

def comp_feat(comp):
    h, w = comp['y1']-comp['y0']+1, comp['x1']-comp['x0']+1
    canvas = np.zeros((16, 12), np.uint8)
    for (yy, xx) in comp['pts']:
        if yy-comp['y0'] < 16 and xx-comp['x0'] < 12:
            canvas[yy-comp['y0'], xx-comp['x0']] = 1
    return canvas.flatten(), w, h

# harvest digit protos from mul/quota cells with pure frequent hash + comp count == len(label)
digit_protos = collections.defaultdict(list)
for c in cells:
    if pool(c['field']) not in ('mul', 'quota'): continue
    lab = label(db[c['id']], c['field'])
    if not lab or lab == '--' or '.' in lab: continue
    cnt = lib[(pool(c['field']), c['hash'])]
    n = sum(cnt.values())
    if n < 10 or cnt.most_common(1)[0][0] != lab or cnt[lab] / n < 0.9: continue
    comps = components(c)
    if len(comps) != len(lab): continue
    for comp, ch in zip(comps, lab):
        if len(digit_protos[ch]) < 60:
            digit_protos[ch].append(comp_feat(comp)[0])
DP = {ch: np.stack(v) for ch, v in digit_protos.items() if v}
print('digit protos', {k: len(v) for k, v in DP.items()})

def read_number(c):
    """Return (string, max_dist, min_margin) or (None,...). '.' = small low component."""
    comps = components(c)
    if not comps: return None, 999, 0
    out, maxd, minmargin = '', 0, 9999
    for comp in comps:
        f, w, h = comp_feat(comp)
        if h <= 3 and w <= 3 and comp['y0'] >= 6:  # decimal point (relative to bbox top)
            out += '.'; continue
        dists = sorted((int(np.abs(P.astype(int) - f).sum(axis=1).min()), ch) for ch, P in DP.items())
        out += dists[0][1]; maxd = max(maxd, dists[0][0])
        if len(dists) > 1: minmargin = min(minmargin, dists[1][0] - dists[0][0])
    return out, maxd, minmargin

# sieve canonical for equivalence compare
TOK = {'國':'國文','英':'英文','社':'社會','自':'自然','數A':'數學A','數B':'數學B','數':'數學'}
def canon_sieve(v):
    if not v: return v
    v = v.replace('(', '').replace(')', '')
    m = re.fullmatch(r'(.+?)(\d+(?:\.\d+)?)', v)
    if not m: return v
    body, score = m.groups()
    parts = body.split('+')
    toks = []
    for part in parts:
        if part in TOK: toks.append(TOK[part])
        elif re.fullmatch(r'(國|英|社|自|數[AB]?)+', part) and len(part) > 1:
            toks += [TOK[t] for t in re.findall(r'數[AB]?|國|英|社|自', part)]
        else: toks.append(part)
    return '+'.join(toks) + score

LEVELS = {'頂標','前標','均標','後標','底標'}
INSTR_CANON = {'鋼琴','聲樂','小提琴','長笛','大提琴','長號','中提琴','小號','法國號','擊樂',
 '理論作曲','薩克斯管','雙簧管','低音提琴','低音號','低音管','單簧管(豎笛)','上低音號',
 '古典吉他','豎琴','直笛','箏','南胡'}
INSTR_GARBLED = {'長苗':'長笛','了莽克斯管':'薩克斯管','鋼到':'鋼琴','鋼瑪':'鋼琴','鋼雁':'鋼琴',
 '譽琴':'鋼琴','雙辣管':'雙簧管','雙鞭管':'雙簧管','雙著管':'雙簧管','雙黃管':'雙簧管',
 '做音提琴':'低音提琴','估音提琴':'低音提琴','做音號':'低音號','做音管':'低音管',
 '上頌音號':'上低音號','上位音號':'上低音號','單籟窒荳苗)':'單簧管(豎笛)',
 '單千窒荳苗》':'單簧管(豎笛)','罩鼻管(堅笛)':'單簧管(豎笛)','暢黃管(堅笛)':'單簧管(豎笛)',
 '小提人琴':'小提琴','豎共':'豎琴','豎蕊':'豎琴','豎世':'豎琴','南蝴':'南胡','直箇':'直笛','大提雁':'大提琴'}
out = open('/tmp/repairC/predictions.jsonl', 'w')
stats = collections.Counter()
for c in cells:
    r = db[c['id']]; f = c['field']; p = pool(f); lab = label(r, f)
    if lab is None and f not in ('instrument',): continue
    pred, method, conf = None, None, None
    dash_shape = c['h'] <= 3
    if p == 'gender':
        lab1, d1, d2 = knn('gender', c, 54, 44)
        if d2 - d1 >= 40:
            pred, method, conf = lab1, f'knn_override d={d1} margin={d2-d1}', 'medium'
    if pred is not None:
        pass
    elif (p, c['hash']) in VERDICT:
        pred, method, conf = VERDICT[(p, c['hash'])], 'ai_hash_verdict', 'high'
    elif p in ('chk', 'mul', 'tiebreak', 'chk_listening', 'sieve', 'bot_chk', 'bot_mul') and dash_shape:
        pred, method, conf = '--', 'shape_dash', 'high'
    else:
        if p == 'instrument' and lab in INSTR_GARBLED:
            pred, method, conf = INSTR_GARBLED[lab], 'garbled_dict', 'medium'
        elif p == 'instrument' and lab in INSTR_CANON:
            pred, method, conf = lab, 'canon_keep', 'medium'
        quota_suspect = (p == 'quota' and c['w'] >= 13 and lab and len(str(lab)) < round(c['w'] / 7.5))
        cnt = lib.get((p, c['hash']), collections.Counter()) if pred is None and p != 'instrument' and not quota_suspect else collections.Counter()
        n = sum(cnt.values())
        if n >= 3:
            maj, mc = cnt.most_common(1)[0]
            if mc / n >= (0.75 if p == 'sieve' else 0.6) and not (p == 'sieve' and n < 5) and not (maj == '--' and not dash_shape):
                pred, method, conf = maj, f'hash_majority {mc}/{n}', 'high' if mc/n >= 0.9 else 'medium'
        if pred is None:
            if p == 'chk' and not dash_shape:
                lab1, d1, d2 = knn('chk', c, 34, 20)
                if lab1 in LEVELS and d2 - d1 >= 8:
                    pred, method, conf = lab1, f'knn d={d1} margin={d2-d1}', 'medium'
            elif p in ('mul', 'quota', 'bot_mul') and not dash_shape:
                s, maxd, margin = read_number(c)
                # width guard: merged-digit components truncate (quota 64->6);
                # decimal-point merged (mul 2.5->25) keep DB
                ndig = len(s.replace('.', '')) if s else 0
                if (s and re.fullmatch(r'\d+(\.\d)?', s) and maxd <= 18 and margin >= 4
                        and ndig >= round(c['w'] / 7.5)
                        and not (p == 'mul' and float(s) > 30)
                        and not (lab and '.' in str(lab) and s == str(lab).replace('.', ''))):
                    pred, method, conf = s, f'digit_comp maxd={maxd} margin={margin}', 'medium'
            elif p == 'quota' and c['w'] >= 13:
                # merged digits: split bitmap at ink-valley columns into round(w/7.5) parts
                b = bitmap(c); k = round(c['w'] / 7.5)
                colsum = b.sum(axis=0); bounds = [0]
                for j in range(1, k):
                    lo, hi = int(c['w']*j/k)-3, int(c['w']*j/k)+3
                    bounds.append(lo + int(np.argmin(colsum[lo:hi+1])))
                bounds.append(c['w']); digits = ''; ok = True
                for a, bb in zip(bounds, bounds[1:]):
                    sub = b[:, a:bb]; ys, xs = np.where(sub)
                    if len(ys) == 0: ok = False; break
                    crop = sub[ys.min():ys.max()+1, xs.min():xs.max()+1]
                    canvas = np.zeros((16, 12), np.uint8)
                    hh, ww = min(crop.shape[0], 16), min(crop.shape[1], 12)
                    canvas[:hh, :ww] = crop[:hh, :ww]
                    f = canvas.flatten()
                    dists = sorted((int(np.abs(P.astype(int)-f).sum(axis=1).min()), ch) for ch, P in DP.items())
                    if dists[0][0] > 20 or dists[1][0]-dists[0][0] < 4: ok = False; break
                    digits += dists[0][1]
                if ok and digits != lab:
                    pred, method, conf = digits, 'digit_split', 'medium'
            elif p == 'gender':
                lab1, d1, d2 = knn('gender', c, 54, 44)
                if d2 - d1 >= 20:
                    pred, method, conf = lab1, f'knn d={d1} margin={d2-d1}', 'medium'
            elif p == 'chk_listening' and not dash_shape:
                lab1, d1, d2 = knn('chk_listening', c, 20, 16)
                if lab1 in ('A','B','C') and d2 - d1 >= 8:
                    pred, method, conf = lab1, f'knn d={d1} margin={d2-d1}', 'medium'
            elif p == 'instrument':
                lab1, d1, d2 = knn('instrument', c, 110, 24)
                if d2 - d1 >= 150:
                    pred, method, conf = lab1, f'knn d={d1} margin={d2-d1}', 'medium'
            elif p == 'code':
                s, maxd, margin = read_number(c)
                if s and re.fullmatch(r'\d{6}', s) and maxd <= 15 and margin >= 6:
                    pred, method, conf = s, f'digit_comp maxd={maxd} margin={margin}', 'medium'
    if c['hash'] == 'EMPTY':
        pred, method, conf = lab, 'unverified_geometry_empty', 'low'
    if pred is None:
        pred, method, conf = lab, 'unverified_keep_db', 'low'
    # equivalence: sieve canonical, mul numeric
    equiv = (pred == lab) or (p == 'sieve' and canon_sieve(pred or '') == canon_sieve(lab or ''))
    stats[(p, method.split()[0], 'same' if equiv else 'DIFF')] += 1
    out.write(json.dumps({'id': c['id'], 'field': f, 'pool': p, 'db': lab, 'pred': pred,
                          'method': method, 'conf': conf, 'diff': not equiv,
                          'hash': c['hash'], 'w': c['w'], 'h': c['h']}, ensure_ascii=False) + '\n')
out.close()
for k in sorted(stats): print(k, stats[k])
