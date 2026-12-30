#!/usr/bin/env python3
"""Post-process OCR pipeline output into structured rows + quality report.

Usage:
  python3 scripts/ocr-postprocess.py ocr-out/full --png-dir png --out-dir ocr-out/post
  python3 scripts/ocr-postprocess.py ocr-out/run6 --png-dir png --out-dir ocr-out/post-run6

Outputs in --out-dir:
  structured.jsonl   one row per record (normalized values, per-field conf,
                     review_flag/reasons, raw_fields preserved)
  structured.csv     same minus raw_fields (mul '--' shown as --, see mul_*_raw in jsonl)
  review-queue.jsonl subset with review_flag=true
  quality-report.json / quality-report.md

Normalization reuses scripts/normalize-validate.py snap rules (raw kept).
Block category from scripts/block_detect.py (title OCR batched in one node call;
--no-title-ocr falls back to geometry + name override, general becomes unknown).
Dept name OCR is cross-check only; formal name must be backfilled by dept_code.
"""
import argparse, collections, csv, glob, importlib.util, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import block_detect as bd

_spec = importlib.util.spec_from_file_location('nv', os.path.join(HERE, 'normalize-validate.py'))
nv = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(nv)

CHK, MUL, SIEVE = nv.CHK, nv.MUL, nv.SIEVE
ALL_FIELDS = ['code', 'gender', 'name', 'quota'] + CHK + MUL + SIEVE + ['tiebreak']
LEVELS = {'頂標', '前標', '均標', '後標', '底標', '--'}
# single-char abbreviations (國/英/社/自) appear in combos: (國文+英)18, 英自19,
# 國社15 (partial: 112 grammar-bad cells fixed by this expansion). A lone
# subject with no trailing number still fails, as it should (truncated cell).
_TOK = r'(國文|英文|數學A|數學B|數A|數B|數學|社會|自然|英聽|國英數[AB]?[社自]?|國英[社自]?|英數[AB][社自]?|英[社自]|國[社自]|社自|APCS(觀念題|實作題)|觀念題|實作題|國|英|數|社|自)'
SIEVE_RE = re.compile(r'^(--|\(?' + _TOK + r'(\+' + _TOK + r')*\)?\d+(\.\d+)?)$')
LOW_CONF_MEAN = 40  # mean word conf; min-conf is 0 for ~40% of sieve cells


def grammar_ok(field, value):
    if field in CHK[:-1]:
        return value in LEVELS
    if field == 'chk_listening':
        return value in {'A', 'B', 'C', '--'}
    if field in MUL:
        return value == '--' or re.fullmatch(r'\d+(\.\d)?', value or '') is not None
    if field in SIEVE:
        return SIEVE_RE.match(value or '') is not None
    return True


def structure_record(rec, meta):
    f = rec['fields']
    norm = nv.normalize(rec)
    reasons, soft = [], []
    row = {
        'year': meta['year'], 'school_code': meta['school_code'],
        'dept_code': rec.get('dept_code'),
        'dept_code_inferred': bool(rec.get('dept_code_inferred')),
        'dept_code_raw': rec.get('dept_code_raw'),
        'gender': norm['gender'] if norm['gender'] in ('無', '男', '女') else None,
        'block_category': rec.get('block_category', 'unknown'),
        'block_title': rec.get('block_title'),
        'block_evidence': rec.get('block_evidence'),
        'dept_name_ocr': norm['name'],
        'quota': int(norm['quota']) if norm['quota'] and str(norm['quota']).isdigit() else None,
        'source_file': meta['source_file'],
        'row_y0': rec['row_interval'][0], 'row_y1': rec['row_interval'][1],
    }
    for c, v in zip(CHK, norm['chk']):
        row[c] = v
    for c, v in zip(MUL, norm['mul']):
        row[c] = None if v == '--' else (float(v) if grammar_ok(c, v) else None)
        row[c + '_raw'] = v
    for c, v in zip(SIEVE, norm['sieve']):
        row[c] = v
    row['tiebreak'] = norm['tiebreak']
    row['tiebreak_star'] = True if norm['tiebreak'] == '*' else (
        False if norm['tiebreak'] == '--' else None)
    for c in ALL_FIELDS:
        row['conf_' + c] = (f.get(c) or {}).get('conf')

    # --- review reasons ---
    if not row['dept_code']:
        reasons.append('dept_code_missing')
    elif not re.fullmatch(r'\d{6}', row['dept_code']):
        reasons.append('dept_code_malformed')
    elif row['dept_code'][:3] != row['school_code']:
        reasons.append(f"dept_code_prefix_mismatch:{row['dept_code'][:3]}!={row['school_code']}")
    if row['dept_code_inferred']:
        reasons.append('dept_code_inferred')
    if rec.get('recovered'):
        soft.append('row_recovered_code_ocr_failed')
    if row['gender'] is None:
        reasons.append(f"gender_invalid:{f['gender'].get('value')!r}")
    if row['quota'] is None:
        reasons.append(f"quota_invalid:{f['quota'].get('value')!r}")
    elif row['quota'] > 300:
        # partial: legit max 159, then a gap to 1006/1206 (extra leading digit)
        reasons.append(f"quota_implausible:{row['quota']}")
    for c in MUL:
        if row[c] is not None and row[c] > 15:
            # partial: 137 fields/116 rows, mostly other/apcs template bleed
            # (3015, 1510...); value kept, raw kept, row routed to review.
            # Also guards numeric(4,1) overflow (62 fields >999.9 in partial).
            reasons.append(f'mul_implausible:{c}={row[c]}')
    # soft-flag '--' misread snaps applied in normalize-validate.py
    for c in SIEVE:
        if (f.get(c) or {}).get('value') in ('1', '1-', '-1'):
            soft.append(f'snap_dash_misread:{c}')
    for c in MUL:
        if (f.get(c) or {}).get('value') in ('.', '1-', '-.'):
            soft.append(f'snap_dash_misread:{c}')
    if row['block_category'] == 'unknown':
        reasons.append('block_unknown')
    elif row['block_category'] == 'other':
        reasons.append(f"block_other_template_differs:{row['block_title']}")
    elif row['block_category'] == 'apcs':
        reasons.append('block_apcs_columns_differ')
    if rec.get('block_conflict'):
        reasons.append(f"block_conflict:{rec['block_conflict']}")
    if row['row_y1'] - row['row_y0'] >= 40 and row['block_category'] in ('general', 'hope', 'youth_savings'):
        soft.append('double_height_row')
    grammar_bad = []
    for c in CHK + MUL + SIEVE:
        v = row[c + '_raw'] if c in MUL else row[c]
        if not grammar_ok(c, v):
            grammar_bad.append(c)
            reasons.append(f'grammar:{c}={v!r}')
    row['_grammar_bad'] = grammar_bad
    # sieve sequence: a later sieve present while an earlier is '--'
    seen_dash = False
    for c in SIEVE:
        if row[c] == '--':
            seen_dash = True
        elif seen_dash:
            reasons.append('sieve_sequence_gap')
            break
    for c in ['code', 'gender', 'quota'] + CHK + MUL + SIEVE:
        v = row[c + '_raw'] if c in MUL else row.get(c)
        words = (f.get(c) or {}).get('words') or []
        if words and v not in ('--', None):
            mean_conf = sum(w['conf'] for w in words) / len(words)
            if mean_conf < LOW_CONF_MEAN:
                soft.append(f'low_conf:{c}={mean_conf:.0f}')
    row['review_flag'] = bool(reasons)  # hard reasons only; soft = optional triage
    row['review_reasons'] = reasons
    row['soft_reasons'] = soft
    row['raw_fields'] = f
    return row


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('input_dir', help='dir of <year>_<school>.json (e.g. ocr-out/full)')
    ap.add_argument('--png-dir', default='png')
    ap.add_argument('--out-dir', default='ocr-out/post')
    ap.add_argument('--no-title-ocr', action='store_true')
    args = ap.parse_args()

    files = sorted(f for f in glob.glob(os.path.join(args.input_dir, '*.json'))
                   if os.path.basename(f) != 'summary.json')
    if not files:
        print(f'no OCR json in {args.input_dir}', file=sys.stderr)
        return 1
    docs = []
    for path in files:
        d = json.load(open(path))
        png = os.path.join(args.png_dir, d['source_file'])
        tables = bd.segment_tables(png) if os.path.exists(png) else []
        docs.append({'path': path, 'doc': d, 'png': png if os.path.exists(png) else None,
                     'tables': tables})
    if not args.no_title_ocr:
        bd.ocr_titles([(x['png'], x['tables']) for x in docs if x['png']])
    rows, per_file = [], []
    for x in docs:
        bd.finalize_tables(x['tables'])
        bd.assign_records(x['tables'], x['doc']['records'])
        meta = {'year': x['doc']['year'], 'school_code': x['doc']['school_code'],
                'source_file': x['doc']['source_file']}
        frows = [structure_record(r, meta) for r in x['doc']['records']]
        # Drop captured table-header rows: 校系名稱 misread as a data row
        # (partial: 18 rows across repeated page headers, dept_code null,
        # name 校系名般/校銷名般/校祭名般/校系名家; sieve cells sometimes carry
        # bleed digits, so no sieve condition). No real dept name matches
        # ^校.名 with a null code. Deterministic; count kept in report.
        kept = [r for r in frows if not (
            not r['dept_code'] and re.match(r'校.名', r['dept_name_ocr'] or ''))]
        dropped_header = len(frows) - len(kept)
        frows = kept
        rows.extend(frows)
        per_file.append({
            'file': os.path.basename(x['path']), 'year': meta['year'],
            'school_code': meta['school_code'], 'png_found': bool(x['png']),
            'n_records': len(frows), 'dropped_header_rows': dropped_header,
            'gender_invalid': sum(1 for r in frows if r['gender'] is None),
            'quota_invalid': sum(1 for r in frows if r['quota'] is None),
            'tables': [{'header_heights': t['header_heights'],
                        'title_text': t['title_text'], 'title_conf': t['title_conf'],
                        'block_category': t['block_category'],
                        'evidence': t['evidence']} for t in x['tables']],
            'blocks': dict(collections.Counter(r['block_category'] for r in frows)),
            'review': sum(r['review_flag'] for r in frows),
        })

    # duplicate (year,school,dept,gender,block) groups: legitimate for music/other
    # (same dept, different instrument) but suspicious in general/hope
    key = lambda r: (r['year'], r['school_code'], r['dept_code'], r['gender'], r['block_category'])
    groups = collections.Counter(key(r) for r in rows if r['dept_code'])
    for r in rows:
        if r['dept_code'] and groups[key(r)] > 1 and r['block_category'] in ('general', 'hope', 'youth_savings'):
            r['review_reasons'].append(f"duplicate_key:x{groups[key(r)]}")
            r['review_flag'] = True

    os.makedirs(args.out_dir, exist_ok=True)
    with open(os.path.join(args.out_dir, 'structured.jsonl'), 'w') as fh:
        for r in rows:
            fh.write(json.dumps({k: v for k, v in r.items() if not k.startswith('_')},
                                ensure_ascii=False) + '\n')
    with open(os.path.join(args.out_dir, 'review-queue.jsonl'), 'w') as fh:
        for r in rows:
            if r['review_flag']:
                fh.write(json.dumps({k: v for k, v in r.items()
                                     if not k.startswith('_') and k != 'raw_fields'},
                                    ensure_ascii=False) + '\n')
    csv_cols = (['year', 'school_code', 'dept_code', 'dept_code_inferred', 'gender',
                 'block_category', 'block_title', 'block_evidence', 'dept_name_ocr', 'quota']
                + CHK + [c for c in MUL] + SIEVE + ['tiebreak', 'tiebreak_star']
                + ['conf_' + c for c in ALL_FIELDS]
                + ['review_flag', 'review_reasons', 'soft_reasons', 'source_file', 'row_y0', 'row_y1'])
    with open(os.path.join(args.out_dir, 'structured.csv'), 'w', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=csv_cols, extrasaction='ignore')
        w.writeheader()
        for r in rows:
            out = dict(r)
            for c in MUL:  # CSV shows '--' for not-applicable; jsonl keeps null+raw
                out[c] = r[c + '_raw']
            out['review_reasons'] = ';'.join(r['review_reasons'])
            out['soft_reasons'] = ';'.join(r['soft_reasons'])
            w.writerow(out)

    by_year = {}
    for y in sorted({r['year'] for r in rows}):
        yr = [r for r in rows if r['year'] == y]
        by_year[str(y)] = {
            'rows': len(yr),
            'schools': len({r['school_code'] for r in yr}),
            'dept_code_missing': sum(1 for r in yr if not r['dept_code']),
            'dept_code_inferred': sum(1 for r in yr if r['dept_code_inferred']),
            'dept_code_prefix_mismatch': sum(
                1 for r in yr if any(x.startswith('dept_code_prefix') for x in r['review_reasons'])),
            'grammar_bad_fields': sum(len(r['_grammar_bad']) for r in yr),
            'grammar_bad_by_field': dict(collections.Counter(
                c for r in yr for c in r['_grammar_bad'])),
            'review_queue': sum(r['review_flag'] for r in yr),
            'soft_flagged': sum(1 for r in yr if r['soft_reasons']),
            'blocks': dict(collections.Counter(r['block_category'] for r in yr)),
            'review_reason_top': collections.Counter(
                x.split(':')[0].split('=')[0] for r in yr for x in r['review_reasons']).most_common(15),
        }
    report = {'input_dir': args.input_dir, 'files': len(files), 'total_rows': len(rows),
              'dropped_header_rows': sum(p['dropped_header_rows'] for p in per_file),
              'title_ocr': not args.no_title_ocr, 'by_year': by_year, 'per_file': per_file}
    json.dump(report, open(os.path.join(args.out_dir, 'quality-report.json'), 'w'),
              ensure_ascii=False, indent=1)
    md = [f"# OCR postprocess quality report\n\ninput `{args.input_dir}`, {len(files)} files, "
          f"{len(rows)} rows, title_ocr={not args.no_title_ocr}\n",
          '| year | rows | schools | dept missing | inferred | prefix mismatch | '
          'grammar-bad fields | review queue | blocks |',
          '|---|---|---|---|---|---|---|---|---|']
    for y, s in by_year.items():
        md.append(f"| {y} | {s['rows']} | {s['schools']} | {s['dept_code_missing']} | "
                  f"{s['dept_code_inferred']} | {s['dept_code_prefix_mismatch']} | "
                  f"{s['grammar_bad_fields']} | {s['review_queue']} | {s['blocks']} |")
    md.append(f"\ndropped header rows: {report['dropped_header_rows']}")
    # whole-file column failures (e.g. 111_008 gender column: 39/40 general
    # rows gender null) are layout variants, not per-row noise: surface them
    warn = [p for p in per_file if p['n_records'] >= 10
            and (p['gender_invalid'] / p['n_records'] > 0.3
                 or p['quota_invalid'] / p['n_records'] > 0.3)]
    if warn:
        md.append('\nfiles with >30% gender/quota invalid (suspected layout variant):')
        for p in warn:
            md.append(f"- {p['file']}: records={p['n_records']} "
                      f"gender_invalid={p['gender_invalid']} quota_invalid={p['quota_invalid']}")
    open(os.path.join(args.out_dir, 'quality-report.md'), 'w').write('\n'.join(md) + '\n')
    print(f"{len(files)} files, {len(rows)} rows, "
          f"review={sum(r['review_flag'] for r in rows)} -> {args.out_dir}")
    for y, s in by_year.items():
        print(y, s)
    return 0


if __name__ == '__main__':
    sys.exit(main())
