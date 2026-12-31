#!/usr/bin/env python3
"""RepairC: extract per-cell ink bitmaps for ALL sieve_standard_ocr rows (256 PNGs).

Geometry: general/hope/youth -> laneA-geometry 25-col v_lines;
other/apcs -> laneB groups (music/art/sport/apcs templates, divider_y for
top=學測 / bottom=術科·APCS subrows). Cell bitmap: binarize<128, strip
gridline edge bars (edge row/col ink frac>0.6), ink-bbox crop, md5 hash.
Output: /tmp/repairC/cells.jsonl.gz  {id, field, hash, w,h,n, bits(b64 packed)}
DB labels come from /tmp/repairC/db_rows.json (read-only export).
"""
import base64, collections, gzip, hashlib, json, os
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
db = json.load(open('/tmp/repairC/db_rows.json'))
geo = json.load(open(os.path.join(ROOT, 'ocr-out/post/laneA-geometry.json')))
groups = json.load(open(os.path.join(ROOT, 'laneB-work/groups.json')))['groups']
laneB = {}
for g in groups:
    for r in g['rows']:
        laneB[(r['source_file'], r['row_y0'])] = (g, r)

COLS25 = ['code','gender','name','quota',
 'chk_chinese','chk_english','chk_math_a','chk_math_b','chk_social','chk_science','chk_listening',
 'mul_chinese','mul_english','mul_math_a','mul_math_b','mul_social','mul_science','mul_combo',
 'sieve_1','sieve_2','sieve_3','sieve_4','sieve_5','sieve_6','tiebreak']
SUBJ = ['chinese','english','math_a','math_b','social','science']

def cell_bitmap(dark, x0, x1, y0, y1):
    c = dark[max(y0,0):y1, max(x0,0):x1].copy()
    if c.size == 0:
        return None
    # remove gridlines anywhere in cell: full-height vertical / full-width
    # horizontal bars (frac>0.85); glyph columns never reach this (digit '1'
    # col frac ~0.55 of cell height, chk chars <0.85)
    if c.shape[0] > 4:
        c[:, c.mean(axis=0) > 0.85] = False
    if c.shape[1] > 4:
        c[c.mean(axis=1) > 0.85, :] = False
    ys, xs = np.where(c)
    if len(ys) == 0:
        return {'hash': 'EMPTY', 'w': 0, 'h': 0, 'n': 0, 'bits': ''}
    crop = c[ys.min():ys.max()+1, xs.min():xs.max()+1]
    packed = np.packbits(crop)
    return {'hash': hashlib.md5(crop.tobytes() + str(crop.shape).encode()).hexdigest()[:16],
            'w': int(crop.shape[1]), 'h': int(crop.shape[0]), 'n': int(crop.sum()),
            'bits': base64.b64encode(packed.tobytes()).decode()}

by_file = collections.defaultdict(list)
for r in db: by_file[r['source_file']].append(r)

out = gzip.open('/tmp/repairC/cells.jsonl.gz', 'wt')
stats = collections.Counter()
for src, rows in sorted(by_file.items()):
    im = Image.open(os.path.join(ROOT, 'png', src)).convert('L')
    dark = np.array(im) < 128
    for r in rows:
        y0, y1 = r['row_y0'], r['row_y1']
        cells = {}  # field -> (x0,x1,cy0,cy1)
        if r['block_category'] in ('general', 'hope', 'youth_savings'):
            v = geo[src]['v']
            for i, col in enumerate(COLS25):
                if col == 'name': continue
                cells[col] = (v[i]+2, v[i+1]-1, y0+2, y1-1)
        else:
            g, lr = laneB.get((src, y0), (None, None))
            if g is None:
                stats['no_laneB_geometry'] += 1; continue
            v, cols, div = g['v_lines'], g['cols'], lr['divider_y']
            ci = {c: i for i, c in enumerate(cols)}
            def rng(col, part='all'):
                x0, x1 = v[ci[col]]+2, v[ci[col]+1]-1
                if part == 'top': return (x0, x1, y0+2, div-1)
                if part == 'bottom': return (x0, x1, div+2, y1-1)
                return (x0, x1, y0+2, y1-1)
            cells['code'] = rng('code'); cells['gender'] = rng('gender')
            cells['quota'] = rng('quota'); cells['tiebreak'] = rng('tiebreak')
            if 'instrument' in ci: cells['instrument'] = rng('instrument')
            for i, s in enumerate(SUBJ):
                cells[f'chk_{s}'] = rng(f'chk{i}', 'top')
                cells[f'mul_{s}'] = rng(f'mul{i}', 'top')
                cells[f'bot_chk{i}'] = rng(f'chk{i}', 'bottom')
                cells[f'bot_mul{i}'] = rng(f'mul{i}', 'bottom')
            if r['block_category'] == 'apcs':
                cells['chk_listening'] = rng('chk6', 'all')
            else:
                cells['chk_listening'] = rng('chk5', 'bottom')
            cells['mul_combo'] = rng('mul6', 'all')
            for i in range(1, 7):
                cells[f'sieve_{i}'] = rng(f'sieve{i}', 'all')
            for i in range(7, 12):
                if f'sieve{i}' in ci: cells[f'sieve_{i}'] = rng(f'sieve{i}', 'all')
        for field, (x0, x1, cy0, cy1) in cells.items():
            b = cell_bitmap(dark, x0, x1, cy0, cy1)
            if b is None: continue
            out.write(json.dumps({'id': int(r['id']), 'field': field, **b}) + '\n')
            stats[field] += 1
    stats['files'] += 1
out.close()
print(stats)
