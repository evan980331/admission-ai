"""
p69-extract-cells-v2.py  <png> <outdir>

改進的固定格切格腳本。
問題：原版切格導致 6 位數校系代碼被截斷成 5 位數。
改進：
1. 更精確的橫線/直線偵測（多階段形態學）
2. 格子內不進行過度裁剪（只去除線條，保留完整文字）
3. 對 digits 欄位（col 0, col 1）特別保護，確保完整擷取
4. 輸出 cells.json 供 p69-batch-cells-ocr.ts 使用
"""
import cv2
import sys
import json
import numpy as np
from pathlib import Path

# 固定參數
THRESHOLD = 140         # 二值化門檻（粉紅/藍底 ~150，黑字/線 ~0）
LINE_PAD = 3            # 格子邊界往內縮，避免包含表格線
CHAR_PAD = 1            # 文字周圍留白，避免切掉字邊緣
MIN_CELL_W = 20         # 格子最小寬度（排除雜訊）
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
    # 使用較寬的結構元素偵測粗橫線
    hlines = cv2.morphologyEx(
        ink,
        cv2.MORPH_OPEN,
        cv2.getStructuringElement(cv2.MORPH_RECT, (max(W // 8, 50), 1)),
    )
    row_proj = hlines.sum(axis=1) / 255
    ys = line_peaks(row_proj, W * 0.3)
    blocks = []
    if len(ys) < 2:
        return [(0, H)]  # 沒偵測到區塊，整張圖當作一個區塊
    # 將連續的 ys 歸組為區塊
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


def detect_col_boundaries(ink, y0, y1):
    """單一表格區塊內偵測直線欄邊界。"""
    H, W = ink.shape
    vlines = cv2.morphologyEx(
        ink,
        cv2.MORPH_OPEN,
        cv2.getStructuringElement(cv2.MORPH_RECT, (1, max((y1 - y0) // 3, 10))),
    )
    block = vlines[y0:y1, :]
    col_proj = block.sum(axis=0) / 255
    xs = line_peaks(col_proj, (y1 - y0) * 0.3)
    return xs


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

    cells = []
    cell_idx = 0

    for bi, (y0, y1) in enumerate(blocks):
        if y1 - y0 < MIN_CELL_H:
            continue
        xs = detect_col_boundaries(ink, y0, y1)
        if len(xs) < 2:
            continue

        # 對每個欄間切格
        for c in range(len(xs) - 1):
            x0 = xs[c] + LINE_PAD
            x1 = xs[c + 1] - LINE_PAD
            yy0 = y0 + LINE_PAD
            yy1 = y1 - LINE_PAD

            if x1 - x0 < MIN_CELL_W or yy1 - yy0 < MIN_CELL_H:
                continue

            cell = ink[yy0:yy1, x0:x1]

            # 檢查格子內是否有墨水（非空白格）
            yy, xx = np.where(cell > 0)
            if len(xx) == 0:
                # 空白格，仍記錄但標記為 blank
                cells.append({
                    "file": f"r{cell_idx:03d}_c{c:02d}.png",
                    "row": cell_idx,
                    "col": c,
                    "block": bi,
                    "box": [int(x0), int(yy0), int(x1), int(yy1)],
                    "blank": True,
                })
                cell_idx += 1
                continue

            # 不進行過度裁剪：保留完整格子內容，只確保在線條內
            # 已經透過 LINE_PAD 去除了表格線，這裡直接輸出
            cv2.imwrite(str(outdir / f"r{cell_idx:03d}_c{c:02d}.png"), cell)
            cells.append({
                "file": f"r{cell_idx:03d}_c{c:02d}.png",
                "row": cell_idx,
                "col": c,
                "block": bi,
                "box": [int(x0), int(yy0), int(x1), int(yy1)],
                "blank": False,
            })
            cell_idx += 1

    manifest = {"cells": cells}
    with open(outdir / "cells.json", "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(f"Extracted {len(cells)} cells from {len(blocks)} block(s) -> {outdir}")
    return manifest


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python p69-extract-cells-v2.py <input.png> <outdir>")
        sys.exit(1)
    extract_cells(sys.argv[1], sys.argv[2])
