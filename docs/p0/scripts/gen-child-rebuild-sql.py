#!/usr/bin/env python3
"""
P0-A: 115/116 child-table rebuild SQL generator (no DB connection).

Why this exists: the child-row source data is NOT in git.
  - 115: data/raw/official/115/application/departments/115_<code>.htm (+meta)
         (gitignored; desktop D:\\落點 only). Re-parse with the repo parser and
         export toDbRecords() shape first: scripts/export-115-normalized.ts
         -> normalized-115.json, then pass --input115.
  - 116: data/processed/official/116/application/116-import-candidates.json
         (gitignored; desktop only). Pass --input116.
With neither input, --templates emits per-table template SQL (exact INSERT
shape, expected counts, verification SELECT) that is NOT runnable until the
VALUES block is filled by a real run of this generator where the inputs exist.

Join key: (year, school_code, department_code, program_type='application')
  -> schools/departments/department_admissions/admission_programs -> admission_id.
  department_code alone is only UNIQUE per school, so school_code is carried.
Red lines: ON CONFLICT DO NOTHING (never overwrite a year), null stays null
(never 0), research_only sources never enter formal tables, APCS 116 is NOT
generated (candidate apcs block = schedule rows, parser defect, see p13-report).
Chunking: <=1000 VALUES rows per file (Neon SQL Editor paste-safe).
"""
import argparse, json, os, re, sys
from collections import OrderedDict

# Expected counts: 115 = gate-115 childTotals sum (DB-sourced canonical,
# 2026-11-29) / baseline DB count where they differ; 116 = baseline DB count
# (p13) with P6 import report as cross-check.
EXPECTED = {
    # table: (115_expected, 116_expected, note)
    "screening_subject_rules": (5963, 5798, "115 DB baseline 5965 (+2 drift); 116 P6 import 5795, +3 after 004332"),
    "second_stage_items":      (4228, 4089, "115 DB baseline 4231 (+3); 001012 DB 55 vs reparse 3 = drift, see reconciliation"),
    "review_requirements":     (2205, 2162, "115 DB baseline 2206; gate 2205 (101校 1 列無 review/schedule)"),
    "screening_sequences":     (11789, 11259, "115 = overQuota 4147 + tieBreak 7642; 116 P6 import count, +004332 rows unknown"),
    "apcs_requirements":       (387, 0, "116 NOT rebuilt: candidate apcs block is schedule data (parser defect)"),
    "special_requirements":    (13230, 213, "115 DB baseline 13236 (+6); 116 = offshore 208 + gender 5"),
    "tech_screening_groups":   (65, 60, ""),
    "tech_screening_items":    (170, 148, "116 items from p13-report (60 groups / 148 items)"),
    "admission_schedule":      (2205, 2162, "116 P6 import 2161, +1 after 004332; fee/dates may be null per-field"),
    "admission_notices":       (6662, 2162, "116 notices = 1 review_items notice per admission (P6 shape), not official notices"),
}

# table -> (columns after admission_id, conflict target)
TABLES = OrderedDict([
    ("screening_subject_rules", (["position","subject","requirement","multiplier","score_method","status","source_text"], "(admission_id, subject)")),
    ("second_stage_items",      (["position","name","requirement","weight","item_type","description","source_text"], "(admission_id, position)")),
    ("review_requirements",     (["position","category_code","category_name","required","minimum_count","maximum_count","description","restriction","source_text"], "(admission_id, position)")),
    ("screening_sequences",     (["kind","position","subjects","description","source_text"], "(admission_id, kind, position)")),
    ("apcs_requirements",       (["position","subject","requirement","multiplier","note","source_text"], "(admission_id, position)")),
    ("special_requirements",    (["kind","value","source_text"], "(admission_id, kind)")),
    ("tech_screening_groups",   (["weight","weight_status","source_text"], "(admission_id)")),
    ("admission_schedule",      (["application_fee","application_fee_source","notification_date","notification_source","material_deadline","material_deadline_source","second_stage_date","second_stage_date_source","result_date","result_date_source","recheck_deadline","recheck_deadline_source"], "(admission_id)")),
    ("admission_notices",       (["position","type","text","source_text"], "(admission_id, position)")),
    # tech_screening_items needs group_id: generated as INSERT..SELECT joining
    # tech_screening_groups on admission_id (run after groups).
    ("tech_screening_items",    (["position","name","requirement","multiplier","score_method","source_text"], "(group_id, position)")),
])

COLTYPE = {"position":"int","multiplier":"numeric","minimum_count":"int","maximum_count":"int",
 "application_fee":"int","notification_date":"date","material_deadline":"date",
 "second_stage_date":"date","result_date":"date","recheck_deadline":"date"}
def sel_cols(cols): return ", ".join(f"v.{c}::{COLTYPE.get(c,'text')}" for c in cols)

def sql_lit(v):
    if v is None: return "NULL"
    if isinstance(v, bool): return "TRUE" if v else "FALSE"
    if isinstance(v, (int, float)): return repr(v)
    return "'" + str(v).replace("'", "''") + "'"

def num(v):
    if v is None: return None
    if isinstance(v, (int, float)): return v
    s = re.sub(r"[^0-9.\-]", "", str(v))
    try: return float(s) if "." in s else int(s)
    except ValueError: return None

def roc_date(s):
    if not s: return None
    m = re.match(r"^(\d{1,4})\.(\d{1,2})\.(\d{1,2})", str(s).split("至")[0].strip())
    if not m: return None
    y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if not (100 <= y <= 200 and 1 <= mo <= 12 and 1 <= d <= 31): return None
    return f"{y+1911:04d}-{mo:02d}-{d:02d}"

# ---------- row extraction: each row = (year, school, dept, [values...]) ----------
def rows_from_115(records):
    """records: [{schoolCode, departmentCode, records: toDbRecords output}]"""
    out = {t: [] for t in TABLES}
    for rec in records:
        sc, dc, r = rec["schoolCode"], rec["departmentCode"], rec["records"]
        def add(t, vals): out[t].append((115, sc, dc, vals))
        for s in r.get("subjects", []):
            add("screening_subject_rules", [s["position"], s["subject"], s.get("requirement"), s.get("multiplier"), s.get("scoreMethod"), s.get("status") or "active", s["sourceText"]])
        for s in r.get("secondStage", []):
            add("second_stage_items", [s["position"], s["name"], s.get("requirement"), s.get("weight"), s.get("itemType"), s.get("description"), s["sourceText"]])
        for s in r.get("review", []):
            add("review_requirements", [s["position"], s.get("categoryCode"), s.get("categoryName"), s.get("required"), s.get("minimumCount"), s.get("maximumCount"), s.get("description"), s.get("restriction"), s["sourceText"]])
        for s in r.get("sequences", []):
            add("screening_sequences", [s["kind"], s["position"], s.get("subjects"), s["description"], s["sourceText"]])
        for s in r.get("apcs", []):
            add("apcs_requirements", [s["position"], s["subject"], s.get("requirement"), s.get("multiplier"), s.get("note"), s["sourceText"]])
        for s in r.get("special", []):
            add("special_requirements", [s["kind"], s.get("value"), s.get("sourceText")])
        tg = r.get("techGroup")
        if tg:
            add("tech_screening_groups", [tg.get("weight"), tg["weightStatus"], tg["sourceText"]])
            for s in tg.get("items", []):
                add("tech_screening_items", [s["position"], s["name"], s.get("requirement"), s.get("multiplier"), s.get("scoreMethod"), s["sourceText"]])
        sch = r.get("schedule")
        if sch:
            add("admission_schedule", [sch.get("applicationFee"), sch.get("applicationFeeSource"),
                sch.get("notificationDate"), sch.get("notificationSource"), sch.get("materialDeadline"),
                sch.get("materialDeadlineSource"), sch.get("secondStageDate"), sch.get("secondStageDateSource"),
                sch.get("resultDate"), sch.get("resultDateSource"), sch.get("recheckDeadline"), sch.get("recheckDeadlineSource")])
        for s in r.get("notices", []):
            add("admission_notices", [s["position"], s.get("type") or "other", s["text"], s["sourceText"]])
    return out

def rows_from_116(candidates):
    """candidates: 116-import-candidates.json .candidates[] (p6-import-116 shape).
    Mirrors p6-import-116.ts + p13-116-children.ts mappings exactly.
    APCS intentionally skipped (parser defect)."""
    out = {t: [] for t in TABLES}
    for c in candidates:
        sc, dc = c["school_code"], c["department_code"]
        def add(t, vals): out[t].append((116, sc, dc, vals))
        for i, s in enumerate(c.get("subject_requirements") or [], 1):
            add("screening_subject_rules", [i, s["subject"], s.get("requirement"), num(s.get("multiplier")),
                s.get("scoreMethod"), "active",
                f"{s['subject']}|{s.get('requirement') or ''}|{s.get('multiplier') or ''}|{s.get('scoreMethod') or ''}"])
        for i, it in enumerate(c.get("second_stage_items") or [], 1):
            add("second_stage_items", [i, it["name"], it.get("requirement"), it.get("weight"), None, None,
                f"{it['name']}|{it.get('requirement') or ''}|{it.get('weight') or ''}"])
        for kind, key in (("over_quota", "over_quota_rules"), ("tie_break", "tie_breaking_rules")):
            for i, r in enumerate(c.get(key) or [], 1):
                add("screening_sequences", [kind, i, None, r, r])
        if c.get("review_items") and str(c["review_items"]).strip():
            add("review_requirements", [1, None, None, None, None, None, None, None, str(c["review_items"]).strip()])
            add("admission_notices", [1, "review_items", c["review_items"], c["review_items"]])
        for kind, key in (("gender_restriction", "gender_requirement"), ("offshore_restriction", "offshore_restriction")):
            v = c.get(key)
            if v and str(v).strip():
                add("special_requirements", [kind, str(v).strip(), str(v).strip()])
        ts = c.get("tech_screening")
        if ts and ts.get("items"):
            status = ts.get("weightStatus") if ts.get("weightStatus") in ("shared", "attributed_to_stage2", "unstated") else "unstated"
            src = " / ".join(f"{it['name']}|{it.get('requirement') or ''}|{it.get('multiplier') or ''}|{it.get('scoreMethod') or ''}" for it in ts["items"])
            add("tech_screening_groups", [ts.get("weight"), status, src])
            for i, it in enumerate(ts["items"], 1):
                if not it.get("name"): continue
                add("tech_screening_items", [i, it["name"], it.get("requirement"), num(it.get("multiplier")),
                    it.get("scoreMethod"),
                    f"{it['name']}|{it.get('requirement') or ''}|{it.get('multiplier') or ''}|{it.get('scoreMethod') or ''}"])
        add("admission_schedule", [c.get("application_fee"), None, roc_date(c.get("notification_date")), None,
            roc_date(c.get("material_deadline")), None, roc_date(c.get("second_stage_date")), None,
            roc_date(c.get("result_date")), None, roc_date(c.get("recheck_deadline")), None])
    return out

# ---------- SQL emission ----------
JOIN = """JOIN schools s ON s.school_code = v.school_code
  JOIN departments d ON d.school_id = s.id AND d.department_code = v.department_code
  JOIN department_admissions a ON a.department_id = d.id AND a.year = v.year
  JOIN admission_programs ap ON ap.id = a.program_id AND ap.program_type = 'application'"""

def header(table, part, parts, nrows):
    e115, e116, note = EXPECTED[table]
    return (f"-- P0-A child rebuild: {table} (part {part}/{parts}, {nrows} VALUES rows in this file)\n"
            f"-- Expected total after all parts: 115={e115} 116={e116}. {note}\n"
            f"-- Join key: year+school_code+department_code+program_type='application' -> admission_id.\n"
            f"-- ON CONFLICT DO NOTHING: idempotent, never overwrites existing/year rows. Null stays null.\n"
            f"-- Prereq: department_admissions 115=2206 / 116=2162 present. Run parts in order.\n")

def verify_sql(table):
    return (f"-- Verification (run after all parts of this table):\n"
            f"SELECT a.year, count(*) AS rows, count(DISTINCT a.id) AS admissions\n"
            f"FROM {table} t JOIN department_admissions a ON a.id = t.admission_id\n"
            f"WHERE a.year IN (115, 116) GROUP BY a.year ORDER BY a.year;\n")

def emit_table(table, rows, outdir, chunk=1000):
    cols, conflict = TABLES[table]
    if not rows: return []
    parts = [rows[i:i+chunk] for i in range(0, len(rows), chunk)]
    files = []
    for pi, part in enumerate(parts, 1):
        vcols = ["year", "school_code", "department_code"] + cols
        values = ",\n".join(
            "(" + ", ".join([str(y), sql_lit(sc), sql_lit(dc)] + [sql_lit(v) for v in vals]) + ")"
            for (y, sc, dc, vals) in part)
        if table == "tech_screening_items":
            body = (f"INSERT INTO tech_screening_items (group_id, admission_id, {', '.join(cols)})\n"
                    f"SELECT g.id, a.id, {sel_cols(cols)}\n"
                    f"FROM (VALUES\n{values}\n) AS v({', '.join(vcols)})\n  {JOIN}\n"
                    f"  JOIN tech_screening_groups g ON g.admission_id = a.id\n"
                    f"ON CONFLICT {conflict} DO NOTHING;\n")
        else:
            body = (f"INSERT INTO {table} (admission_id, {', '.join(cols)})\n"
                    f"SELECT a.id, {sel_cols(cols)}\n"
                    f"FROM (VALUES\n{values}\n) AS v({', '.join(vcols)})\n  {JOIN}\n"
                    f"ON CONFLICT {conflict} DO NOTHING;\n")
        # VALUES type inference: first row pins types; cast text cols explicitly
        # is unnecessary in PG when comparing/joining, but NULL-first-row can
        # infer wrong type -> wrap: handled by generator ordering rows so a
        # non-null example leads each column where possible (see main()).
        fn = os.path.join(outdir, f"{table}.part{pi:02d}.sql" if len(parts) > 1 else f"{table}.sql")
        with open(fn, "w", encoding="utf-8") as f:
            f.write(header(table, pi, len(parts), len(part)) + body)
            if pi == len(parts): f.write("\n" + verify_sql(table))
        files.append(fn)
    return files

def emit_templates(outdir):
    """Exact INSERT shape + expected counts; VALUES intentionally a single
    commented example row. NOT runnable as-is: fill via a real generator run."""
    files = []
    for table, (cols, conflict) in TABLES.items():
        e115, e116, note = EXPECTED[table]
        vcols = ["year", "school_code", "department_code"] + cols
        example = "(" + ", ".join(["115", "'001'", "'001012'"] + ["NULL"] * len(cols)) + ")"
        if table == "tech_screening_items":
            ins = (f"INSERT INTO tech_screening_items (group_id, admission_id, {', '.join(cols)})\n"
                   f"SELECT g.id, a.id, {sel_cols(cols)}\n"
                   f"FROM (VALUES\n-- {example}\n) AS v({', '.join(vcols)})\n  {JOIN}\n"
                   f"  JOIN tech_screening_groups g ON g.admission_id = a.id\nON CONFLICT {conflict} DO NOTHING;")
        else:
            ins = (f"INSERT INTO {table} (admission_id, {', '.join(cols)})\n"
                   f"SELECT a.id, {sel_cols(cols)}\n"
                   f"FROM (VALUES\n-- {example}\n) AS v({', '.join(vcols)})\n  {JOIN}\n"
                   f"ON CONFLICT {conflict} DO NOTHING;")
        fn = os.path.join(outdir, f"{table}.template.sql")
        with open(fn, "w", encoding="utf-8") as f:
            f.write(f"-- TEMPLATE ONLY (no VALUES data in this environment; source files are gitignored/desktop-only).\n"
                    f"-- Generate real files: python3 gen-child-rebuild-sql.py --input115 normalized-115.json "
                    f"--input116 116-import-candidates.json --outdir sql/\n"
                    + header(table, 1, 1, 0) + ins + "\n\n" + verify_sql(table))
        files.append(fn)
    return files

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input115", help="normalized-115.json from export-115-normalized.ts")
    ap.add_argument("--input116", help="116-import-candidates.json")
    ap.add_argument("--outdir", default="sql")
    ap.add_argument("--templates", action="store_true")
    ap.add_argument("--selftest", action="store_true", help="synthetic 1-row fixture -> sql/selftest/")
    a = ap.parse_args()
    os.makedirs(a.outdir, exist_ok=True)
    if a.templates:
        for fn in emit_templates(a.outdir): print(fn)
        return
    rows = {t: [] for t in TABLES}
    if a.selftest:
        rec = [{"schoolCode": "001", "departmentCode": "001012", "records": {
            "subjects": [{"position": 1, "subject": "國文", "requirement": "前標", "multiplier": 1, "scoreMethod": None, "status": "active", "sourceText": "國文|前標|1|"}],
            "secondStage": [{"position": 1, "name": "審查資料", "requirement": None, "weight": "50%", "itemType": None, "description": None, "sourceText": "審查資料||50%"}],
            "review": [], "sequences": [], "apcs": [], "special": [], "techGroup": None,
            "schedule": None, "notices": []}}]
        cand = [{"school_code": "001", "department_code": "001012", "subject_requirements": [],
                 "second_stage_items": [], "over_quota_rules": [], "tie_breaking_rules": [],
                 "review_items": "修課紀錄(A)", "gender_requirement": None, "offshore_restriction": None,
                 "tech_screening": None, "application_fee": 1000, "notification_date": "116.5.1",
                 "material_deadline": None, "second_stage_date": None, "result_date": None, "recheck_deadline": None}]
        for src in (rows_from_115(rec), rows_from_116(cand)):
            for t in TABLES: rows[t] += src[t]
        a.outdir = os.path.join(a.outdir, "selftest"); os.makedirs(a.outdir, exist_ok=True)
    else:
        if not a.input115 and not a.input116:
            sys.exit("no input: pass --input115/--input116 (desktop files) or --templates")
        if a.input115:
            data = json.load(open(a.input115, encoding="utf-8"))
            for t, rs in rows_from_115(data["records"] if isinstance(data, dict) else data).items(): rows[t] += rs
        if a.input116:
            data = json.load(open(a.input116, encoding="utf-8"))
            for t, rs in rows_from_116(data["candidates"] if isinstance(data, dict) else data).items(): rows[t] += rs
    for t in TABLES:
        # lead with a row whose nullable cols are most-filled (VALUES type pinning)
        rows[t].sort(key=lambda r: -sum(v is not None for v in r[3]))
        n115 = sum(1 for r in rows[t] if r[0] == 115); n116 = sum(1 for r in rows[t] if r[0] == 116)
        files = emit_table(t, rows[t], a.outdir)
        print(f"{t}: 115={n115} (exp {EXPECTED[t][0]}) 116={n116} (exp {EXPECTED[t][1]}) files={len(files)}")

if __name__ == "__main__":
    main()
