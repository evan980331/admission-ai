#!/usr/bin/env python3
"""Stage-4 review-queue adjudication for 111-114 OCR postprocess output.

Program-first rules; anything not deterministically resolvable stays pending
(no guessed values). 115 dept-name backfill is NOT used (systematic
misplacement warning, reports/name-backfill-check.md).

Input : ocr-out/post/structured.jsonl (9,622 rows; 4,407 review_flag)
Output: ocr-out/post/stage4-adjudication.jsonl  (one record per review row)
        ocr-out/post/stage4-adjudication.csv    (row-level summary)
        reports/stage4-stats.json               (counts for the report)
        sql/stage4-review-writeback.sql         (draft; NOT executed)

Row decisions: accept / corrected_accept / pending / pending_template /
reject_header.  Field adjudications carry rule id + confidence; pending
fields may carry a candidate suggestion (never applied).
"""
import collections, csv, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHK = ['chk_chinese', 'chk_english', 'chk_math_a', 'chk_math_b',
       'chk_social', 'chk_science', 'chk_listening']
MUL = ['mul_chinese', 'mul_english', 'mul_math_a', 'mul_math_b',
       'mul_social', 'mul_science', 'mul_combo']
SIEVE = [f'sieve_{i}' for i in range(1, 7)]
GEN_BLOCKS = ('general', 'hope', 'youth_savings')
TOK = r'(?:國|英|數[AB]|社|自)'
ORDER = {'國': 0, '英': 1, '數A': 2, '數B': 2, '社': 3, '自': 4}
SUBJ = {'國文': 'mul_chinese', '英文': 'mul_english', '數學A': 'mul_math_a',
        '數學B': 'mul_math_b', '社會': 'mul_social', '自然': 'mul_science'}


def load():
    path = os.path.join(ROOT, 'ocr-out/post/structured.jsonl')
    return [json.loads(l) for l in open(path, encoding='utf-8')]


def suffix(code):
    return int(code[3:]) if code and re.fullmatch(r'\d{6}', code) else None


def main():
    rows = load()
    for idx, r in enumerate(rows):
        r['_idx'] = idx
    review = [r for r in rows if r['review_flag']]

    # ---- sequence context (general/hope/youth, row order per year+school) --
    seqs = collections.defaultdict(list)
    for r in rows:
        if r['block_category'] in GEN_BLOCKS:
            seqs[(r['year'], r['school_code'])].append(r)
    for k in seqs:
        seqs[k].sort(key=lambda r: r['row_y0'])
    pos = {}
    for lst in seqs.values():
        for i, r in enumerate(lst):
            pos[r['_idx']] = (lst, i)

    def anchors(r):
        """Nearest valid dept_code suffixes before/after r in its sequence.
        Valid = prefix matches school, not inferred."""
        lst, i = pos[r['_idx']]
        prev = next_ = None
        for j in range(i - 1, -1, -1):
            c = lst[j]['dept_code']
            if c and c[:3] == r['school_code'] and not lst[j]['dept_code_inferred']:
                prev = suffix(c); break
        for j in range(i + 1, len(lst)):
            c = lst[j]['dept_code']
            if c and c[:3] == r['school_code'] and not lst[j]['dept_code_inferred']:
                next_ = suffix(c); break
        return prev, next_

    # duplicate groups (general/hope/youth)
    dup_groups = collections.defaultdict(list)
    for r in rows:
        if r['dept_code'] and r['block_category'] in GEN_BLOCKS:
            dup_groups[(r['year'], r['school_code'], r['dept_code'],
                        r['gender'], r['block_category'])].append(r)
    dup_rows = {r['_idx'] for g in dup_groups.values() if len(g) > 1
                for r in g}

    # cross-year same (school, dept_code) for candidate suggestions only
    by_code = collections.defaultdict(dict)
    for r in rows:
        if (r['dept_code'] and r['dept_code'][:3] == r['school_code']
                and r['block_category'] in GEN_BLOCKS):
            by_code[(r['school_code'], r['dept_code'], r['gender'])][r['year']] = r

    def cross_year_candidate(r, field):
        """Value if both adjacent years agree (suggestion only; measured
        error ~5% for chk, see report -- never applied)."""
        ys = by_code.get((r['school_code'], r['dept_code'], r['gender']), {})
        a, b = ys.get(r['year'] - 1), ys.get(r['year'] + 1)
        if a and b and a[field] == b[field] and a[field] not in (None, '標'):
            return a[field]
        return None

    # missing-code run fill: between anchors, slots == run length
    missing_fill = {}
    for lst in seqs.values():
        i = 0
        while i < len(lst):
            if lst[i]['dept_code']:
                i += 1; continue
            j = i
            while j < len(lst) and not lst[j]['dept_code']:
                j += 1
            run = lst[i:j]
            pv = suffix(lst[i - 1]['dept_code']) if i > 0 and \
                lst[i - 1]['dept_code'] and \
                lst[i - 1]['dept_code'][:3] == lst[i]['school_code'] else None
            nv = suffix(lst[j]['dept_code']) if j < len(lst) and \
                lst[j]['dept_code'] and \
                lst[j]['dept_code'][:3] == lst[i]['school_code'] else None
            if pv is not None and nv is not None and \
                    (nv - pv) // 10 - 1 == len(run) and (nv - pv) % 10 == 0:
                for k, r in enumerate(run):
                    missing_fill[r['_idx']] = \
                        f"{r['school_code']}{pv + 10 * (k + 1):03d}"
            elif i == 0 and nv == 22 and len(run) == 1 and \
                    run[0]['row_y0'] <= 270:
                # first data row; 241/256 files start at suffix 012
                missing_fill[run[0]['_idx']] = f"{run[0]['school_code']}012"
            i = j

    results = []
    for r in review:
        fields = []          # field adjudications
        unresolved = []      # reason codes still pending
        corrections = {}     # field -> new value (applied in SQL draft)

        def adj(field, rule, decision, conf, old, new=None, candidate=None,
                note=''):
            fields.append({'field': field, 'rule': rule, 'decision': decision,
                           'confidence': conf, 'old': old, 'new': new,
                           'candidate': candidate, 'note': note})
            if decision == 'correct':
                corrections[field] = new

        reasons = r['review_reasons']
        codes = [x.split(':')[0] for x in reasons]
        header_like = bool(re.search(r'系名般|校系名', r['dept_name_ocr'] or ''))

        if header_like and r['quota'] is None and r['gender'] is None:
            results.append({'row': r, 'decision': 'reject_header',
                            'fields': [{'field': 'dept_name_ocr',
                                        'rule': 'R00_header_row',
                                        'decision': 'reject', 'confidence': 0.95,
                                        'old': r['dept_name_ocr'], 'new': None,
                                        'candidate': None,
                                        'note': '校系名稱表頭列誤抓'}],
                            'corrections': {}, 'unresolved': []})
            continue

        template_pending = r['block_category'] in ('other', 'apcs', 'unknown')

        # ---------- dept_code ----------
        if 'dept_code_prefix_mismatch' in codes:
            corr = r['school_code'] + r['dept_code'][3:]
            if r['block_category'] in GEN_BLOCKS:
                pv, nv = anchors(r)
                cv = suffix(corr)
                fits = (pv is None or pv < cv) and (nv is None or cv < nv)
                if fits and r['_idx'] not in dup_rows:
                    adj('dept_code', 'R01_prefix_seq_fit', 'correct', 0.98,
                        r['dept_code'], corr,
                        note=f'prefix->{r["school_code"]}, suffix fits seq '
                             f'{pv}<{cv}<{nv}')
                elif pv is not None and nv is not None and nv - pv == 20:
                    cand = f"{r['school_code']}{pv + 10:03d}"
                    adj('dept_code', 'R01b_prefix_seq_candidate', 'correct',
                        0.9, r['dept_code'], cand,
                        note=f'prefix+suffix misread; unique seq slot {cand}')
                else:
                    adj('dept_code', 'R01_prefix_seq_fit', 'pending', 0.0,
                        r['dept_code'], candidate=corr,
                        note=f'corrected suffix does not fit seq {pv},{nv}')
                    unresolved.append('dept_code_prefix_mismatch')
            else:
                # apcs/other: prefix fix only if corrected code exists in
                # same year+school general sequence
                gen_codes = {x['dept_code'] for x in
                             seqs.get((r['year'], r['school_code']), [])}
                if corr in gen_codes:
                    adj('dept_code', 'R01_prefix_seq_fit', 'correct', 0.9,
                        r['dept_code'], corr,
                        note='corrected code exists in general sequence')
                else:
                    adj('dept_code', 'R01_prefix_seq_fit', 'pending', 0.0,
                        r['dept_code'], candidate=corr)
                    unresolved.append('dept_code_prefix_mismatch')
        if 'dept_code_inferred' in codes:
            pv, nv = anchors(r) if r['block_category'] in GEN_BLOCKS \
                else (None, None)
            cv = suffix(r['dept_code'])
            if pv is not None and nv is not None and nv - pv == 20 \
                    and cv == pv + 10:
                adj('dept_code', 'R02_inferred_seq_unique', 'accept', 0.95,
                    r['dept_code'],
                    note='unique slot between anchors; inferred flag kept')
            elif pv is not None and nv is not None and pv < cv < nv:
                adj('dept_code', 'R02_inferred_seq_unique', 'accept', 0.85,
                    r['dept_code'], note='fits between anchors')
            else:
                adj('dept_code', 'R02_inferred_seq_unique', 'pending', 0.0,
                    r['dept_code'], note=f'anchors {pv},{nv}')
                unresolved.append('dept_code_inferred')
        if 'dept_code_missing' in codes:
            fill = missing_fill.get(r['_idx'])
            if fill:
                adj('dept_code', 'R03_missing_seq_fill', 'correct', 0.92,
                    None, fill, note='run-fill between sequence anchors')
            else:
                pv, nv = anchors(r) if r['block_category'] in GEN_BLOCKS \
                    else (None, None)
                cand = None
                if pv is not None and nv is not None and nv - pv == 30:
                    cand = (f"{r['school_code']}{pv + 10:03d} or "
                            f"{r['school_code']}{pv + 20:03d}")
                adj('dept_code', 'R03_missing_seq_fill', 'pending', 0.0,
                    None, candidate=cand, note=f'anchors {pv},{nv}')
                unresolved.append('dept_code_missing')
        if 'duplicate_key' in codes:
            pv, nv = anchors(r)
            cv = suffix(r['dept_code'])
            if pv is not None and nv is not None and nv - pv == 20 \
                    and cv != pv + 10:
                cand = f"{r['school_code']}{pv + 10:03d}"
                adj('dept_code', 'R04_duplicate_seq_misfit', 'correct', 0.92,
                    r['dept_code'], cand,
                    note='duplicate code out of sequence; unique slot')
            elif pv is not None and nv is not None and pv < cv < nv:
                adj('dept_code', 'R04_duplicate_seq_misfit', 'accept', 0.9,
                    r['dept_code'], note='this copy fits sequence')
            else:
                adj('dept_code', 'R04_duplicate_seq_misfit', 'pending', 0.0,
                    r['dept_code'], note=f'anchors {pv},{nv}; possible '
                    'gender pair or duplicate capture')
                unresolved.append('duplicate_key')

        if template_pending:
            # field semantics differ (music/art/sport/APCS templates);
            # do not adjudicate chk/mul/sieve/quota/gender under general rules
            unresolved.append(f"block_{r['block_category']}_template")
            results.append({'row': r, 'decision': 'pending_template',
                            'fields': fields, 'corrections': corrections,
                            'unresolved': sorted(set(unresolved))})
            continue

        # ---------- gender / quota ----------
        if 'gender_invalid' in codes:
            adj('gender', 'R19_gender_unread', 'pending', 0.0, None,
                note='ink not separable (無 med87/男92/女60/invalid100); '
                     'whole-file layout failures dominate')
            unresolved.append('gender_invalid')
        if 'quota_invalid' in codes:
            ink_w = r['raw_fields']['quota'].get('ink_w')
            adj('quota', 'R18_quota_unread', 'pending', 0.0, None,
                note=f'single-digit ink_w={ink_w}; digit not identifiable'
                if ink_w and ink_w <= 8 else f'ink_w={ink_w}')
            unresolved.append('quota_invalid')
        if 'quota_implausible' in codes:
            q = r['quota']
            cand = q // 100 if q > 1000 and q % 100 == 6 else None
            adj('quota', 'R18b_quota_implausible', 'pending', 0.0, q,
                candidate=cand,
                note='trailing 06 pattern (005校) or 685; not determinable')
            unresolved.append('quota_implausible')

        # ---------- chk ----------
        for c in CHK:
            if f"grammar:{c}='標'" in reasons:
                adj(c, 'R20_chk_level_unread', 'pending', 0.0, '標',
                    candidate=cross_year_candidate(r, c),
                    note='first char unread; cross-year candidate is '
                         'suggestion only (both-neighbour error 5.3%)')
                unresolved.append(f'grammar:{c}')

        # ---------- mul ----------
        for m in MUL:
            raw = r[m + '_raw']
            if any(x.startswith(f'grammar:{m}=') for x in reasons):
                ink = r['raw_fields'][m].get('ink') or 0
                if raw == '.-' and ink <= 40:
                    adj(m, 'R15_mul_dash_snap', 'correct', 0.95, raw, None,
                        note=f"'{raw}' ink={ink} = dash misread -> -- (null)")
                    corrections[m + '_raw'] = '--'
                else:
                    adj(m, 'R15_mul_dash_snap', 'pending', 0.0, raw)
                    unresolved.append(f'grammar:{m}')
            if any(x.startswith(f'mul_implausible:{m}=') for x in reasons):
                v, rf = r[m], r['raw_fields'][m]
                ink_w, conf = rf.get('ink_w') or 0, rf.get('conf') or 0
                if v in (125.0, 165.0) and 23 <= ink_w <= 28:
                    adj(m, 'R17_mul_decimal_restore', 'correct', 0.9, v,
                        v / 10, note='lost decimal point (cf. 25->2.5 snap)')
                elif v <= 30 and conf >= 40 and \
                        (12 <= ink_w <= 17 or (v % 1 == 0.5 and 23 <= ink_w <= 27)):
                    adj(m, 'R16_mul_range_extend', 'accept', 0.9, v,
                        note=f'printed two-digit multiplier ink_w={ink_w} '
                             f'conf={conf}; >15 threshold was arbitrary')
                else:
                    adj(m, 'R16_mul_range_extend', 'pending', 0.0, v,
                        note=f'ink_w={ink_w} conf={conf}: bleed/artifact '
                             'width, value not trustworthy')
                    unresolved.append(f'mul_implausible:{m}')

        # ---------- sieve ----------
        new_sieve = {s: r[s] for s in SIEVE}
        for s in SIEVE:
            if not any(x.startswith(f'grammar:{s}=') for x in reasons):
                continue
            v = r[s]
            rf = r['raw_fields'][s]
            ink = rf.get('ink') or 0
            # dash artifact: valid single-subject sieve ink p1=160, dash p90=29
            if ink <= 60:
                adj(s, 'R14_sieve_dash_artifact', 'correct', 0.93, v, '--',
                    note=f'ink={ink} << valid sieve ink; dash misread')
                new_sieve[s] = '--'
                continue
            m = re.fullmatch(r'(' + TOK + r'){2,}(\d+)', v or '')
            if m:
                toks = re.findall(TOK, v)
                score = int(re.search(r'(\d+)$', v).group(1))
                canon = [ORDER[t] for t in toks] == \
                    sorted(ORDER[t] for t in toks)
                # Mixture estimate (validate script): 國數* types match
                # truncated 國英數* score distribution (est. error 22-100%
                # if accepted) -> pending. 數A自/數B社/數A社 and >=4-token
                # combos cannot be single-token truncations of a legit
                # combo (score-over share 0 vs sim 0.63) -> accept.
                legit_type = toks[0] in ('數A', '數B') or len(toks) >= 4 \
                    or tuple(toks) == ('英', '社', '自')
                if canon and score <= 15 * len(toks) and legit_type:
                    adj(s, 'R10_sieve_combo_grammar', 'accept', 0.85, v,
                        note=f'expanded combo grammar {toks} score {score} '
                             f'<= {15 * len(toks)}; type not explainable '
                             'as truncation')
                elif canon and score <= 15 * len(toks):
                    adj(s, 'R10_sieve_combo_grammar', 'pending', 0.0, v,
                        candidate='insert 英 (truncated combo?) or accept '
                                  'as-is',
                        note=f'{toks} score {score}: mixture estimate '
                             'truncation share too high to accept')
                    unresolved.append(f'grammar:{s}')
                else:
                    adj(s, 'R10_sieve_combo_grammar', 'pending', 0.0, v,
                        candidate='insert 英 (truncated combo?)',
                        note=f'score {score} > 15*{len(toks)}: subject '
                             'token missing')
                    unresolved.append(f'grammar:{s}')
                continue
            m = re.fullmatch(r'\(?學([AB])(\+.+)?\)(\d+)', v or '')
            if m:
                fixed = f"(數學{m.group(1)}{m.group(2) or ''}){m.group(3)}"
                nsubj = 1 + (m.group(2).count('+') if m.group(2) else 0)
                if int(m.group(3)) <= 15 * nsubj:
                    adj(s, 'R11_sieve_trunc_unique', 'correct', 0.9, v, fixed,
                        note='學A/學B uniquely completes to 數學A/數學B')
                    new_sieve[s] = fixed
                else:
                    adj(s, 'R11_sieve_trunc_unique', 'pending', 0.0, v,
                        candidate=fixed,
                        note='score exceeds subject count: more truncated')
                    unresolved.append(f'grammar:{s}')
                continue
            if re.match(r'^\(?文\+', v or ''):
                mc = r['mul_chinese'] is not None
                me = r['mul_english'] is not None
                cand = ('國文' if mc and not me else
                        '英文' if me and not mc else None)
                adj(s, 'R12_sieve_trunc_ambiguous', 'pending', 0.0, v,
                    candidate=cand,
                    note='文 = 國文 or 英文 truncation; cross-field rule '
                         'simulated error 10.1%, rejected')
                unresolved.append(f'grammar:{s}')
                continue
            m = re.fullmatch(r'[1\-](國文|英文|數學[AB]|社會|自然|國|英|社|自)(\d+)',
                             v or '')
            if m:
                words = rf.get('words') or []
                grid = bool(words and words[0]['bbox']['x0'] <= 20 and
                            words[0]['bbox']['x1'] - words[0]['bbox']['x0'] <= 10)
                subj = {'國': '國文', '英': '英文', '社': '社會',
                        '自': '自然'}.get(m.group(1), m.group(1))
                fixed = f"{subj}{m.group(2)}"
                if grid and int(m.group(2)) <= 15:
                    adj(s, 'R13_sieve_leading_gridline', 'correct', 0.9, v,
                        fixed, note='leading 1/- is gridline artifact '
                        '(word x0<=20, width<=10)')
                    new_sieve[s] = fixed
                else:
                    adj(s, 'R13_sieve_leading_gridline', 'pending', 0.0, v,
                        candidate=fixed,
                        note=f'gridline={grid} score={m.group(2)}')
                    unresolved.append(f'grammar:{s}')
                continue
            # subject without number / digits only / other truncation
            adj(s, 'R21_sieve_unread', 'pending', 0.0, v,
                candidate=cross_year_candidate(r, s),
                note='subject/score partially unread; no deterministic fix')
            unresolved.append(f'grammar:{s}')

        # sieve sequence gap after corrections
        if 'sieve_sequence_gap' in codes:
            vals = [new_sieve[s] for s in SIEVE]
            seen_dash, gap = False, False
            for v in vals:
                if v == '--':
                    seen_dash = True
                elif seen_dash:
                    gap = True
            if gap:
                adj('sieve_sequence', 'R22_sieve_gap', 'pending', 0.0,
                    vals, note='later sieve present after --; one side '
                    'misread, not determinable')
                unresolved.append('sieve_sequence_gap')
            else:
                adj('sieve_sequence', 'R22_sieve_gap', 'accept', 0.9, vals,
                    note='gap resolved by field corrections')

        # any reason not covered above
        covered = {'dept_code_prefix_mismatch', 'dept_code_inferred',
                   'dept_code_missing', 'duplicate_key', 'gender_invalid',
                   'quota_invalid', 'quota_implausible',
                   'sieve_sequence_gap', 'grammar', 'mul_implausible'}
        for code in set(codes) - covered:
            unresolved.append(code)

        decision = ('pending' if unresolved else
                    'corrected_accept' if corrections else 'accept')
        results.append({'row': r, 'decision': decision, 'fields': fields,
                        'corrections': corrections,
                        'unresolved': sorted(set(unresolved))})

    # ---------------- outputs ----------------
    out_jsonl = os.path.join(ROOT, 'ocr-out/post/stage4-adjudication.jsonl')
    with open(out_jsonl, 'w', encoding='utf-8') as fh:
        for res in results:
            r = res['row']
            fh.write(json.dumps({
                'year': r['year'], 'school_code': r['school_code'],
                'dept_code': r['dept_code'], 'gender': r['gender'],
                'block_category': r['block_category'],
                'dept_name_ocr': r['dept_name_ocr'],
                'source_file': r['source_file'], 'row_y0': r['row_y0'],
                'review_reasons': r['review_reasons'],
                'decision': res['decision'],
                'corrections': res['corrections'],
                'unresolved': res['unresolved'],
                'field_adjudications': res['fields'],
            }, ensure_ascii=False) + '\n')

    out_csv = os.path.join(ROOT, 'ocr-out/post/stage4-adjudication.csv')
    with open(out_csv, 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh)
        w.writerow(['year', 'school_code', 'dept_code', 'gender',
                    'block_category', 'source_file', 'row_y0', 'decision',
                    'corrections', 'unresolved', 'rules'])
        for res in results:
            r = res['row']
            w.writerow([r['year'], r['school_code'], r['dept_code'],
                        r['gender'], r['block_category'], r['source_file'],
                        r['row_y0'], res['decision'],
                        json.dumps(res['corrections'], ensure_ascii=False),
                        ';'.join(res['unresolved']),
                        ';'.join(f"{f['rule']}:{f['decision']}"
                                 for f in res['fields'])])

    stats = {
        'total_rows': len(rows), 'review_rows': len(review),
        'decision': dict(collections.Counter(x['decision'] for x in results)),
        'decision_by_block': {
            b: dict(collections.Counter(x['decision'] for x in results
                                        if x['row']['block_category'] == b))
            for b in sorted({x['row']['block_category'] for x in results})},
        'decision_by_year': {
            str(y): dict(collections.Counter(x['decision'] for x in results
                                             if x['row']['year'] == y))
            for y in sorted({x['row']['year'] for x in results})},
        'rule_field_counts': dict(collections.Counter(
            f"{f['rule']}:{f['decision']}" for x in results
            for f in x['fields'])),
        'unresolved_counts': dict(collections.Counter(
            u for x in results for u in x['unresolved'])),
        'reason_counts': dict(collections.Counter(
            x.split(':')[0] for r in review for x in r['review_reasons'])),
        'grammar_by_field_block': dict(collections.Counter(
            f"{r['block_category']}:{m.group(1)}" for r in review
            for x in r['review_reasons']
            for m in [re.match(r'grammar:(\w+)=', x)] if m)),
    }
    with open(os.path.join(ROOT, 'reports/stage4-stats.json'), 'w',
              encoding='utf-8') as fh:
        json.dump(stats, fh, ensure_ascii=False, indent=1)
    print(json.dumps(stats, ensure_ascii=False, indent=1))
    return results, stats


if __name__ == '__main__':
    main()
