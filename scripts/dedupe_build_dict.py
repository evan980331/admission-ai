"""
dedupe_build_dict.py <png_folder> [--limit N] [--out dir]

掃描固定字型報表圖片，切格、去重，產生：
  1. dictionary.json  - {簽章: 文字}（初始空字串，待人工填寫）
  2. contact.html     - 接觸表：每種唯一圖放大 4 倍 + 輸入框
  3. stats.json       - 統計資訊

用途：建立「格子層級字典」，之後每年新圖片命中字典的自動填值，
沒命中的才進待檢清單。
"""
import cv2
import sys
import json
import hashlib
import base64
import argparse
import numpy as np
from pathlib import Path
from collections import Counter


def cells_of(img):
    """粗略切格：去背景、偵測橫/直線、產出每個格子的墨水區塊。"""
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
        return

    # 線條寬度補償：表格線約 2-3 px，往內縮 4 px 避免包含線條
    LINE_PAD = 4
    CHAR_PAD = 2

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
                yield r, c, np.zeros_like(cell_region)
                continue

            # 基於實際墨水像素裁切，加少量 padding 確保字不被切斷
            char_y0 = max(0, int(yy.min()) - CHAR_PAD)
            char_y1 = min(cell_region.shape[0], int(yy.max()) + CHAR_PAD + 1)
            char_x0 = max(0, int(xx.min()) - CHAR_PAD)
            char_x1 = min(cell_region.shape[1], int(xx.max()) + CHAR_PAD + 1)

            cell = cell_region[char_y0:char_y1, char_x0:char_x1]
            if cell.size:
                yield r, c, cell


def sig(cell):
    """格子簽章：裁到墨水範圍後的形狀 + MD5，排除位置差異。"""
    yy, xx = np.where(cell > 0)
    if len(xx) == 0:
        return "blank"
    box = cell[yy.min() : yy.max() + 1, xx.min() : xx.max() + 1]
    return f"{box.shape}-{hashlib.md5(np.packbits(box).tobytes()).hexdigest()[:10]}"


def cell_to_png_b64(cell, scale=4):
    """把 cell 圖放大並編碼為 base64 PNG data URL。"""
    if cell.size == 0:
        return None
    # 反色：ink 是黑底白字 (字=255, 背景=0)，轉成白底黑字
    cell = 255 - cell
    cell = cv2.resize(cell, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST)
    # 加白邊，避免圖貼緊
    cell = cv2.copyMakeBorder(
        cell, 8, 8, 8, 8, cv2.BORDER_CONSTANT, value=255,
    )
    ok, buf = cv2.imencode(".png", cell)
    if not ok:
        return None
    return "data:image/png;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def main():
    ap = argparse.ArgumentParser(description="建立格子層級字典接觸表")
    ap.add_argument("png_folder", help="PNG 圖片資料夾")
    ap.add_argument("--limit", type=int, default=0, help="最多掃描幾張圖（0=全部）")
    ap.add_argument(
        "--out",
        default="data/research/p610/cell-dictionary",
        help="輸出目錄",
    )
    args = ap.parse_args()

    folder = Path(args.png_folder)
    outdir = Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)

    # 第一 pass：掃描所有圖，收集唯一簽章與代表圖
    cnt = Counter()
    rep_cell = {}   # 簽章 -> 代表 cell 圖（第一次出現的）
    rep_file = {}   # 簽章 -> 第一次出現的檔名
    rep_rowcol = {} # 簽章 -> (row, col)
    total_cells = 0
    files = sorted(folder.glob("*.png"))
    if args.limit and args.limit > 0:
        files = files[: args.limit]

    print(f"掃描 {len(files)} 張圖 ...")
    for p in files:
        img = cv2.imread(str(p))
        if img is None:
            print(f"  跳過 (讀取失敗): {p.name}")
            continue
        for r, c, cell in cells_of(img):
            s = sig(cell)
            cnt[s] += 1
            total_cells += 1
            if s not in rep_cell:
                rep_cell[s] = cell
                rep_file[s] = p.name
                rep_rowcol[s] = (r, c)

    unique = len(cnt)
    print(f"格子總數: {total_cells}")
    print(f"不同的圖: {unique}")

    # 依出現次數降序排序
    ranked = cnt.most_common()

    # 累積涵蓋率
    acc = 0
    milestones = [10, 50, 100, 300, 500, 1000, 2000, 5000]
    milestone_idx = 0
    coverage = {}
    for k, (s, n) in enumerate(ranked, 1):
        acc += n
        while milestone_idx < len(milestones) and k == milestones[milestone_idx]:
            coverage[k] = acc / total_cells if total_cells else 0
            milestone_idx += 1
    for k, v in coverage.items():
        print(f"  前 {k:5d} 種涵蓋 {v:.1%}")

    # 第二 pass：產生 dictionary.json（空模板）
    dictionary = {}
    for s, _n in ranked:
        dictionary[s] = ""  # 待填寫
    dict_path = outdir / "dictionary.json"
    with open(dict_path, "w", encoding="utf-8") as f:
        json.dump(dictionary, f, ensure_ascii=False, indent=2)
    print(f"\n字典模板已寫入: {dict_path} ({len(dictionary)} 種)")

    # 第三 pass：產生 contact.html 接觸表
    html_path = outdir / "contact.html"
    rows_html = []
    for rank, (s, n) in enumerate(ranked, 1):
        cell = rep_cell[s]
        b64 = cell_to_png_b64(cell, scale=4)
        img_tag = f'<img src="{b64}" alt="{s}" style="border:1px solid #ccc; background:#fff;" />' if b64 else f"<span>[無圖]</span>"
        r, c = rep_rowcol[s]
        rows_html.append(f"""
        <tr>
          <td>{rank}</td>
          <td>{n}</td>
          <td><code>{s}</code></td>
          <td>{img_tag}</td>
          <td><input type="text" id="{hashlib.md5(s.encode()).hexdigest()[:12]}" placeholder="輸入文字" style="width:220px;" /></td>
          <td><small>源: {rep_file[s]} (r{r}, c{c})</small></td>
        </tr>
        """)

    html = f"""<!DOCTYPE html>
<html lang="zh-TW">
<head>
<meta charset="utf-8">
<title>格子字典接觸表 — {folder.name}</title>
<style>
  body {{ font-family: system-ui, -apple-system, sans-serif; padding: 16px; }}
  h1 {{ font-size: 1.2rem; margin-bottom: 8px; }}
  .stats {{ margin-bottom: 16px; color: #555; }}
  table {{ border-collapse: collapse; width: 100%; font-size: 0.85rem; }}
  th, td {{ border: 1px solid #ddd; padding: 6px 8px; text-align: left; vertical-align: top; }}
  th {{ background: #f4f4f4; position: sticky; top: 0; }}
  tr:nth-child(even) {{ background: #fafafa; }}
  input {{ font-size: 0.9rem; }}
  code {{ background: #eee; padding: 1px 4px; border-radius: 3px; }}
  img {{ image-rendering: pixelated; max-width: 200px; }}
  .blank {{ background: #eee; }}
</style>
</head>
<body>
<h1>格子字典接觸表 — {folder.name}</h1>
<div class="stats">
  <strong>格子總數:</strong> {total_cells:,} &nbsp;
  <strong>不同的圖:</strong> {unique:,} &nbsp;
  <strong>來源檔案:</strong> {len(files)} 張
</div>
<table>
  <thead>
    <tr>
      <th>排名</th>
      <th>出現次數</th>
      <th>簽章</th>
      <th>圖像 (4×)</th>
      <th>填寫文字</th>
      <th>來源</th>
    </tr>
  </thead>
  <tbody>
    {''.join(rows_html)}
  </tbody>
</table>
<p><small>提示：逐種填寫「填寫文字」欄位，完成後匯出為 dictionary.json。可先從出現次數最高的開始標。</small></p>
</body>
</html>"""
    with open(html_path, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"接觸表已寫入: {html_path}")

    # 第四 pass：產生 stats.json
    stats = {
        "folder": str(folder),
        "files_scanned": len(files),
        "total_cells": total_cells,
        "unique_images": unique,
        "coverage": {str(k): v for k, v in coverage.items()},
        "dictionary_path": str(dict_path),
        "contact_path": str(html_path),
    }
    stats_path = outdir / "stats.json"
    with open(stats_path, "w", encoding="utf-8") as f:
        json.dump(stats, f, ensure_ascii=False, indent=2)
    print(f"統計已寫入: {stats_path}")
    print("\n下一步：開啟 contact.html 逐種填寫文字，然後產出最終 dictionary.json")


if __name__ == "__main__":
    main()
