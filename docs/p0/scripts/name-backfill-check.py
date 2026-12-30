#!/usr/bin/env python3
"""Verify dept-name backfill: structured rows x reports/dept-name-map.json (115 names).

Usage:
  python3 scripts/name-backfill-check.py [structured.jsonl] [--map reports/dept-name-map.json]
                                         [--out reports/name-backfill-check.md]

Hit = dept_code present in map (formal school/dept name backfillable).
Miss classification is heuristic evidence, NOT adjudication (never auto-correct):
  code_null            dept_code missing (OCR failed / recovered row)
  prefix_mismatch      code prefix != school_code -> suspected OCR misread
  suspected_misread_1digit  edit-distance-1 map code in same school whose dept
                       name is similar to OCR name
  suspected_recoded    OCR name matches a different map dept in same school
                       (name survives under another code: cross-year recode,
                       or code misread landing nowhere)
  suspected_historical code fits the file's code sequence and/or repeats
                       (>=3 rows): real 111-114 code absent from 115 map
                       (discontinued / renamed away)
  unresolved_miss      none of the above
Hit rows are also checked: OCR name vs map dept_name similarity; divergent hits
(sim<0.6) may be code misreads landing on another real code, or renames.
"""
import argparse, collections, difflib, json, os, re, sys


def clean_name(s):
    if not s:
        return ''
    s = re.sub(r'\s+', '', str(s))
    return s.translate(str.maketrans('（）', '()'))


def sim(a, b):
    a, b = clean_name(a), clean_name(b)
    if not a or not b:
        return 0.0
    return difflib.SequenceMatcher(None, a, b).ratio()


def edit1(code, candidates):
    out = []
    for c in candidates:
        if sum(1 for x, y in zip(code, c) if x != y) == 1:
            out.append(c)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('structured', nargs='?', default='ocr-out/post-partial/structured.jsonl')
    ap.add_argument('--map', default='reports/dept-name-map.json')
    ap.add_argument('--out', default='reports/name-backfill-check.md')
    args = ap.parse_args()

    rows = [json.loads(l) for l in open(args.structured) if l.strip()]
    dmap = json.load(open(args.map))
    by_school = collections.defaultdict(list)
    for code, v in dmap.items():
        by_school[v['school_code']].append(code)

    code_counts = collections.Counter(r['dept_code'] for r in rows if r['dept_code'])
    # sequence context: within source_file, codes in row order
    seq_fit = {}
    by_file = collections.defaultdict(list)
    for r in rows:
        by_file[r['source_file']].append(r)
    for f, frs in by_file.items():
        frs = sorted(frs, key=lambda r: r['row_y0'])
        codes = [r['dept_code'] for r in frs]
        for i, r in enumerate(frs):
            c = r['dept_code']
            if not c or not re.fullmatch(r'\d{6}', c):
                continue
            prev = next((codes[j] for j in range(i - 1, -1, -1)
                         if codes[j] and re.fullmatch(r'\d{6}', codes[j])
                         and codes[j][:3] == r['school_code']), None)
            nxt = next((codes[j] for j in range(i + 1, len(codes))
                        if codes[j] and re.fullmatch(r'\d{6}', codes[j])
                        and codes[j][:3] == r['school_code']), None)
            fit = False
            if prev and nxt and int(prev) < int(c) < int(nxt):
                fit = True
            if prev and int(c) - int(prev) in (10, 20, 30):
                fit = True
            if nxt and int(nxt) - int(c) in (10, 20, 30):
                fit = True
            seq_fit[id(r)] = fit

    def classify_miss(r):
        c = r['dept_code']
        if not c:
            return 'code_null', ''
        if not re.fullmatch(r'\d{6}', c):
            return 'code_malformed', c
        if c[:3] != r['school_code']:
            cand = r['school_code'] + c[3:]
            note = f'prefix {c[:3]}!={r["school_code"]}'
            if cand in dmap:
                note += f'; {cand} in map ({dmap[cand]["dept_name"]}, name sim {sim(r["dept_name_ocr"], dmap[cand]["dept_name"]):.2f})'
            return 'prefix_mismatch_suspected_misread', note
        name = r['dept_name_ocr']
        # OCR name matches another dept in same school?
        best_code, best_sim = None, 0.0
        for mc in by_school[r['school_code']]:
            s = sim(name, dmap[mc]['dept_name'])
            if s > best_sim:
                best_code, best_sim = mc, s
        if best_sim >= 0.85:
            return 'suspected_recoded', f'name~{best_code} {dmap[best_code]["dept_name"]} sim {best_sim:.2f}'
        for mc in edit1(c, by_school[r['school_code']]):
            s = sim(name, dmap[mc]['dept_name'])
            if s >= 0.7:
                return 'suspected_misread_1digit', f'~{mc} {dmap[mc]["dept_name"]} sim {s:.2f}'
        if seq_fit.get(id(r)) or code_counts[c] >= 3:
            return 'suspected_historical', f'seq_fit={bool(seq_fit.get(id(r)))} rows_with_code={code_counts[c]}'
        return 'unresolved_miss', f'best name match {best_code} sim {best_sim:.2f}'

    cats = collections.Counter()
    miss_rows, divergent_hits = [], []
    hit_sims = []
    for r in rows:
        c = r['dept_code']
        if c and c in dmap:
            s = sim(r['dept_name_ocr'], dmap[c]['dept_name'])
            hit_sims.append(s)
            if clean_name(r['dept_name_ocr']) == clean_name(dmap[c]['dept_name']):
                cats['hit_name_exact'] += 1
            elif s >= 0.6:
                cats['hit_name_similar'] += 1
            else:
                cats['hit_name_divergent'] += 1
                # does OCR name match a different dept in same school?
                best_code, best_sim = None, 0.0
                for mc in by_school[r['school_code']]:
                    if mc == c:
                        continue
                    s2 = sim(r['dept_name_ocr'], dmap[mc]['dept_name'])
                    if s2 > best_sim:
                        best_code, best_sim = mc, s2
                divergent_hits.append({**{k: r[k] for k in
                    ('year', 'school_code', 'dept_code', 'block_category', 'dept_name_ocr', 'source_file')},
                    'map_name': dmap[c]['dept_name'], 'sim': round(s, 3),
                    'best_other_code': best_code, 'best_other_sim': round(best_sim, 3),
                    'best_other_name': dmap[best_code]['dept_name'] if best_code else None})
        else:
            cat, note = classify_miss(r)
            cats['miss_' + cat] += 1
            miss_rows.append({**{k: r[k] for k in
                ('year', 'school_code', 'dept_code', 'dept_code_inferred', 'block_category',
                 'dept_name_ocr', 'source_file', 'review_flag')},
                'category': cat, 'evidence': note})

    total = len(rows)
    hits = sum(v for k, v in cats.items() if k.startswith('hit_'))
    coded = sum(1 for r in rows if r['dept_code'] and re.fullmatch(r'\d{6}', r['dept_code']))
    uniq_codes = {r['dept_code'] for r in rows if r['dept_code']}
    uniq_hit = {c for c in uniq_codes if c in dmap}

    def breakdown(key):
        out = {}
        for val in sorted({str(r[key]) for r in rows}):
            sub = [r for r in rows if str(r[key]) == val]
            h = sum(1 for r in sub if r['dept_code'] in dmap)
            out[val] = (len(sub), h, h / len(sub) * 100 if sub else 0)
        return out

    by_year, by_block = breakdown('year'), breakdown('block_category')
    miss_by_code = collections.Counter((m['dept_code'], m['category']) for m in miss_rows)
    miss_code_detail = {}
    for m in miss_rows:
        k = (m['dept_code'], m['category'])
        d = miss_code_detail.setdefault(k, {'years': set(), 'blocks': set(),
                                            'names': collections.Counter(), 'evidence': m['evidence']})
        d['years'].add(m['year']); d['blocks'].add(m['block_category'])
        d['names'][m['dept_name_ocr']] += 1

    L = []
    L.append('# dept-name-map 回填驗證（structured × 115 系名對照表）\n')
    L.append(f'- 輸入：`{args.structured}` {total} 列；對照表 `{args.map}` {len(dmap)} 碼（115 名，source_year=115）。')
    L.append('- 命中 = dept_code 在對照表內，可回填正式校名+系名；未命中分類為程式啟發式證據，**非裁決、不可自動修正**。')
    L.append('- 注意：對照表只有 115 名。111–114 已停招/改碼/改名系組本來就不在表內，未命中不等於 OCR 錯誤；命中但系名分歧也可能是跨年改名或系碼位移。\n')
    L.append('## 1. 命中率\n')
    L.append(f'- 列級命中：{hits}/{total} = {hits/total*100:.2f}%；以格式正確 code 為分母：{hits}/{coded} = {hits/coded*100:.2f}%。')
    L.append(f'- 唯一 code 命中：{len(uniq_hit)}/{len(uniq_codes)} = {len(uniq_hit)/max(len(uniq_codes),1)*100:.2f}%（唯一未命中碼 {len(uniq_codes)-len(uniq_hit)} 個，另 code_null 列 {cats.get("miss_code_null",0)}）。')
    if hit_sims:
        hs = sorted(hit_sims)
        L.append(f'- 命中列 OCR 名 vs 對照表名相似度：exact {cats.get("hit_name_exact",0)}、sim≥0.6 {cats.get("hit_name_similar",0)}、'
                 f'sim<0.6 分歧 {cats.get("hit_name_divergent",0)}；median sim {hs[len(hs)//2]:.3f}。')
    L.append('\n| 年 | 列 | 命中 | 命中率 |\n|---|---|---|---|')
    for y, (n, h, p) in by_year.items():
        L.append(f'| {y} | {n} | {h} | {p:.2f}% |')
    L.append('\n| block | 列 | 命中 | 命中率 |\n|---|---|---|---|')
    for b, (n, h, p) in by_block.items():
        L.append(f'| {b} | {n} | {h} | {p:.2f}% |')
    L.append('\n## 2. 分類總計（列）\n')
    L.append('| 分類 | 列 | 佔比 |\n|---|---|---|')
    for k, v in cats.most_common():
        L.append(f'| {k} | {v} | {v/total*100:.2f}% |')
    L.append('\n## 3. 未命中碼清單（依列數）\n')
    L.append('| dept_code | 分類 | 列 | 年 | block | OCR 名（最常見） | 證據 |')
    L.append('|---|---|---|---|---|---|---|')
    for (code, cat), n in miss_by_code.most_common():
        d = miss_code_detail[(code, cat)]
        L.append(f"| {code} | {cat} | {n} | {sorted(d['years'])} | {sorted(d['blocks'])} | "
                 f"{d['names'].most_common(1)[0][0]} | {d['evidence']} |")
    L.append('\n## 4. 命中但系名分歧（sim<0.6，疑改名/系碼位移/code 誤讀至他系）\n')
    L.append(f'共 {len(divergent_hits)} 列；其中 OCR 名與同校另一系 sim≥0.85（強疑位移/誤讀）'
             f"{sum(1 for d in divergent_hits if d['best_other_sim']>=0.85)} 列。前 40 列（依 sim 升冪）：\n")
    L.append('| 年 | code | block | OCR 名 | 對照表名 | sim | 最像的他系 | 他系 sim |')
    L.append('|---|---|---|---|---|---|---|---|')
    for d in sorted(divergent_hits, key=lambda x: x['sim'])[:40]:
        L.append(f"| {d['year']} | {d['dept_code']} | {d['block_category']} | {d['dept_name_ocr']} | "
                 f"{d['map_name']} | {d['sim']} | {d['best_other_code']} {d['best_other_name']} | {d['best_other_sim']} |")
    om = [d for d in divergent_hits if d['best_other_sim'] >= 0.85]
    L.append('\n## 4b. 分歧列結構（系碼位移證據）\n')
    L.append(f"- 分歧 {len(divergent_hits)} 列中，OCR 名與同校另一系 sim≥0.85 者 {len(om)} 列"
             f"（{len(om)/max(total,1)*100:.1f}% of all rows）：系名在 115 表存在、但掛在不同系碼下。")
    L.append(f"- 位移量（115 碼 − OCR 碼）分布：{collections.Counter(int(d['best_other_code'])-int(d['dept_code']) for d in om).most_common(12)}；"
             '以 +10/+20/+30 為主，符合逐年插入公費生/青年儲蓄/特殊招生組別後後續系碼整體後移的型態（例：111 年 002 校自 002082 起逐步位移，至 002442 已差 +30 以上）。')
    L.append(f"- 分歧依年/block：{collections.Counter((d['year'], d['block_category']) for d in divergent_hits).most_common()}")
    L.append('- other（音樂等）區塊列的 dept_code 為該子表共用碼、名稱欄為主修/組別（OCR 多 garbled，如「隔樂學」），'
             '與 115 表該碼系名本就不對應；此類列不可用系名相似度判讀，也不可回填 115 系名。')
    L.append('\n## 5. 判讀\n')
    L.append('- **命中率會誤導**：系碼存在於 115 表 ≠ 115 系名適用於該歷史列。位移列若以 115 名回填將系統性誤植系名；'
             '歷史列正式系名必須來自同年度官方 inventory，115 表只能作存在性交叉驗證。')
    L.append('- 回填只可用於命中且系名一致/相似列；未命中與分歧列須保留 OCR 名 + review，不得以啟發式分類自動改碼或補名。')
    L.append('- 全量完成後重跑本程式，逐年比較命中率；111 年命中率預期最低（距 115 最遠、停招/改碼累積最多），若 114 反而低於 111 才是管線異常訊號。')
    L.append('- 若要提高歷史年回填率，需另建逐年官方系名表（111–114 各年 inventory），115 表回填歷史列會有改名誤植風險，分歧列即為量化指標。')

    os.makedirs(os.path.dirname(args.out) or '.', exist_ok=True)
    open(args.out, 'w').write('\n'.join(L) + '\n')
    json.dump({'structured': args.structured, 'total_rows': total, 'hits': hits,
               'hit_rate': hits / total, 'coded_rows': coded,
               'unique_codes': len(uniq_codes), 'unique_hit': len(uniq_hit),
               'categories': dict(cats), 'by_year': {k: v for k, v in by_year.items()},
               'by_block': {k: v for k, v in by_block.items()},
               'miss_rows': miss_rows, 'divergent_hits': divergent_hits},
              open(args.out.replace('.md', '.json'), 'w'), ensure_ascii=False, indent=1)
    print(f'{total} rows, hits {hits} ({hits/total*100:.2f}%), categories {dict(cats)} -> {args.out}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
