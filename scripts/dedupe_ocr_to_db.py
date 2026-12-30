"""
dedupe_ocr_to_db.py <ocr_runs_root> [--year YYYY] [--school SSS] [--limit N]

將 p69-batch-cells-ocr.ts 產生的 cell-ocr-*.json 批次寫入 Neon database
的 ocr_cell_results 表（research_only）。

每個 cell 結果包含：row, col, cell_type, rawValue, normalizedValue,
confidence, snapStatus, reviewReason, pageNum。

snap_status 對應：
  - exact / near / mismatch / pending_review 直接沿用
  - 若 OCR 未產生結果（rawValue 空），snap_status = 'pending_review'
"""
import cv2
import sys
import json
import hashlib
import argparse
import numpy as np
import re
from pathlib import Path
from dotenv import load_dotenv
from pg import Client

load_dotenv(path=".env.local")

LEVELS = ["前標", "頂標", "均標", "後標", "底標", "--"]
GENDERS = ["無", "男", "女"]
FLAGS = ["*", "--"]
RULE_RE = re.compile(r"^[國英數社自文學然會ABCPS觀念實作題+()]+\d{1,2}$")

COL_TYPE = [
    "digits", "digits", "gender", "name",
    "level", "level", "level", "level", "level", "level", "level",
    "decimal", "decimal", "decimal", "decimal", "decimal", "decimal", "decimal",
    "rule", "rule", "rule", "rule", "rule", "rule",
    "flag",
]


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


def map_snap_status(ocr_status, cell_type, value):
    """將 OCR 的 snap_status 映射為 DB 的 snap_status，並做規則驗證。"""
    if ocr_status in ("exact", "near", "mismatch", "pending_review"):
        valid, reason = validate(cell_type, value) if value else (False, "empty")
        if not valid and value:
            return "review", reason
        return ocr_status, None
    return "pending_review", None


def main():
    ap = argparse.ArgumentParser(description="將 OCR 結果批次寫入 database")
    ap.add_argument("ocr_runs_root", help="cell-ocr-runs 資料夾路徑")
    ap.add_argument("--year", type=int, required=True, help="學年度")
    ap.add_argument("--school", required=True, help="學校代碼")
    ap.add_argument("--limit", type=int, default=0, help="最多處理幾張圖（0=全部）")
    ap.add_argument("--db", action="store_true", help="寫入 database")
    args = ap.parse_args()

    root = Path(args.ocr_runs_root)
    json_files = sorted(root.glob("cell-ocr-*.json"))
    if args.limit and args.limit > 0:
        json_files = json_files[:args.limit]
    print(f"找到 {len(json_files)} 個 OCR 結果 JSON")

    db_rows = []
    total_cells = 0
    status_count = {}

    for jf in json_files:
        with open(jf, encoding="utf-8") as f:
            data = json.load(f)
        year = data.get("year", args.year)
        school = data.get("school", args.school)
        image_sha256 = data.get("imageSha256", "")
        image_path = data.get("imagePath", "")
        scale = data.get("scale", 4)

        for cell in data.get("cells", []):
            row = cell.get("row")
            col = cell.get("col")
            cell_type = cell.get("type", "unknown")
            raw_value = cell.get("rawValue", "") or ""
            normalized_value = cell.get("normalizedValue")
            confidence = cell.get("confidence", 0)
            ocr_status = cell.get("snapStatus", "pending_review")
            page_num = cell.get("pageNum", 1)
            file_name = cell.get("file", "")

            snap_status, reason = map_snap_status(ocr_status, cell_type, raw_value)
            status_count[snap_status] = status_count.get(snap_status, 0) + 1

            db_rows.append({
                "academic_year": year,
                "school_code": school,
                "image_sha256": image_sha256,
                "page_num": page_num,
                "row": row,
                "col": col,
                "cell_type": cell_type,
                "raw_value": raw_value,
                "normalized_value": normalized_value,
                "confidence": confidence,
                "snap_status": snap_status,
                "snapshot_path": file_name,
                "parser_version": "p610-cell-ocr-runner-v1",
                "data_version": "cell-ocr-v1",
            })
            total_cells += 1

    print(f"\n=== 統計 ===")
    print(f"總格數: {total_cells:,}")
    for s, c in sorted(status_count.items()):
        print(f"  {s}: {c:,}")

    if args.db and db_rows:
        url = __import__("os").getenv("DATABASE_URL")
        if not url:
            print("錯誤：DATABASE_URL 未設定")
            sys.exit(1)
        client = Client(url)
        client.connect()
        ds = client.query(
            """INSERT INTO data_sources (source_name, source_type, source_url, license_note,
              retrieved_at, parser_version, data_version)
               VALUES ($1,'research_only',$2,$3,now(),$4,$5)
               ON CONFLICT (source_name, data_version) DO UPDATE SET retrieved_at = now()
               RETURNING id""",
            ["P6.10 cell OCR batch", None, "LOCAL_RESEARCH_ONLY — not official",
             "p610-cell-ocr-runner-v1", "cell-ocr-v1"],
        )
        source_id = ds.rows[0]["id"]
        print(f"data_source id={source_id}")

        inserted = 0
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
            inserted += 1
        print(f"\n已寫入 {inserted:,} 筆到 database (source_id={source_id})")
        client.end()
    elif not args.db:
        print("\n(未加 --db，僅預覽，未寫入 database)")


if __name__ == "__main__":
    main()
