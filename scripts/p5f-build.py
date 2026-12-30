"""P5-F review workbook builder (research_only prototype).

Builds data/research/p5f/review-114-002-008.xlsx from EXISTING products only:
 002/008 candidate packs + pilot OCR + manifests (Sheet A/B/C),
 001 GT + P5-C attribution (Sheet D, clearly quarantined as GT reference).
No new collection, no re-OCR, no invented values: every unconfirmed cell stays
empty / needs_review. Originals untouched.
Requires preinstalled openpyxl + pillow only (no installs).
"""
import io
import json
import os

from openpyxl import Workbook
from openpyxl.drawing.image import Image as XLImage
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RPT = os.path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report")
P5E = os.path.join(ROOT, "data", "research", "p5e")
OUTDIR = os.path.join(ROOT, "data", "research", "p5f")
os.makedirs(OUTDIR, exist_ok=True)

from PIL import Image as PILImage  # noqa: E402  (after sys.path-independent setup)

YELLOW = PatternFill("solid", fgColor="FFFDE7")
GREEN = PatternFill("solid", fgColor="E8F5E9")
GRAY = PatternFill("solid", fgColor="EEEEEE")
ORANGE = PatternFill("solid", fgColor="FFF3E0")
HEADER_FILL = PatternFill("solid", fgColor="E3F2FD")
HEADER_FONT = Font(bold=True)
WRAP = Alignment(wrap_text=True, vertical="top")


def style_sheet(ws, widths, freeze="A2"):
    ws.freeze_panes = freeze
    ws.auto_filter.ref = ws.dimensions
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    for cell in ws[1]:
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = WRAP
    for row in ws.iter_rows(min_row=2):
        for cell in row:
            cell.alignment = WRAP


def load(n):
    with open(os.path.join(P5E, f"review-{n}.candidates.json"), encoding="utf-8") as f:
        pack = json.load(f)
    with open(os.path.join(RPT, f"114_{n}.manifest.json"), encoding="utf-8") as f:
        manifest = json.load(f)
    return pack, manifest


packs = {}
manifests = {}
for n in ("002", "008"):
    packs[n], manifests[n] = load(n)

wb = Workbook()

# ---- Sheet 0: 說明 ----
ws0 = wb.active
ws0.title = "說明"
readme = [
    ("用途", "研究原型：驗證「圖片辨識 → Excel → 人工修正」流程。不接入正式管線、不寫DB。"),
    ("Sheet A", "人工校對佇列：002/008 共7筆候選。候選值欄留空＝未知，禁止填0/空白字元代替。"),
    ("Sheet B", "逐欄校對：7筆×9欄＝63列。OCR原始值僅code欄有機械可定值，其餘留空待人工對圖。"),
    ("Sheet C", "高風險：*/--/空白/性別無/漏檢/錯字/身分未確認，狀態各自獨立不合併。"),
    ("Sheet D", "001 GT對照專用（含標準答案），嚴禁複製入A/B/C候選。"),
    ("狀態", "待確認（黃）/ 已確認（綠，現階段不得使用）/ 無法辨識（灰）/ 來源缺失（橘）。"),
    ("追溯", "每列皆有來源檔案＋SHA-256＋座標；圖片欄為局部裁切參照，另有路徑座標備援。"),
    ("工具", "openpyxl 3.0.10 + pillow（環境預裝，零安裝）。機器可讀來源仍為候選JSON，Excel非唯一來源。"),
]
ws0.append(["項目", "說明"])
for k, v in readme:
    ws0.append([k, v])
style_sheet(ws0, [14, 150])

STATUS_A = '"待確認,已確認,無法辨識"'
STATUS_B = '"待確認,已確認,無法辨識,來源缺失"'

# ---- Sheet A: 佇列 ----
wsA = wb.create_sheet("A校對佇列")
colsA = ["年度", "圖片編號", "候選校系代碼", "代碼確認狀態", "圖片位置(區)", "原始OCR文字",
         "名稱候選", "名額候選", "條件候選", "人工確認狀態", "修正備註", "局部圖"]
wsA.append(colsA)
img_files = []
for n in ("002", "008"):
    pack, mani = packs[n], manifests[n]
    img_path = os.path.join(RPT, f"114_{n}.png")
    for c in pack["candidates"]:
        code = c["department_code_candidate"]
        region = f"x[{c['region_hint']['x0']}-{c['region_hint']['x1']}] y[{c['region_hint']['y0']}-{c['region_hint']['y1']}] (anchor_y={c['anchor_y']})"
        wsA.append([114, n, code, "未確認", region, c["pilot_ocr_joined"],
                    "", "", "", "待確認",
                    "候選值待人工對圖填寫；勿填0/空白；來源candidate JSON",
                    f"{pack['image']} sha={mani['sha256'][:16]}…"])
        r = wsA.max_row
        wsA.cell(r, 4).fill = ORANGE
        wsA.cell(r, 10).fill = YELLOW
        # context crop ±100px for image reference
        im = PILImage.open(img_path)
        W, H = im.size
        y0 = max(0, c["anchor_y"] - 100)
        y1 = min(H, c["anchor_y"] + 125)
        crop = im.crop((0, y0, W, y1))
        buf = io.BytesIO()
        crop.save(buf, format="PNG")
        buf.seek(0)
        xl = XLImage(buf)
        xl.width, xl.height = 1131, 90
        wsA.add_image(xl, f"L{r}")
        wsA.row_dimensions[r].height = 72
        img_files.append((n, code))
style_sheet(wsA, [8, 10, 14, 12, 30, 60, 16, 12, 16, 12, 40, 170])
dvA = DataValidation(type="list", formula1=STATUS_A, showDropDown=False)
dvA.add(f"J2:J{wsA.max_row}")
wsA.add_data_validation(dvA)

# ---- Sheet B: 逐欄 ----
wsB = wb.create_sheet("B逐欄校對")
colsB = ["年度", "圖片", "候選校系代碼", "欄位", "OCR原始值", "人工確認值", "狀態", "圖片座標", "來源檔案", "輸入SHA-256"]
wsB.append(colsB)
FIELDS = ["code", "gender", "name", "quota", "check", "mult", "s1", "eq", "special-note"]
for n in ("002", "008"):
    pack, mani = packs[n], manifests[n]
    for c in pack["candidates"]:
        code = c["department_code_candidate"]
        coord = f"y≈{c['anchor_y']} ({pack['image']})"
        for f in FIELDS:
            ocr_v = code if f == "code" else ""
            note = "anchor token機械值；身分仍未確認" if f == "code" else "需人工對圖填寫"
            wsB.append([114, n, code, f, ocr_v, "", "待確認", coord,
                        f"data/raw/official/114/apply-sieve/report/114_{n}.ocr.json + candidates.json",
                        mani["sha256"]])
            r = wsB.max_row
            wsB.cell(r, 7).fill = YELLOW
            if f == "code":
                wsB.cell(r, 5).comment = None
style_sheet(wsB, [8, 8, 14, 13, 30, 30, 12, 34, 60, 66])
dvB = DataValidation(type="list", formula1=STATUS_B, showDropDown=False)
dvB.add(f"G2:G{wsB.max_row}")
wsB.add_data_validation(dvB)

# ---- Sheet C: 高風險 ----
wsC = wb.create_sheet("C高風險")
wsC.append(["年度", "圖片", "候選校系代碼", "風險類別", "證據", "狀態", "備註"])
RISKrq = 0
for n in ("002", "008"):
    pack = packs[n]
    for c in pack["candidates"]:
        code = c["department_code_candidate"]
        words = c["pilot_ocr_words"]
        joined = c["pilot_ocr_joined"]
        risks = []
        stars = [w for w in words if "*" in w["t"]]
        risks.append(("星號*待核", f"含*字元×{len(stars)}" if stars else "pilot零檢出（001已知全漏，須對圖）",
                      "APCS/超額欄疑漏" if stars else "整欄疑漏"))
        risks.append(("--待核", "pilot零檢出（三版型皆0，須對圖）", "與空白/漏檢嚴格區分"))
        yi = [w for w in words if w["t"] == "益"]
        wu = [w for w in words if w["t"] == "無"]
        risks.append(("性別無待核", f"益×{len(yi)}／無×{wu}" if (yi or wu) else "性別字元未現（整格疑漏，須對圖）",
                      "001已知無→益系統性模式；此處僅為嫌疑，不作斷定"))
        risks.append(("身分未確認", f"候選碼{ code }未經人工確認".replace(" ", ""), "不得視為正式識別；同列不得合併他列"))
        for cat, ev, note in risks:
            wsC.append([114, n, code, cat, ev, "待確認", note])
            wsC.cell(wsC.max_row, 6).fill = YELLOW
            RISKrq += 1
style_sheet(wsC, [8, 8, 14, 14, 52, 12, 52])

# ---- Sheet D: 001 GT對照（隔離） ----
wsD = wb.create_sheet("D001對照GT專用")
wsD.append(["注意：本表含人工標準答案，僅供對照，嚴禁複製入候選", "", "", "", "", ""])
wsD.append(["code", "field", "標準答案GT", "重建band OCR結果", "命中", "P5-C錯誤類別"])
with open(os.path.join(ROOT, "tests", "fixtures", "sieve", "p5c-attribution.json"), encoding="utf-8") as f:
    attr = json.load(f)
for r in attr["records"]:
    if not r["verifiable"]:
        continue
    wsD.append([r["code"], r["field"], r["expected"], (r["bandText"] or "")[:120],
                "命中" if r["category"] == "hit" else "未命中", r["category"]])
    row = wsD.max_row
    wsD.cell(row, 5).fill = GREEN if r["category"] == "hit" else YELLOW
wsD.freeze_panes = "A3"
wsD.auto_filter.ref = f"A2:F{wsD.max_row}"
style_sheet(wsD, [10, 10, 22, 60, 10, 22], freeze="A3")

out = os.path.join(OUTDIR, "review-114-002-008.xlsx")
wb.save(out)
print(f"saved {out}")
print(f"queue=7 fields={wsB.max_row - 1} risks={RISKrq} gt-contrast={wsD.max_row - 2}")
