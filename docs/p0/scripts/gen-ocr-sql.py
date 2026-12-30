#!/usr/bin/env python3
"""Generate batched INSERT SQL for sieve_standard_ocr from structured.jsonl.

Usage:
  python3 scripts/gen-ocr-sql.py ocr-out/post-run6/structured.jsonl --out-dir sql/ocr-run6
Outputs 00_schema.sql + insert-0001.sql ... (default 500 rows/batch).
ON CONFLICT DO NOTHING on the staging unique key; never connects to a DB.

Schema completes report ocr-method-validation.md SS7:
- block_category/block_title/block_evidence added (detected, not guessed;
  'unknown' rows are loaded flagged, never silently treated as general)
- gender/block_category NOT NULL ('unknown' sentinel) so the unique key works;
  dept_code stays nullable (null = unrecognised, never 0/guessed)
- unique key includes row_y0: same dept+gender legitimately repeats in
  music/other blocks (different instrument) and APCS vs general; this is a
  staging table, formal tables must apply their own stricter key
- mul_* numeric with '--' as null, raw string kept in mul_*_raw + raw_fields
- review_status pending/flagged from review_flag; review_reasons/soft_reasons jsonb
"""
import argparse, json, os, sys

SCHEMA = """-- sieve_standard_ocr: staging table for OCR'd 篩選標準一覽表 rows (111-114).
-- '--' (not applicable) vs null (missing/unrecognised) are distinguished via
-- *_raw columns and raw_fields. Dept name OCR is cross-check only; formal
-- name must be backfilled by dept_code from official inventory.
CREATE TABLE IF NOT EXISTS sieve_standard_ocr (
  id                bigserial PRIMARY KEY,
  academic_year     smallint NOT NULL,
  school_code       char(3)  NOT NULL,
  dept_code         char(6),               -- null = unrecognised, never guessed
  dept_code_inferred boolean NOT NULL DEFAULT false,
  gender            text NOT NULL DEFAULT 'unknown',  -- 無/男/女/unknown
  block_category    text NOT NULL DEFAULT 'unknown',
                    -- general/hope/youth_savings/apcs/other/unknown
  block_title       text,                  -- OCR'd sub-table title, e.g. 【一般校系】
  block_evidence    text,                  -- title_ocr/name_override/geometry_special_header/none
  dept_name_ocr     text,
  quota             integer,               -- not smallint: OCR can emit 6-digit
                                           -- misreads; implausible values are
                                           -- review-flagged, not load-blocking
  chk_chinese text, chk_english text, chk_math_a text, chk_math_b text,
  chk_social  text, chk_science text, chk_listening text,
  mul_chinese numeric(8,1), mul_english numeric(8,1), mul_math_a numeric(8,1),
  mul_math_b  numeric(8,1), mul_social  numeric(8,1), mul_science numeric(8,1),
  mul_combo   numeric(8,1),                -- '--' stored null, see mul_*_raw;
                                           -- (8,1) not (4,1): template-bleed
                                           -- values like 3015 (62 fields in
                                           -- partial) must load flagged
                                           -- (mul_implausible), not abort a batch
  mul_chinese_raw text, mul_english_raw text, mul_math_a_raw text,
  mul_math_b_raw text, mul_social_raw text, mul_science_raw text,
  mul_combo_raw text,
  sieve_1 text, sieve_2 text, sieve_3 text,
  sieve_4 text, sieve_5 text, sieve_6 text,
  tiebreak_star     boolean,
  confidences       jsonb NOT NULL,        -- {field: min word confidence}
  raw_fields        jsonb NOT NULL,        -- {field: {value, conf, words, ink*}}
  review_status     text NOT NULL DEFAULT 'pending',  -- pending/flagged/accepted
  review_reasons    jsonb NOT NULL DEFAULT '[]'::jsonb,
  soft_reasons      jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_file       text NOT NULL,
  row_y0            integer NOT NULL,
  row_y1            integer NOT NULL,
  parser_version    text NOT NULL,
  retrieved_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS sieve_standard_ocr_uniq
  ON sieve_standard_ocr (academic_year, school_code, COALESCE(dept_code, ''),
                         gender, block_category, source_file, row_y0);
CREATE INDEX IF NOT EXISTS sieve_standard_ocr_dept
  ON sieve_standard_ocr (academic_year, dept_code);
CREATE INDEX IF NOT EXISTS sieve_standard_ocr_review
  ON sieve_standard_ocr (review_status, block_category);
"""

COLS = ['academic_year', 'school_code', 'dept_code', 'dept_code_inferred', 'gender',
        'block_category', 'block_title', 'block_evidence', 'dept_name_ocr', 'quota',
        'chk_chinese', 'chk_english', 'chk_math_a', 'chk_math_b', 'chk_social',
        'chk_science', 'chk_listening',
        'mul_chinese', 'mul_english', 'mul_math_a', 'mul_math_b', 'mul_social',
        'mul_science', 'mul_combo',
        'mul_chinese_raw', 'mul_english_raw', 'mul_math_a_raw', 'mul_math_b_raw',
        'mul_social_raw', 'mul_science_raw', 'mul_combo_raw',
        'sieve_1', 'sieve_2', 'sieve_3', 'sieve_4', 'sieve_5', 'sieve_6',
        'tiebreak_star', 'confidences', 'raw_fields', 'review_status',
        'review_reasons', 'soft_reasons', 'source_file', 'row_y0', 'row_y1',
        'parser_version']
CONFLICT = ("ON CONFLICT (academic_year, school_code, COALESCE(dept_code, ''), "
            "gender, block_category, source_file, row_y0) DO NOTHING")
PARSER_VERSION = 'ocr-pipeline-v1 tesseract.js-5.1.1 tessdata_best + postprocess-v1'


def lit(v):
    if v is None:
        return 'NULL'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def jsonb(v):
    return lit(json.dumps(v, ensure_ascii=False)) + '::jsonb'


def row_values(r):
    conf = {k[5:]: v for k, v in r.items() if k.startswith('conf_')}
    vals = {
        'academic_year': r['year'], 'school_code': r['school_code'],
        'dept_code': r['dept_code'], 'dept_code_inferred': r['dept_code_inferred'],
        'gender': r['gender'] or 'unknown', 'block_category': r['block_category'],
        'block_title': r['block_title'], 'block_evidence': r['block_evidence'],
        'dept_name_ocr': r['dept_name_ocr'], 'quota': r['quota'],
        'tiebreak_star': r['tiebreak_star'],
        'review_status': 'flagged' if r['review_flag'] else 'pending',
        'source_file': r['source_file'], 'row_y0': r['row_y0'], 'row_y1': r['row_y1'],
        'parser_version': PARSER_VERSION,
    }
    for c in COLS:
        if c not in vals and c in r:
            vals[c] = r[c]
    out = []
    for c in COLS:
        if c in ('confidences',):
            out.append(jsonb(conf))
        elif c == 'raw_fields':
            out.append(jsonb(r['raw_fields']))
        elif c in ('review_reasons', 'soft_reasons'):
            out.append(jsonb(r[c]))
        else:
            out.append(lit(vals.get(c)))
    return '(' + ', '.join(out) + ')'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('structured_jsonl')
    ap.add_argument('--out-dir', default='sql/ocr')
    ap.add_argument('--batch-size', type=int, default=500)
    args = ap.parse_args()
    rows = [json.loads(l) for l in open(args.structured_jsonl) if l.strip()]
    os.makedirs(args.out_dir, exist_ok=True)
    open(os.path.join(args.out_dir, '00_schema.sql'), 'w').write(SCHEMA)
    n_batches = 0
    for i in range(0, len(rows), args.batch_size):
        batch = rows[i:i + args.batch_size]
        n_batches += 1
        sql = (f"-- rows {i + 1}-{i + len(batch)} of {len(rows)}\n"
               f"INSERT INTO sieve_standard_ocr ({', '.join(COLS)}) VALUES\n"
               + ',\n'.join(row_values(r) for r in batch)
               + f"\n{CONFLICT};\n")
        open(os.path.join(args.out_dir, f'insert-{n_batches:04d}.sql'), 'w').write(sql)
    print(f'{len(rows)} rows -> {args.out_dir} (00_schema.sql + {n_batches} insert batches)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
