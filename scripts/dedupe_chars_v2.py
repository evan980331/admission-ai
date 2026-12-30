"""
dedupe_chars_v2.py  <png_folder> [--out dir]

使用「連通元件分析」切分字元，避免中文字被切斷（如"機"變成"木"+"幾"）。
對於固定字型 Excel 輸出圖，每個字是一個獨立的連通元件，用 connectedComponentsWithStats
切出每個完整字元，再建立字元層級字典。

字元字典極小（約 40-60 種：數字、國英數社自然ABC、+()、前頂均後底標、-*），
之後查表時將格子內的字元依序組合，即可還原完整字串，不會出現跨行或字被切斷。
"""
import cv2
import sys
import json
import hashlib
import argparse
import numpy as np
from pathlib import Path
from collections import Counter


def line_peaks(proj, thr, min_gap=2):
    idx = np.where(proj > thr)[0]
    if len(idx) == 0:
        return []
    groups = np.split(idx, np.where(np.diff(idx) > min_gap)[0] + 1)
    return [int(g.mean()) for g in groups if len(g) > 0]


def detect_table_blocks(ink):
    H, W = ink.shape
    hlines = cv2.morphologyEx(
        ink,
        cv2.MORPH_OPEN,
        cv2.getStructuringElement(cv2.MORPH_RECT, (W // 6, 1)),
    )
    row_proj = hlines.sum(axis=1) / 255
    ys = line_peaks(row_proj, W * 0.4)
    blocks = []
    if len(ys) < 2:
        return blocks
    start = ys[0]
    prev = ys[0]
    for y in ys[1:]:
        if y - prev > max(10, H * 0.02):
            blocks.append((start, prev))
            start = y
        prev = y
    blocks.append((start, prev))
    return blocks


def detect_col_boundaries(ink, y0, y1):
    H, W = ink.shape
    vlines = cv2.morphologyEx(
        ink,
        cv2.MORPH_OPEN,
        cv2.getStructuringElement(cv2.MORPH_RECT, (1, 14)),
    )
    block = vlines[y0:y1, :]
    col_proj = block.sum(axis=0) / 255
    xs = line_peaks(col_proj, 14, min_gap=2)
    return xs


def extract_chars_from_cell(cell_region, min_area=20, max_area=5000):
    """
    用連通元件分析從格子區域中切出每個完整字元。
    回傳 list of (char_img, char_type) 其中 char_type 為 'full' 或 'half'。
    """
    if cell_region.size == 0:
        return []

    # 二值化：字=255，背景=0
    binary = cell_region.copy()

    # 連通元件分析
    num_labels, labels, stats, centroids = cv2.connectedComponentsWithStats(
        binary, connectivity=8
    )

    chars = []
    for i in range(1, num_labels):  # 跳過背景 (label 0)
        x, y, w, h, area = stats[i]
        if area < min_area or area > max_area:
            continue
        # 裁出該字元
        char_img = binary[y:y + h, x:x + w].copy()
        # 判斷全形或半形：寬高比接近 1 為全形，約 0.5 為半形
        aspect = w / h if h > 0 else 0
        ctype = 'full' if aspect > 0.7 else 'half'
        chars.append((char_img, ctype, x, y))

    # 按讀取順序排序：先 y 後 x
    chars.sort(key=lambda t: (t[3], t[2]))
    return [(c[0], c[1]) for c in chars]


def char_sig(char_img, char_type):
    yy, xx = np.where(char_img > 0)
    if len(xx) == 0:
        return "blank"
    box = char_img[yy.min():yy.max() + 1, xx.min():xx.max() + 1]
    return f"{char_type}-{box.shape}-{hashlib.md5(np.packbits(box).tobytes()).hexdigest()[:8]}"


def char_to_png_b64(char_img, scale=6):
    if char_img is None or char_img.size == 0:
        return None
    cell = 255 - char_img  # 反色：黑底白字 -> 白底黑字
    cell = cv2.resize(cell, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST)
    cell = cv2.copyMakeBorder(cell, 6, 6, 6, 6, cv2.BORDER_CONSTANT, value=255)
    ok, buf = cv2.imencode(".png", cell)
    if not ok:
        return None
    return "data:image/png;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def main():
    ap = argparse.ArgumentParser(description="連通元件字元字典建立")
    ap.add_argument("png_folder", help="PNG 圖片資料夾")
    ap.add_argument("--limit", type=int, default=0, help="最多掃描幾張圖（0=全部）")
    ap.add_argument("--out", default="data/research/p610/char-dictionary-v2", help="輸出目錄")
    args = ap.parse_args()

    folder = Path(args.png_folder)
    outdir = Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)

    files = sorted(folder.glob("*.png"))
    if args.limit and args.limit > 0:
        files = files[:args.limit]

    char_counter = Counter()
    char_rep = {}
    total_chars = 0

    print(f"掃描 {len(files)} 張圖 ...")
    for p in files:
        img = cv2.imread(str(p))
        if img is None:
            continue
        gray = img.min(axis=2)
        ink = (gray < 140).astype(np.uint8) * 255
        blocks = detect_table_blocks(ink)

        for bi, (y0, y1) in enumerate(blocks):
            xs = detect_col_boundaries(ink, y0, y1)
            if len(xs) < 2:
                continue
            for c in range(len(xs) - 1):
                x0, x1 = xs[c] + 4, xs[c + 1] - 4
                y00, y10 = y0 + 4, y1 - 4
                if y10 <= y00 or x1 <= x0:
                    continue
                cell_region = ink[y00:y10, x0:x1]
                chars = extract_chars_from_cell(cell_region)
                for char_img, ctype in chars:
                    s = char_sig(char_img, ctype)
                    char_counter[s] += 1
                    total_chars += 1
                    if s not in char_rep:
                        char_rep[s] = {
                            "img": char_img, "type": ctype,
                            "file": p.name, "block": bi, "col": c,
                        }

    unique = len(char_counter)
    print(f"\n字元總數: {total_chars:,}")
    print(f"不同字元: {unique} 種")

    acc = 0
    for k, (s, n) in enumerate(char_counter.most_common(), 1):
        acc += n
        if k in (10, 20, 30, 40, 50, 60, 100, 200):
            print(f"  前 {k:3d} 種涵蓋 {acc / total_chars:.1%}")

    # 產生字元字典 JSON
    dictionary = {}
    for s, _n in char_counter.most_common():
        dictionary[s] = ""
    dict_path = outdir / "char-dictionary.json"
    with open(dict_path, "w", encoding="utf-8") as f:
        json.dump(dictionary, f, ensure_ascii=False, indent=2)
    print(f"\n字元字典已寫入: {dict_path} ({len(dictionary)} 種)")

    # 產生接觸表 HTML
    ranked = char_counter.most_common()
    rows_html = []
    for rank, (s, n) in enumerate(ranked, 1):
        rep = char_rep[s]
        try:
            b64 = char_to_png_b64(rep["img"], scale=6)
            img_tag = f'<img src="{b64}" alt="{s}" style="border:1px solid #ccc; background:#fff;" />' if b64 else "<span>[圖像錯誤]</span>"
        except Exception:
            img_tag = "<span>[圖像錯誤]</span>"
        rows_html.append(f"""
        <tr>
          <td>{rank}</td>
          <td>{n}</td>
          <td><code>{s}</code></td>
          <td>{img_tag}</td>
          <td><input type="text" id="{hashlib.md5(s.encode()).hexdigest()[:12]}" placeholder="輸入字元" style="width:100px;" /></td>
          <td><small>{rep['file']} (blk{rep['block']}, col{rep['col']})</small></td>
        </tr>
        """)

    html = f"""<!DOCTYPE html>
<html lang="zh-TW">
<head><meta charset="utf-8"><title>字元字典接觸表 (連通元件分析)</title>
<style>
body{{font-family:sans-serif;padding:16px}}table{{border-collapse:collapse;width:100%;font-size:0.85rem}}
th,td{{border:1px solid #ddd;padding:6px 8px;text-align:left}}th{{background:#f4f4f4;position:sticky;top:0}}
tr:nth-child(even){{background:#fafafa}}img{{image-rendering:pixelated;max-width:80px}}
input{{font-size:0.9rem;width:100px}}code{{background:#eee;padding:1px 4px;border-radius:3px}}
</style></head>
<body>
<h1>字元字典接觸表（連通元件分析，不會切斷字）</h1>
<div><strong>字元總數:</strong> {total_chars:,} &nbsp; <strong>不同字元:</strong> {unique:,}</div>
<p><small>每個字元都是連通元件分析後的完整字，不會像投影切分那樣把「機」切成「木」+"幾"。</small></p>
<table><thead><tr><th>排名</th><th>出現次數</th><th>簽章</th><th>字元圖像 (6×)</th><th>填寫字元</th><th>來源</th></tr></thead>
<tbody>{''.join(rows_html)}</tbody></table>
</body></html>"""
    html_path = outdir / "char-contact.html"
    with open(html_path, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"字元接觸表已寫入: {html_path}")


if __name__ == "__main__":
    main()
