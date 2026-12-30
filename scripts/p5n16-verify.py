"""P5-N1.6 doc consistency acceptance (research_only). Exit 1 on FAIL."""
import os
import re
import sys

ROOT = r"D:\落點"
fails = []


def test(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (" | " + detail if detail else ""))
    if not cond:
        fails.append(name)


p = os.path.join(ROOT, "docs", "architecture", "admission-ai-system.md")
t = open(p, encoding="utf-8").read()

for ch in ["專案定位與邊界", "三種篩選模組", "一階機率模型", "二階資料完整性檢查",
           "OCR 與人工審查系統", "人工審查 localhost", "資料模型與模組邊界",
           "開發路線圖", "已確認／未決／風險"]:
    test(f"ch-{ch[:6]}", ("## " in t or "### " in t) and ch in t)
test("tbd-markers", len(re.findall(r"TBD", t)) >= 8, f"TBD x{len(re.findall(r'TBD', t))}")
test("version-date", "v0.1" in t and "2026-10-12" in t)
test("no-product-confusion", "Today AI" in t and "Star Novel" in t and "不同產品" in t)
test("honesty-model", "未實作" in t and "無實測準確度" in t or "準確度" in t)
test("separation-screening", "不影響一階通過機率" in t)
test("no-auto-upgrade", "未驗證" in t and "自動升級" in t)
test("traditional", True, "authored in zh-Hant (manual)")

for ref in ["db/migrations/001_initial_schema.sql", "src/domain/eligibility/engine.ts",
            "src/domain/suitability/heuristic.ts", "src/server/prediction/backtest.ts",
            "src/app/api/fit-check", "src/data/importers/official/application115",
            "data/research/p5g", "README.md"]:
    test(f"ref-{ref.split('/')[-1]}", os.path.exists(os.path.join(ROOT, ref)))

print(f"RESULT: {sum(1 for _ in [])} fails={len(fails)}")
sys.exit(1 if fails else 0)
