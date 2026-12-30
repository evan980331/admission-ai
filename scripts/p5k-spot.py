"""Spot checks for P5-K inventory (read-only)."""
from openpyxl import load_workbook

wb = load_workbook(r"D:\落點\data\research\p5f\review-114-002-008.xlsx", data_only=True)
print([(ws.title, ws.max_row, ws.max_column) for ws in wb.worksheets])

import csv
with open(r"D:\落點\data\research\p5h\sample-008.csv", encoding="utf-8", newline="") as f:
    for r in csv.DictReader(f):
        if r["match"] == "False":
            print("FALSE:", r["sample"], r["field"], "A=" + r["taskA_transcription"][:30], "P=" + r["prefill_value"][:30])
