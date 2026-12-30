"""
dedupe_contact_lite.py <dictionary_json> <png_folder> [--top N] [--out html_path]

從已建立的 dictionary.json 取前 N 種簽章，重新掃描 PNG 資料夾找到
代表圖片，產生精簡版 HTML 接觸表（每種一張放大圖 + 輸入框）。

輸出的 HTML 可直接在瀏覽器開啟，逐種填寫文字後，可匯出為最終
dictionary.json。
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
    yy, xx = np.where(cell > 0)
    if len(xx) == 0:
        return "blank"
    box = cell[yy.min() : yy.max() + 1, xx.min() : xx.max() + 1]
    return f"{box.shape}-{hashlib.md5(np.packbits(box).tobytes()).hexdigest()[:10]}"


def cell_to_png_b64(cell, scale=4):
    if cell.size == 0:
        return None
    # 反色：ink 是黑底白字 (字=255, 背景=0)，轉成白底黑字
    cell = 255 - cell
    cell = cv2.resize(cell, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST)
    cell = cv2.copyMakeBorder(
        cell, 8, 8, 8, 8, cv2.BORDER_CONSTANT, value=255,
    )
    ok, buf = cv2.imencode(".png", cell)
    if not ok:
        return None
    return "data:image/png;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def main():
    ap = argparse.ArgumentParser(description="產生精簡版格子字典接觸表")
    ap.add_argument("dictionary_json", help="dedupe_build_dict.py 產生的 dictionary.json")
    ap.add_argument("png_folder", help="PNG 原始圖片資料夾")
    ap.add_argument("--top", type=int, default=500, help="只產生前 N 種（預設 500）")
    ap.add_argument("--out", default="contact_lite.html", help="輸出 HTML 路徑")
    args = ap.parse_args()

    dict_path = Path(args.dictionary_json)
    with open(dict_path, encoding="utf-8") as f:
        dictionary = json.load(f)

    # dictionary.json 鍵已按出現次數降序排列
    top_keys = list(dictionary.keys())[: args.top]
    print(f"字典總共 {len(dictionary)} 種，取前 {len(top_keys)} 種產生接觸表")

    # 掃描 PNG，找到每個簽章的第一張代表圖片
    rep_cell = {}
    rep_file = {}
    rep_rowcol = {}
    folder = Path(args.png_folder)
    files = sorted(folder.glob("*.png"))
    print(f"掃描 {len(files)} 張圖尋找代表圖 ...")

    target_set = set(top_keys)
    found = set()

    for p in files:
        if found >= target_set:
            break
        img = cv2.imread(str(p))
        if img is None:
            continue
        for r, c, cell in cells_of(img):
            s = sig(cell)
            if s in target_set and s not in rep_cell:
                rep_cell[s] = cell
                rep_file[s] = p.name
                rep_rowcol[s] = (r, c)
                found.add(s)
                if len(found) % 100 == 0:
                    print(f"  已找到 {len(found)}/{len(target_set)} 種")
        if found >= target_set:
            break

    print(f"代表圖找齊：{len(rep_cell)}/{len(target_set)} 種")

    # 產生 HTML
    rows_html = []
    for rank, s in enumerate(top_keys, 1):
        cell = rep_cell.get(s)
        b64 = cell_to_png_b64(cell, scale=4) if cell is not None else None
        img_tag = (
            f'<img src="{b64}" alt="{s}" style="border:1px solid #ccc; background:#fff;" />'
            if b64 else f"<span>[無圖]</span>"
        )
        input_id = hashlib.md5(s.encode()).hexdigest()[:12]
        r, c = rep_rowcol.get(s, (0, 0))
        fname = rep_file.get(s, "?")
        rows_html.append(f"""
        <tr>
          <td>{rank}</td>
          <td><code>{s}</code></td>
          <td>{img_tag}</td>
          <td><input type="text" id="{input_id}" placeholder="輸入文字" style="width:220px;" /></td>
          <td><small>源: {fname} (r{r}, c{c})</small></td>
          <td><button onclick="saveOne('{input_id}')">儲存此筆</button></td>
        </tr>
        """)

    html = f"""<!DOCTYPE html>
<html lang="zh-TW">
<head>
<meta charset="utf-8">
<title>格子字典接觸表 (前 {len(top_keys)} 種)</title>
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
  button {{ background: #007acc; color: #fff; border: none; padding: 4px 10px; border-radius: 3px; cursor: pointer; }}
  button:hover {{ background: #005a9e; }}
  #status {{ margin-top: 10px; padding: 8px; background: #e8f4fd; border-radius: 4px; }}
</style>
</head>
<body>
<h1>格子字典接觸表 (前 {len(top_keys)} 種)</h1>
<div class="stats">
  <strong>字典總共:</strong> {len(dictionary):,} 種 &nbsp;
  <strong>本頁顯示:</strong> {len(top_keys)} 種 &nbsp;
  <strong>來源檔案:</strong> {len(files)} 張
</div>
<div id="status">準備就緒</div>
<table>
  <thead>
    <tr>
      <th>排名</th>
      <th>簽章</th>
      <th>圖像 (4×)</th>
      <th>填寫文字</th>
      <th>來源</th>
      <th>動作</th>
    </tr>
  </thead>
  <tbody>
    {''.join(rows_html)}
  </tbody>
</table>
<script>
  const data = {json.dumps({k: dictionary[k] for k in top_keys}, ensure_ascii=False)};
  document.querySelectorAll('input').forEach(el => {{
    const sig = el.closest('tr').querySelector('code').textContent;
    if (data[sig]) el.value = data[sig];
  }});
  function saveOne(id) {{
    const el = document.getElementById(id);
    const row = el.closest('tr');
    const sig = row.querySelector('code').textContent;
    data[sig] = el.value;
    document.getElementById('status').textContent = '已標記: ' + sig + ' = ' + el.value;
  }}
  function exportAll() {{
    const out = {{}};
    document.querySelectorAll('input').forEach(el => {{
      const sig = el.closest('tr').querySelector('code').textContent;
      out[sig] = el.value;
    }});
    const blob = new Blob([JSON.stringify(out, null, 2)], {{type: 'application/json'}});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dictionary_top{args.top}.json';
    a.click();
  }}
  document.getElementById('status').insertAdjacentHTML('beforeend', ' <button onclick="exportAll()">匯出已填寫 JSON</button>');
</script>
</body>
</html>"""
    out_path = Path(args.out)
    out_path.write_text(html, encoding="utf-8")
    print(f"精簡版接觸表已寫入: {out_path}")
    print(f"開啟此 HTML 在瀏覽器中逐種填寫，完成後點「匯出已填寫 JSON」")


if __name__ == "__main__":
    main()
