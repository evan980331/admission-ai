#!/usr/bin/env python3
"""Block (sub-table) detection for CAC 篩選標準一覽表 PNGs.

Layout facts (verified on 114_001 / 111_001 / 112_002, see reports/ocr-postprocess.md):
- The sheet is a stack of sub-tables. Each is preceded, OUTSIDE the grid, by a
  bold left-aligned title in a white band, e.g. 【一般校系】,
  【檢定、倍率篩選APCS校系】, 【音樂校系】, 【美術校系】, 【體育校系】.
  Title glyphs ~22px tall (data text ~15px), x0~=20, bottom ~5px above the
  header top border. Repeated page headers repeat 【一般校系】.
- Header rows are the lightest shading (relative level; absolute gray varies
  by year). General header heights ~(21,40) in 111, ~(23,44) in 112-114.
  Special tables (APCS/music/art/sport) have taller/extra header intervals
  because column definitions differ.
- 希望組 rows at NTU live INSIDE 【一般校系】; category is only in the dept
  name (希望組甲組(...)). Same name-prefix override for 青年儲蓄 / APCS.
- Footnotes sit between a table and the next title; cropping
  [header_top-45, header_top-4] x [0,700] isolates the title.

Policy: never guess. Title keyword -> category; recognised bracket title with
no known keyword -> 'other'; no title/OCR failure and no name evidence ->
'unknown' (geometry only proves non-general for special header shapes).
"""
import json, os, re, subprocess, sys, tempfile
import numpy as np
from PIL import Image, ImageFilter

GENERAL_HEADER_HEIGHTS = {(21, 40), (23, 44), (21, 43), (23, 43), (22, 44), (21, 44), (23, 40)}


def _runs(mask):
    out, s = [], None
    for i, v in enumerate(mask):
        if v and s is None:
            s = i
        if not v and s is not None:
            out.append((s, i - 1)); s = None
    if s is not None:
        out.append((s, len(mask) - 1))
    return out


def segment_tables(png_path):
    """Sub-tables: header_top/bottom, header_heights, title bbox."""
    a = np.array(Image.open(png_path).convert('L'))
    dark = a < 128
    cf = dark.mean(axis=0)
    xs = np.where(cf > 0.3)[0]
    right = int(xs.max()) if len(xs) else a.shape[1] - 1
    h = [(s + e) // 2 for s, e in _runs(dark[:, :right + 1].mean(axis=1) > 0.45)]
    iv = [[h[i], h[i + 1]] for i in range(len(h) - 1)]
    med = [float(np.median(a[y0 + 2:y1 - 1, :right + 1])) if y1 - y0 > 4 else 255.0
           for y0, y1 in iv]
    shaded = [m for m in med if m < 240]
    if not shaded or not iv:
        return []
    hdr_level = max(shaded)
    hdr = [i for i, (y0, y1) in enumerate(iv)
           if y1 - y0 >= 18 and hdr_level - 3 <= med[i] < 240]
    groups = []
    for i in hdr:
        if groups and i == groups[-1][-1] + 1:
            groups[-1].append(i)
        else:
            groups.append([i])
    tables = []
    for g in groups:
        top, bottom = iv[g[0]][0], iv[g[-1]][1]
        # title = last ink cluster above header (previous table rows / footnotes
        # are separated by white gaps; repeated page titles sit in a ~34px band)
        band = dark[max(0, top - 60):max(0, top - 4), :700]
        rows = np.where(band.any(axis=1))[0]
        clusters = []
        for r in rows:
            if clusters and r - clusters[-1][-1] <= 2:
                clusters[-1].append(r)
            else:
                clusters.append([r])
        title_bbox = None
        for c in reversed(clusters):
            ys, xs2 = np.where(band[c[0]:c[-1] + 1])
            if xs2.min() < 60 and 12 <= c[-1] - c[0] + 1 <= 34:
                title_bbox = [int(xs2.min()), int(top - 60 + c[0]),
                              int(xs2.max()), int(top - 60 + c[-1])]
                break
        tables.append({
            'header_top': int(top), 'header_bottom': int(bottom),
            'header_heights': [int(iv[i][1] - iv[i][0]) for i in g],
            'title_bbox': title_bbox,
            'title_text': None, 'title_conf': None,
            'block_category': 'unknown', 'evidence': 'none',
        })
    return tables


def classify_title(text):
    """Map OCR'd title text to a category, or None if unrecognisable."""
    if not text:
        return None
    t = re.sub(r'[\s【】\[\]()]', '', text).upper()
    if re.search(r'A.?PCS|ACS校系', t):  # OCR: A和PCS
        return 'apcs'
    if '希望' in t:
        return 'hope'
    if '青年儲蓄' in t or '儲蓄帳戶' in t:
        return 'youth_savings'
    if re.search(r'一[般股搬班]', t):
        return 'general'
    if len(t) >= 3 and ('校系' in t or '組' in t):
        return 'other'
    return None


def name_override(name):
    """Row-level category from dept name, or None. Tolerates OCR errors in
    希望組 (希避組/希誤組/希計組/希芝組/希革組 observed in run6)."""
    if not name:
        return None
    n = name.replace(' ', '')
    if re.match(r'^希.組', n) or '希望組' in n:
        return 'hope'
    if '青年儲蓄' in n or '儲蓄帳戶' in n:
        return 'youth_savings'
    if 'APCS' in n.upper():
        return 'apcs'
    return None


def _title_crop(png_path, table, out_path):
    im = Image.open(png_path).convert('L')
    x0, y0, x1, y1 = table['title_bbox']
    crop = im.crop((max(0, x0 - 8), max(0, y0 - 6), x1 + 9, y1 + 7))
    b = np.where(np.array(crop) < 128, 0, 255).astype(np.uint8)
    img = Image.fromarray(b).resize((b.shape[1] * 3, b.shape[0] * 3), Image.LANCZOS)
    img = img.filter(ImageFilter.MinFilter(3))
    canvas = Image.new('L', (img.width + 24, img.height + 24), 255)
    canvas.paste(img, (12, 12))
    canvas.save(out_path)


def ocr_titles(jobs):
    """jobs: [(png_path, tables)]. Fills title_text/title_conf via one batched
    node tesseract.js call. Returns True on success."""
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'block-title-ocr.mjs')
    with tempfile.TemporaryDirectory(prefix='block-title-') as td:
        manifest, refs = [], []
        for png_path, tables in jobs:
            for t in tables:
                if not t['title_bbox']:
                    continue
                crop = os.path.join(td, f'crop-{len(manifest)}.png')
                _title_crop(png_path, t, crop)
                manifest.append({'id': str(len(manifest)), 'path': crop})
                refs.append(t)
        if not manifest:
            return True
        mpath = os.path.join(td, 'manifest.json')
        opath = os.path.join(td, 'out.json')
        json.dump(manifest, open(mpath, 'w'))
        try:
            subprocess.run(['node', script, mpath, opath], check=True,
                           capture_output=True, text=True, timeout=3600)
            results = {r['id']: r for r in json.load(open(opath))}
        except Exception as e:
            print(f'block_detect: title OCR unavailable ({e}); geometry fallback',
                  file=sys.stderr)
            return False
        for i, t in enumerate(refs):
            r = results.get(str(i), {})
            t['title_text'] = r.get('text') or None
            t['title_conf'] = r.get('conf')
        return True


def finalize_tables(tables):
    for t in tables:
        cat = classify_title(t.get('title_text'))
        if cat:
            t['block_category'], t['evidence'] = cat, 'title_ocr'
        elif tuple(t['header_heights']) not in GENERAL_HEADER_HEIGHTS:
            t['block_category'], t['evidence'] = 'other', 'geometry_special_header'
        else:
            t['block_category'], t['evidence'] = 'unknown', 'none'
    return tables


def assign_records(tables, records):
    """Annotate records with block_category/block_title/block_evidence.
    A record belongs to the last table whose header_bottom <= row top."""
    for r in records:
        y0 = r['row_interval'][0]
        table = None
        for t in tables:
            if t['header_bottom'] <= y0:
                table = t
        if table is None:
            r['block_category'] = 'unknown'
            r['block_title'] = None
            r['block_evidence'] = 'no_table'
            continue
        cat, ev = table['block_category'], table['evidence']
        override = name_override((r.get('fields', {}).get('name') or {}).get('value'))
        r['block_conflict'] = None
        if override and override != cat:
            # hope/youth rows inside the general table are the normal mechanism;
            # anything else (APCS name in general, hope name in APCS/other) conflicts
            normal = cat == 'general' and override in ('hope', 'youth_savings')
            if cat not in ('unknown', 'other') and not normal:
                r['block_conflict'] = f'table={cat} name={override}'
            cat, ev = override, 'name_override'
        r['block_category'] = cat
        r['block_title'] = table.get('title_text')
        r['block_evidence'] = ev
    return records


def detect(ocr_json_path, png_path, use_title_ocr=True):
    d = json.load(open(ocr_json_path))
    tables = segment_tables(png_path)
    if use_title_ocr:
        ocr_titles([(png_path, tables)])
    finalize_tables(tables)
    assign_records(tables, d['records'])
    return tables, d['records']


if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser(description='Detect block_category per OCR record')
    ap.add_argument('ocr_json')
    ap.add_argument('png')
    ap.add_argument('--no-title-ocr', action='store_true')
    args = ap.parse_args()
    tables, records = detect(args.ocr_json, args.png, not args.no_title_ocr)
    print(json.dumps(
        {'tables': tables,
         'records': [{'dept_code': r.get('dept_code'),
                      'name': (r['fields'].get('name') or {}).get('value'),
                      'block_category': r['block_category'],
                      'block_title': r['block_title'],
                      'block_evidence': r['block_evidence'],
                      'block_conflict': r.get('block_conflict')}
                     for r in records]},
        ensure_ascii=False, indent=1))
