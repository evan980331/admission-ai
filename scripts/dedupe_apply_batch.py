"""
dedupe_apply_batch.py <png_folder> <dictionary_json> [--out out_folder]

批次對資料夾內所有 PNG 進行查表填值，產生每張圖的應用結果 JSON。
適合在字典標註完成後，批次處理所有年度的圖片。
"""
import cv2
import sys
import json
import hashlib
import numpy as np
import argparse
from pathlib import Path

COL_TYPE = [
    "digits", "digits", "gender", "name",
    "level", "level", "level", "level", "level", "level", "level",
    "decimal", "decimal", "decimal", "decimal", "decimal", "decimal", "decimal",
    "rule", "rule", "rule", "rule", "rule", "rule",
    "flag",
]

LEVELS = ["前標", "頂標", "均標", "後標", "底標", "--"]
GENDERS = ["無", "男", "女"]
FLAGS = ["*", "--"]
import re
RULE_RE = re.compile(r"^[國英數社自文學然會ABCPS觀念實作題+()]+\d{1,2}$")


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


def validate(cell_type, value):
    if not value:
        return False, "empty"
    if cell_type == "digits":
        if value == "--":
            return False, "digits_should_not_be_dash"
        if not value.isdigit():
            return False, "digits_not_numeric"
        if len(value) != 6:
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
        return (value in LEVELS, "") if value in LEVELS else (False, "level_not_in_candidates")
    if cell_type == "gender":
        return (value in GENDERS, "") if value in GENDERS else (False, "gender_not_in_candidates")
    if cell_type == "flag":
        return (value in FLAGS, "") if value in FLAGS else (False, "flag_not_in_candidates")
    if cell_type == "rule":
        return bool(RULE_RE.match(value)), "" if RULE_RE.match(value) else "rule_format_invalid"
    if cell_type == "name":
        return True, ""
    return True, ""


def main():
    ap = argparse.ArgumentParser(description="批次查表填值")
    ap.add_argument("png_folder", help="PNG 圖片資料夾")
    ap.add_argument("dictionary_json", help="字典 JSON 路徑")
    ap.add_argument("--out", default=None, help="輸出資料夾（預設為 png_folder/.dict_apply）")
    args = ap.parse_args()

    with open(args.dictionary_json, encoding="utf-8") as f:
        dictionary = json.load(f)

    folder = Path(args.png_folder)
    outdir = Path(args.out) if args.out else folder / ".dict_apply"
    outdir.mkdir(parents=True, exist_ok=True)

    files = sorted(folder.glob("*.png"))
    print(f"處理 {len(files)} 張圖 ...")

    summary = []
    for p in files:
        img = cv2.imread(str(p))
        if img is None:
            print(f"  跳過 (讀取失敗): {p.name}")
            continue
        cells = cells_of(img)
        results = []
        hits = misses = 0
        for r, c, cell in cells:
            s = sig(cell)
            cell_type = COL_TYPE[c] if c < len(COL_TYPE) else "unknown"
            dict_value = dictionary.get(s, "")
            if dict_value or s == "blank":
                status = "hit"
                hits += 1
            else:
                status = "miss"
                misses += 1
            check_value = dict_value if dict_value else ""
            valid, reason = validate(cell_type, check_value) if check_value else (False, "empty")
            if not valid and check_value:
                status = "review"
            results.append({
                "row": r, "col": c, "cell_type": cell_type,
                "signature": s, "dict_value": dict_value,
                "status": status,
            })
        total = len(cells)
        out_path = outdir / f"{p.stem}.dict_apply.json"
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump({
                "image": p.name,
                "total_cells": total,
                "dict_hits": hits,
                "dict_miss": misses,
                "hit_rate": round(hits / total, 4) if total else 0,
                "cells": results,
            }, f, ensure_ascii=False, indent=2)
        summary.append({
            "file": p.name,
            "total": total,
            "hits": hits,
            "misses": misses,
            "hit_rate": round(hits / total, 4) if total else 0,
        })
        print(f"  {p.name}: {hits}/{total} ({hits/total:.1%}) 命中")

    # 寫入總結
    summary_path = outdir / "_summary.json"
    with open(summary_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)
    total_all = sum(s["total"] for s in summary)
    hits_all = sum(s["hits"] for s in summary)
    print(f"\n=== 批次完成 ===")
    print(f"圖片數: {len(summary)}")
    print(f"總格數: {total_all:,}")
    print(f"字典命中: {hits_all:,} ({hits_all/total_all:.1%})")
    print(f"輸出目錄: {outdir}")


if __name__ == "__main__":
    main()
