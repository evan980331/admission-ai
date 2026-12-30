#!/usr/bin/env python3
"""Static validation of gen-ocr-sql.py output (no DB connection).

Usage: python3 scripts/validate-ocr-sql.py sql/ocr-partial-test [structured.jsonl]

Checks: schema/insert column agreement, per-batch row counts, tuple arity,
quote/paren balance, ON CONFLICT clause, jsonb literals parse as JSON,
value ranges vs column types (char(3)/char(6)/numeric(8,1)/integer),
duplicate staging unique keys in structured input.
Uses pglast for real PostgreSQL grammar parsing if importable; otherwise
reports its absence (structural checks only, NOT a grammar proof).
"""
import collections, glob, json, os, re, sys


def split_tuples(body):
    """Split VALUES body into top-level (...) tuples, respecting '...' quotes."""
    tuples, depth, in_q, start = [], 0, False, None
    i = 0
    while i < len(body):
        ch = body[i]
        if in_q:
            if ch == "'":
                if i + 1 < len(body) and body[i + 1] == "'":
                    i += 1
                else:
                    in_q = False
        elif ch == "'":
            in_q = True
        elif ch == '(':
            if depth == 0:
                start = i
            depth += 1
        elif ch == ')':
            depth -= 1
            if depth == 0 and start is not None:
                tuples.append(body[start:i + 1])
                start = None
        i += 1
    return tuples, depth, in_q


def split_values(tup):
    vals, depth, in_q, cur = [], 0, False, ''
    i = 1
    while i < len(tup) - 1:
        ch = tup[i]
        if in_q:
            cur += ch
            if ch == "'":
                if i + 1 < len(tup) - 1 and tup[i + 1] == "'":
                    cur += tup[i + 1]; i += 1
                else:
                    in_q = False
        elif ch == "'":
            in_q = True; cur += ch
        elif ch == '(':
            depth += 1; cur += ch
        elif ch == ')':
            depth -= 1; cur += ch
        elif ch == ',' and depth == 0:
            vals.append(cur.strip()); cur = ''
        else:
            cur += ch
        i += 1
    vals.append(cur.strip())
    return vals


def main():
    sql_dir = sys.argv[1] if len(sys.argv) > 1 else 'sql/ocr-partial-test'
    structured = sys.argv[2] if len(sys.argv) > 2 else None
    errors, notes = [], []

    try:
        import pglast
        have_pglast = True
    except ImportError:
        have_pglast = False
        notes.append('pglast NOT available: structural checks only, no PG grammar proof')

    schema = open(os.path.join(sql_dir, '00_schema.sql')).read()
    if have_pglast:
        try:
            pglast.parse_sql(schema)
            notes.append('pglast: 00_schema.sql parses')
        except Exception as e:
            errors.append(f'pglast schema parse: {e}')
    m = re.search(r'CREATE TABLE IF NOT EXISTS sieve_standard_ocr \((.*?)\n\);', schema, re.S)
    schema_body = re.sub(r'--.*', '', m.group(1))
    schema_body = re.sub(r'\([^)]*\)', '', schema_body)  # numeric(8,1), char(6)
    schema_cols = [part.strip().split()[0] for part in schema_body.split(',')
                   if part.strip()]
    notes.append(f'schema columns: {len(schema_cols)}')

    batches = sorted(glob.glob(os.path.join(sql_dir, 'insert-*.sql')))
    total_rows, sizes = 0, {}
    for path in batches:
        sql = open(path).read()
        sizes[os.path.basename(path)] = os.path.getsize(path)
        if have_pglast:
            try:
                pglast.parse_sql(sql)
            except Exception as e:
                errors.append(f'pglast {path}: {e}')
        hm = re.search(r'INSERT INTO sieve_standard_ocr \((.*?)\) VALUES\n', sql, re.S)
        if not hm:
            errors.append(f'{path}: INSERT header not found'); continue
        cols = [c.strip() for c in hm.group(1).split(',')]
        unknown = [c for c in cols if c not in schema_cols]
        if unknown:
            errors.append(f'{path}: insert cols not in schema: {unknown}')
        if 'ON CONFLICT (academic_year, school_code, COALESCE(dept_code' not in sql:
            errors.append(f'{path}: ON CONFLICT clause missing/altered')
        if not sql.rstrip().endswith('DO NOTHING;'):
            errors.append(f'{path}: does not end with DO NOTHING;')
        body = sql[hm.end():sql.rindex('\nON CONFLICT')]
        tuples, depth, in_q = split_tuples(body)
        if depth != 0 or in_q:
            errors.append(f'{path}: unbalanced parens/quotes depth={depth} in_quote={in_q}')
        total_rows += len(tuples)
        for t in tuples:
            vals = split_values(t)
            if len(vals) != len(cols):
                errors.append(f'{path}: tuple arity {len(vals)} != cols {len(cols)}: {t[:120]}')
                break
            for c, v in zip(cols, vals):
                if v.endswith('::jsonb'):
                    try:
                        json.loads(v[1:-8].replace("''", "'"))
                    except Exception as e:
                        errors.append(f'{path}: jsonb literal unparseable ({c}): {e}')
                        break
    notes.append(f'batches: {len(batches)}, insert rows total: {total_rows}')
    notes.append(f'file sizes: schema={os.path.getsize(os.path.join(sql_dir, "00_schema.sql"))}B, '
                 f'inserts total={sum(sizes.values())}B, per-batch={sizes}')

    if structured:
        rows = [json.loads(l) for l in open(structured) if l.strip()]
        if len(rows) != total_rows:
            errors.append(f'structured rows {len(rows)} != insert rows {total_rows}')
        key = lambda r: (r['year'], r['school_code'], r['dept_code'] or '',
                         r['gender'] or 'unknown', r['block_category'],
                         r['source_file'], r['row_y0'])
        dups = [k for k, n in collections.Counter(key(r) for r in rows).items() if n > 1]
        notes.append(f'structured rows: {len(rows)}, duplicate staging unique keys: {len(dups)}')
        if dups:
            errors.append(f'duplicate unique keys would be silently DO NOTHING-skipped: {dups[:5]}')
        MUL = ['mul_chinese', 'mul_english', 'mul_math_a', 'mul_math_b',
               'mul_social', 'mul_science', 'mul_combo']
        over = sum(1 for r in rows for c in MUL if r[c] is not None and abs(r[c]) >= 10**7)
        bad_code = sum(1 for r in rows if r['dept_code'] and len(r['dept_code']) != 6)
        bad_school = sum(1 for r in rows if len(r['school_code']) != 3)
        notes.append(f'range checks: mul>=numeric(8,1) capacity: {over}, '
                     f'dept_code len!=6: {bad_code}, school_code len!=3: {bad_school}')
        if over or bad_code or bad_school:
            errors.append('range check failures present')

    for n in notes:
        print('NOTE', n)
    for e in errors:
        print('ERROR', e)
    print('RESULT', 'FAIL' if errors else 'PASS (structural' + ('' if have_pglast else ', no pglast') + ')')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
