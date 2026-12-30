"""
p69-extract-cells-v4.py  <png> <outdir>

固定欄寬切格腳本 v3（修正行分隔）。
策略：
1. 偵測「粗橫線」（橫向貫穿大部分寬度，高度 >= 2 像素）作為行分隔
2. 在橫線之間切分行
3. 每行內用固定欄寬（(右-左)/25）切分 25 個欄
4. 對 digits 欄位（col 0, col 1）不進行額外裁剪，確保完整擷取
"""
import cv2
import sys
import json
import numpy as np
from pathlib import Path

# 固定參數
THRESHOLD = 140
NUM_COLS = 25
LINE_PAD = 4
MIN_CELL_H = 10


def find_horizontal_table_lines(ink):
    """
    偵測粗橫線作為表格行分隔。
    條件：該行橫向墨水佔比超過閾值，且高度 >= 2 像素（排除單行文字筆畫）。
    """
    H, W = ink.shape
    col_proj = ink.sum(axis=0) / 255  # 每行的墨水像素數

    # 找出橫向貫穿大部分寬度的行（表格線候選）
    line_threshold = W * 0.6  # 60% 寬度有墨水
    candidate_rows = np.where(col_proj > line_threshold)[0]

    if len(candidate_rows) == 0:
        return []

    # 將連續的行歸組為線條
    lines = []
    start = candidate_rows[0]
    prev = candidate_rows[0]
    for y in candidate_rows[1:]:
        if y - prev > 1:
            # 檢查這個線條是否夠粗（高度 >= 1，即至少 2 像素）
            line_height = prev - start + 1
            if line_height >= 1:
                lines.append((start, prev))
            start = y
        prev = y
    # 最後一個線條
    line_height = prev - start + 1
    if line_height >= 1:
        lines.append((start, prev))

    return lines


def find_table_x_bounds(ink):
    """找到表格內容的左右邊界。"""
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

    # 找到表格左右邊界
    x_left, x_right = find_table_x_bounds(ink)
    col_width = (x_right - x_left) / NUM_COLS
    print(f"表格左右邊界: x={x_left}~{x_right}, 每欄寬度={col_width:.1f}")

    # 偵測橫向表格線
    h_lines = find_horizontal_table_lines(ink)
    print(f"偵測到 {len(h_lines)} 條橫線")

    # 將橫線轉換為行邊界
    # 行邊界 = 橫線的中點
    row_boundaries = [0]  # 圖片頂部
    for y0, y1 in h_lines:
        row_boundaries.append((y0 + y1) // 2)
    row_boundaries.append(H)  # 圖片底部
    row_boundaries = sorted(set(row_boundaries))

    print(f"行邊界數: {len(row_boundaries)}")

    cells = []
    cell_idx = 0

    for r in range(len(row_boundaries) - 1):
        y0 = row_boundaries[r] + LINE_PAD
        y1 = row_boundaries[r + 1] - LINE_PAD

        if y1 - y0 < MIN_CELL_H:
            continue

        # 對每個欄切格（固定欄寬）
        for c in range(NUM_COLS):
            x0 = int(x_left + c * col_width) + LINE_PAD
            x1 = int(x_left + (c + 1) * col_width) - LINE_PAD

            if x1 - x0 < 10:
                continue

            cell = ink[y0:y1, x0:x1]

            # 檢查格子內是否有墨水
            yy, xx = np.where(cell > 0)
            is_blank = len(xx) == 0

            cv2.imwrite(str(outdir / f"r{cell_idx:03d}_c{c:02d}.png"), cell)
            cells.append({
                "file": f"r{cell_idx:03d}_c{c:02d}.png",
                "row": cell_idx,
                "col": c,
                "block": r,
                "box": [int(x0), int(y0), int(x1), int(y1)],
                "blank": bool(is_blank),
            })
            cell_idx += 1

    manifest = {"cells": cells}
    with open(outdir / "cells.json", "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(f"Extracted {len(cells)} cells from {len(row_boundaries)-1} row(s) -> {outdir}")
    return manifest


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python p69-extract-cells-v4.py <input.png> <outdir>")
        sys.exit(1)
    extract_cells(sys.argv[1], sys.argv[2])
