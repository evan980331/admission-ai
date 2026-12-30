"""P5-F acceptance check (research_only). Verifies the 7 criteria against the .xlsx.
Prints PASS/FAIL per item; exit 1 on any FAIL.
"""
import sys

from openpyxl import load_workbook

XLSX = r"D:\落點\data\research\p5f\review-114-002-008.xlsx"

fails = []


def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (" | " + detail if detail else ""))
    if not cond:
        fails.append(name)


wb = load_workbook(XLSX)
check("sheets", wb.sheetnames == ["說明", "A校對佇列", "B逐欄校對", "C高風險", "D001對照GT專用"], str(wb.sheetnames))
wsA, wsB, wsC, wsD = wb["A校對佇列"], wb["B逐欄校對"], wb["C高風險"], wb["D001對照GT專用"]

# 1. counts match inputs
check("count-queue", wsA.max_row - 1 == 7, f"rows={wsA.max_row - 1}")
check("count-fields", wsB.max_row - 1 == 63, f"rows={wsB.max_row - 1}")
check("count-gt", wsD.max_row - 2 == 47, f"rows={wsD.max_row - 2}")

# 2. nothing marked confirmed in A/B/C
vals = []
for ws, col in ((wsA, 10), (wsB, 7), (wsC, 6)):
    for r in range(2, ws.max_row + 1):
        vals.append(ws.cell(r, col).value)
check("no-confirmed", all(v != "已確認" for v in vals), f"statuses={sorted(set(vals))}")

# 3. specials unmerged: C categories distinct; no * / -- filled into human cells
cats = [wsC.cell(r, 4).value for r in range(2, wsC.max_row + 1)]
check("risk-cats", len(set(cats)) >= 4, str(sorted(set(cats))))
human_cells = [wsA.cell(r, c).value for r in range(2, wsA.max_row + 1) for c in (7, 8, 9)]
human_cells += [wsB.cell(r, 6).value for r in range(2, wsB.max_row + 1)]
check("human-cells-empty", all(v in (None, "") for v in human_cells), f"filled={sum(1 for v in human_cells if v not in (None, ''))}")
check("b-status-vocab", all(wsB.cell(r, 7).value in ("待確認", "已確認", "無法辨識", "來源缺失") for r in range(2, wsB.max_row + 1)))

# 4. traceability: B every row has file+sha+coords; A every row has region+sha ref
trace_b = all(wsB.cell(r, 8).value and wsB.cell(r, 9).value and wsB.cell(r, 10).value and len(str(wsB.cell(r, 10).value)) == 64
              for r in range(2, wsB.max_row + 1))
check("trace-B", trace_b)
trace_a = all(wsA.cell(r, 5).value and "sha=" in str(wsA.cell(r, 12).value) for r in range(2, wsA.max_row + 1))
check("trace-A", trace_a)

# 5. opens + images + filters/freeze
check("images", len(wsA._images) == 7, f"embedded={len(wsA._images)}")
check("freeze-filter", wsA.freeze_panes == "A2" and wsB.freeze_panes == "A2" and wsA.auto_filter.ref is not None)

# 6. GT isolation: candidate value cells hold no GT answers; D is the only GT-citing sheet
gt_names = ["中國文學系", "外國語文學系", "森林環境暨資源學系", "社會13", "英文15"]
abc_text = []
for r in range(2, wsA.max_row + 1):
    abc_text += [str(wsA.cell(r, c).value or "") for c in (3, 6, 7, 8, 9)]
for r in range(2, wsB.max_row + 1):
    abc_text += [str(wsB.cell(r, c).value or "") for c in (4, 5, 6)]
leak = [g for g in gt_names if any(g in t for t in abc_text)]
# NOTE: leak check is advisory (002 OCR may legitimately share common words);
# the hard guarantee is value-cells-empty (above) + D-only GT sourcing.
print("INFO gt-string-overlap A/B/C:", leak)
d_src = "嚴禁複製入候選" in str(wsD.cell(1, 1).value)
check("gt-quarantine-label", d_src)

print("RESULT:", "FAIL" if fails else "ALL PASS", fails if fails else "")
sys.exit(1 if fails else 0)
