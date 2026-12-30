"""
dedupe_to_db.py <png_folder> <dictionary_json> [--year YYYY] [--school SSS] [--limit N]

對指定資料夾內的所有 PNG 進行格子層級查表填值，結果寫入 Neon database 的
ocr_cell_results 表（research_only）。

每個格子的判斷邏輯：
  1. 切格、計算簽章
  2. 查 dictionary.json：若命中，使用 dict_value，snap_status = 'exact'
  3. 若未命中且非空白：snap_status = 'pending_review'
  4. 驗證規則：digits(^\d{6}$)、level(前標/頂標/...)、rule(格式) 等，
     驗證失敗的即使命中也標記 'review'
  5. 寫入 database：image_sha256, page_num, row, col, cell_type, raw_value,
     normalized_value, confidence, snap_status, snapshot_path, parser_version,
     data_version, research_only=TRUE
"""
import cv2
import sys
import json
import hashlib
import argparse
import numpy as np
import re
import os
from pathlib import Path
from dotenv import load_dotenv
import pg
from pg import Client

load_dotenv(path=".env.local")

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
                cells.append((r, c, np.zeros_like(cell_region), [y0, x0, y1, x1]))
                continue

            # 基於實際墨水像素裁切，加少量 padding 確保字不被切斷
            char_y0 = max(0, int(yy.min()) - CHAR_PAD)
            char_y1 = min(cell_region.shape[0], int(yy.max()) + CHAR_PAD + 1)
            char_x0 = max(0, int(xx.min()) - CHAR_PAD)
            char_x1 = min(cell_region.shape[1], int(xx.max()) + CHAR_PAD + 1)

            cell = cell_region[char_y0:char_y1, char_x0:char_x1]
            if cell.size:
                cells.append((r, c, cell, [y0, x0, y1, x1]))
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
    ap = argparse.ArgumentParser(description="查表填值並寫入 database")
    ap.add_argument("png_folder", help="PNG 圖片資料夾")
    ap.add_argument("dictionary_json", help="字典 JSON 路徑")
    ap.add_argument("--year", type=int, required=True, help="學年度")
    ap.add_argument("--school", required=True, help="學校代碼")
    ap.add_argument("--limit", type=int, default=0, help="最多處理幾張圖（0=全部）")
    ap.add_argument("--db", action="store_true", help="寫入 database")
    args = ap.parse_args()

    with open(args.dictionary_json, encoding="utf-8") as f:
        dictionary = json.load(f)

    folder = Path(args.png_folder)
    files = sorted(folder.glob("*.png"))
    if args.limit and args.limit > 0:
        files = files[: args.limit]
    print(f"處理 {len(files)} 張圖，年={args.year}，學={args.school}")

    if args.db:
        url = os.getenv("DATABASE_URL")
        if not url:
            print("錯誤：DATABASE_URL 未設定")
            sys.exit(1)
        client = Client(url)
        client.connect()
        # 確保 data_source 存在
        ds = client.query(
            """INSERT INTO data_sources (source_name, source_type, source_url, license_note,
              retrieved_at, parser_version, data_version)
               VALUES ($1,'research_only',$2,$3,now(),$4,$5)
               ON CONFLICT (source_name, data_version) DO UPDATE SET retrieved_at = now()
               RETURNING id""",
            ["P6.10 cell dict OCR", None, "LOCAL_RESEARCH_ONLY — not official",
             "p610-cell-dict-runner-v1", "cell-dict-v1"],
        )
        source_id = ds.rows[0]["id"]
        print(f"data_source id={source_id}")

    total_cells = 0
    total_hits = 0
    total_miss = 0
    total_review = 0
    db_rows = []

    for p in files:
        img = cv2.imread(str(p))
        if img is None:
            print(f"  跳過 (讀取失敗): {p.name}")
            continue
        image_sha256 = hashlib.sha256(p.read_bytes()).hexdigest()
        cells = cells_of(img)
        for r, c, cell, box in cells:
            s = sig(cell)
            cell_type = COL_TYPE[c] if c < len(COL_TYPE) else "unknown"
            dict_value = dictionary.get(s, "")

            if dict_value:
                status = "exact"
                total_hits += 1
            elif s == "blank":
                status = "exact"
                total_hits += 1
                dict_value = ""
            else:
                status = "pending_review"
                total_miss += 1

            check_value = dict_value if dict_value else ""
            valid, reason = validate(cell_type, check_value) if check_value else (False, "empty")
            if not valid and check_value:
                status = "review"
                total_review += 1

            total_cells += 1
            db_rows.append({
                "academic_year": args.year,
                "school_code": args.school,
                "image_sha256": image_sha256,
                "page_num": 1,
                "row": r,
                "col": c,
                "cell_type": cell_type,
                "raw_value": dict_value,
                "normalized_value": dict_value if valid else None,
                "confidence": 100 if dict_value else 0,
                "snap_status": status,
                "snapshot_path": str(p),
                "parser_version": "p610-cell-dict-runner-v1",
                "data_version": "cell-dict-v1",
            })

    print(f"\n=== 統計 ===")
    print(f"總格數: {total_cells:,}")
    print(f"字典命中: {total_hits:,} ({total_hits/total_cells:.1%})")
    print(f"未命中: {total_miss:,} ({total_miss/total_cells:.1%})")
    print(f"需複審: {total_review:,}")

    if args.db and db_rows:
        # 批次 upsert
        for row in db_rows:
            client.query(
                """INSERT INTO ocr_cell_results
                   (academic_year, school_code, image_sha256, page_num, row, col, cell_type,
                    raw_value, normalized_value, confidence, snap_status, snapshot_path,
                    parser_version, data_version, research_only)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,TRUE)
                   ON CONFLICT (image_sha256, page_num, row, col) DO UPDATE SET
                     cell_type = EXCLUDED.cell_type,
                     raw_value = EXCLUDED.raw_value,
                     normalized_value = EXCLUDED.normalized_value,
                     confidence = EXCLUDED.confidence,
                     snap_status = EXCLUDED.snap_status,
                     snapshot_path = EXCLUDED.snapshot_path,
                     updated_at = now()""",
                [
                    row["academic_year"], row["school_code"], row["image_sha256"],
                    row["page_num"], row["row"], row["col"], row["cell_type"],
                    row["raw_value"], row["normalized_value"], row["confidence"],
                    row["snap_status"], row["snapshot_path"],
                    row["parser_version"], row["data_version"],
                ],
            )
        print(f"\n已寫入 {len(db_rows)} 筆到 database (source_id={source_id})")
        client.end()

    if not args.db:
        print("\n(未加 --db，僅預覽，未寫入 database)")


if __name__ == "__main__":
    main()
