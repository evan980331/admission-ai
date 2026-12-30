"""
p69-extract-cells-v3.py  <png> <outdir>

固定欄寬切格腳本（針對無直線表格圖）。
策略：
1. 偵測橫線作為行分隔
2. 找到表格左右邊界（基於所有行的墨水投影）
3. 用固定欄寬（(右-左)/25）切分每個欄
4. 輸出 cells.json 供 p69-batch-cells-ocr.ts 使用
"""
import cv2
import sys
import json
import numpy as np
from pathlib import Path

# 固定參數
THRESHOLD = 140         # 二值化門檻
NUM_COLS = 25           # 固定 25 欄
LINE_PAD = 4            # 格子邊界往內縮，避免包含表格線
MIN_CELL_H = 15         # 格子最小高度


def line_peaks(proj, thr, min_gap=2):
    """投影尋峰，回傳峰值位置清單。"""
    idx = np.where(proj > thr)[0]
    if len(idx) == 0:
        return []
    groups = np.split(idx, np.where(np.diff(idx) > min_gap)[0] + 1)
    return [int(g.mean()) for g in groups if len(g) > 0]


def detect_table_blocks(ink):
    """偵測橫向表格區塊（藉由橫線投影）。"""
    H, W = ink.shape
    hlines = cv2.morphologyEx(
        ink,
        cv2.MORPH_OPEN,
        cv2.getStructuringElement(cv2.MORPH_RECT, (max(W // 8, 50), 1)),
    )
    row_proj = hlines.sum(axis=1) / 255
    ys = line_peaks(row_proj, W * 0.3)
    if len(ys) < 2:
        return [(0, H)]
    blocks = []
    start = ys[0]
    prev = ys[0]
    for y in ys[1:]:
        if y - prev > max(15, H * 0.02):
            blocks.append((start, prev))
            start = y
        prev = y
    blocks.append((start, prev))
    return blocks


def find_table_x_bounds(ink):
    """找到表格內容的左右邊界（基於所有行的墨水投影）。"""
    H, W = ink.shape
    col_proj = ink.sum(axis=0) / 255
    cols_with_ink = np.where(col_proj > 0)[0]
    if len(cols_with_ink) == 0:
        return 0, W
    return int(cols_with_ink.min()), int(cols_with_ink.max())


def extract_cells(src, outdir):
    src = Path(src)
    outdir = Path(outdir)
    outdir.mkdir(parents=True, exist_ok=True)

    img = cv2.imread(str(src))
    if img is None:
        raise FileNotFoundError(f"cannot read image: {src}")
    gray = img.min(axis=2)
    ink = (gray < THRESHOLD).astype(np.uint8) * 255

    H, W = ink.shape
    blocks = detect_table_blocks(ink)

    # 找到表格左右邊界
    x_left, x_right = find_table_x_bounds(ink)
    col_width = (x_right - x_left) / NUM_COLS
    print(f"表格左右邊界: x={x_left}~{x_right}, 每欄寬度={col_width:.1f}")

    cells = []
    cell_idx = 0

    for bi, (y0, y1) in enumerate(blocks):
        if y1 - y0 < MIN_CELL_H:
            continue

        # 對每個欄切格（固定欄寬）
        for c in range(NUM_COLS):
            x0 = int(x_left + c * col_width) + LINE_PAD
            x1 = int(x_left + (c + 1) * col_width) - LINE_PAD
            yy0 = y0 + LINE_PAD
            yy1 = y1 - LINE_PAD

            if x1 - x0 < 10 or yy1 - yy0 < MIN_CELL_H:
                continue

            cell = ink[yy0:yy1, x0:x1]

            # 檢查格子內是否有墨水
            yy, xx = np.where(cell > 0)
            is_blank = len(xx) == 0

            cv2.imwrite(str(outdir / f"r{cell_idx:03d}_c{c:02d}.png"), cell)
            cells.append({
                "file": f"r{cell_idx:03d}_c{c:02d}.png",
                "row": cell_idx,
                "col": c,
                "block": bi,
                "box": [int(x0), int(yy0), int(x1), int(yy1)],
                "blank": bool(is_blank),
            })
            cell_idx += 1

    manifest = {"cells": cells}
    with open(outdir / "cells.json", "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(f"Extracted {len(cells)} cells from {len(blocks)} block(s) -> {outdir}")
    return manifest


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python p69-extract-cells-v3.py <input.png> <outdir>")
        sys.exit(1)
    extract_cells(sys.argv[1], sys.argv[2])
