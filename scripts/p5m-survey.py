"""P5-M tail survey (read-only). Per data row: trailing-null run + last value."""
import json
import os

ROOT = r"D:\落點"
P5G = os.path.join(ROOT, "data", "research", "p5g")

for run, nt in (("a-001", 2), ("a-002", 2), ("a-008", 4)):
    print("==", run)
    for t in range(nt):
        with open(os.path.join(P5G, run, f"a-table{t}.json"), encoding="utf-8") as f:
            j = json.load(f)
        rows = [r for r in j["data"] if isinstance(r[0], str) and len(r[0]) == 6 and r[0].isdigit()]
        from collections import Counter
        c = Counter()
        examples = {}
        for r in rows:
            n = 0
            for v in reversed(r):
                if v is None:
                    n += 1
                else:
                    break
            last = next((v for v in reversed(r) if v is not None), "∅ALL")
            c[(n, str(last)[:12])] += 1
            examples.setdefault((n, str(last)[:12]), r[0])
        for k in sorted(c):
            print(f"  t{t} trailnull={k[0]} last={k[1]!r} x{c[k]} e.g.{examples[k]}")
