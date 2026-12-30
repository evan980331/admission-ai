"""P5-L 115-side extraction (read-only). Reuses P5-J structurer logic."""
import importlib.util
import json

spec = importlib.util.spec_from_file_location("p5jdiff", r"D:\落點\scripts\p5j-diff.py")
M = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M)

for code in ("008062", "008212", "008362", "008422"):
    p = rf"D:\落點\data\raw\official\115\application\departments\115_{code}.htm"
    r = M.extract_115_htm(p)
    print(code, "| name=" + str(r["name"])[:34], "| quota=" + str(r["quota"]),
          "| gender=" + str(r["gender"]), "| check=" + str(r["check"])[:60],
          "| mult=" + str(r["mult"])[:40])
