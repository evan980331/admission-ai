"""
dedupe_probe.py  <png_folder>
量測固定字型報表圖片中，格子層級「不同圖像」有多少種。
用來決定是否可走「字典查表」路線。
"""
import cv2
import sys
import hashlib
import numpy as np
from pathlib import Path
from collections import Counter


def cells_of(img):
    """粗略切格：去背景、偵測橫/直線、產出每個格子的墨水區塊。"""
    gray = img.min(axis=2)                    # 粉紅/藍底變亮,黑字仍深
    ink = (gray < 140).astype(np.uint8)
    H, W = ink.shape
    hl = cv2.morphologyEx(
        ink * 255,
        cv2.MORPH_OPEN,
        cv2.getStructuringElement(cv2.MORPH_RECT, (W // 6, 1)),
    )
    vl = cv2.morphologyEx(
        ink * 255,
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
        return
    for r in range(len(ys) - 1):
        for c in range(len(xs) - 1):
            cell = ink[ys[r] + 2 : ys[r + 1] - 1, xs[c] + 2 : xs[c + 1] - 1]
            if cell.size:
                yield r, c, cell


def sig(cell):
    """格子簽章：裁到墨水範圍後的形狀 + MD5，排除位置差異。"""
    yy, xx = np.where(cell > 0)
    if len(xx) == 0:
        return "blank"
    box = cell[yy.min() : yy.max() + 1, xx.min() : xx.max() + 1]
    return f"{box.shape}-{hashlib.md5(np.packbits(box).tobytes()).hexdigest()[:10]}"


def main():
    folder = Path(sys.argv[1])
    limit = int(sys.argv[2]) if len(sys.argv) > 2 else 20

    cnt, total = Counter(), 0
    files = sorted(folder.glob("*.png"))[:limit]
    print(f"掃描 {len(files)} 張圖 ...")
    for p in files:
        img = cv2.imread(str(p))
        if img is None:
            print(f"  跳過 (讀取失敗): {p.name}")
            continue
        for _r, _c, cell in cells_of(img):
            cnt[sig(cell)] += 1
            total += 1

    print(f"\n格子總數: {total}")
    print(f"不同的圖: {len(cnt)}")

    acc = 0
    for k, (s, n) in enumerate(cnt.most_common(), 1):
        acc += n
        if k in (10, 50, 100, 300, 500, 1000):
            print(f"前 {k:5d} 種涵蓋 {acc / total:.1%}")
    if len(cnt) <= 1000:
        print(f"\n全部 {len(cnt)} 種圖涵蓋 100.0%")
        print("\n前 20 種圖 (出現次數 descending):")
        for s, n in cnt.most_common(20):
            print(f"  {n:5d}x  {s}")


if __name__ == "__main__":
    main()
