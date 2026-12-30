#!/usr/bin/env python3
"""OCR 全量輸出程式化品質複驗（可重跑，唯讀）。

對 ocr-out/full 已完成 JSON 做指標統計，輸出 reports/ocr-sample-verify.md
（及同名 .json 機讀版）。不連 DB、不改 OCR 輸出。

用法:
  python3 scripts/ocr-sample-verify.py [--in ocr-out/full]
      [--map reports/dept-name-map.json] [--out reports/ocr-sample-verify.md]

指標: records/張、dept_code 格式/前綴、quota 數字率、檢定/倍率值域
（raw 與 snap 後分開計）、conf 分布、recovered/inferred 比例、
dept-name-map 對映率與校名完全一致率、逐年/逐檔異常清單。
注意: full 為 raw pipeline 輸出（未經 normalize snap / block 後處理），
故 '-'/'--'、'頂'（未補標）、'25'（=2.5 小數點遺失）屬 snap 可修復類，
與真正文法不合分開報告；null = 該格無 word（缺漏或不適用未區分）。
"""
import argparse, collections, datetime, glob, json, os, re, statistics, sys

CHK_FIELDS = ["chk_chinese", "chk_english", "chk_math_a", "chk_math_b",
              "chk_social", "chk_science"]
MUL_FIELDS = ["mul_chinese", "mul_english", "mul_math_a", "mul_math_b",
              "mul_social", "mul_science", "mul_combo"]
SIEVE_FIELDS = [f"sieve_{i}" for i in range(1, 7)]
ALL_FIELDS = (["code", "gender", "name", "quota"] + CHK_FIELDS +
              ["chk_listening"] + MUL_FIELDS + SIEVE_FIELDS + ["tiebreak"])
CHK_OK = {"頂", "前", "均", "後", "底", "頂標", "前標", "均標", "後標", "底標"}
DASH = {"-", "--"}
CODE_RE = re.compile(r"^\d{6}$")
NUM_RE = re.compile(r"^\d+(\.\d+)?$")


def pct(n, d):
    return f"{100.0*n/d:.2f}%" if d else "n/a"


def conf_bucket(c):
    if c is None:
        return "null"
    if c == 0:
        return "0"
    if c < 40:
        return "1-39"
    if c < 60:
        return "40-59"
    if c < 80:
        return "60-79"
    return "80-100"


def main():
    ap = argparse.ArgumentParser()
    base = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    ap.add_argument("--in", dest="indir", default=os.path.join(base, "ocr-out/full"))
    ap.add_argument("--map", default=os.path.join(base, "reports/dept-name-map.json"))
    ap.add_argument("--out", default=os.path.join(base, "reports/ocr-sample-verify.md"))
    args = ap.parse_args()

    files = sorted(glob.glob(os.path.join(args.indir, "*.json")))
    files = [f for f in files if os.path.basename(f) != "summary.json"]
    if not files:
        print(f"no JSON in {args.indir}", file=sys.stderr)
        return 1
    dept_map = {}
    if os.path.exists(args.map):
        dept_map = json.load(open(args.map, encoding="utf-8"))
    map_schools = sorted({v["school_code"] for v in dept_map.values()})

    per_file, bad_json = [], []
    tot = collections.Counter()
    by_year = collections.defaultdict(collections.Counter)
    chk_vals, lis_vals, gender_vals = (collections.Counter() for _ in range(3))
    mul_vals, quota_bad, chk_bad, lis_bad = (collections.Counter() for _ in range(4))
    conf_by_field = {f: [] for f in ALL_FIELDS}
    conf_buckets = collections.Counter()
    miss_codes, prefix_bad, dup_keys = [], [], []
    quota_nums, mul_nums = [], []
    seen_keys = collections.Counter()

    for path in files:
        name = os.path.basename(path)
        try:
            d = json.load(open(path, encoding="utf-8"))
        except Exception as e:  # 半寫入檔（全量進行中）跳過並揭露
            bad_json.append((name, str(e)[:80]))
            continue
        recs = d.get("records", [])
        fc = collections.Counter(files=1, records=len(recs))
        if d.get("n_records") != len(recs):
            fc["n_records_mismatch"] += 1
        year, school = d.get("year"), d.get("school_code")
        for r in recs:
            y = r.get("year", year)
            yc = by_year[y]
            yc["records"] += 1
            tot["records"] += 1
            f = r.get("fields", {})
            code = r.get("dept_code")
            if r.get("recovered"):
                tot["recovered"] += 1; yc["recovered"] += 1; fc["recovered"] += 1
            if r.get("dept_code_inferred"):
                tot["inferred"] += 1; yc["inferred"] += 1; fc["inferred"] += 1
            if code is None:
                tot["code_null"] += 1; yc["code_null"] += 1; fc["code_null"] += 1
            elif not CODE_RE.match(str(code)):
                tot["code_badfmt"] += 1; fc["code_badfmt"] += 1
            else:
                tot["code_ok"] += 1; yc["code_ok"] += 1
                if str(code)[:3] != str(school):
                    tot["code_prefix_bad"] += 1; fc["code_prefix_bad"] += 1
                    prefix_bad.append((name, code))
                if code in dept_map:
                    tot["map_hit"] += 1; yc["map_hit"] += 1; fc["map_hit"] += 1
                    ocr_name = (f.get("name") or {}).get("value")
                    if ocr_name == dept_map[code]["dept_name"]:
                        tot["name_exact"] += 1; yc["name_exact"] += 1
                else:
                    tot["map_miss"] += 1; yc["map_miss"] += 1; fc["map_miss"] += 1
                    miss_codes.append((name, code))
            gender = (f.get("gender") or {}).get("value")
            gender_vals[gender] += 1
            if gender in ("無", "男", "女"):
                tot["gender_ok"] += 1
            seen_keys[(y, school, code, gender)] += 1

            q = (f.get("quota") or {}).get("value")
            tot["quota_cells"] += 1
            if q is None:
                tot["quota_null"] += 1; fc["quota_null"] += 1
            elif NUM_RE.match(str(q).strip()):
                tot["quota_num"] += 1; quota_nums.append(float(q))
            else:
                tot["quota_bad"] += 1; quota_bad[str(q)] += 1; fc["quota_bad"] += 1

            for cf in CHK_FIELDS:
                v = (f.get(cf) or {}).get("value")
                chk_vals[v] += 1; tot["chk_cells"] += 1
                if v is None:
                    tot["chk_null"] += 1
                elif v in DASH:
                    tot["chk_dash"] += 1
                elif v in CHK_OK:
                    tot["chk_ok"] += 1
                    if len(v) == 1:
                        tot["chk_needs_snap"] += 1
                else:
                    tot["chk_bad"] += 1; chk_bad[str(v)] += 1; fc["chk_bad"] += 1
            v = (f.get("chk_listening") or {}).get("value")
            lis_vals[v] += 1; tot["lis_cells"] += 1
            if v is None:
                tot["lis_null"] += 1
            elif v in DASH:
                tot["lis_dash"] += 1
            elif v in ("A", "B", "C"):
                tot["lis_ok"] += 1
            else:
                tot["lis_bad"] += 1; lis_bad[str(v)] += 1

            for mf in MUL_FIELDS:
                v = (f.get(mf) or {}).get("value")
                tot["mul_cells"] += 1
                if v is None:
                    tot["mul_null"] += 1
                elif v in DASH:
                    tot["mul_dash"] += 1
                elif NUM_RE.match(str(v).strip()):
                    tot["mul_num"] += 1
                    x = float(v); mul_nums.append(x); mul_vals[str(v)] += 1
                    # snap 規則: 兩位整數 >15 且尾數 5 => 小數點遺失 (25->2.5)
                    if x > 15 and str(v).isdigit() and len(str(v)) == 2 and str(v)[1] == "5":
                        tot["mul_snap_decimal"] += 1
                    elif x > 15:
                        tot["mul_suspicious_big"] += 1
                    if x == 0:
                        tot["mul_zero"] += 1
                else:
                    tot["mul_bad"] += 1; fc["mul_bad"] += 1

            for sf in SIEVE_FIELDS:
                v = (f.get(sf) or {}).get("value")
                tot["sieve_cells"] += 1
                if v is None:
                    tot["sieve_null"] += 1
                elif v in DASH:
                    tot["sieve_dash"] += 1
                elif re.search(r"\d+$", str(v)):
                    tot["sieve_ends_digit"] += 1
                else:
                    tot["sieve_bad"] += 1; fc["sieve_bad"] += 1

            for fld in ALL_FIELDS:
                cell = f.get(fld) or {}
                c = cell.get("conf")
                conf_buckets[conf_bucket(c)] += 1
                tot["cells"] += 1
                if c is not None:
                    conf_by_field[fld].append(c)
                if cell.get("value") is None:
                    tot["cells_null"] += 1
        by_year[year]["files"] += 1
        per_file.append((name, year, school, fc))

    for k, n in seen_keys.items():
        if n > 1 and k[2] is not None:
            dup_keys.append((k, n))
    rec_counts = [fc["records"] for _, _, _, fc in per_file]
    present = {(y, s) for _, y, s, _ in per_file}
    expected = {(y, s) for y in (111, 112, 113, 114) for s in map_schools}
    missing = sorted(expected - present) if map_schools else []
    now = datetime.datetime.now().astimezone().strftime("%Y-%m-%d %H:%M %Z")
    R = tot["records"]

    L = []
    L.append("# OCR 抽樣複驗（程式化指標，可重跑）\n")
    L.append(f"- 產出時間：{now}；輸入：`{os.path.relpath(args.indir, base)}/` "
             f"共 {len(files)} 個 JSON（可解析 {len(per_file)}、半寫入/損壞 {len(bad_json)}）；"
             f"對映表 `reports/dept-name-map.json`（{len(dept_map)} 碼）。")
    L.append("- 重跑：`python3 scripts/ocr-sample-verify.py`（全量增加後直接重跑，覆寫本檔與 .json）。")
    L.append("- 範圍聲明：本檔為 raw pipeline 輸出之格式/值域指標，**不是正確率**；"
             "正確率以 `ocr-method-validation.md` 650 格人工真值 97.7% 為準。"
             "`-`/`--`、檢定單字（頂）、倍率 `25`（=2.5）為 snap 可修復類，與文法不合分開計；"
             "null = 該格無 word（缺漏與不適用未區分，後處理才分）。\n")

    L.append("## 1. 覆蓋與 records/張\n")
    L.append(f"- 已完成 {len(per_file)} 張 / 預期 256 張（64 校 × 111–114，校碼母體取自 dept-name-map）"
             f" = {pct(len(per_file), 256)}；尚缺 {len(missing)} 張。")
    L.append(f"- records 總計 {R}；每張 min {min(rec_counts)} / median "
             f"{statistics.median(rec_counts):.0f} / mean {statistics.mean(rec_counts):.1f} / max {max(rec_counts)}。")
    L.append("\n| 年 | 張數 | records | 平均/張 | code 格式正確 | map 命中 | recovered | inferred |")
    L.append("|---|---|---|---|---|---|---|---|")
    for y in sorted(by_year, key=lambda v: str(v)):
        c = by_year[y]
        L.append(f"| {y} | {c['files']} | {c['records']} | {c['records']/max(c['files'],1):.1f} | "
                 f"{c['code_ok']} ({pct(c['code_ok'], c['records'])}) | "
                 f"{c['map_hit']} ({pct(c['map_hit'], c['records'])}) | "
                 f"{c['recovered']} ({pct(c['recovered'], c['records'])}) | "
                 f"{c['inferred']} ({pct(c['inferred'], c['records'])}) |")
    if bad_json:
        L.append(f"\n- 半寫入/不可解析（重跑時應消失）：{bad_json}")

    L.append("\n## 2. dept_code / gender / quota\n")
    L.append(f"- dept_code：格式正確（6 位數字）{tot['code_ok']}/{R} = {pct(tot['code_ok'], R)}；"
             f"null {tot['code_null']}（{pct(tot['code_null'], R)}）；格式錯 {tot['code_badfmt']}；"
             f"前綴≠校碼 {tot['code_prefix_bad']} {prefix_bad[:10]}。")
    L.append(f"- recovered（code OCR 失敗回收列）{tot['recovered']}（{pct(tot['recovered'], R)}）；"
             f"其中 dept_code_inferred（序列推論）{tot['inferred']}（{pct(tot['inferred'], R)}）。")
    L.append(f"- gender ∈ {{無,男,女}}：{tot['gender_ok']}/{R} = {pct(tot['gender_ok'], R)}；"
             f"值分布 {dict(gender_vals.most_common(8))}。")
    L.append(f"- quota：數字 {tot['quota_num']}/{tot['quota_cells']} = {pct(tot['quota_num'], tot['quota_cells'])}；"
             f"null {tot['quota_null']}（{pct(tot['quota_null'], tot['quota_cells'])}，含 APCS/特殊區塊錯位列）；"
             f"非數字 {tot['quota_bad']} {dict(quota_bad.most_common(8))}；"
             + (f"數字值域 {min(quota_nums):.0f}–{max(quota_nums):.0f}、median {statistics.median(quota_nums):.0f}。" if quota_nums else ""))
    L.append(f"- 重複鍵 (year,school,dept_code,gender) >1：{len(dup_keys)} 組"
             f"（含 APCS/general 同碼、音樂等區塊合法重複，須 block 後處理判讀）{dup_keys[:10]}。")

    L.append("\n## 3. 檢定欄值域（6 科 + 英聽）\n")
    L.append(f"- 6 科共 {tot['chk_cells']} 格：合法標值 {tot['chk_ok']}（{pct(tot['chk_ok'], tot['chk_cells'])}，"
             f"其中單字待 snap 補「標」{tot['chk_needs_snap']}）；`-/--` {tot['chk_dash']}（{pct(tot['chk_dash'], tot['chk_cells'])}）；"
             f"null {tot['chk_null']}（{pct(tot['chk_null'], tot['chk_cells'])}）；文法不合 {tot['chk_bad']} "
             f"（{pct(tot['chk_bad'], tot['chk_cells'])}）{dict(chk_bad.most_common(10))}。")
    L.append(f"- 檢定值分布（前 12）：{dict(chk_vals.most_common(12))}。")
    L.append(f"- 英聽共 {tot['lis_cells']} 格：A/B/C {tot['lis_ok']}（{pct(tot['lis_ok'], tot['lis_cells'])}）；"
             f"`-/--` {tot['lis_dash']}；null {tot['lis_null']}；不合 {tot['lis_bad']} {dict(lis_bad.most_common(8))}；"
             f"分布 {dict(lis_vals.most_common(8))}。")

    L.append("\n## 4. 倍率欄值域（7 欄）\n")
    L.append(f"- 共 {tot['mul_cells']} 格：數字 {tot['mul_num']}（{pct(tot['mul_num'], tot['mul_cells'])}）；"
             f"`-/--` {tot['mul_dash']}（{pct(tot['mul_dash'], tot['mul_cells'])}）；"
             f"null {tot['mul_null']}（{pct(tot['mul_null'], tot['mul_cells'])}）；非數字 {tot['mul_bad']}。")
    L.append(f"- 數字中 snap 小數點遺失候選（25/35/55 型）{tot['mul_snap_decimal']}；"
             f"其他 >15 可疑大值 {tot['mul_suspicious_big']}；0 值 {tot['mul_zero']}；"
             + (f"值域 {min(mul_nums)}–{max(mul_nums)}。" if mul_nums else ""))
    L.append(f"- 倍率值分布（前 15）：{dict(mul_vals.most_common(15))}。")
    L.append(f"- 篩選順序 6 欄共 {tot['sieve_cells']} 格：以數字結尾 {tot['sieve_ends_digit']}；"
             f"`-/--` {tot['sieve_dash']}；null {tot['sieve_null']}；不以數字結尾 {tot['sieve_bad']}"
             f"（折行截斷為主，見 ocr-postprocess.md）。")

    L.append("\n## 5. confidence 分布（每格 min word conf，25 欄）\n")
    L.append(f"- 共 {tot['cells']} 格（null 值格 {tot['cells_null']}，{pct(tot['cells_null'], tot['cells'])}）："
             + "；".join(f"{b}：{conf_buckets[b]}（{pct(conf_buckets[b], tot['cells'])}）"
                         for b in ["null", "0", "1-39", "40-59", "60-79", "80-100"]) + "。")
    L.append("- 注意：conf=0 多為多 word 格 min 值被單字拖低（name/sieve 尤甚），"
             "且跨年度不可比（111 sieve meanConf 遠低於 114 但正確率接近，見 ocr-method-validation.md §5）；"
             "只能作同年相對排序，不可作跨年絕對門檻。")
    L.append("\n| 欄位 | n(conf 非null) | mean | median | conf=0 比例 |")
    L.append("|---|---|---|---|---|")
    for fld in ALL_FIELDS:
        cs = conf_by_field[fld]
        if cs:
            L.append(f"| {fld} | {len(cs)} | {statistics.mean(cs):.1f} | "
                     f"{statistics.median(cs):.0f} | {pct(sum(1 for c in cs if c == 0), len(cs))} |")

    L.append("\n## 6. dept-name-map 對映\n")
    L.append(f"- 命中 {tot['map_hit']}/{R} = {pct(tot['map_hit'], R)}"
             f"（以格式正確 code 為分母 {pct(tot['map_hit'], tot['code_ok'])}）；"
             f"未命中 {tot['map_miss']}；code null {tot['code_null']} 不計命中。")
    L.append(f"- 命中列中 OCR 校系名與對照表完全一致 {tot['name_exact']}/{tot['map_hit']} "
             f"= {pct(tot['name_exact'], tot['map_hit'])}（校名 OCR 僅交叉驗證，正式名以 code 回填）。")
    L.append(f"- 未命中 code（前 30）：{[c for _, c in miss_codes[:30]]}"
             "（含 111–114 已停招/改碼系組與 OCR 誤讀，須 review，不可猜）。")

    L.append("\n## 7. 逐檔異常（任一指標非零或 records 極端）\n")
    L.append("| 檔 | records | code_null | 前綴錯 | map未命中 | quota_null | chk不合 | mul非數字 | sieve不合 | recovered/inferred |")
    L.append("|---|---|---|---|---|---|---|---|---|---|")
    for name, y, s, fc in per_file:
        if any(fc[k] for k in ("code_null", "code_prefix_bad", "map_miss", "quota_null",
                                "chk_bad", "mul_bad", "sieve_bad")) or fc["records"] < 5:
            L.append(f"| {name} | {fc['records']} | {fc['code_null']} | {fc['code_prefix_bad']} | "
                     f"{fc['map_miss']} | {fc['quota_null']} | {fc['chk_bad']} | {fc['mul_bad']} | "
                     f"{fc['sieve_bad']} | {fc['recovered']}/{fc['inferred']} |")
    L.append("\n## 8. 判讀\n")
    L.append("- 本指標只驗格式/值域/對映，不驗逐格正確性；入正式表前仍須 block 分類、"
             "snap、review queue（ocr-postprocess.py）與 dept_code 存在性驗證。")
    L.append("- quota_null / chk 文法不合 / sieve 截斷集中於 APCS 與特殊區塊（欄位定義不同）"
             "及雙倍高折行列，屬已知失敗模式，非管線崩壞；全量完成後以本程式重跑，"
             "逐年比較 map 命中率與 code_null 率是否穩定，異常校再逐檔看 §7。")
    L.append("- 重複鍵多為音樂/美術/體育區塊同系多列（主修樂器等，dept_code 合法重複、"
             "gender/quota 常 null），非重複抓列；須 block 分類後以 row_y0 區分（見 ocr-postprocess.md）。")
    L.append("- 校名完全一致率低不等于 OCR 錯誤率：對照表為 115 名，111–114 系名改名/系碼位移"
             "（如新增公費生碼使後續碼對到不同系）與 OCR 混淆字（銷/償→系）都會拉低；"
             "run6 經 snap 後為 66.0%，raw 全量應低於此。正式校名以 code 回填、OCR 名僅交叉驗證。")
    L.append("- chk 文法不合以單字「標」為主（首字頂/前/均/後/底漏讀），不可 snap 猜測，進 review；"
             "mul 非數字以 `.`、`1-` 型為主（`--` 半讀），後處理應歸 `--`/null 並標記；"
             "quota 異常大值（>300，如 1006/1206 疑多讀一位）與 mul >15 非 snap 型大值（如 3015）"
             "須逐列 review，不可直接入庫。")
    if missing:
        by = collections.Counter(y for y, _ in missing)
        L.append(f"- 尚缺張數逐年：{dict(sorted(by.items()))}（全量進行中，屬進度非缺漏）。")

    out_md = "\n".join(L) + "\n"
    with open(args.out, "w", encoding="utf-8") as fh:
        fh.write(out_md)
    summary = {"generated_at": now, "files": len(per_file), "bad_json": bad_json,
               "records": R, "totals": dict(tot),
               "by_year": {str(y): dict(c) for y, c in by_year.items()},
               "conf_buckets": dict(conf_buckets), "missing_files": len(missing),
               "dup_key_groups": len(dup_keys)}
    with open(os.path.splitext(args.out)[0] + ".json", "w", encoding="utf-8") as fh:
        json.dump(summary, fh, ensure_ascii=False, indent=1)
    print(f"files={len(per_file)} records={R} code_ok={tot['code_ok']} "
          f"map_hit={tot['map_hit']} -> {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
