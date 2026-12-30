#!/usr/bin/env python3
"""Lane B: prepare column strips for other/apcs/unknown pending_template rows.

Geometry: per-subtype column templates (measured from original PNGs, see
reports/laneB-template-mapping.md) fitted per table by dx search maximizing
dark fraction at expected vertical boundaries. Strips follow ocr-pipeline.mjs
method (binarize<128, gridlines removed, 3x upscale, MinFilter, 12px border),
cropped to the table's data rows; non-row y bands are blanked.
Outputs manifest.json + strips/*.png in --out dir. No DB access.
"""
import argparse, collections, json, os, sys
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import block_detect as bd

TEMPLATES = {
    'music': [9,90,168,553,632,731,772,812,852,892,932,992,1033,1073,1113,1153,1193,1233,1293,1392,1490,1588,1685,1783,1880,1978,2075,2173,2271,2368,2486],
    'art':   [9,89,167,549,628,707,785,862,940,1018,1097,1176,1253,1331,1409,1487,1565,1643,1741,1838,1935,2032,2128,2225,2322,2419,2516,2612,2709,2826],
    'sport': [9,89,167,549,628,707,785,862,940,1018,1097,1176,1253,1331,1409,1487,1565,1643,1741,1838,1935,2032,2128,2225,2322,2419,2516,2612,2709,2826],
    'apcs':  [9,89,165,538,615,655,694,734,773,812,851,910,950,990,1029,1068,1108,1147,1206,1322,1437,1552,1665,1778,1891,2006],
}
TEMPLATES_111 = {
    'apcs': [11,90,165,532,608,648,687,727,771,815,859,917,957,996,1035,1079,1123,1167,1225,1341,1452,1563,1674,1785,1896,2008],
}
def columns(sub):
    if sub == 'music':
        return (['code','gender','name','quota','instrument']
                + [f'chk{i}' for i in range(6)] + [f'mul{i}' for i in range(7)]
                + [f'sieve{i}' for i in range(1,12)] + ['tiebreak'])
    if sub in ('art','sport'):
        return (['code','gender','name','quota']
                + [f'chk{i}' for i in range(6)] + [f'mul{i}' for i in range(7)]
                + [f'sieve{i}' for i in range(1,12)] + ['tiebreak'])
    return (['code','gender','name','quota']
            + [f'chk{i}' for i in range(7)] + [f'mul{i}' for i in range(7)]
            + [f'sieve{i}' for i in range(1,7)] + ['tiebreak'])

def subtype(r):
    if r['block_category'] == 'apcs':
        return 'apcs'
    if r['block_category'] == 'unknown':  # 113/114_028, visually verified
        return 'music' if r['dept_code'] == '028012' else 'art'
    t = r['block_title'] or ''
    if '音樂' in t or '童樂' in t:
        return 'music'
    if '美術' in t:
        return 'art'
    return 'sport'  # 體育/巔育 + 4 garbled-title rows (visually 體育)

def bitmap(b, x0, x1, y0, y1, size=(20,20)):
    cell = b[y0:y1, x0:x1] < 128
    ys, xs_ = np.where(cell)
    if not len(ys):
        return None
    crop = cell[ys.min():ys.max()+1, xs_.min():xs_.max()+1].astype(np.uint8) * 255
    img = Image.fromarray(255 - crop).resize(size, Image.LANCZOS)
    return (np.array(img) < 160).astype(int).flatten().tolist()

def components(b, x0, x1, y0, y1):
    cell = b[y0:y1, x0:x1] < 128
    seen = np.zeros_like(cell, dtype=bool)
    comps = []
    H, W = cell.shape
    for yy in range(H):
        for xx in range(W):
            if cell[yy, xx] and not seen[yy, xx]:
                stack, pts = [(yy, xx)], []
                seen[yy, xx] = True
                while stack:
                    cy, cx = stack.pop(); pts.append((cy, cx))
                    for dy in (-1,0,1):
                        for dx in (-1,0,1):
                            ny, nx = cy+dy, cx+dx
                            if 0 <= ny < H and 0 <= nx < W and cell[ny, nx] and not seen[ny, nx]:
                                seen[ny, nx] = True; stack.append((ny, nx))
                ys = [p[0] for p in pts]; xs_ = [p[1] for p in pts]
                comps.append({'x0': min(xs_), 'x1': max(xs_), 'y0': min(ys), 'y1': max(ys),
                              'n': len(pts), 'pts': pts})
    comps.sort(key=lambda c: c['x0'])
    out = []
    for c in comps:
        h, w = c['y1']-c['y0']+1, c['x1']-c['x0']+1
        if c['n'] < 3:
            continue
        crop = np.zeros((h, w), dtype=np.uint8)
        for (yy, xx) in c['pts']:
            crop[yy-c['y0'], xx-c['x0']] = 255
        img = Image.fromarray(255-crop).resize((14, 20), Image.LANCZOS)
        out.append({'bitmap': (np.array(img) < 160).astype(int).flatten().tolist(),
                    'w': w, 'h': h, 'n': c['n']})
    return out

def numeric_cells(b, xs, ci, cols, r, div, cells=None):
    out = {}
    targets = [('quota','all')] + [(f'mul{i}', p) for i in range(7) for p in ('top','bottom','all')] \
        + [(f'chk{i}','bottom') for i in range(7)]
    for col, part in targets:
        if col not in ci:
            continue
        x0, x1 = xs[ci[col]]+2, xs[ci[col]+1]-1
        if part == 'all':
            y0, y1 = r['row_y0']+2, r['row_y1']-1
        elif part == 'top':
            y0, y1 = r['row_y0']+2, div-1
        else:
            y0, y1 = div+2, r['row_y1']-1
        ink = (cells or {}).get(col, {}).get(part)
        if ink is not None and ink['h'] <= 3:
            out[f'{col}_{part}'] = []
            continue
        out[f'{col}_{part}'] = components(b, x0, x1, y0, y1)
    return out

def chk_bitmaps(b, xs, ci, cols, r, div):
    out = {}
    for col in cols:
        if not col.startswith('chk'):
            continue
        x0, x1 = xs[ci[col]]+2, xs[ci[col]+1]-1
        out[col+'_top'] = bitmap(b, x0, x1, r['row_y0']+2, div-1, (28,14))
        out[col+'_bottom'] = bitmap(b, x0, x1, div+2, r['row_y1']-1, (28,14))
        out[col+'_all'] = bitmap(b, x0, x1, r['row_y0']+2, r['row_y1']-1, (28,14))
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/tmp/laneB/work')
    ap.add_argument('--only', default=None, help='substring filter on source_file (prototype)')
    args = ap.parse_args()
    os.makedirs(os.path.join(args.out, 'strips'), exist_ok=True)
    rows = [json.loads(l) for l in open(os.path.join(ROOT,'ocr-out/post/structured.jsonl'), encoding='utf-8')]
    adj = {(r['year'],r['source_file'],r['row_y0']): r
           for r in map(json.loads, open(os.path.join(ROOT,'ocr-out/post/stage4-adjudication.jsonl'), encoding='utf-8'))}
    target = [r for r in rows
              if adj.get((r['year'],r['source_file'],r['row_y0']),{}).get('decision') == 'pending_template']
    if args.only:
        target = [r for r in target if __import__('re').search(args.only, r['source_file'])]
    byfile = collections.defaultdict(list)
    for r in target:
        byfile[r['source_file']].append(r)

    groups, manifest = [], []
    for fn, rs in sorted(byfile.items()):
        png = os.path.join(ROOT, 'png', fn)
        im = Image.open(png).convert('L')
        a = np.array(im); dark = a < 128
        tables = bd.segment_tables(png)
        gmap = collections.defaultdict(list)
        for r in sorted(rs, key=lambda x: x['row_y0']):
            cand = [i for i,t in enumerate(tables) if t['header_bottom'] <= r['row_y0']]
            ti = cand[-1] if cand else -1
            # unknown 028: no tables detected; split by subtype
            key = (ti, subtype(r)) if ti < 0 else (ti,)
            gmap[key].append(r)
        for key, grs in sorted(gmap.items(), key=lambda kv: kv[1][0]['row_y0']):
            sub = subtype(grs[0])
            assert len({subtype(r) for r in grs}) == 1, (fn, key)
            cols = columns(sub); tmpl = TEMPLATES_111.get(sub, TEMPLATES[sub]) if grs[0]['year'] == 111 else TEMPLATES[sub]
            assert len(cols) == len(tmpl) - 1
            y_start = min(r['row_y0'] for r in grs)
            y_end = max(r['row_y1'] for r in grs)
            header_top = tables[key[0]]['header_top'] if key[0] >= 0 else max(0, y_start - 90)
            # fit dx
            header_bottom = tables[key[0]]['header_bottom'] if key[0] >= 0 else y_start
            cf = dark[header_top:header_bottom].mean(axis=0) if header_bottom > header_top else dark[header_top:y_end].mean(axis=0)
            best = None
            for scale in np.arange(0.994, 1.0121, 0.001):
                for dx in range(-5, 7):
                    xs = [int(round(x * scale)) + dx for x in tmpl]
                    if xs[0] < 0 or xs[-1] >= dark.shape[1]:
                        continue
                    score = float(np.mean([cf[x] for x in xs]))
                    if best is None or score > best[0]:
                        best = (score, dx, xs, float(scale))
            score, dx, xs, scale = best
            # cleaned binary for data region: remove v-lines, h-lines, subrow dividers
            b = np.where(dark, 0, 255).astype(np.uint8)
            for x in xs:
                b[:, max(0,x-2):x+3] = 255
            # blank any residual full-height vertical line (dx off-by-one bars
            # break tesseract line segmentation)
            colfrac = dark[y_start:y_end].mean(axis=0)
            for x in np.where(colfrac > 0.75)[0]:
                b[:, max(0,x-1):x+2] = 255
            # horizontal lines: rows dark across >45% of table width
            tw = xs[-1] - xs[0]
            hfrac = dark[:, xs[0]:xs[-1]].mean(axis=1)
            hlines = [y for y in range(y_start-2, y_end+2) if 0 <= y < dark.shape[0] and hfrac[y] > 0.45]
            for y in hlines:
                b[max(0,y-1):y+2, :] = 255
            # subrow divider per row: dark across chk+mul range
            ci = {c:i for i,c in enumerate(cols)}
            chk_x0, mul_x1 = xs[ci['chk0']], xs[ci['mul5']+1]
            # apcs divider excludes listening/combo columns
            if sub == 'apcs':
                chk_x0, mul_x1 = xs[ci['chk0']], xs[ci['chk5']+1]
                mul_div = (xs[ci['mul0']], xs[ci['mul5']+1])
            dividers = {}
            for r in grs:
                cand = []
                for y in range(r['row_y0']+9, r['row_y1']-8):
                    seg = dark[y, chk_x0:mul_x1].mean()
                    if sub == 'apcs':
                        seg = min(seg, dark[y, mul_div[0]:mul_div[1]].mean())
                    if seg > 0.7:
                        cand.append(y)
                div = int(np.median(cand)) if cand else (r['row_y0'] + r['row_y1']) // 2
                dividers[r['row_y0']] = div
                if cand:
                    b[max(0,div-1):div+2, chk_x0:mul_x1] = 255
                    if sub == 'apcs':
                        b[max(0,div-1):div+2, mul_div[0]:mul_div[1]] = 255
            # blank non-row bands in strip region
            region = b[y_start:y_end].copy()
            keep = np.zeros(y_end - y_start, dtype=bool)
            for r in grs:
                keep[r['row_y0']-y_start:r['row_y1']-y_start] = True
            region[~keep] = 255
            # ink per cell (subcells for chk/mul)
            def ink(x0, x1, y0, y1):
                cell = b[y0:y1, x0:x1]
                ys, xs_ = np.where(cell < 128)
                return {'n': int(len(ys)),
                        'w': int(xs_.max()-xs_.min()+1) if len(ys) else 0,
                        'h': int(ys.max()-ys.min()+1) if len(ys) else 0}
            gid = len(groups)
            grows = []
            for r in grs:
                cells = {}
                for i, c in enumerate(cols):
                    x0, x1 = xs[i]+2, xs[i+1]-1
                    if c.startswith(('chk','mul')) and c != 'mul6' and not (sub=='apcs' and c == 'chk6'):
                        div = dividers[r['row_y0']]
                        cells[c] = {'top': ink(x0,x1,r['row_y0']+2,div-1),
                                    'bottom': ink(x0,x1,div+2,r['row_y1']-1)}
                    else:
                        cells[c] = {'all': ink(x0,x1,r['row_y0']+2,r['row_y1']-1)}
                grows.append({'year': r['year'], 'school_code': r['school_code'],
                              'dept_code': r['dept_code'], 'dept_code_inferred': r['dept_code_inferred'],
                              'block_category': r['block_category'], 'block_title': r['block_title'],
                              'dept_name_ocr': r['dept_name_ocr'], 'gender_old': r['gender'],
                              'quota_old': r['quota'], 'source_file': fn,
                              'row_y0': r['row_y0'], 'row_y1': r['row_y1'],
                              'divider_y': dividers[r['row_y0']], 'cells': cells,
                              'gender_bitmap': bitmap(b, xs[ci['gender']]+2, xs[ci['gender']+1]-1,
                                                      r['row_y0']+2, r['row_y1']-1),
                              'code_digits': components(b, xs[ci['code']]+2, xs[ci['code']+1]-1,
                                                        r['row_y0']+2, r['row_y1']-1),
                              'numeric': numeric_cells(b, xs, ci, cols, r, dividers[r['row_y0']], cells),
                              'chk_bitmaps': chk_bitmaps(b, xs, ci, cols, r, dividers[r['row_y0']])})
            groups.append({'gid': gid, 'source_file': fn, 'subtype': sub,
                           'table_index': key[0], 'header_top': int(header_top),
                           'y_start': int(y_start), 'y_end': int(y_end),
                           'dx': dx, 'scale': round(scale,4), 'fit_score': round(score,4), 'v_lines': xs,
                           'cols': cols, 'rows': grows})
            for i, c in enumerate(cols):
                if c in ('code', 'gender', 'tiebreak'):
                    continue  # code from structured, gender template-matched, tiebreak by ink
                # dash/empty subcells by ink height (dash h<=3, value h>=11)
                def is_dash(ink):
                    return ink['h'] <= 3
                if c.startswith(('chk','mul','sieve')) and all(
                        is_dash(ink) for r in grows for ink in r['cells'][c].values()):
                    continue
                strip = region[:, xs[i]+2:xs[i+1]-1].copy()
                if c.startswith(('chk','mul','sieve')):
                    for r in grows:
                        div = r['divider_y'] - y_start
                        y0r, y1r = r['row_y0']-y_start, r['row_y1']-y_start
                        cell = r['cells'][c]
                        if 'all' in cell:
                            if is_dash(cell['all']):
                                strip[y0r:y1r] = 255
                        else:
                            if is_dash(cell['top']):
                                strip[y0r:div] = 255
                            if is_dash(cell['bottom']):
                                strip[div:y1r] = 255
                img = Image.fromarray(strip).resize((strip.shape[1]*3, strip.shape[0]*3), Image.LANCZOS)
                img = img.filter(ImageFilter.MinFilter(3))
                canvas = Image.new('L', (img.width+24, img.height+24), 255)
                canvas.paste(img, (12,12))
                path = os.path.join(args.out, 'strips', f'g{gid:04d}-{i:02d}-{c}.png')
                canvas.save(path)
                passes = [6, 11] if c.startswith(('chk','mul','sieve')) else [6]
                for psm in passes:
                    manifest.append({'gid': gid, 'col': c, 'path': path, 'subtype': sub, 'psm': psm})
    # gender prototypes from general/hope rows with known gender (same PNG font)
    protos = []
    seen = collections.Counter()
    _img_cache = {}
    gen_tmpl = TEMPLATES['apcs']
    for r in rows:
        if r['block_category'] not in ('general','hope','youth_savings') or r['gender'] not in ('無','男','女'):
            continue
        k = (r['year'], r['gender'])
        if seen[k] >= 25:
            continue
        png = os.path.join(ROOT, 'png', r['source_file'])
        if not os.path.exists(png):
            continue
        if png not in _img_cache:
            if len(_img_cache) > 4:
                _img_cache.clear()
            _img_cache[png] = np.array(Image.open(png).convert('L'))
        a = _img_cache[png]
        b = np.where(a < 128, 0, 255).astype(np.uint8)
        dx = 2 if r['year'] == 111 else 0
        bm = bitmap(b, gen_tmpl[1]+dx+2, gen_tmpl[2]+dx-1, r['row_y0']+2, r['row_y1']-1)
        if bm:
            protos.append({'year': r['year'], 'gender': r['gender'], 'bitmap': bm})
            seen[k] += 1
    json.dump(protos, open(os.path.join(args.out,'gender-prototypes.json'),'w'), ensure_ascii=False)
    print('gender prototypes', dict(seen))
    # chk level / listening prototypes from general rows with known values
    chk_protos, seen2 = [], collections.Counter()
    chk_fields = ['chk_chinese','chk_english','chk_math_a','chk_math_b','chk_social','chk_science','chk_listening']
    for r in rows:
        if r['block_category'] not in ('general','hope','youth_savings'):
            continue
        for fi, f in enumerate(chk_fields):
            v = r.get(f)
            kind = 'listening' if f == 'chk_listening' else 'level'
            if kind == 'level' and v not in ('頂標','前標','均標','後標','底標'):
                continue
            if kind == 'listening' and v not in ('A','B','C'):
                continue
            k = (r['year'], v)
            if seen2[k] >= 25:
                continue
            png = os.path.join(ROOT, 'png', r['source_file'])
            if png not in _img_cache:
                if len(_img_cache) > 4:
                    _img_cache.clear()
                if not os.path.exists(png):
                    continue
                _img_cache[png] = np.array(Image.open(png).convert('L'))
            a = _img_cache[png]
            b = np.where(a < 128, 0, 255).astype(np.uint8)
            dx = 2 if r['year'] == 111 else 0
            bm = bitmap(b, gen_tmpl[4+fi]+dx+2, gen_tmpl[5+fi]+dx-1, r['row_y0']+2, r['row_y1']-1, (28,14))
            if bm:
                chk_protos.append({'year': r['year'], 'value': v, 'kind': kind, 'bitmap': bm})
                seen2[k] += 1
    json.dump(chk_protos, open(os.path.join(args.out,'chk-prototypes.json'),'w'), ensure_ascii=False)
    print('chk prototypes', dict(seen2))
    json.dump({'groups': groups}, open(os.path.join(args.out,'groups.json'),'w'), ensure_ascii=False)
    json.dump(manifest, open(os.path.join(args.out,'manifest.json'),'w'), ensure_ascii=False)
    print(f"{len(target)} rows, {len(groups)} groups, {len(manifest)} strips -> {args.out}")
    print(collections.Counter(g['subtype'] for g in groups))
    print('fit_score min', min(g['fit_score'] for g in groups),
          'groups fit<0.5', sum(g['fit_score']<0.5 for g in groups))

if __name__ == '__main__':
    main()
