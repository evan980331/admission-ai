"""P5-G-A review workbooks (research_only).
Builds data/research/p5g/review-A-002.xlsx / review-A-008.xlsx from pipeline-A
native JSON outputs (nulls preserved as empty, never merged with '--'/blank).
Every data row gets an empty-per-row '人工狀態' defaulting to 待確認.
002 borderless fragments included under BDRLESS- sheets with cover warning.
Uses project python (openpyxl preinstalled). Read-only on sources.
"""
import json
import os

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

ROOT = r"D:\落點"
P5G = os.path.join(ROOT, "data", "research", "p5g")
WRAP = Alignment(wrap_text=True, vertical="top")
HEAD = PatternFill("solid", fgColor="E3F2FD")
YELLOW = PatternFill("solid", fgColor="FFFDE7")


def loadj(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def build(school, runs, outname, notes):
    wb = Workbook()
    cover = wb.active
    cover.title = "封面"
    cover.append(["項目", "內容"])
    for k, v in notes:
        cover.append([k, v])
    cover.column_dimensions["A"].width = 18
    cover.column_dimensions["B"].width = 140
    for cell in cover[1]:
        cell.fill = HEAD
        cell.font = Font(bold=True)
    for n, rd, prefix, warn in runs:
        d = os.path.join(P5G, rd)
        meta = loadj(os.path.join(d, "a-meta.json"))
        for t in range(meta["num_tables"]):
            j = loadj(os.path.join(d, f"a-table{t}.json"))
            ws = wb.create_sheet(f"{prefix}{t}")
            header = [str(c) for c in j["columns"]] + ["人工狀態"]
            ws.append(header)
            for r in j["data"]:
                ws.append(["" if v is None else str(v) for v in r] + ["待確認"])
            ws.freeze_panes = "A2"
            ws.auto_filter.ref = ws.dimensions
            for cell in ws[1]:
                cell.fill = HEAD
                cell.font = Font(bold=True)
                cell.alignment = WRAP
            for row in ws.iter_rows(min_row=2):
                for cell in row:
                    cell.alignment = WRAP
                row[-1].fill = YELLOW
            ws.column_dimensions["A"].width = 12
            if warn:
                ws.cell(1, 1).comment = None
    out = os.path.join(P5G, outname)
    wb.save(out)
    print("saved", out)


SHA = {"002": "f4180e68…98b1c952", "008": "a181de04…c642141d9"}
build("008", [("008", "a-008", "T", False)], "review-A-008.xlsx", [
    ("用途", "管線A（img2table+PaddleOCR預設）008產物的人工校對版；候選非確認值"),
    ("來源", "data/research/p5g/a-008/（原生xlsx/CSV/JSON同目錄）；原圖114_008.png sha=" + SHA["008"]),
    ("空位語義", "空儲存格＝無OCR內容（原生null），不等於--／空白；狀態全預設待確認"),
    ("覆蓋", "42/42系；表4（008422）為29欄特殊欄組"),
])
build("002", [("002", "a-002", "T", False), ("002-borderless", "a-002-borderless", "BDRLESS-", True)],
      "review-A-002.xlsx", [
    ("用途", "管線A 002產物的人工校對版；候選非確認值"),
    ("來源", "data/research/p5g/a-002/＋a-002-borderless/；原圖114_002.png sha=" + SHA["002"]),
    ("警告", "BDRLESS-表為borderless碎裂結構（欄4–18不一致、同碼塗抹），僅供排查，不可直接校對；T表僅覆蓋末端6系"),
    ("空位語義", "空儲存格＝無OCR內容（原生null），不等於--／空白；狀態全預設待確認"),
])
