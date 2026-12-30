"""
dedupe_apply_dict.py <png_path> <dictionary_json> [--out out_json]

對單張 PNG 圖片，切格、計算簽章、查找字典，自動填值。
未命中的格子標記待檢。

輸出 JSON 結構：
{
  "image": "111_001.png",
  "total_cells": N,
  "dict_hits": M,           # 命中字典的格數
  "dict_miss": K,           # 未命中的格數
  "cells": [
    {"row": r, "col": c, "cell_type": t, "signature": s,
     "dict_value": v,        # 字典中的文字（若命中）
     "ocr_value": o,         # OCR 辨識結果（若有）
     "status": "hit|miss|review"}
  ]
}
"""
import cv2
import sys
import json
import hashlib
import numpy as np
import argparse
from pathlib import Path


def cells_of(img):
    gray = img.min(axis=2)
    ink = (gray < 140).astype(np.uint8) * 255
    H, W = ink.shape
    hl = cv2.morphologyEx(
        ink,
        cv2.MORPH_OPEN,
        cv2.getStructuringElement(cv2.MORPH_RECT, (W // 6, 1)),
    )
    vl = cv2.morphologyEx(
        ink,
        cv2.MORPH_OPEN,
        cv2.getStructuringElement(cv2.MORPH_RECT, (1, 12)),
    )

    def peaks(p, t):
        i = np.where(p > t)[0]
        return [
            int(g.mean())
            for g in np.split(i, np.where(np.diff(i) > 2)[0] + 1)
            if len(g)
        ]

    ys = peaks(hl.sum(1) / 255, W * 0.4)
    xs = peaks(vl.sum(0) / 255, 12)
    if len(ys) < 2 or len(xs) < 2:
        return []

    # 線條寬度補償：表格線約 2-3 px，往內縮 4 px 避免包含線條
    LINE_PAD = 4
    CHAR_PAD = 2

    cells = []
    for r in range(len(ys) - 1):
        for c in range(len(xs) - 1):
            # 格子範圍（去掉線條寬度，排除橫線/直線）
            y0 = ys[r] + LINE_PAD
            y1 = ys[r + 1] - LINE_PAD
            x0 = xs[c] + LINE_PAD
            x1 = xs[c + 1] - LINE_PAD

            if y1 <= y0 or x1 <= x0:
                continue

            cell_region = ink[y0:y1, x0:x1]

            # 找出該區域內所有墨水像素的 bounding box，只切字的部分
            yy, xx = np.where(cell_region > 0)
            if len(xx) == 0:
                # 空白格
                cells.append((r, c, np.zeros_like(cell_region)))
                continue

            # 基於實際墨水像素裁切，加少量 padding 確保字不被切斷
            char_y0 = max(0, int(yy.min()) - CHAR_PAD)
            char_y1 = min(cell_region.shape[0], int(yy.max()) + CHAR_PAD + 1)
            char_x0 = max(0, int(xx.min()) - CHAR_PAD)
            char_x1 = min(cell_region.shape[1], int(xx.max()) + CHAR_PAD + 1)

            cell = cell_region[char_y0:char_y1, char_x0:char_x1]
            if cell.size:
                cells.append((r, c, cell))
    return cells


def sig(cell):
    yy, xx = np.where(cell > 0)
    if len(xx) == 0:
        return "blank"
    box = cell[yy.min() : yy.max() + 1, xx.min() : xx.max() + 1]
    return f"{box.shape}-{hashlib.md5(np.packbits(box).tobytes()).hexdigest()[:10]}"


# 25 欄型別對照（與 p69-batch-cells-ocr.ts COL_TYPE 一致）
COL_TYPE = [
    "digits", "digits", "gender", "name",
    "level", "level", "level", "level", "level", "level", "level",
    "decimal", "decimal", "decimal", "decimal", "decimal", "decimal", "decimal",
    "rule", "rule", "rule", "rule", "rule", "rule",
    "flag",
]

# 驗證規則
LEVELS = ["前標", "頂標", "均標", "後標", "底標", "--"]
GENDERS = ["無", "男", "女"]
FLAGS = ["*", "--"]
RULE_RE = None  # 會在 main 中編譯


def validate(cell_type, value):
    """驗證值是否符合規則，回傳 (正確與否, 原因)"""
    if not value:
        return False, "empty"
    if cell_type == "digits":
        if value == "--":
            return False, "digits_should_not_be_dash"
        if not value.isdigit():
            return False, "digits_not_numeric"
        if len(value) != 6 and cell_type == "digits":
            return False, "digits_not_6"
        return True, ""
    if cell_type == "decimal":
        if value == "--":
            return True, ""
        try:
            float(value)
            return True, ""
        except ValueError:
            return False, "decimal_not_numeric"
    if cell_type == "level":
        if value in LEVELS:
            return True, ""
        return False, "level_not_in_candidates"
    if cell_type == "gender":
        if value in GENDERS:
            return True, ""
        return False, "gender_not_in_candidates"
    if cell_type == "flag":
        if value in FLAGS:
            return True, ""
        return False, "flag_not_in_candidates"
    if cell_type == "rule":
        import re
        if re.match(r"^[國英數社自文學然會ABCPS觀念實作題+()]+\d{1,2}$", value):
            return True, ""
        return False, "rule_format_invalid"
    if cell_type == "name":
        return True, ""  # 名稱由字典或人工確認
    return True, ""


def main():
    ap = argparse.ArgumentParser(description="查表填值：對單張 PNG 用字典自動填值")
    ap.add_argument("png_path", help="原始 PNG 圖片路徑")
    ap.add_argument("dictionary_json", help="字典 JSON 路徑")
    ap.add_argument("--out", default=None, help="輸出 JSON 路徑（預設同目錄）")
    ap.add_argument("--ocr-json", default=None, help="OCR 結果 JSON 路徑（可選，用於比對）")
    args = ap.parse_args()

    with open(args.dictionary_json, encoding="utf-8") as f:
        dictionary = json.load(f)

    img = cv2.imread(args.png_path)
    if img is None:
        print(f"錯誤：無法讀取 {args.png_path}")
        sys.exit(1)

    cells = cells_of(img)
    print(f"切格: {len(cells)} 個")

    # 讀取 OCR 結果（可選）
    ocr_by_rc = {}
    if args.ocr_json and Path(args.ocr_json).exists():
        with open(args.ocr_json, encoding="utf-8") as f:
            ocr_data = json.load(f)
        for cell in ocr_data.get("cells", []):
            key = (cell.get("row"), cell.get("col"))
            ocr_by_rc[key] = cell.get("rawValue", "")

    results = []
    hits = 0
    misses = 0
    for idx, (r, c, cell) in enumerate(cells):
        s = sig(cell)
        cell_type = COL_TYPE[c] if c < len(COL_TYPE) else "unknown"
        dict_value = dictionary.get(s, "")
        ocr_value = ocr_by_rc.get((r, c), "")

        if dict_value:
            status = "hit"
            hits += 1
        elif s == "blank":
            status = "hit"  # 空白格不需標註
            hits += 1
            dict_value = ""
        else:
            status = "miss"
            misses += 1

        # 驗證 dict_value 或 ocr_value
        check_value = dict_value if dict_value else ocr_value
        valid, reason = validate(cell_type, check_value) if check_value else (False, "empty")
        if not valid and check_value:
            status = "review"

        results.append({
            "row": r,
            "col": c,
            "cell_type": cell_type,
            "signature": s,
            "dict_value": dict_value,
            "ocr_value": ocr_value,
            "status": status,
        })

    total = len(cells)
    out = {
        "image": Path(args.png_path).name,
        "total_cells": total,
        "dict_hits": hits,
        "dict_miss": misses,
        "hit_rate": round(hits / total, 4) if total else 0,
        "cells": results,
    }

    out_path = Path(args.out) if args.out else Path(args.png_path).with_suffix(".dict_apply.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)

    print(f"命中字典: {hits}/{total} ({hits/total:.1%})")
    print(f"未命中: {misses}/{total} ({misses/total:.1%})")
    print(f"輸出: {out_path}")


if __name__ == "__main__":
    main()
