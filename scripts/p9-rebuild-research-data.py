#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P9 — the single rebuild entrypoint for the research datasets.

One command, ordered, repeatable:

    python scripts/p9-rebuild-research-data.py            # full rebuild
    python scripts/p9-rebuild-research-data.py --check    # verify only
    python scripts/p9-rebuild-research-data.py --stage raw|parse|derive|all
    python scripts/p9-rebuild-research-data.py --verify-hashes

Design rules this entrypoint enforces, because a rebuild that can quietly
produce an empty dataset is worse than no rebuild at all:

  * A step whose REQUIRED raw sources are missing FAILS. It is never skipped
    and never produces a plausible-looking empty output.
  * Raw files are checked against a recorded SHA-256 baseline when one exists.
    A mismatch is reported as a mismatch, not re-baselined away.
  * Steps run in dependency order; each step declares what it needs and what
    it produces, so the order is data rather than folklore.
  * Nothing here writes to the database. Every step is an offline file
    transformation; the dependency preflight asserts that no step imports a
    database driver or performs network access.
  * Nothing fills a missing value with 0 and nothing merges across schools,
    years or admission channels. Those rules live in the parsers themselves.
  * Every step's exit status, duration and output hashes are recorded in a
    rebuild summary, so two runs can be compared.

This script never modifies git state.
"""
from __future__ import annotations

import argparse
import glob
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPTS = os.path.join(ROOT, "scripts")
BASELINE = os.path.join(ROOT, "data", "research", "p9", "rebuild-baseline.json")
SUMMARY = os.path.join(ROOT, "data", "processed", "eval",
                       "rebuild-summary-v1.json")

REQUIRED_PYTHON = (3, 9)
REQUIRED_PACKAGES = ["pdfplumber", "pandas", "openpyxl", "xlrd"]

# Ordered pipeline. `requires` are globs that must match at least one file.
# `produces` are globs whose hashes are recorded after the step runs.
STAGES = ["preflight", "raw", "parse", "derive", "manifest"]

STEPS = [
    # ---- stage: parse (raw sources -> per-source datasets) -------------
    {"stage": "parse", "id": "nchu-s4b",
     "script": "p3-parse-nchu-stats.py",
     "requires": ["data/raw/university/nchu/*.xlsx"],
     "produces": ["data/processed/results/nchu-selection-*.json"]},
    {"stage": "parse", "id": "nccu-layout",
     "script": "p5-parse-nccu-layout.py",
     "requires": ["data/raw/university/nccu/*.pdf"],
     "produces": ["data/processed/results/nccu-admission-v2-*.json"]},
    {"stage": "parse", "id": "ntu-multiadmit",
     "script": "p6-parse-ntu-multiadmit.py",
     "requires": ["data/raw/university/ntu/multiadmit_*.pdf"],
     "produces": ["data/processed/results/ntu-multiadmit-*.json",
                  "data/processed/results/ntu-coverage.json"]},
    {"stage": "parse", "id": "nchu-s1pass",
     "script": "p8-parse-nchu-s1pass.py",
     "requires": ["data/raw/university/nchu/s1pass/*.pdf"],
     "produces": ["data/processed/results/nchu-s1pass-*.json",
                  "data/processed/results/nchu-s1pass-coverage.json"]},
    {"stage": "parse", "id": "ceec-standards",
     "script": "p1-parse-ceec-standards.py",
     "requires": ["data/raw/official/ceec/*/*.xls*"],
     "produces": ["data/processed/results/ceec/*.json"],
     "optional": True,
     "optional_reason": "CEEC outputs are not consumed by the unified view; "
                        "absence must not block the university datasets"},

    # ---- stage: derive (per-source -> mapping + unified) ----------------
    {"stage": "derive", "id": "rekey",
     "script": "p4-build-rekey.py",
     "requires": ["data/processed/results/nchu-selection-*.json"],
     "produces": ["data/processed/mapping/*.json"]},
    {"stage": "derive", "id": "rekey-review",
     "script": "p4-build-rekey-review.py",
     "requires": ["data/processed/mapping/*.json"],
     "produces": ["data/processed/mapping/nchu-rekey-review-106-115.json"]},
    {"stage": "derive", "id": "unified",
     "script": "p6-build-unified-view.py",
     "requires": ["data/processed/results/nchu-selection-*.json",
                  "data/processed/results/nccu-admission-v2-*.json",
                  "data/processed/results/ntu-multiadmit-*.json"],
     "produces": ["data/processed/unified/admission-results-unified.json"]},
    {"stage": "derive", "id": "quality-audit",
     "script": "p5-audit-data-quality.py",
     "requires": ["data/processed/unified/admission-results-unified.json"],
     "produces": ["data/processed/eval/data-quality-audit-v1.json"]},

    # ---- stage: manifest (evidence, dictionaries, ledgers) -------------
    {"stage": "manifest", "id": "dedup-ledger",
     "script": "p6-dedup-ledger.py",
     "requires": ["data/processed/results/nchu-selection-*.json"],
     "produces": ["data/processed/eval/unified-view-dedup-ledger-v1.json"]},
    {"stage": "manifest", "id": "baseline-v2",
     "script": "p6-school-year-baseline-v2.py",
     "requires": ["data/processed/unified/admission-results-unified.json"],
     "produces": ["data/processed/eval/school-year-baseline-v2.json"]},
    {"stage": "manifest", "id": "cross-school-dictionary",
     "script": "p7-cross-school-dictionary.py",
     "requires": ["data/processed/unified/admission-results-unified.json"],
     "produces": ["data/processed/eval/cross-school-dictionary-v1.json"]},
    {"stage": "manifest", "id": "ntu-baseline-compat",
     "script": "p7-ntu-baseline-compatibility.py",
     "requires": ["data/processed/unified/admission-results-unified.json"],
     "produces": ["data/processed/eval/ntu-baseline-compatibility-v1.json"]},
    {"stage": "manifest", "id": "s1pass-crosscheck",
     "script": "p8-verify-nchu-s1pass.py",
     "requires": ["data/processed/results/nchu-s1pass-*.json",
                  "data/processed/results/nchu-selection-*.json"],
     "produces": ["data/processed/eval/nchu-s1pass-crosscheck-v1.json"]},
    {"stage": "manifest", "id": "stars-probe",
     "script": "p7-nccu-stars-identity-probe.py",
     "requires": ["data/raw/university/nccu/*.pdf"],
     "produces": ["data/processed/eval/nccu-110-111-stars-identity-probe.json"]},
    {"stage": "manifest", "id": "lineage",
     "script": "p7-provenance-manifest.py",
     "requires": ["data/processed/unified/admission-results-unified.json"],
     "produces": ["data/processed/eval/data-lineage-manifest-v1.json",
                  "data/processed/eval/incomplete-identity-review-v1.json"]},
    {"stage": "manifest", "id": "registry-ntu",
     "script": "p6-register-ntu-source.py",
     "requires": ["data/processed/results/ntu-coverage.json"],
     "produces": ["data/research/p4/source-registry.json"]},
    {"stage": "manifest", "id": "registry-s1pass",
     "script": "p8-register-s1pass.py",
     "requires": ["data/processed/results/nchu-s1pass-coverage.json"],
     "produces": ["data/research/p4/source-registry.json"]},
    {"stage": "manifest", "id": "repro-assessment",
     "script": "p8-reproducibility-assessment.py",
     "requires": ["data/processed/results/ntu-multiadmit-*.json",
                  "data/processed/results/nchu-s1pass-*.json"],
     "produces": ["data/processed/eval/reproducibility-assessment-v1.json"]},
]

# Files that must NOT exist in the rebuild path.
FORBIDDEN_MARKERS = re.compile(
    r"DATABASE_URL|neon\.tech|psycopg|asyncpg|sqlalchemy|"
    r"requests\.(get|post)|urllib\.request|httpx\.|fetch\(", re.I)

# Outputs whose CONTENT legitimately depends on the machine or the working
# tree rather than on the research inputs. Comparing them against a baseline
# would report a difference every single run and teach us to ignore the
# comparison, which is worse than not comparing them at all.
ENV_DEPENDENT = {
    "data/processed/eval/reproducibility-assessment-v1.json":
        "records git tracking state and the uncommitted-file count, both of "
        "which change for reasons unrelated to the research data",
}


# Fields that legitimately differ between two runs of the same inputs.
# They are stripped before hashing so that a real content change is not hidden
# behind a timestamp, and so that a timestamp cannot masquerade as one.
VOLATILE_KEYS = {
    "generated_at", "finished_at", "started_at", "retrieved_at",
    "elapsed_ms", "seconds", "run_at", "timestamp", "duration_s",
}


def stable_digest(path):
    """Hash a JSON artifact with volatile fields removed.

    Raw file hashing is not usable for comparison here: nearly every artifact
    carries `generated_at`, so a byte comparison always fails and always tells
    you nothing. Stripping the volatile fields turns the comparison into one
    that can actually detect a content change.
    """
    if not path.lower().endswith(".json"):
        return sha256_of(path), "raw"
    try:
        doc = json.load(io.open(path, encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return sha256_of(path), "raw"

    def strip(node):
        if isinstance(node, dict):
            return {k: strip(v) for k, v in sorted(node.items())
                    if k not in VOLATILE_KEYS}
        if isinstance(node, list):
            return [strip(v) for v in node]
        return node

    payload = json.dumps(strip(doc), ensure_ascii=False, sort_keys=True,
                         separators=(",", ":"))
    return hashlib.sha256(payload.encode("utf-8")).hexdigest(), "stable"


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def expand(pattern):
    return sorted(glob.glob(os.path.join(ROOT, pattern)))


def preflight():
    """Check interpreter and packages, and prove no step can touch the DB."""
    problems = []
    if sys.version_info < REQUIRED_PYTHON:
        problems.append("python %d.%d+ required, found %s"
                        % (REQUIRED_PYTHON[0], REQUIRED_PYTHON[1],
                           sys.version.split()[0]))
    for pkg in REQUIRED_PACKAGES:
        try:
            __import__(pkg)
        except Exception as exc:  # noqa: BLE001
            problems.append("missing python package %r (%s)" % (pkg, exc))
    for step in STEPS:
        p = os.path.join(SCRIPTS, step["script"])
        if not os.path.exists(p):
            problems.append("missing script %s" % step["script"])
            continue
        src = io.open(p, encoding="utf-8", errors="replace").read()
        hit = FORBIDDEN_MARKERS.search(src)
        if hit:
            problems.append("step %s may reach outside the filesystem: %r"
                            % (step["id"], hit.group(0)))
    return problems


def verify_raw(baseline):
    """Compare raw sources against the recorded SHA-256 baseline."""
    details = {"checked": 0, "mismatched": [], "unrecorded": []}
    for step in STEPS:
        for pattern in step["requires"]:
            if not pattern.startswith("data/raw/"):
                continue
            for path in expand(pattern):
                rel = os.path.relpath(path, ROOT).replace("\\", "/")
                details["checked"] += 1
                if baseline is None:
                    details["unrecorded"].append(rel)
                    continue
                want = baseline.get("raw", {}).get(rel)
                if want is None:
                    details["unrecorded"].append(rel)
                    continue
                if sha256_of(path) != want:
                    details["mismatched"].append(rel)
    return details


def load_baseline():
    if os.path.exists(BASELINE):
        return json.load(io.open(BASELINE, encoding="utf-8"))
    return None


def run_step(step, dry=False):
    req = {p: expand(p) for p in step["requires"]}
    missing = [p for p, files in req.items() if not files]
    if missing:
        return {
            "id": step["id"], "script": step["script"],
            "status": "skipped_missing_sources",
            "missing": missing,
            "optional": bool(step.get("optional")),
            "optional_reason": step.get("optional_reason"),
        }
    if dry:
        return {"id": step["id"], "script": step["script"],
                "status": "would_run", "sources": {k: len(v) for k, v in req.items()}}
    t0 = time.time()
    r = subprocess.run([sys.executable, os.path.join(SCRIPTS, step["script"])],
                       cwd=ROOT, capture_output=True, text=True,
                       encoding="utf-8", errors="replace", timeout=7200)
    outs = {}
    for pattern in step["produces"]:
        for p in expand(pattern):
            rel = os.path.relpath(p, ROOT).replace("\\", "/")
            digest, mode = stable_digest(p)
            outs[rel] = {"hash": digest, "mode": mode,
                         "bytes": os.path.getsize(p)}
    return {
        "id": step["id"], "script": step["script"],
        "status": "ok" if r.returncode == 0 else "failed",
        "exit_code": r.returncode,
        "seconds": round(time.time() - t0, 1),
        "sources": {k: len(v) for k, v in req.items()},
        "outputs": outs,
        "stderr_tail": (r.stderr or "").strip().split("\n")[-4:],
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check", action="store_true",
                    help="report what would run, without running it")
    ap.add_argument("--stage", default="all",
                    choices=STAGES + ["all"])
    ap.add_argument("--write-baseline", action="store_true",
                    help="record current raw and output hashes as the baseline")
    ap.add_argument("--verify-hashes", action="store_true",
                    help="compare outputs against the recorded baseline")
    args = ap.parse_args()

    summary = {
        "artifact": "rebuild-summary-v1",
        "research_only": True,
        "rebuild_entrypoint": "scripts/p9-rebuild-research-data.py",
        "started_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "python": sys.version.split()[0],
        "database_writes": "none: preflight rejects any step that references a "
                           "database driver or network access",
        "baseline_file": os.path.relpath(BASELINE, ROOT).replace("\\", "/"),
        "preflight_problems": [],
        "raw_verification": {},
        "steps": [],
        "overall": "unknown",
    }

    problems = preflight()
    summary["preflight_problems"] = problems
    if problems:
        summary["overall"] = "preflight_failed"
        print("PREFLIGHT FAILED:")
        for p in problems:
            print("  - %s" % p)
        _write(summary)
        return 2

    baseline = load_baseline()
    summary["baseline_present"] = baseline is not None
    summary["raw_verification"] = verify_raw(baseline)
    rv = summary["raw_verification"]
    if rv["mismatched"]:
        summary["overall"] = "raw_source_mismatch"
        print("RAW SOURCE MISMATCH (baseline):")
        for p in rv["mismatched"]:
            print("  - %s" % p)
        _write(summary)
        return 3

    if args.write_baseline:
        raw = {}
        for step in STEPS:
            for pattern in step["requires"]:
                if not pattern.startswith("data/raw/"):
                    continue
                for p in expand(pattern):
                    rel = os.path.relpath(p, ROOT).replace("\\", "/")
                    raw[rel] = sha256_of(p)
        outputs = {}
        for pattern in sorted({p for s in STEPS for p in s["produces"]}):
            for p in expand(pattern):
                rel = os.path.relpath(p, ROOT).replace("\\", "/")
                digest, _mode = stable_digest(p)
                outputs[rel] = digest
        os.makedirs(os.path.dirname(BASELINE), exist_ok=True)
        with io.open(BASELINE, "w", encoding="utf-8") as fh:
            json.dump({"generated_by": "p9-rebuild-research-data.py",
                       "note": ("hashes of frozen raw sources and of the "
                                "derived outputs they currently produce; "
                                "compare, never silently re-baseline"),
                       "raw": raw, "outputs": outputs}, fh,
                      ensure_ascii=False, indent=1)
        print("baseline written: %d raw, %d outputs"
              % (len(raw), len(outputs)))
        _write(summary)
        return 0

    for step in STEPS:
        if step["stage"] == "preflight":
            continue
        if args.stage != "all" and step["stage"] != args.stage:
            continue
        res = run_step(step, dry=args.check)
        summary["steps"].append(res)
        print("[%-9s] %-24s %s" % (step["stage"], step["id"], res["status"]))
        if res["status"] == "failed":
            for line in res["stderr_tail"]:
                print("      %s" % line)
            if step.get("optional"):
                continue
            summary["overall"] = "failed_at_%s" % step["id"]
            _write(summary)
            return 4
        if res["status"] == "skipped_missing_sources" and not step.get("optional"):
            print("      MISSING SOURCES: %s" % ", ".join(res["missing"]))
            summary["overall"] = "missing_sources_at_%s" % step["id"]
            _write(summary)
            return 5

    if args.verify_hashes and baseline:
        diffs = []
        # Several artifacts have more than one producer (the source registry
        # is written by both register scripts). Comparing every step's capture
        # would flag the INTERMEDIATE state left by the first writer as a
        # mismatch. Compare the final state of each file: last writer wins.
        final = {}
        for st in summary["steps"]:
            for rel, info in (st.get("outputs") or {}).items():
                final[rel] = info
        for rel, info in sorted(final.items()):
            if rel in ENV_DEPENDENT:
                summary.setdefault("environment_dependent", []).append({
                    "file": rel,
                    "reason": ENV_DEPENDENT[rel]})
                continue
            want = baseline.get("outputs", {}).get(rel)
            if want is None:
                diffs.append({"file": rel, "reason": "not_in_baseline"})
            elif want != info["hash"]:
                diffs.append({"file": rel, "reason": "content_changed",
                              "baseline": want, "now": info["hash"],
                              "mode": info["mode"]})
        summary["hash_comparison"] = diffs
        summary["files_compared"] = len(final)
        if diffs:
            summary["overall"] = "hash_mismatch"
            print("HASH MISMATCH against baseline: %d" % len(diffs))
            for d in diffs[:10]:
                print("  - %s (%s)" % (d["file"], d["reason"]))
            _write(summary)
            return 6
        print("all output hashes match the baseline")

    summary["overall"] = "ok"
    _write(summary)
    print("rebuild %s" % ("dry run" if args.check else "complete"))
    return 0


def _write(summary):
    os.makedirs(os.path.dirname(SUMMARY), exist_ok=True)
    summary["finished_at"] = datetime.now(timezone.utc).strftime(
        "%Y-%m-%dT%H:%M:%SZ")
    with io.open(SUMMARY, "w", encoding="utf-8") as fh:
        json.dump(summary, fh, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    sys.exit(main())