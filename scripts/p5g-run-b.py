"""P5-G pipeline B full run (run ONLY with the isolated p5g venv python).
PaddleOCR PP-StructureV3, lang=ch, official defaults otherwise.
Same MKLDNN fallback env as pipeline A (recorded in meta).
Usage: <venv-python> scripts/p5g-run-b.py <image.png> <outdir>
"""
import json
import os
import sys
import time

os.environ.setdefault("PADDLE_PDX_ENABLE_MKLDNN_BYDEFAULT", "0")

from paddleocr import PPStructureV3  # noqa: E402

src, outdir = sys.argv[1], sys.argv[2]
os.makedirs(outdir, exist_ok=True)
meta = {"research_only": True, "pipeline": "B:PP-StructureV3",
        "image": src, "params": {"lang": "ch", "rest": "official-defaults",
        "disabled_subpipelines": ["seal", "formula", "chart", "region"],
        "MKLDNN": "disabled-via-PADDLE_PDX_ENABLE_MKLDNN_BYDEFAULT=0"}}

import paddleocr  # noqa: E402
meta["versions"] = {"paddleocr": paddleocr.__version__}

t0 = time.time()
pipe = PPStructureV3(lang="ch", use_seal_recognition=False,
                     use_formula_recognition=False, use_chart_recognition=False,
                     use_region_detection=False)
meta["pipe_init_s"] = round(time.time() - t0, 1)

t0 = time.time()
out = pipe.predict(input=src)
meta["predict_s"] = round(time.time() - t0, 1)
out = list(out)
meta["num_results"] = len(out)

desc = []
for i, res in enumerate(out):
    info = {"index": i, "type": type(res).__name__}
    try:
        info["keys"] = list(res.keys()) if hasattr(res, "keys") else None
    except Exception as e:  # noqa: BLE001
        info["keys"] = f"keys-err:{e}"
    # native savers (prove structured output, not line-joined text)
    for kind in ("json", "markdown", "html"):
        try:
            getattr(res, f"save_to_{kind}")(os.path.join(outdir, f"b-res{i}.{kind}"))
            info[kind] = True
        except Exception as e:  # noqa: BLE001
            info[kind] = f"ERR:{type(e).__name__}:{str(e)[:120]}"
    # table-ish introspection (best effort, recorded verbatim)
    try:
        d = res if isinstance(res, dict) else (res.to_dict() if hasattr(res, "to_dict") else None)
        if isinstance(d, dict):
            info["top_keys"] = list(d.keys())[:20]
            for k in ("table_res_list", "table_res", "tables"):
                if k in d and isinstance(d[k], list):
                    info[k + "_n"] = len(d[k])
                    if d[k]:
                        first = d[k][0]
                        info[k + "_first_keys"] = list(first.keys())[:20] if isinstance(first, dict) else str(type(first))
    except Exception as e:  # noqa: BLE001
        info["inspect"] = f"ERR:{e}"
    desc.append(info)
meta["results"] = desc
with open(os.path.join(outdir, "b-meta.json"), "w", encoding="utf-8") as f:
    json.dump(meta, f, ensure_ascii=False, indent=1)
print(json.dumps({k: meta[k] for k in ("num_results", "predict_s", "pipe_init_s")}, ensure_ascii=False))
print(json.dumps(desc, ensure_ascii=False)[:3000])
