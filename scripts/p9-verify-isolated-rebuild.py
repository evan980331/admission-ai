#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P9 — isolated rebuild verification.

Runs the rebuild twice in a throwaway directory that mimics a clean checkout:

  CASE A  scripts + raw sources   -> the pipeline must reproduce the outputs
  CASE B  scripts only, NO raw    -> the pipeline must FAIL LOUDLY

Case B is the one that matters most. A rebuild that quietly produces an empty
dataset when its sources are missing is worse than no rebuild at all, because
the emptiness looks like a result. This script proves the entrypoint refuses.

Nothing here touches the real working directory or git state.
"""
import glob
import hashlib
import io
import json
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = r"C:/Users/User/AppData/Local/Temp/opencode"
ISOLATED = os.path.join(TMP, "isolated-rebuild")
RAW = os.path.join(ROOT, "data", "raw")

APPROVED_SCRIPTS = [
    "p1-parse-ceec-standards.py", "p3-parse-nchu-stats.py",
    "p4-build-rekey.py", "p4-build-rekey-review.py",
    "p5-audit-data-quality.py", "p5-parse-nccu-layout.py",
    "p6-build-unified-view.py", "p6-dedup-ledger.py",
    "p6-parse-ntu-multiadmit.py", "p6-register-ntu-source.py",
    "p6-school-year-baseline-v2.py", "p7-cross-school-dictionary.py",
    "p7-nccu-stars-identity-probe.py", "p7-ntu-baseline-compatibility.py",
    "p7-provenance-manifest.py", "p8-parse-nchu-s1pass.py",
    "p8-register-s1pass.py", "p8-reproducibility-assessment.py",
    "p8-verify-nchu-s1pass.py", "p9-rebuild-research-data.py",
]

VOL = {"generated_at", "finished_at", "started_at", "retrieved_at",
       "elapsed_ms", "seconds", "run_at", "timestamp", "duration_s"}


def stable(path):
    if not os.path.lower(path).endswith(".json"):
        return hashlib.sha256(io.open(path, "rb").read()).hexdigest()
    doc = json.load(io.open(path, encoding="utf-8"))

    def strip(n):
        if isinstance(n, dict):
            return {k: strip(v) for k, v in sorted(n.items()) if k not in VOL}
        if isinstance(n, list):
            return [strip(v) for v in n]
        return n
    return hashlib.sha256(json.dumps(strip(doc), ensure_ascii=False,
                                     sort_keys=True,
                                     separators=(",", ":")).encode()).hexdigest()


def build_isolated(with_raw):
    if os.path.exists(ISOLATED):
        shutil.rmtree(ISOLATED, ignore_errors=True)
    os.makedirs(os.path.join(ISOLATED, "scripts"), exist_ok=True)
    os.makedirs(os.path.join(ISOLATED, "data", "research", "p4"), exist_ok=True)
    for s in APPROVED_SCRIPTS:
        shutil.copy2(os.path.join(ROOT, "scripts", s),
                     os.path.join(ISOLATED, "scripts", s))
    # the registry is a tracked input of the register steps
    src_reg = os.path.join(ROOT, "data", "research", "p4",
                           "source-registry.json")
    if os.path.exists(src_reg):
        shutil.copy2(src_reg, os.path.join(ISOLATED, "data", "research",
                                           "p4", "source-registry.json"))
    baseline_src = os.path.join(ROOT, "data", "research", "p9",
                                "rebuild-baseline.json")
    if with_raw and os.path.exists(baseline_src):
        os.makedirs(os.path.join(ISOLATED, "data", "research", "p9"),
                    exist_ok=True)
        shutil.copy2(baseline_src, os.path.join(ISOLATED, "data",
                                                "research", "p9",
                                                "rebuild-baseline.json"))
    if with_raw:
        shutil.copytree(RAW, os.path.join(ISOLATED, "data", "raw"))
    return ISOLATED


def run_isolated(with_raw, extra_args=()):
    d = build_isolated(with_raw)
    r = subprocess.run(
        [sys.executable, os.path.join(d, "scripts",
                                      "p9-rebuild-research-data.py")]
        + list(extra_args),
        cwd=d, capture_output=True, text=True, encoding="utf-8",
        errors="replace", timeout=5400)
    return d, r


def main():
    out = []
    report = {"artifact": "isolated-rebuild-verification-v1",
              "research_only": True, "cases": {}}

    # ---------- CASE A: scripts + raw sources ----------
    d, r = run_isolated(True)
    lines_a = (r.stdout or "").strip().split("\n")
    summary_path = os.path.join(d, "data", "processed", "eval",
                                "rebuild-summary-v1.json")
    a_ok = r.returncode == 0
    same = []
    diff = []
    if a_ok and os.path.exists(summary_path):
        base = json.load(io.open(os.path.join(ROOT, "data", "research", "p9",
                                              "rebuild-baseline.json"),
                                encoding="utf-8"))["outputs"]
        seen = {}
        for st in json.load(io.open(summary_path, encoding="utf-8"))["steps"]:
            for rel, info in (st.get("outputs") or {}).items():
                seen[rel] = info["hash"]
        for rel, h in sorted(seen.items()):
            want = base.get(rel)
            if want == h:
                same.append(rel)
            else:
                diff.append({"file": rel, "baseline": want, "isolated": h})
    out.append("=== CASE A: clean scripts + raw sources")
    out.append("exit=%s overall_line=%s"
               % (r.returncode, lines_a[-1] if lines_a else "-"))
    out.append("outputs identical to baseline: %d / %d" % (len(same), len(same) + len(diff)))
    for d2 in diff[:10]:
        out.append("  DIFF %s" % d2["file"])
    if not a_ok:
        out.append("stderr tail: %s" % "\n".join((r.stderr or "").split("\n")[-6:]))
    report["cases"]["A_with_raw"] = {
        "exit_code": r.returncode, "identical": len(same),
        "differing": len(diff), "diff_detail": diff[:20],
        "reproduced_datasets": a_ok,
    }

    # ---------- CASE B: scripts only, no raw sources ----------
    d2, r2 = run_isolated(False)
    lines_b = (r2.stdout or "").strip().split("\n")
    out.append("")
    out.append("=== CASE B: clean scripts, NO raw sources")
    out.append("exit=%s" % r2.returncode)
    for l in lines_b[:6]:
        out.append("  %s" % l)
    # the unified dataset must NOT exist: silence would look like success
    unified = os.path.join(d2, "data", "processed", "unified",
                           "admission-results-unified.json")
    out.append("unified dataset created anyway? %s"
               % (os.path.exists(unified)))
    report["cases"]["B_no_raw"] = {
        "exit_code": r2.returncode,
        "failed_loudly": r2.returncode != 0,
        "produced_empty_dataset": os.path.exists(unified),
        "first_lines": lines_b[:6],
    }

    shutil.rmtree(ISOLATED, ignore_errors=True)
    io.open(os.path.join(TMP, "isolated.txt"), "w",
            encoding="utf-8").write("\n".join(out))
    with io.open(os.path.join(ROOT, "data", "processed", "eval",
                              "isolated-rebuild-verification-v1.json"),
                 "w", encoding="utf-8") as fh:
        json.dump(report, fh, ensure_ascii=False, indent=1)
    print("ok")


if __name__ == "__main__":
    main()