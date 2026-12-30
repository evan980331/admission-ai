"""
dedupe_chars.py  <png_folder> [--out dir]

固定字元大小切格腳本。
對於固定字型的 Excel 輸出圖，字元高度與寬度固定，用固定步進
切分每個格子內的文字，避免中文字被切成多段（如"機"變成"木"+"幾"）。

流程：
1. 從第一張圖測量標準字元大小（單字格）
2. 用固定字元高度/寬度切分每個格子內的所有字
3. 每個字獨立計算簽章，建立「字元層級字典」
4. 字元字典極小（約 40-60 種：數字、國英數社自然ABC、+()、前頂均後底標、-*）
5. 查表時，將格子內的字元依序組合，即可還原完整字串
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
    """單一表格區塊內偵測直線欄邊界。"""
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


def measure_char_size(img):
    """
    從圖片中測量標準字元大小。
    策略：找一個已知是單字格的區域（如校系代碼格，6 位數字），
    將該格內容平均分割，推估單字寬與高。
    回傳 (char_h, char_w_full, char_w_half)
    """
    gray = img.min(axis=2)
    ink = (gray < 140).astype(np.uint8) * 255
    H, W = ink.shape

    blocks = detect_table_blocks(ink)
    if not blocks:
        return 20, 20, 10  # fallback

    # 用第一個區塊的第一格（通常是校系代碼，6 位數字）來測量
    y0, y1 = blocks[0]
    xs = detect_col_boundaries(ink, y0, y1)
    if len(xs) < 2:
        return 20, 20, 10

    # 校系代碼格通常是 col 0
    x0, x1 = xs[0] + 4, xs[1] - 4
    cell = ink[y0 + 4:y1 - 4, x0:x1]
    yy, xx = np.where(cell > 0)
    if len(xx) == 0:
        return 20, 20, 10

    # 墨水 bounding box
    char_h = int(yy.max() - yy.min() + 1)
    char_w_total = int(xx.max() - xx.min() + 1)

    # 假設是 6 位數字，全形寬約等於高，半形寬約等於高/2
    char_w_full = char_w_total // 6
    char_w_half = max(1, char_w_full // 2)

    # 字元高約等於格高減去上下 padding
    return char_h, char_w_full, char_w_half


def slice_cell_by_chars(cell_region, char_h, char_w_full, char_w_half):
    """
    用固定字元大小將格子內容切成獨立字元。
    回傳 list of (char_img, char_type) 其中 char_type 為 'full' 或 'half'。
    """
    if cell_region.size == 0:
        return []

    yy, xx = np.where(cell_region > 0)
    if len(xx) == 0:
        return []

    # 字元區域 bounding box
    cy0, cy1 = int(yy.min()), int(yy.max()) + 1
    cx0, cx1 = int(xx.min()), int(xx.max()) + 1

    # 垂直方向：一行文字，直接切整行
    line_h = cy1 - cy0
    # 若行高遠大於單字高（多行格子），按 char_h 切分行
    n_lines = max(1, round(line_h / char_h))

    chars = []
    for line_idx in range(n_lines):
        line_y0 = cy0 + line_idx * char_h
        line_y1 = min(cy1, line_y0 + char_h)
        line_region = cell_region[line_y0:line_y1, cx0:cx1]

        # 水平方向：用固定步進切分
        lyy, lxx = np.where(line_region > 0)
        if len(lxx) == 0:
            continue
        lx0, lx1 = int(lxx.min()), int(lxx.max()) + 1

        x = lx0
        while x < lx1:
            # 嘗試先切全形寬
            chunk = line_region[:, x:x + char_w_full]
            if np.any(chunk > 0):
                chars.append((chunk, 'full'))
                x += char_w_full
            else:
                # 嘗試半形寬
                chunk = line_region[:, x:x + char_w_half]
                if np.any(chunk > 0):
                    chars.append((chunk, 'half'))
                    x += char_w_half
                else:
                    x += 1
    return chars


def char_sig(char_img, char_type):
    """字元簽章：裁到墨水範圍 + MD5。"""
    yy, xx = np.where(char_img > 0)
    if len(xx) == 0:
        return "blank"
    box = char_img[yy.min():yy.max() + 1, xx.min():xx.max() + 1]
    return f"{char_type}-{box.shape}-{hashlib.md5(np.packbits(box).tobytes()).hexdigest()[:8]}"


def char_to_png_b64(char_img, scale=6):
    """字元圖編碼為 base64。"""
    if char_img.size == 0:
        return None
    # 反色：黑底白字 -> 白底黑字
    cell = 255 - char_img
    cell = cv2.resize(cell, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST)
    cell = cv2.copyMakeBorder(cell, 6, 6, 6, 6, cv2.BORDER_CONSTANT, value=255)
    ok, buf = cv2.imencode(".png", cell)
    if not ok:
        return None
    return "data:image/png;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def process_image(img_path, char_h, char_w_full, char_w_half):
    """處理單張圖片，回傳 {簽章: (代表圖, 出現次數, 檔名, 行列)}"""
    img = cv2.imread(str(img_path))
    if img is None:
        return {}

    gray = img.min(axis=2)
    ink = (gray < 140).astype(np.uint8) * 255
    blocks = detect_table_blocks(ink)

    results = {}
    for bi, (y0, y1) in enumerate(blocks):
        xs = detect_col_boundaries(ink, y0, y1)
        if len(xs) < 2:
            continue
        for r in range(len(blocks[bi]) if isinstance(blocks[bi], tuple) else 1):
            # 這裡簡化：每個區塊當作一個大格子，用固定字元切
            # 實際上應該再切行，但這裡先處理單行情況
            for c in range(len(xs) - 1):
                x0, x1 = xs[c] + 4, xs[c + 1] - 4
                y00, y10 = y0 + 4, y1 - 4
                if y10 <= y00 or x1 <= x0:
                    continue
                cell_region = ink[y00:y10, x0:x1]
                chars = slice_cell_by_chars(cell_region, char_h, char_w_full, char_w_half)
                for char_img, ctype in chars:
                    s = char_sig(char_img, ctype)
                    if s not in results:
                        results[s] = {
                            "rep_img": char_img,
                            "rep_type": ctype,
                            "count": 0,
                            "file": Path(img_path).name,
                            "block": bi,
                            "col": c,
                        }
                    results[s]["count"] += 1
    return results


def main():
    ap = argparse.ArgumentParser(description="固定字元大小切格建立字元字典")
    ap.add_argument("png_folder", help="PNG 圖片資料夾")
    ap.add_argument("--limit", type=int, default=0, help="最多掃描幾張圖（0=全部）")
    ap.add_argument("--out", default="data/research/p610/char-dictionary", help="輸出目錄")
    args = ap.parse_args()

    folder = Path(args.png_folder)
    outdir = Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)

    files = sorted(folder.glob("*.png"))
    if args.limit and args.limit > 0:
        files = files[:args.limit]

    # 第一張圖測量字元大小
    print("測量標準字元大小...")
    first_img = cv2.imread(str(files[0]))
    char_h, char_w_full, char_w_half = measure_char_size(first_img)
    print(f"  字元高: {char_h}, 全形寬: {char_w_full}, 半形寬: {char_w_half}")

    # 掃描所有圖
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
                chars = slice_cell_by_chars(cell_region, char_h, char_w_full, char_w_half)
                for char_img, ctype in chars:
                    s = char_sig(char_img, ctype)
                    char_counter[s] += 1
                    total_chars += 1
                    if s not in char_rep:
                        char_rep[s] = {"img": char_img, "type": ctype, "file": p.name, "block": bi, "col": c}

    unique = len(char_counter)
    print(f"\n字元總數: {total_chars:,}")
    print(f"不同字元: {unique} 種")

    acc = 0
    for k, (s, n) in enumerate(char_counter.most_common(), 1):
        acc += n
        if k in (10, 20, 30, 40, 50, 60, 100):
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
        b64 = char_to_png_b64(rep["img"], scale=6)
        img_tag = f'<img src="{b64}" alt="{s}" style="border:1px solid #ccc; background:#fff;" />' if b64 else "<span>[無圖]</span>"
        rows_html.append(f"""
        <tr>
          <td>{rank}</td>
          <td>{n}</td>
          <td><code>{s}</code></td>
          <td>{img_tag}</td>
          <td><input type="text" id="{hashlib.md5(s.encode()).hexdigest()[:12]}" placeholder="輸入字元" style="width:120px;" /></td>
          <td><small>{rep['file']} (blk{rep['block']}, col{rep['col']})</small></td>
        </tr>
        """)

    html = f"""<!DOCTYPE html>
<html lang="zh-TW">
<head><meta charset="utf-8"><title>字元字典接觸表</title>
<style>
body{{font-family:sans-serif;padding:16px}}table{{border-collapse:collapse;width:100%;font-size:0.85rem}}
th,td{{border:1px solid #ddd;padding:6px 8px;text-align:left}}th{{background:#f4f4f4;position:sticky;top:0}}
tr:nth-child(even){{background:#fafafa}}img{{image-rendering:pixelated;max-width:80px}}
input{{font-size:0.9rem;width:100px}}code{{background:#eee;padding:1px 4px;border-radius:3px}}
</style></head>
<body>
<h1>字元字典接觸表（固定字元大小切分）</h1>
<div><strong>字元總數:</strong> {total_chars:,} &nbsp; <strong>不同字元:</strong> {unique:,}</div>
<table><thead><tr><th>排名</th><th>出現次數</th><th>簽章</th><th>字元圖像 (6×)</th><th>填寫字元</th><th>來源</th></tr></thead>
<tbody>{''.join(rows_html)}</tbody></table>
</body></html>"""
    html_path = outdir / "char-contact.html"
    with open(html_path, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"字元接觸表已寫入: {html_path}")


if __name__ == "__main__":
    main()
