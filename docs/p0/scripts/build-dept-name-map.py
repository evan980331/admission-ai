#!/usr/bin/env python3
"""Build dept_code -> {school_code, school_name, dept_name, source_year} map
for OCR name backfill (111-114 OCR school/dept names are unreliable, ~76.9%).

Sources (repo ~/workspace/admission-ai @ origin/main, read via `git show`,
no checkout, no DB):
  - dept_code/dept_name/school_code, years 115+116:
      data/research/115-116-admission-rate-calculation.json
      (records exported from department_admissions, official HTML detail
       parser; 115: 2206, 116: 2162)
  - school_code -> school_name (64 schools):
      db/migrations/005_school_masters.sql (10) +
      db/migrations/007_school_masters_54.sql (54)
      (verbatim from official TotalGsdShow school-index capture)
Cross-checks:
  - data/research/p13-completion/gate-115/*.json identityKeys vs 115 set
  - docs/research/116-manual-review.csv rows vs 116 set (subset w/ names)
Merge rule: 115 first, 116 fills codes absent in 115, then
docs/research/116-manual-review.csv real-name rows fill 116 P5-A index
codes missing from the DB export (source_year=116). Same-code name
differences across years are reported, 115 name kept.
OCR hit rate: ocr-out/post-run6/structured.jsonl (run6 postprocess,
111_001 + 114_001, 150 rows).

Outputs:
  reports/dept-name-map.json          {dept_code: {...}, ...} sorted
  reports/dept-name-map-coverage.json machine-readable stats
  reports/dept-name-map-coverage.md   human-readable coverage report
"""
import collections
import csv
import io
import json
import re
import subprocess
import sys
from pathlib import Path

WORK = Path(__file__).resolve().parent.parent
REPO = Path.home() / "workspace" / "admission-ai"
REF = "origin/main"


def git_show(path: str) -> str:
    return subprocess.check_output(
        ["git", "-C", str(REPO), "show", f"{REF}:{path}"], text=True)


def load_schools() -> dict:
    schools = {}
    for mig in ("db/migrations/005_school_masters.sql",
                "db/migrations/007_school_masters_54.sql"):
        for code, name in re.findall(r"\('(\d{3})',\s*'([^']+)'\)", git_show(mig)):
            if code in schools and schools[code] != name:
                raise SystemExit(f"school name conflict {code}: "
                                 f"{schools[code]} vs {name}")
            schools[code] = name
    return schools


def load_depts() -> dict:
    """{year: {dept_code: record}} with integrity checks."""
    doc = json.loads(git_show(
        "data/research/115-116-admission-rate-calculation.json"))
    by_year = collections.defaultdict(dict)
    for r in doc["records"]:
        y, code = r["year"], r["department_code"]
        assert re.fullmatch(r"\d{6}", code), code
        assert code[:3] == r["school_code"], r
        assert r["department_name"], r
        assert code not in by_year[y], f"dup {y} {code}"
        by_year[y][code] = r
    return dict(by_year), doc


def gate115_codes() -> set:
    listing = subprocess.check_output(
        ["git", "-C", str(REPO), "ls-tree", "--name-only", REF,
         "data/research/p13-completion/gate-115/"], text=True).split()
    codes = set()
    for path in listing:
        if path.endswith("verdicts.json"):
            continue
        codes |= set(re.findall(r"115\|\d{3}\|(\d{6})\|", git_show(path)))
    return codes


def manual_review_116() -> list:
    text = git_show("docs/research/116-manual-review.csv")
    return list(csv.DictReader(io.StringIO(text)))


def ocr_hit_rate(dept_map: dict) -> dict:
    path = WORK / "ocr-out" / "post-run6" / "structured.jsonl"
    rows = [json.loads(l) for l in path.read_text().splitlines() if l.strip()]
    stats = {"file": str(path.relative_to(WORK)), "rows": len(rows)}
    for label, subset in [("all", rows)] + [
            (str(y), [r for r in rows if r["year"] == y])
            for y in sorted({r["year"] for r in rows})]:
        hit = [r for r in subset if r.get("dept_code") in dept_map]
        miss = [r for r in subset if r.get("dept_code") not in dept_map]
        name_eq = [r for r in hit
                   if (r.get("dept_name_ocr") or "").strip()
                   == dept_map[r["dept_code"]]["dept_name"]]
        stats[label] = {
            "rows": len(subset),
            "hit": len(hit),
            "hit_rate": round(len(hit) / len(subset), 4) if subset else None,
            "miss_codes": sorted({r.get("dept_code") for r in miss}),
            "inferred_rows": sum(1 for r in subset
                                 if r.get("dept_code_inferred")),
            "inferred_hit": sum(1 for r in hit
                                if r.get("dept_code_inferred")),
            "prefix_mismatch": sum(
                1 for r in subset
                if r.get("dept_code") and r["dept_code"][:3]
                != r.get("school_code")),
            "ocr_dept_name_exact_match": len(name_eq),
            "ocr_dept_name_exact_rate_of_hits":
                round(len(name_eq) / len(hit), 4) if hit else None,
        }
    return stats


def main() -> int:
    schools = load_schools()
    by_year, doc = load_depts()
    y115, y116 = by_year[115], by_year[116]

    dept_school_codes = {r["school_code"] for y in by_year.values()
                         for r in y.values()}
    missing_school_names = sorted(dept_school_codes - set(schools))
    unused_schools = sorted(set(schools) - dept_school_codes)

    # merge: 115 priority, 116 fills
    dept_map, name_diffs = {}, []
    for year in (115, 116):
        for code, r in sorted(by_year[year].items()):
            if code in dept_map:
                if dept_map[code]["dept_name"] != r["department_name"]:
                    name_diffs.append({
                        "dept_code": code,
                        "name_115": dept_map[code]["dept_name"],
                        "name_116": r["department_name"]})
                continue
            dept_map[code] = {
                "school_code": r["school_code"],
                "school_name": schools.get(r["school_code"]),
                "dept_name": r["department_name"],
                "source_year": year,
            }
    only116 = sorted(set(y116) - set(y115))
    only115 = sorted(set(y115) - set(y116))

    # Third fill source: 116 P5-A index codes missing from the DB export
    # (78 rows in manual-review.csv carry real names; the other 44 rows are
    # placeholders 學校NNN/unknown for codes absent from the 116 index).
    mr = manual_review_116()
    mr_filled = []
    for r in mr:
        code = r["department_code"]
        if code in dept_map or r["department_name"] == "unknown":
            continue
        assert re.fullmatch(r"\d{6}", code) and code[:3] == r["school_code"]
        assert schools.get(r["school_code"]) == r["school_name"], r
        dept_map[code] = {
            "school_code": r["school_code"],
            "school_name": r["school_name"],
            "dept_name": r["department_name"],
            "source_year": 116,
        }
        mr_filled.append(code)
    dept_map = dict(sorted(dept_map.items()))

    # cross-checks
    gate = gate115_codes()
    mr_codes = {r["department_code"] for r in mr}
    mr_name_mismatch = [
        r["department_code"] for r in mr
        if r["department_code"] in y116
        and r["department_name"] != y116[r["department_code"]]["department_name"]]
    mr_school_mismatch = [
        r["school_code"] for r in mr
        if schools.get(r["school_code"]) not in (None, r["school_name"])]

    ocr = ocr_hit_rate(dept_map)

    coverage = {
        "repo_ref": REF,
        "dept_source": "data/research/115-116-admission-rate-calculation.json",
        "dept_source_generated_at": doc.get("generated_at"),
        "dept_source_note": doc.get("data_source"),
        "school_source": ["db/migrations/005_school_masters.sql",
                          "db/migrations/007_school_masters_54.sql"],
        "schools_in_migrations": len(schools),
        "schools_in_dept_data": len(dept_school_codes),
        "missing_school_names": missing_school_names,
        "unused_school_masters": unused_schools,
        "dept_codes_115": len(y115),
        "dept_codes_116": len(y116),
        "dept_codes_merged": len(dept_map),
        "from_115": sum(1 for v in dept_map.values()
                        if v["source_year"] == 115),
        "filled_from_116": len(only116),
        "only_in_115_not_116": len(only115),
        "cross_year_name_diffs": len(name_diffs),
        "cross_year_name_diff_examples": name_diffs[:10],
        "gate115_identity_codes": len(gate),
        "gate115_equals_115_set": gate == set(y115),
        "gate115_minus_115": sorted(gate - set(y115)),
        "set115_minus_gate115": sorted(set(y115) - gate),
        "manual_review_116_filled_into_map": len(mr_filled),
        "manual_review_116_filled_codes": sorted(mr_filled),
        "manual_review_116_placeholder_rows": sum(
            1 for r in mr if r["department_name"] == "unknown"),
        "manual_review_placeholder_equals_only115": sorted(
            r["department_code"] for r in mr
            if r["department_name"] == "unknown") == only115,
        "manual_review_116_rows": len(mr),
        "manual_review_116_codes_in_116_set": len(mr_codes & set(y116)),
        "manual_review_116_codes_not_in_116_set": sorted(mr_codes - set(y116)),
        "manual_review_116_dept_name_mismatches": mr_name_mismatch,
        "manual_review_116_school_name_mismatches": sorted(set(mr_school_mismatch)),
        "ocr_run6": ocr,
    }

    reports = WORK / "reports"
    reports.mkdir(exist_ok=True)
    (reports / "dept-name-map.json").write_text(
        json.dumps(dept_map, ensure_ascii=False, indent=1) + "\n")
    (reports / "dept-name-map-coverage.json").write_text(
        json.dumps(coverage, ensure_ascii=False, indent=1) + "\n")

    o = ocr["all"]
    md = f"""# dept-name-map 覆蓋報告

產出：`reports/dept-name-map.json`（dept_code → school_code/school_name/dept_name/source_year），
由 `scripts/build-dept-name-map.py` 從 repo `origin/main`（git show，未 checkout、未連 DB）產生。

## 來源

| 欄位 | 來源 | 說明 |
|---|---|---|
| dept_code / dept_name / school_code（115、116） | `data/research/115-116-admission-rate-calculation.json` | {doc.get('data_source')}；generated_at {doc.get('generated_at')} |
| school_code → school_name | `db/migrations/005_school_masters.sql` + `007_school_masters_54.sql` | 官方 TotalGsdShow school-index 逐字校名，10+54 校 |
| 116 補漏（78 碼） | `docs/research/116-manual-review.csv` | P5-A 官方索引有、但未採集入 DB 的系組（多為特殊招生組），校名與 migration 全數一致 |

repo 內其他候選來源盤點：`data/research/p13-completion/gate-115/*.json` 只有 dept_code
identityKey 與計數、無系名；`116-children-dryrun.json` 只有計數/子表樣本、無系名清單；
`src/data/discovery/official/application115/universe.ts` 是 parser、無內嵌校名表；
`docs/research/116-manual-review.csv` {len(mr)} 列是 116 索引與 DB 的差異清單（見下）。
注意：116 的 DB 匯出（2162）不是官方全集——P5-A 索引另有 78 碼未入 DB，
已由 manual-review 補入對照表（source_year=116）；116 官方全集至少 2240 碼。

## 覆蓋數字

- 115 系碼：{len(y115)}；116 系碼（DB 匯出）：{len(y116)}，且 116 集合 ⊆ 115 集合；
  合併（115 優先、116 補、manual-review 補漏）：**{len(dept_map)}**
  - 來自 115：{coverage['from_115']}；116 DB 補入：{len(only116)}；
    manual-review 補入：{len(mr_filled)}（碼清單見 coverage.json）
  - 僅 115 有、116 無：{len(only115)}（合併表保留，source_year=115）
  - 兩年同碼但系名不同：{len(name_diffs)} 筆（保留 115 名；範例見 coverage.json）
- 校名：migration {len(schools)} 校；系資料涉及 {len(dept_school_codes)} 校；
  缺校名：{missing_school_names or '無'}；未被系資料使用：{unused_schools or '無'}
- 完整性（腳本 assert）：系碼皆 6 位數字、前 3 碼 = school_code、系名非空、同年無重複碼。

## 交叉驗證

- p13 gate-115 identityKey 共 {len(gate)} 碼，與 115 集合相等：{gate == set(y115)}
  （gate 多出 {len(coverage['gate115_minus_115'])}、115 多出 {len(coverage['set115_minus_gate115'])}）
- 116-manual-review.csv {len(mr)} 列全不在 116 DB 集合內：78 列為 P5-A 索引有、
  未採集（真名，已補入對照表，校名與 migration 78/78 一致）；44 列為
  placeholder（學校NNN/unknown），其碼集合與「僅 115 有」44 碼完全相等：
  {coverage['manual_review_placeholder_equals_only115']}。

## OCR run6 命中率

`ocr-out/post-run6/structured.jsonl`（run6 後處理，111_001+114_001）：

| 範圍 | 列數 | dept_code 命中 | 命中率 | 推論碼列（命中） | 前綴不符 | OCR 系名與對照表完全一致（/命中） |
|---|---|---|---|---|---|---|
"""
    for label in ["all"] + [k for k in ocr if k.isdigit()]:
        s = ocr[label]
        md += (f"| {label} | {s['rows']} | {s['hit']} | {s['hit_rate']:.1%} "
               f"| {s['inferred_rows']}（{s['inferred_hit']}） "
               f"| {s['prefix_mismatch']} "
               f"| {s['ocr_dept_name_exact_match']}（{s['ocr_dept_name_exact_rate_of_hits']:.1%}） |\n")
    md += f"""
未命中 dept_code：{o['miss_codes'] or '無'}。其中 001742/001752 為 114 臺大希望組庚/辛組，
115/116 已無此碼（特殊招生組跨年增減，屬真缺口）；061712 為前綴 OCR 誤讀
（同校 001712=希望組己組存在於對照表），應以 school_code 前綴校正後再查，不可直接回填。

## 使用注意

- 回填鍵是 dept_code 全碼；111-114 已停招/改碼的系組不在 115/116 表內，
  未命中列須保留 OCR 名並進 review queue，不可猜測。
- 同碼跨年改名 {len(name_diffs)} 筆以 115 名為準（距 111-114 較近）；若需 116 名，
  coverage.json 有差異清單範例，完整清單可由腳本重跑取得。
- 校名為 115 官方名；111-114 期間改名學校（如合併更名）回填會得到現名，
  屬預期行為，OCR 原名仍保留作交叉驗證。
"""
    (reports / "dept-name-map-coverage.md").write_text(md)
    print(json.dumps({k: v for k, v in coverage.items()
                      if not isinstance(v, (list, dict)) or k == "ocr_run6"},
                     ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
