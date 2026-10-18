#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P8 — reproducibility assessment (read-only, no git mutations).

Answers three questions that can be answered from facts rather than opinion:

  1. What is actually tracked by git today, and what would a clean checkout
     therefore be missing?
  2. Re-running the parsers from the frozen raw sources: is the output
     byte-identical? (Determinism is the part of reproducibility we CAN test
     without committing anything.)
  3. Which small derived artifacts are small enough to be worth tracking, and
     which must stay rebuildable rather than stored?

This script never stages, commits, resets or cleans anything.

Output: data/processed/eval/reproducibility-assessment-v1.json
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import subprocess
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "processed", "eval")
BUILD_VERSION = "p8-reproducibility-v1.0.0"


def git(*args):
    try:
        r = subprocess.run(["git", *args], cwd=ROOT, capture_output=True,
                           text=True, encoding="utf-8", errors="replace",
                           timeout=120)
        return r.stdout.strip()
    except Exception as exc:  # noqa: BLE001
        return "GIT_ERROR: %s" % exc


def digest(path):
    if not os.path.exists(path):
        return None
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    os.makedirs(OUT, exist_ok=True)

    tracked_scripts = [l for l in git("ls-files", "scripts").split("\n") if l]
    tracked_py = [l for l in tracked_scripts if l.endswith(".py")]
    tracked_research = [l for l in git("ls-files", "data/research").split("\n")
                        if l]
    ignored_raw = git("check-ignore", "-v", "data/raw/university/ntu/multiadmit_115.pdf")
    ignored_proc = git("check-ignore", "-v",
                       "data/processed/unified/admission-results-unified.json")
    uncommitted = len([l for l in git("status", "--porcelain").split("\n") if l])

    # every research parser that exists on disk, and whether git knows it
    on_disk = sorted(f for f in os.listdir(os.path.join(ROOT, "scripts"))
                     if f.endswith(".py"))
    tracked_set = set(tracked_scripts)
    untracked_parsers = [f for f in on_disk if "scripts/" + f not in tracked_set]

    # ---- determinism: re-run two parsers, compare digests --------------
    determinism = {}
    targets = [
        ("scripts/p8-parse-nchu-s1pass.py",
         "data/processed/results/nchu-s1pass-114.json"),
        ("scripts/p6-parse-ntu-multiadmit.py",
         "data/processed/results/ntu-multiadmit-114.json"),
    ]
    for script, artifact in targets:
        before = digest(os.path.join(ROOT, artifact))
        r = subprocess.run(["python", script], cwd=ROOT, capture_output=True,
                           text=True, encoding="utf-8", errors="replace",
                           timeout=1800)
        after = digest(os.path.join(ROOT, artifact))
        determinism[artifact] = {
            "script": script,
            "sha256_before": before,
            "sha256_after": after,
            "identical": before is not None and before == after,
            "exit_code": r.returncode,
        }

    payload = {
        "artifact": "reproducibility-assessment-v1",
        "research_only": True,
        "build_version": BUILD_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "no_git_mutations_performed": True,
        "current_state": {
            "tracked_scripts_total": len(tracked_scripts),
            "tracked_python_parsers": len(tracked_py),
            "tracked_research_files": len(tracked_research),
            "research_parsers_on_disk": len(on_disk),
            "research_parsers_untracked": untracked_parsers,
            "uncommitted_entries": uncommitted,
            "data_raw_ignored_by": ignored_raw,
            "data_processed_ignored_by": ignored_proc,
        },
        "findings": [
            {
                "id": "parsers-not-tracked",
                "severity": "blocking_for_reproducibility",
                "fact": ("%d research parsers exist on disk under scripts/ and "
                         "none of them is tracked by git; git tracks only the "
                         "TypeScript scripts."
                         % len(untracked_parsers)),
                "consequence": ("a clean checkout cannot re-run any university "
                                "parser, so no derived dataset can be rebuilt "
                                "by anyone but the current machine"),
                "not_fixed_because": ("staging and committing are forbidden in "
                                      "this batch; the fix is proposed, not applied"),
            },
            {
                "id": "raw-sources-not-tracked",
                "severity": "expected_by_policy",
                "fact": ("data/raw/* is gitignored by an explicit policy that "
                         "forbids committing crawled downloads"),
                "consequence": ("rebuild requires re-downloading from the "
                                "official URLs, which is possible because every "
                                "dataset records its source URL and SHA-256, "
                                "but it is not offline-reproducible"),
                "acceptable": True,
                "mitigation": ("the source registry and lineage manifest record "
                               "URL + SHA-256 per file, so a rebuild can verify "
                               "it got the same bytes"),
            },
            {
                "id": "processed-outputs-not-tracked",
                "severity": "expected_by_policy",
                "fact": "data/processed/* is gitignored",
                "consequence": "derived datasets are rebuild-only",
                "acceptable": True,
            },
            {
                "id": "no-build-entrypoint",
                "severity": "should_fix",
                "fact": ("there is no single script that rebuilds every derived "
                         "dataset in dependency order"),
                "consequence": "each rebuild is currently a manual sequence",
                "not_fixed_because": ("writing one is a code change beyond this "
                                      "batch's scope; proposed instead"),
            },
        ],
        "determinism_check": determinism,
        "proposed_plan": [
            {
                "step": 1,
                "action": "track the research parsers and their tests",
                "scope": "scripts/*.py (research only) and tests/p*-*.test.ts",
                "size": "text only, a few tens of KB",
                "risk": "none: no raw data, no credentials, no candidate PII",
                "requires": "an explicit commit, which this batch forbids",
            },
            {
                "step": 2,
                "action": ("track the small derived JSONs that are evidence "
                           "rather than bulk data: coverage files, cross-check "
                           "reports, lineage manifest, data-quality audit"),
                "scope": "data/processed/eval/*.json and data/processed/results/*-coverage.json",
                "size": "well under 1 MB total",
                "risk": ("must be checked individually: any file that could "
                         "embed candidate personal data stays out"),
                "requires": "an explicit commit",
            },
            {
                "step": 3,
                "action": "add one rebuild entrypoint that runs parsers in dependency order",
                "scope": "scripts/rebuild-research-data.py",
                "size": "text only",
                "risk": ("must be read-only with respect to the database and "
                         "must never be wired into any import path"),
                "requires": "code change plus a commit",
            },
            {
                "step": 4,
                "action": "keep every large artefact out of git",
                "scope": "data/raw/**, the unified dataset, per-year record files",
                "risk": "committing these would bloat the repository and, for "
                        "any file derived from candidate lists, would risk "
                        "committing personal data",
                "requires": "nothing; this is the status quo and it is correct",
            },
        ],
        "explicitly_not_done": [
            "no git add, commit, stash, reset, clean or checkout was run",
            "no untracked research output was deleted or treated as disposable",
            "no .gitignore rule was changed",
        ],
    }

    with io.open(os.path.join(OUT, "reproducibility-assessment-v1.json"), "w",
                 encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=1)

    lines = []
    lines.append("tracked scripts: %d (python: %d)"
                 % (len(tracked_scripts), len(tracked_py)))
    lines.append("research parsers on disk: %d, untracked: %d"
                 % (len(on_disk), len(untracked_parsers)))
    lines.append("uncommitted entries: %d" % uncommitted)
    lines.append("raw ignored: %s" % ignored_raw)
    lines.append("processed ignored: %s" % ignored_proc)
    lines.append("")
    for k, v in determinism.items():
        lines.append("determinism %-52s identical=%s exit=%s"
                     % (os.path.basename(k), v["identical"], v["exit_code"]))
    lines.append("untracked parsers: %s" % ", ".join(untracked_parsers))
    io.open("C:/Users/User/AppData/Local/Temp/opencode/repro.txt", "w",
            encoding="utf-8").write("\n".join(lines))
    print("ok")


if __name__ == "__main__":
    main()