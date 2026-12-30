"""
P6.9 fixed-layout sieve report cell extraction (research_only).
Splits a CAC sieve report PNG into per-cell crops for type-aware OCR.
All schools / years share the same 25-column layout, so column boundaries are
computed from fixed column width (left/right bounds / 25).
Row boundaries are detected from thick horizontal lines.
"""
import cv2
import sys
import json
import numpy as np
from pathlib import Path

# Fixed parameters
THRESHOLD = 140          # Binarization threshold (pink/blue bg ~150, black text/lines ~0)
NUM_COLS = 25            # Fixed 25 columns
LINE_PAD = 4             # Cell border padding to exclude table lines
MIN_CELL_H = 10          # Minimum cell height


def find_horizontal_table_lines(ink):
    """
    Detect thick horizontal lines as table row separators.
    Condition: row ink coverage > threshold AND height >= 1 pixel
    (exclude single-row text strokes).
    """
    H, W = ink.shape
    col_proj = ink.sum(axis=0) / 255  # ink pixels per row

    # Find rows where ink covers most of the width (table line candidates)
    line_threshold = W * 0.6  # 60% width has ink
    candidate_rows = np.where(col_proj > line_threshold)[0]

    if len(candidate_rows) == 0:
        return []

    # Group consecutive rows into lines
    lines = []
    start = candidate_rows[0]
    prev = candidate_rows[0]
    for y in candidate_rows[1:]:
        if y - prev > 1:
            line_height = prev - start + 1
            if line_height >= 1:
                lines.append((start, prev))
            start = y
        prev = y
    # Last line
    line_height = prev - start + 1
    if line_height >= 1:
        lines.append((start, prev))

    return lines


def find_table_x_bounds(ink):
    """Find table content left/right bounds (based on all rows ink projection)."""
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

    # Find table left/right bounds
    x_left, x_right = find_table_x_bounds(ink)
    col_width = (x_right - x_left) / NUM_COLS
    print(f"Table left/right bounds: x={x_left}~{x_right}, per-col width={col_width:.1f}")

    # Detect horizontal table lines
    h_lines = find_horizontal_table_lines(ink)
    print(f"Detected {len(h_lines)} horizontal lines")

    # Convert horizontal lines to row boundaries
    row_boundaries = [0]  # Image top
    for y0, y1 in h_lines:
        row_boundaries.append((y0 + y1) // 2)
    row_boundaries.append(H)  # Image bottom
    row_boundaries = sorted(set(row_boundaries))

    print(f"Row boundaries: {len(row_boundaries)}")

    cells = []
    cell_idx = 0

    for r in range(len(row_boundaries) - 1):
        y0 = row_boundaries[r] + LINE_PAD
        y1 = row_boundaries[r + 1] - LINE_PAD

        if y1 - y0 < MIN_CELL_H:
            continue

        # Cut each column (fixed column width)
        for c in range(NUM_COLS):
            x0 = int(x_left + c * col_width) + LINE_PAD
            x1 = int(x_left + (c + 1) * col_width) - LINE_PAD

            if x1 - x0 < 10:
                continue

            cell = ink[y0:y1, x0:x1]

            # Check if cell has ink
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
        print("Usage: python p69-extract-cells.py <input.png> <outdir>")
        sys.exit(1)
    extract_cells(sys.argv[1], sys.argv[2])
